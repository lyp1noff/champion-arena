# Backend
back-format:
	cd backend && uv run ruff check --select I --fix . && uv run ruff format .

back-lint:
	cd backend && uv run ruff check . && uv run mypy .

back-test:
	cd backend && uv run pytest

back-install:
	cd backend && uv sync

back-dev:
	cd backend && uv sync && uv run alembic upgrade head && uv run uvicorn src.main:app --reload --host 0.0.0.0 --port 8001

back-migrate:
	cd backend && uv run alembic upgrade head

# Frontend
front-format:
	cd frontend && npm run format

front-lint:
	cd frontend && npm run lint

front-build:
	cd frontend && npm run build

front-dev:
	cd frontend && npm install && npm run dev

# Sync worker (pushes local changes to Arena)
sync-dev:
	cd backend && uv run python -m src.sync_worker

docker-dev:
	$(MAKE) -C .. tatami

# Combined
format: front-format back-format
lint: front-lint back-lint
test: back-test
commit: format lint
