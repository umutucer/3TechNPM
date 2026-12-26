#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT"

if [[ -z "${IMAGE_NAME:-}" ]]; then
	echo "ERROR: Set IMAGE_NAME (e.g. IMAGE_NAME=ghcr.io/your-org/3tech-nginx-proxy-manager:latest)" >&2
	exit 1
fi

VERSION="$(tr -d '[:space:]' < "$REPO_ROOT/.version")"
COMMIT="$(git rev-parse --short HEAD)"
DATE="$(date -u '+%Y-%m-%dT%H:%M:%SZ')"

echo "==> Building ${IMAGE_NAME} (version: ${VERSION}, commit: ${COMMIT})..."
if [[ -n "${PLATFORMS:-}" ]]; then
	echo "==> Multi-arch buildx push for platforms: ${PLATFORMS}"
	docker buildx build \
		-f Dockerfile.3tech \
		--platform "${PLATFORMS}" \
		--build-arg BUILD_VERSION="${VERSION}-3tech" \
		--build-arg BUILD_COMMIT="${COMMIT}" \
		--build-arg BUILD_DATE="${DATE}" \
		-t "${IMAGE_NAME}" \
		--push \
		.
else
	docker build \
		-f Dockerfile.3tech \
		--build-arg BUILD_VERSION="${VERSION}-3tech" \
		--build-arg BUILD_COMMIT="${COMMIT}" \
		--build-arg BUILD_DATE="${DATE}" \
		-t "${IMAGE_NAME}" \
		.

	echo "==> Pushing ${IMAGE_NAME}..."
	docker push "${IMAGE_NAME}"
fi
echo "==> Done: ${IMAGE_NAME}"
