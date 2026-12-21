#!/usr/bin/env bash
# Run on the ShopSphere K3s host from the repository root.
set -euo pipefail
umask 077
for tool in helm kubectl docker curl jq openssl; do
  command -v "$tool" >/dev/null || { echo "Missing $tool"; exit 1; }
done
k() { kubectl -n shopsphere "$@"; }
kubectl config current-context
kubectl get nodes
k get deploy,sts,svc,hpa,ingress,pvc
k get secret ecr-secret postgres-secret
helm list -n shopsphere
helm lint helm/shopsphere
[[ $(k get pvc postgres-pvc -o jsonpath='{.status.phase}') == Bound ]] || { echo "PVC is not bound"; exit 1; }
k wait --for=condition=Ready pod/postgres-0 --timeout=30s
curl -fsS --max-time 10 -H 'Host: shopsphere.test' http://127.0.0.1/api/health | jq -e '.database=="connected"'
curl -fsS --max-time 10 -H 'Host: shopsphere.test' http://127.0.0.1/api/products | jq -e 'length > 0'
work=$(mktemp -d "$HOME/shopsphere-check.XXXXXXXX")
echo "Private directory $work"
helm template shopsphere helm/shopsphere -n shopsphere > "$work/chart.yaml"
rc=0
k diff -f "$work/chart.yaml" > "$work/changes.diff" || rc=$?
if ((rc>1)); then echo "Cluster comparison failed"; exit "$rc"; fi
echo "Diff status $rc (0 unchanged, 1 review changes)"
docker image inspect postgres:16-alpine >/dev/null
sql='SELECT (SELECT count(*) FROM products),count(*),coalesce(sum(total),0) FROM orders'
before=$(k exec postgres-0 -- psql -XAt -U postgres -d shop -c "$sql")
k exec postgres-0 -- pg_dump -U postgres -d shop -Fc > "$work/shop.dump.partial"
mv "$work/shop.dump.partial" "$work/shop.dump"
cid=$(docker run --rm -d --network none --memory 512m --cpus 0.5 --tmpfs /var/lib/postgresql/data:rw,size=256m -e POSTGRES_PASSWORD="$(openssl rand -hex 24)" postgres:16-alpine)
cleanup() { docker rm -f "$cid" >/dev/null 2>&1 || true; }
trap cleanup EXIT
for i in {1..60}; do
  if docker exec "$cid" pg_isready -h 127.0.0.1 -U postgres >/dev/null; then break; fi
  sleep 1
done
docker exec "$cid" pg_isready -h 127.0.0.1 -U postgres
docker exec -i "$cid" pg_restore --exit-on-error -U postgres -d postgres < "$work/shop.dump"
after=$(docker exec "$cid" psql -XAt -U postgres -d postgres -c "$sql")
echo "Products | orders | order total"
echo "Source   $before"
echo "Restored $after"
[[ "$before" == "$after" ]] || { echo "Mismatch. Check concurrent orders and rerun before migration."; exit 1; }
echo "Restore check passed. Keep shop.dump private and copy off-host."
echo "Review $work/changes.diff locally. No deployment performed."
for tool in terraform trivy sonar-scanner java aws; do
  command -v "$tool" || echo "$tool unavailable on this host"
done
df -h /
free -h
