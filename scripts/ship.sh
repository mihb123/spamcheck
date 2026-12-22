#!/usr/bin/env bash
# Quy trình mỗi yêu cầu: branch mới -> làm + check -> commit phần của mình -> PR -> merge main -> deploy.
#   scripts/ship.sh new <branch>                          tạo branch từ origin/main; đang ở branch khác main thì làm tiếp trên đó
#   scripts/ship.sh check                                 lint + typecheck + build (scripts/check.sh, bước đã xanh thì bỏ qua)
#   scripts/ship.sh pr "<title>" [labels] [body] [file…]  commit đúng các file đưa vào (không đưa = phần đã git add), push, tạo PR
#   scripts/ship.sh merge                                 chờ CI, squash merge PR của branch, rồi deploy
#   scripts/ship.sh deploy                                checkout sạch origin/main vào ../spamcheck-wt/.deploy, D1 migrate --remote, wrangler deploy, kiểm $SITE_URL/healthz (đọc ~/.config/spamcheck/.env.deploy; thiếu CLOUDFLARE_API_TOKEN thì bỏ qua)
#   scripts/ship.sh issue "<title>" <labels> "<body>"     tạo issue khi phát hiện lỗi
set -euo pipefail

main_root=$(git -C "$(dirname "$0")/.." worktree list --porcelain | awk 'NR==1{print $2}')
wt_base="$(dirname "$main_root")/spamcheck-wt"
env_file="${SPAMCHECK_ENV_FILE:-$HOME/.config/spamcheck/.env.deploy}"

die() { echo "ship: $*" >&2; exit 1; }

cmd_new() {
  local br=${1:?branch} cur; cur=$(git branch --show-current)
  if [ -n "$cur" ] && [ "$cur" != main ]; then echo "ship: đang ở $cur, làm tiếp trên branch này"; return; fi
  git fetch -q origin main
  git switch -q --no-track -c "$br" origin/main
  echo "$br"
}

cmd_check() { bash "$(dirname "$0")/check.sh" lint typecheck build; }

cmd_pr() {
  local title=${1:?title} labels=${2:-} body=${3:-}
  shift $(( $# < 3 ? $# : 3 ))
  local br; br=$(git branch --show-current)
  [ "$br" = main ] && die "đang ở main, hãy dùng: ship.sh new <branch>"
  if [ $# -gt 0 ]; then
    git add -- "$@"
    git diff --cached --quiet -- "$@" || git commit -q -m "$title" -m "$body" -- "$@"
  else
    git diff --cached --quiet || git commit -q -m "$title" -m "$body"
  fi
  git fetch -q origin main
  git merge -q --no-edit origin/main || die "merge origin/main lỗi, xử lý conflict rồi chạy lại"
  git diff --quiet origin/main HEAD && die "branch không có thay đổi nào so với origin/main"
  git push -q -u origin "$br"
  local args=(--title "$title" --body "${body:-$title}" --base main --head "$br")
  [ -n "$labels" ] && args+=(--label "$labels")
  [ "$(gh pr view "$br" --json state -q .state 2>/dev/null)" = OPEN ] || gh pr create "${args[@]}"
  gh pr view "$br" --json url -q .url
}

cmd_merge() {
  local br; br=$(git branch --show-current)
  local dir; dir=$(git rev-parse --show-toplevel)
  for _ in $(seq 30); do gh pr checks "$br" >/dev/null 2>&1 && break; [ "$(gh pr checks "$br" 2>&1 | grep -c "no checks")" = 0 ] && break; sleep 10; done
  gh pr checks "$br" --watch --fail-fast || die "CI đỏ, sửa rồi chạy lại"
  [ "$(gh pr checks "$br" --json bucket -q '[.[] | select(.bucket != "pass" and .bucket != "skipping")] | length')" = 0 ] || die "CI chưa xanh hết (có check bị huỷ), chạy lại CI rồi merge"
  gh pr merge "$br" --squash --delete-branch=false
  git push -q origin --delete "$br" 2>/dev/null || true
  git fetch -q origin main
  if [ "$dir" != "$main_root" ]; then
    cd "$main_root"
    git worktree remove --force "$dir"
    git branch -D "$br" 2>/dev/null || true
  elif [ -z "$(git status --porcelain)" ]; then
    git switch -q main && git merge -q --ff-only origin/main && git branch -D "$br" 2>/dev/null || true
  else
    git merge -q --no-edit origin/main || { git merge --abort 2>/dev/null; echo "ship: chưa merge được origin/main vào $br (có thay đổi dở), ship sau sẽ merge"; }
  fi
  echo "merged $br"
  cmd_deploy
}

d1_id() { npx wrangler d1 list --json | jq -r --arg n "$1" '.[] | select(.name == $n) | .uuid' | head -1; }

cmd_deploy() {
  if [ -f "$env_file" ]; then set -a; . "$env_file"; set +a; fi
  if [ -z "${CLOUDFLARE_API_TOKEN:-}" ]; then
    echo "ship: bỏ qua deploy — chưa có CLOUDFLARE_API_TOKEN (đặt trong $env_file, mẫu .env.deploy.example)" >&2
    return 0
  fi
  [ -n "${SITE_URL:-}" ] || die "thiếu SITE_URL trong $env_file"
  local src="$wt_base/.deploy" site=${SITE_URL%/} host name id cfg=dist/server/wrangler.json
  git -C "$main_root" fetch -q origin main
  if [ -e "$src/.git" ]; then
    git -C "$src" checkout -q --force --detach origin/main
    git -C "$src" clean -qfd
  else
    mkdir -p "$wt_base"
    git -C "$main_root" worktree prune
    git -C "$main_root" worktree add -q --detach "$src" origin/main
  fi
  cd "$src"
  CHECK_ALL=1 CHECK_FORCE=1 bash scripts/check.sh build
  host=${site#*://}; host=${host%%/*}
  name=${D1_DATABASE_NAME:-spamcheck}
  id=${D1_DATABASE_ID:-$(d1_id "$name")}
  if [ -z "$id" ]; then
    npx wrangler d1 create "$name" >/dev/null
    id=$(d1_id "$name")
  fi
  [ -n "$id" ] || die "không lấy được id D1 '$name'"
  jq --arg id "$id" --arg name "$name" --arg url "$site" --arg host "$host" '
    def envor($k; $cur): (env[$k] // "") as $v | if $v == "" then $cur else $v end;
    .d1_databases[0].database_id = $id | .d1_databases[0].database_name = $name
    | .vars.SITE_URL = $url
    | .vars.ADMIN_EMAILS = envor("ADMIN_EMAILS"; .vars.ADMIN_EMAILS)
    | .vars.EMAIL_DOMAIN = envor("EMAIL_DOMAIN"; .vars.EMAIL_DOMAIN)
    | .vars.TURNSTILE_SITE_KEY = envor("TURNSTILE_SITE_KEY"; .vars.TURNSTILE_SITE_KEY)
    | .vars.GOOGLE_CLIENT_ID = envor("GOOGLE_CLIENT_ID"; .vars.GOOGLE_CLIENT_ID)
    | .vars.GSC_PROPERTY = envor("GSC_PROPERTY"; .vars.GSC_PROPERTY)
    | .vars.WRITER_AGENT_URL = envor("WRITER_AGENT_URL"; .vars.WRITER_AGENT_URL)
    | .routes = [{ pattern: $host, custom_domain: true }]' "$cfg" >"$cfg.tmp"
  mv -f "$cfg.tmp" "$cfg"
  npx wrangler d1 migrations apply DB --remote --config "$cfg"
  local secrets=()
  if [ -n "${TURNSTILE_SECRET_KEY:-}${GSC_SERVICE_ACCOUNT:-}${PAGESPEED_API_KEY:-}${WRITER_TOKEN:-}" ]; then
    secrets_file=$(mktemp)
    trap 'rm -f "$secrets_file"' EXIT
    jq -n '[{k: "TURNSTILE_SECRET_KEY"}, {k: "GSC_SERVICE_ACCOUNT"}, {k: "PAGESPEED_API_KEY"}, {k: "WRITER_TOKEN"}]
      | map(select((env[.k] // "") != "") | {key: .k, value: env[.k]}) | from_entries' >"$secrets_file"
    secrets=(--secrets-file "$secrets_file")
  fi
  npx wrangler deploy --config "$cfg" "${secrets[@]}"
  [ -z "${secrets_file:-}" ] || rm -f "$secrets_file"
  for _ in $(seq 30); do [ "$(curl -sf "$site/healthz" || true)" = ok ] && break; sleep 2; done
  [ "$(curl -sf "$site/healthz" || true)" = ok ] || die "healthz lỗi: $site/healthz"
  echo "deployed $(git -C "$src" rev-parse --short HEAD) → $site"
}

cmd_issue() {
  gh issue create --title "${1:?title}" --label "${2:?labels}" --body "${3:?body}"
}

case "${1:-}" in
  new) shift; cmd_new "$@" ;;
  check) cmd_check ;;
  pr) shift; cmd_pr "$@" ;;
  merge) cmd_merge ;;
  deploy) cmd_deploy ;;
  issue) shift; cmd_issue "$@" ;;
  *) sed -n '2,8p' "$0"; exit 1 ;;
esac
