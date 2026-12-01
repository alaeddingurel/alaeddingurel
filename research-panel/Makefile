# Research Panel — common tasks.  `make help` lists them.
PY ?= python3
VENV ?= .venv
BIN := $(VENV)/bin

.PHONY: help setup build dev serve demo test typecheck check install-claude doctor clean

help:            ## show this help
	@grep -E '^[a-z-]+:.*##' $(MAKEFILE_LIST) | awk -F':.*## ' '{printf "  \033[36m%-15s\033[0m %s\n", $$1, $$2}'

setup:           ## create .venv, install Python + web deps, build the UI
	./scripts/setup.sh

build:           ## build the web UI into web/dist (served by `rp serve`)
	cd web && npm run build

serve:           ## start the panel on http://localhost:8765
	$(BIN)/rp serve --open

dev:             ## API server + Vite dev server with hot reload on :5173
	@echo "API → :8765   UI (hot reload) → http://localhost:5173"
	$(BIN)/rp serve & cd web && npm run dev

demo:            ## seed a demo project
	$(BIN)/rp demo

test:            ## run backend tests
	$(BIN)/pytest -q

typecheck:       ## type-check the web UI
	cd web && npx tsc -b --noEmit

check: test typecheck build  ## everything CI would run

install-claude:  ## add /rp-* slash commands + research-panel MCP server to your Claude Code
	$(BIN)/rp install-claude

doctor:          ## check Claude Code, paths, web build
	$(BIN)/rp doctor

clean:           ## remove build artifacts (not your data)
	rm -rf web/dist web/node_modules $(VENV) *.egg-info .pytest_cache
