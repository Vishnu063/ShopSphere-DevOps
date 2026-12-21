#!/usr/bin/env bash
set -euo pipefail
set +x
umask 077
cd "$(dirname "$0")/.."
k() { kubectl -n shopsphere "$@"; }
region=ap-south-1
registry="$(aws sts get-caller-identity --query Account --output text --region "$region").dkr.ecr.$region.amazonaws.com"
for name in frontend backend; do
  image=$(k get deployment "$name" -o jsonpath='{.spec.template.spec.containers[0].image}')
  [[ $image == "$registry/shopsphere-$name:"* ]] || { echo "Registry mismatch for $name"; exit 1; }
done
if [[ ${1:-} == --refresh-ecr || ${1:-} == --refresh-only ]]; then
  k get secret ecr-secret -o json | jq -e '.type=="kubernetes.io/dockerconfigjson" and (.data|length==1)' >/dev/null
  token=$(aws ecr get-authorization-token --region "$region" --query 'authorizationData[0].authorizationToken' --output text)
  [[ -n "$token" && "$token" != None ]] || exit 1
  printf %s "$token" | jq -Rs --arg host "$registry" '{data:{".dockerconfigjson":({auths:{($host):{auth:.}}}|tojson|@base64)}}' |
    k patch secret ecr-secret --type=merge --patch-file=/dev/stdin -o name
  unset token
  if [[ $1 == --refresh-only ]]; then exit 0; fi
fi
tmp=$(mktemp -d)
trap 'rm -f "$tmp/chart" "$tmp/diff"; rmdir "$tmp"' EXIT
helm template shopsphere helm/shopsphere -n shopsphere > "$tmp/chart"
rc=0
k diff -f "$tmp/chart" > "$tmp/diff" || rc=$?
if ((rc>1)); then exit "$rc"; fi
awk '/^diff /{print $NF;next} /^[-+][^+-]/{if ($0 ~ /last-applied-configuration|password|token|credential|secret:|^[-+] *\{/) next; print substr($0,1,155)}' "$tmp/diff"
echo "Diff status $rc. No workload changes applied."
