# Axlero LMS Production Deployment Guide (`v2.0.0-master-release`)

## 1. Prerequisites
- Docker Engine & Docker Compose v2 (`docker compose`)
- Or Node.js `v20+`, MongoDB `7+`, and Redis `7+` for bare-metal deployments.

## 2. One-Command Docker Stack (Mongo + Redis + API + Nginx Frontend)
1. Copy `.env.docker.example` to `.env` inside `c:\lms-project\lms-project`:
   ```bash
   cp .env.docker.example .env
   ```
2. Update `JWT_SECRET` and `ASSET_SIGNING_SECRET` with strong random secrets.
3. Build and start all 4 containers:
   ```bash
   docker compose up --build -d
   ```
4. Verify service health:
   - Frontend (Nginx + React 19 SPA): `http://localhost/healthz` -> `ok`
   - Backend API & Cache Telemetry: `http://localhost:5000/api/health/cache`
   - Public Certificate Portal: `http://localhost/verify-certificate`

## 3. Caching & Compression Architecture (Day 29)
- **L1 + L2 Cache (`services/CacheService.js`)**: Uses Redis over TCP when `REDIS_URL` is configured (with automatic bounded in-memory fallback when Redis is absent), serving cached catalog queries under `10ms` (`X-Cache: HIT`).
- **Auto-Invalidation**: Publishing courses, updating chapters/lessons/quizzes, or submitting/deleting reviews calls `CacheService.invalidateCourseCatalogCache()`.
- **Compression (`middleware/compression.js`)**: Native Node `zlib` Brotli (`br`) / `gzip` compression for JSON APIs while leaving SSE streams (`text/event-stream`) uncompressed.

## 4. Verification & QA Commands
- **Backend Automated Regression & E2E Suites** (from `backend/`):
  ```powershell
  Get-ChildItem tests/*.js | ForEach-Object { node $_.FullName }
  ```
- **Frontend Static Audit & Production Bundle** (from `frontend/`):
  ```powershell
  npx oxlint src
  npm run build
  ```

## 5. Manual Git Release Tagging (`v2.0.0-master-release`)
After reviewing `git status` and confirming all tests pass:
```bash
git add .
git commit -m "chore(release): complete Day 29 caching & Day 30 Docker production release"
git tag -a v2.0.0-master-release -m "Axlero LMS v2.0.0 Master Release"
git push origin krisha --tags
```
