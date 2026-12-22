#!/usr/bin/env bash
set -euo pipefail
tmp=$(mktemp -d)
cid=""
cleanup() {
  if [[ -n "$cid" ]]; then docker rm -f "$cid" >/dev/null 2>&1 || true; fi
  rm -rf "$tmp"
}
trap cleanup EXIT

# Send only the test files to Docker, not the Jenkins workspace or Terraform downloads.
mkdir -p "$tmp/tests/frontend" "$tmp/web"
cp tests/frontend/{package.json,package-lock.json,vitest.config.mjs,shop.test.jsx} "$tmp/tests/frontend/"
cp web/app.jsx "$tmp/web/"
cp ops/frontend-tests.Dockerfile "$tmp/Dockerfile"

image=shopsphere-frontend-tests:local
docker build --pull -t "$image" "$tmp"
cid=$(docker create "$image")
docker start -a "$cid"
test "$(docker inspect -f '{{.State.ExitCode}}' "$cid")" = 0

mkdir -p reports/frontend
docker cp "$cid:/app/reports/frontend/lcov.info" reports/frontend/lcov.info
test -s reports/frontend/lcov.info
grep -Fxq 'SF:web/app.jsx' reports/frontend/lcov.info
echo "Frontend coverage report: reports/frontend/lcov.info"
