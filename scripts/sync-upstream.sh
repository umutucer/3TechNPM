#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT"

if ! git remote get-url upstream >/dev/null 2>&1; then
	echo "ERROR: 'upstream' git remote is not configured." >&2
	echo "Add it with: git remote add upstream https://github.com/NginxProxyManager/nginx-proxy-manager.git" >&2
	exit 1
fi

if [[ -n "$(git status --porcelain)" ]]; then
	echo "ERROR: Working tree is not clean. Commit or stash your changes before syncing." >&2
	exit 1
fi

echo "==> Fetching upstream tags and refs..."
git fetch upstream --tags

TARGET_REF="${1:-}"
if [[ -z "$TARGET_REF" ]]; then
	TARGET_REF="$(git tag --list 'v*' --sort=-v:refname | head -n 1)"
	if [[ -z "$TARGET_REF" ]]; then
		echo "ERROR: Could not determine latest upstream tag. Pass a tag/ref explicitly." >&2
		exit 1
	fi
fi

if ! git rev-parse --verify "${TARGET_REF}^{commit}" >/dev/null 2>&1; then
	echo "ERROR: Target ref '${TARGET_REF}' does not exist." >&2
	exit 1
fi

CURRENT_BRANCH="$(git rev-parse --abbrev-ref HEAD)"
TIMESTAMP="$(date +%Y%m%d-%H%M%S)"
BACKUP_BRANCH="backup/pre-sync-${TIMESTAMP}"

echo "==> Current branch: ${CURRENT_BRANCH}"
echo "==> Creating safety backup branch: ${BACKUP_BRANCH}"
git branch "$BACKUP_BRANCH"

echo "==> Merging ${TARGET_REF} into ${CURRENT_BRANCH}..."
if ! git merge --no-edit "$TARGET_REF"; then
	echo "" >&2
	echo "============================================================" >&2
	echo "MERGE CONFLICT DETECTED while merging ${TARGET_REF}" >&2
	echo "Backup branch saved at: ${BACKUP_BRANCH}" >&2
	echo "Conflicted files:" >&2
	git diff --name-only --diff-filter=U >&2
	echo "" >&2
	echo "Remember our custom hooks are marked with: [3TECH-CUSTOM]" >&2
	echo "Isolated custom directories: backend/custom/ frontend/src/custom/" >&2
	echo "" >&2
	echo "To abort:   git merge --abort" >&2
	echo "After fix:  git add . && git commit --no-edit" >&2
	echo "============================================================" >&2
	exit 1
fi

echo "==> Installing/checking backend dependencies..."
(cd "$REPO_ROOT/backend" && yarn install)

echo "==> Running backend verification suite..."
(cd "$REPO_ROOT/backend" && node --test test/*.test.js && yarn validate-schema && yarn lint)

echo "==> Installing/checking frontend dependencies..."
(cd "$REPO_ROOT/frontend" && yarn install)

echo "==> Running frontend verification suite..."
(cd "$REPO_ROOT/frontend" && yarn locale-compile && yarn test --run && (node check-locales.cjs || echo "WARN: upstream locale gaps detected (non-fatal)") && yarn lint && yarn build)

echo ""
echo "==> Sync to ${TARGET_REF} completed and verified successfully!"
echo "==> Safety backup branch: ${BACKUP_BRANCH}"
