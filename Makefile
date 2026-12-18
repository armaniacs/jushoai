# Verification layers: layer | config | include | make target | real browser | network | in check.
# lint  | oxlint defaults + .oxlintrc.json | **/*.{js,ts}    | lint                  | no  | no  | yes (check)
# test  | vitest.config.ts       | tests/**/*.test.ts       | test                  | no  | no  | yes (check)
# build | vitest.build.config.ts | tests/build/**/*.build.ts | test-build           | no  | no  | yes (check, needs dist/*-mv3)
# e2e   | vitest.e2e.config.ts   | tests/e2e/**/*.e2e.ts    | e2e-firefox/e2e-chrome | yes | no* | via check-all only (serial: fileParallelism is false)
# eval  | vitest.eval.config.ts  | tests/eval/**/*.eval.ts  | eval                  | no  | no  | no (on demand; corpus health never gates check)
# site  | site/tsconfig.json     | site/**                  | site                  | no  | no  | via check-all only (builds + checks into site-dist)
# video | video/playwright/lib.mjs | video/**                 | (none, by design)     | yes | no* | no (manual promo recording)
# *e2e/video drive a real browser against localhost plus dist/*-mv3 (e2e harness on 127.0.0.1; video record*.mjs on :4180, record-drag.mjs self-serves on :4181). e2e is hermetic except 1 github-origin assert (tests/e2e/scenarios.ts:154).
.DEFAULT_GOAL := help

.PHONY: help install dev build build-all test typecheck lint check check-all verify bench zip clean site site-serve eval eval-pin addurl addurl-check build-firefox lint-firefox test-build e2e-firefox e2e-chrome zip-firefox

help: ## Show available targets
	@grep -E '^[a-z0-9-]+:.*## ' $(MAKEFILE_LIST) | awk -F':.*## ' '{printf "  %-14s %s\n", $$1, $$2}'

install: ## Install dependencies and generate WXT types
	npm install

dev: ## Start the dev build with hot reload (launches Chrome)
	npm run dev

build: ## Build the extension into dist/chrome-mv3
	npm run build

build-all: ## Build Chrome and Firefox together in one WXT process
	npm run build:all

test: ## Run the Vitest suite
	npm test

typecheck: ## Run tsc --noEmit (extension and site)
	@test -f .wxt/tsconfig.json && test -f .wxt/wxt.d.ts || npx wxt prepare
	npm run typecheck
	npx tsc -p site/tsconfig.json

lint: ## Run oxlint with zero warnings allowed
	npx oxlint --deny-warnings

build-firefox: ## Build the extension into dist/firefox-mv3
	npm run build:firefox

lint-firefox: ## Run web-ext lint on the Firefox build (reuses dist/firefox-mv3 if present)
	@test -d dist/firefox-mv3 || $(MAKE) build-firefox
	npm run lint:firefox

test-build: build-all ## Verify the built manifests for Chrome and Firefox
	npm run test:build

e2e-firefox: build-firefox ## Run the E2E suite in a real Firefox (FIREFOX_BIN, HEADLESS=1 optional)
	npm run test:e2e:firefox

e2e-chrome: build ## Run the E2E suite in a real Chrome (HEADLESS=1 optional)
	npm run test:e2e:chrome

zip-firefox: ## Package the Firefox build into dist/*.zip
	npm run zip:firefox

check: typecheck lint test test-build lint-firefox ## Typecheck, lint, test, build both browsers, verify manifests and lint

check-all: check site e2e-firefox e2e-chrome ## Full verification including docs site and both browsers' E2E (needs real Chrome/Firefox; HEADLESS=1 for headless)

verify: ## Select and run final verification gates from changed files (ARGS="--dry-run" / "--all" / "--base origin/main")
	node scripts/verify-change.mjs $(ARGS)

zip: ## Package the extension into dist/*.zip
	npx wxt zip

clean: ## Remove build output and generated WXT files
	rm -rf dist .wxt .vitest site-dist

site: ## Build and check the documentation site into site-dist (SITE_BASE sets the base path)
	npm run site

site-serve: site ## Serve site-dist at http://127.0.0.1:4173
	node site/serve.ts

eval: ## Run the local rule-metrics eval over the sample corpus (no network)
	npm run eval

bench: ## Measure test/build workloads repeatedly (ARGS="--runs 3 --warmup 1 --only build")
	npm run bench -- $(ARGS)

eval-pin: ## Print paste-ready PIN_TABLE rows from the eval metrics (FIXTURE="a.html b.html" filters; empty = all rows)
	EVAL_PIN_FIXTURES="$(FIXTURE)" npm run eval-pin

addurl: ## Register URL in tests/target-url.md and sync fixtures (URL=... [FIXTURE=...])
ifndef URL
	$(error Usage: make addurl URL=https://example.com/form [FIXTURE=name.html])
endif
	@grep -qF -- "$(URL)" tests/target-url.md || printf -- '- %s%s\n' "$(URL)" "$(if $(FIXTURE), → $(FIXTURE))" >> tests/target-url.md
	node scripts/sync-target-urls.mjs --only "$(URL)"

addurl-check: ## List unfilled '<expected>' placeholders per file (count + total, zero message when none)
	node scripts/sync-target-urls.mjs --check
