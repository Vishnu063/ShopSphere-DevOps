#!/usr/bin/env bash
set -euo pipefail
chart=helm/shopsphere
tmp=$(mktemp -d)
trap 'rm -f "$tmp"/{default,off,rds}.yaml; rmdir "$tmp"' EXIT
helm lint "$chart"
render() { helm template shopsphere "$chart" -n shopsphere "$@"; }
render > "$tmp/default.yaml"
render --set autoscaling.enabled=false,ingress.enabled=false > "$tmp/off.yaml"
render --set externalDatabase.enabled=true,externalDatabase.host=db.example.test,externalDatabase.user=shopapp,externalDatabase.existingSecret=rds-app > "$tmp/rds.yaml"
if render --set externalDatabase.enabled=true >/dev/null 2>&1; then
  echo "Missing RDS details were accepted"; exit 1
fi
python3 ops/validate.py "$tmp"
python3 ops/kafka/validate.py
for dir in infra/network infra/rds; do
  terraform -chdir="$dir" fmt -check -diff
  terraform -chdir="$dir" init -backend=false -input=false
  terraform -chdir="$dir" validate
done
