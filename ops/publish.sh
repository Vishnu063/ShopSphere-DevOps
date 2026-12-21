#!/usr/bin/env bash
set -euo pipefail
: "${TAG_ID:?missing build tag}"
region=ap-south-1
account=$(aws sts get-caller-identity --query Account --output text)
registry="$account.dkr.ecr.$region.amazonaws.com"
DOCKER_CONFIG=$(mktemp -d)
export DOCKER_CONFIG
trap 'rm -f "$DOCKER_CONFIG/config.json"; rmdir "$DOCKER_CONFIG"' EXIT
aws ecr get-login-password --region "$region" | docker login --username AWS --password-stdin "$registry"
for name in backend frontend; do
  image="shopsphere-$name:$TAG_ID"
  docker tag "$image" "$registry/$image"
  docker push "$registry/$image"
done
echo "Published both images. Promote tag $TAG_ID via a reviewed values change."
