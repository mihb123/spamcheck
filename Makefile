.DEFAULT_GOAL := help
.PHONY: help install setup dev preview build migrate check lint typecheck types sql deploy-env deploy health backup writer-install writer-status seo-check

DEPLOY_ENV ?= $(or $(SPAMCHECK_ENV_FILE),$(HOME)/.config/spamcheck/.env.deploy)
PORT ?= 8787
URL ?= http://localhost:5173

help: ## Danh sách lệnh
	@awk 'BEGIN {FS = ":.*?## "} /^[a-zA-Z0-9_-]+:.*?## / {printf "  \033[36m%-12s\033[0m %s\n", $$1, $$2}' $(MAKEFILE_LIST)

install: ## Cài dependency (bật pnpm qua corepack nếu chưa có)
	@command -v pnpm >/dev/null 2>&1 || corepack enable pnpm
	pnpm install

setup: install migrate ## Lần đầu: cài dependency + tạo D1 local
	@echo "Xong. Chạy: make dev"

dev: ## Chạy dev server (http://localhost:5173, OTP in ra log)
	pnpm dev

build: ## Build production (dist/)
	pnpm build

preview: build ## Build rồi chạy bằng workerd local như production (PORT=8787)
	pnpm start --port $(PORT)

migrate: ## Áp migration vào D1 local (.wrangler/state)
	pnpm db:migrate

sql: ## Truy vấn D1 local: make sql Q="select count(*) from phones"
	@test -n "$(Q)" || { echo 'thiếu Q="<câu SQL>"'; exit 1; }
	pnpm wrangler d1 execute DB --local --command "$(Q)"

types: ## Sinh lại worker-configuration.d.ts từ wrangler.jsonc
	pnpm cf-typegen

check: ## lint + typecheck + build (như CI, bước đã xanh thì bỏ qua; CHECK_FORCE=1 chạy lại)
	scripts/ship.sh check

lint: ## Chỉ chạy oxlint
	pnpm lint

typecheck: ## Chỉ chạy wrangler types + tsc
	pnpm typecheck

deploy-env: ## Tạo file cấu hình deploy từ .env.deploy.example (không ghi đè)
	@test ! -f "$(DEPLOY_ENV)" || { echo "$(DEPLOY_ENV) đã tồn tại, không ghi đè"; exit 1; }
	@mkdir -p "$(dir $(DEPLOY_ENV))"
	@cp .env.deploy.example "$(DEPLOY_ENV)" && chmod 600 "$(DEPLOY_ENV)"
	@echo "Đã tạo $(DEPLOY_ENV): điền SITE_URL, CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID"

deploy: ## Deploy origin/main lên Cloudflare (D1 migrate --remote + wrangler deploy + kiểm /healthz)
	scripts/ship.sh deploy

health: ## Chờ tối đa 60s tới khi <URL>/healthz trả ok (mặc định dev; URL=https://... cho production)
	@for i in $$(seq 1 60); do [ "$$(curl -fsS $(URL)/healthz 2>/dev/null)" = ok ] && { echo "OK $(URL)"; exit 0; }; sleep 1; done; echo "healthz lỗi: $(URL)/healthz"; exit 1

seo-check: ## Soát SEO production theo tài liệu Google, lưu lịch sử + so lần trước (cần CLI seo-check; ARGS="--psi" thêm Core Web Vitals)
	@url=$$(grep -m1 '^SITE_URL=' "$(DEPLOY_ENV)" | cut -d= -f2-); test -n "$$url" || { echo "thiếu SITE_URL trong $(DEPLOY_ENV)"; exit 1; }; seo-check "$$url" --max-pages=80 --history $(ARGS)

backup: ## Backup D1 production → Postgres local (spamcheck) + làm mới spamcheck_dev; FILE=<dump.sql[.gz]> để nạp file có sẵn
	scripts/db-backup.sh $(FILE)

writer-install: ## Cài agent viết bài: lệnh spamcheck-writer + systemd user (server + timer 6h/10h/15h/22h30)
	@mkdir -p $(HOME)/.local/bin $(HOME)/.config/systemd/user
	ln -sf $(CURDIR)/scripts/writer/writer.mjs $(HOME)/.local/bin/spamcheck-writer
	@for f in scripts/writer/systemd/*; do \
	  sed -e 's|@REPO@|$(CURDIR)|g' -e "s|@NODE@|$$(command -v node)|g" -e "s|@PATH@|$(HOME)/.local/bin:$$(dirname $$(command -v node)):$$(dirname $$(command -v claude)):/usr/local/bin:/usr/bin:/bin|g" $$f > $(HOME)/.config/systemd/user/$$(basename $$f); \
	done
	systemctl --user daemon-reload
	systemctl --user enable --now spamcheck-writer.service spamcheck-writer-daily.timer spamcheck-writer-autopick.timer spamcheck-writer-autopublish.timer spamcheck-writer-improve.timer
	@curl -sf http://127.0.0.1:$${WRITER_PORT:-7691}/healthz >/dev/null && echo "spamcheck-writer server: ok" || echo "server chưa lên, xem: journalctl --user -u spamcheck-writer -n 50"

writer-status: ## Trạng thái agent viết bài (server, timer, log hôm nay)
	@systemctl --user --no-pager status spamcheck-writer.service | head -5
	@systemctl --user --no-pager list-timers 'spamcheck-writer-*'
	@tail -20 $(HOME)/.local/share/spamcheck-writer/logs/$$(TZ=Asia/Ho_Chi_Minh date +%F).log 2>/dev/null || true
