#!/usr/bin/env bash
set -euo pipefail
export TAG_ID=${TAG_ID:-$(git rev-parse --short=12 HEAD)}
project="ssci${BUILD_NUMBER:-local}$$"
tmp=$(mktemp -d)
DB_PASSWORD=$(openssl rand -hex 24)
export DB_PASSWORD
cat > "$tmp/ci.yaml" <<EOF
services:
  api:
    image: shopsphere-backend:$TAG_ID
  web:
    image: shopsphere-frontend:$TAG_ID
    ports: !override []
EOF
dc() { docker compose -p "$project" -f compose.yaml -f "$tmp/ci.yaml" "$@"; }
cleanup() {
  dc down -v --remove-orphans || true
  rm -f "$tmp/ci.yaml"
  rmdir "$tmp"
}
trap cleanup EXIT
dc build --pull
for component in backend frontend; do
  trivy image --severity HIGH,CRITICAL --exit-code 1 --ignore-unfixed "shopsphere-$component:$TAG_ID"
done
dc up -d --no-build --wait --wait-timeout 120
dc exec -T api python - <<'PY'
import json, time, urllib.request as u
for attempt in range(10):
    try:
        with u.urlopen("http://web/api/products",timeout=4) as res:
            assert len(json.load(res)) == 3
        break
    except OSError:
        if attempt == 9: raise
        time.sleep(2)
req=u.Request("http://web/api/orders",data=b'{"items":[1,2]}',headers={"Content-Type":"application/json"})
with u.urlopen(req,timeout=5) as res:
    assert res.status == 201 and json.load(res)["total"] == 4798
PY
