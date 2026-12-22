#!/usr/bin/env bash
# scripts/check.sh <bước…>   lint typecheck build
#   Bỏ qua bước không liên quan tới file đổi (CHECK_FILES, mặc định so với origin/main; CHECK_ALL=1 chạy mọi bước)
#   và bước đã xanh cho đúng nội dung code này (dấu ở ~/.cache/spamcheck-check, CHECK_FORCE=1 chạy lại).
#   Dùng chung cho ship.sh check, CI và deploy nên mỗi bước chỉ chạy một lần.
set -euo pipefail

root=$(git rev-parse --show-toplevel)
cd "$root"
cache="$HOME/.cache/spamcheck-check"

app_re='^(src|messages|migrations|public|scripts/writer)/|^(package\.json|pnpm-lock\.yaml|pnpm-workspace\.yaml|tsconfig\.json|vite\.config\.ts|next\.config\.ts|postcss\.config\.mjs|wrangler\.jsonc|components\.json|\.oxlintrc\.json)$|^scripts/check\.sh$'

die() { echo "check: $*" >&2; exit 1; }
command -v pnpm >/dev/null 2>&1 || die "thiếu pnpm: corepack enable pnpm"

worktree_tree() {
  if [ -n "${CHECK_TREE:-}" ]; then git rev-parse "$CHECK_TREE^{tree}"; return; fi
  if [ -z "$(git status --porcelain)" ]; then git rev-parse 'HEAD^{tree}'; return; fi
  local idx; idx=$(mktemp "$cache/index.XXXXXX")
  cp "$(git rev-parse --git-path index)" "$idx"
  GIT_INDEX_FILE=$idx git add -A
  GIT_INDEX_FILE=$idx git write-tree
  rm -f "$idx"
}

key() { { git ls-tree -r "$tree" | re=$app_re awk -F'\t' '$2 ~ ENVIRON["re"]'; node -v; } | sha1sum | cut -c1-16; }

deps() {
  local want; want=$({ cat pnpm-lock.yaml pnpm-workspace.yaml; node -v; } | sha1sum | cut -c1-16)
  [ "$(cat node_modules/.spamcheck-lock 2>/dev/null)" = "$want" ] && return
  echo "check: pnpm install (lock mới)"
  pnpm install --frozen-lockfile --reporter=silent
  echo "$want" >node_modules/.spamcheck-lock
}

lint() { deps; pnpm run --silent lint; }
typecheck() { deps; pnpm run --silent typecheck; }
build() { deps; pnpm run --silent build; }

run() {
  local name=$1 stamp
  if [ "$all" != 1 ] && ! grep -Eq "$app_re" <<<"$files"; then echo "check: $name — bỏ qua (không đổi file liên quan)"; return; fi
  stamp="$cache/ok/$name-$(key)"
  if [ -z "${CHECK_FORCE:-}" ] && [ -e "$stamp" ]; then echo "check: $name — đã xanh cho nội dung này, bỏ qua"; return; fi
  echo "check: $name"
  local rc
  set +e
  (set -e; "$name")
  rc=$?
  set -e
  [ "$rc" = 0 ] || die "$name đỏ"
  touch "$stamp"
}

[ $# -gt 0 ] || { sed -n '2,5p' "$0"; exit 1; }
mkdir -p "$cache/ok"
find "$cache/ok" -type f -mtime +30 -delete 2>/dev/null || true
tree=$(worktree_tree)
all=${CHECK_ALL:-0}
if [ -n "${CHECK_FILES+x}" ]; then
  files=$CHECK_FILES
elif base=$(git merge-base HEAD origin/main 2>/dev/null); then
  files=$({ git diff --name-only "$base"; git ls-files -o --exclude-standard; })
else
  all=1 files=""
fi

for s; do
  case $s in
    lint|typecheck|build) run "$s" ;;
    *) die "không có bước $s" ;;
  esac
done
