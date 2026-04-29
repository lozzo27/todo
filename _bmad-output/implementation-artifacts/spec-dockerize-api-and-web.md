---
title: 'Dockerize API and Web with multi-stage builds'
type: 'feature'
created: '2026-04-29'
status: 'done'
baseline_commit: '0e2ca80ad8f971373c93838658fe7d6dbc866f0d'
context:
  - '{project-root}/_bmad-output/planning-artifacts/architecture.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Current `docker-compose.yml` runs the app via a bind-mounted source tree and an inline shell command on `node:20-alpine`. There are no Dockerfiles, no production image boundary, no non-root execution, and no container-level health checks. Demo and reproducibility goals (Epic 5, Story 5.3) want a portable, self-contained run.

**Approach:** Add two production Dockerfiles — `apps/api/Dockerfile` (Node + Fastify + better-sqlite3) and `apps/web/Dockerfile` (Vite build → nginx static serve) — each multi-stage, each running as a non-root user, each with a HEALTHCHECK. Refactor `docker-compose.yml` into two services (`api`, `web`) that build from these Dockerfiles. Add `.dockerignore`. Web container reverse-proxies `/api/*` to the api service so the SPA keeps its existing same-origin `/api` base.

## Boundaries & Constraints

**Always:**
- Multi-stage builds; final stages contain no build toolchain (no python/make/g++/dev headers).
- Run as a non-root user in the runtime stage of both images.
- `HEALTHCHECK` in each Dockerfile using tools present in the runtime image (no curl install).
- API persists SQLite to a named volume; DB path stays env-driven via `DB_PATH`.
- Compose still exposes a single user-facing port on `127.0.0.1` (the web service); api is reachable only on the compose network.
- `npm ci` in builder stage uses workspace-aware install rooted at the repo (`apps/api`, `apps/web`, `packages/shared` are workspaces).
- `.dockerignore` excludes `node_modules`, `dist`, `*.db*`, test artifacts, `.git`, `_bmad-output`.

**Ask First:**
- Pinning a specific Node minor (e.g. `node:20.18-alpine`) vs floating `node:20-alpine`.
- Switching the API runtime from `tsx` to a compiled `dist/` (would add a tsc build step but drop a runtime dep).

**Never:**
- Run any container as root in the final stage.
- Bind-mount source code into runtime images.
- Bake secrets, `.env` files, or DB files into images.
- Add a separate reverse-proxy service (caddy/traefik); nginx in the web image handles the proxy.
- Touch CI workflows, k8s manifests, or registry publishing in this change.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Cold `docker compose up --build` | Empty volume | Both images build; api starts, db schema applied, web serves SPA on `127.0.0.1:8080`; both healthchecks → `healthy` within 30s | N/A |
| Persistence across restart | Existing `todo-data` volume with rows | After `docker compose down && up`, prior todos return on `GET /api/todos` | N/A |
| Web → API proxy | Browser `GET /api/todos` against web container | nginx proxies to `api:3000`, response unchanged | nginx returns 502 if api unreachable; healthcheck flips `unhealthy` |
| Container as non-root | `docker exec <ctr> id` | `uid != 0` for both api and web runtime | N/A |
| API healthcheck | `curl /api/health` inside api container via wget/node | 200 `{ok:true}` | Non-200 → `unhealthy` after retries |
| SIGTERM | `docker compose stop` | Fastify closes, db closes, exit 0 within 10s | Force-exit at 10s (existing `SHUTDOWN_TIMEOUT_MS`) |

</frozen-after-approval>

## Code Map

- `apps/api/Dockerfile` — NEW. Multi-stage: deps (build tools for better-sqlite3) → builder (workspace install + prune) → runtime (alpine, non-root, HEALTHCHECK).
- `apps/web/Dockerfile` — NEW. Multi-stage: builder (Vite build) → runtime (nginx-unprivileged:alpine, non-root, HEALTHCHECK).
- `apps/web/nginx.conf` — NEW. Serves `/usr/share/nginx/html`, SPA fallback to `index.html`, proxies `/api/` to `http://api:3000/api/`.
- `.dockerignore` — NEW (repo root). Excludes deps, builds, dbs, git, BMAD output, test artifacts.
- `docker-compose.yml` — REWRITE. Two services `api` and `web`; named volume for sqlite; `api` not host-published; `web` published on `127.0.0.1:8080:8080`.
- `apps/api/src/app.ts` — REFERENCE only. `webDistPath` left optional and unused in compose run (web container serves the SPA).
- `apps/api/src/routes/health.ts` — REFERENCE. `/api/health` is the api healthcheck target.
- `package.json` (root) — REFERENCE. Workspaces list drives the install layer.
- `README.md` — UPDATE. Single-command run section points at the new compose flow.

## Tasks & Acceptance

**Execution:**
- [x] `.dockerignore` — create with the exclusions listed in Boundaries.
- [x] `apps/api/Dockerfile` — multi-stage Dockerfile per Design Notes; non-root `node` user; `HEALTHCHECK` via `node -e` against `/api/health`.
- [x] `apps/web/nginx.conf` — listen on `8080`, root `/usr/share/nginx/html`, `try_files $uri /index.html`, `location /api/ { proxy_pass http://api:3000/api/; }`.
- [x] `apps/web/Dockerfile` — multi-stage Dockerfile per Design Notes using `nginxinc/nginx-unprivileged:alpine`; copy `nginx.conf`; `HEALTHCHECK` via `wget -qO-`.
- [x] `docker-compose.yml` — replace single-service definition with `api` and `web` services that build from the Dockerfiles; keep `todo-data` volume; bind only web to `127.0.0.1:8080`.
- [x] `README.md` — update the run section: `docker compose up --build`, then open `http://127.0.0.1:8080`.

**Acceptance Criteria:**
- Given a clean checkout, when `docker compose up --build` runs to readiness, then `curl http://127.0.0.1:8080/api/health` returns `{"ok":true}` and `curl http://127.0.0.1:8080/` returns the SPA `index.html`.
- Given both containers are running, when `docker inspect --format '{{.State.Health.Status}}' <ctr>` is queried after 30s, then both report `healthy`.
- Given both containers are running, when `docker exec <ctr> id -u` runs, then output is non-zero for both api and web.
- Given a populated `todo-data` volume, when the stack is restarted, then previously created todos are still listed by `GET /api/todos`.
- Given the final image layers, when `docker run --rm <api-image> sh -c "command -v gcc || echo none"` runs, then output is `none` (no build toolchain in runtime).
- Given `docker compose stop`, then both containers exit 0 within 10s without forced kill.

## Spec Change Log

## Design Notes

**API Dockerfile shape (target):**

```dockerfile
# deps: native build toolchain only here
FROM node:20-alpine AS deps
RUN apk add --no-cache python3 make g++
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
RUN npm ci

# builder: copy sources, build shared if needed, prune dev deps
FROM deps AS builder
COPY . .
RUN npm -w packages/shared run build --if-present \
 && npm prune --omit=dev

# runtime: alpine, non-root, no toolchain
FROM node:20-alpine AS runtime
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000 DB_PATH=/data/todo.db
WORKDIR /app
COPY --from=builder --chown=node:node /app/node_modules ./node_modules
COPY --from=builder --chown=node:node /app/package.json ./
COPY --from=builder --chown=node:node /app/apps/api ./apps/api
COPY --from=builder --chown=node:node /app/packages/shared ./packages/shared
RUN mkdir -p /data && chown node:node /data
USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=3s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))"
CMD ["npm", "-w", "apps/api", "run", "start"]
```

**Web Dockerfile shape (target):**

```dockerfile
FROM node:20-alpine AS builder
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
RUN npm ci
COPY . .
RUN npm -w apps/web run build

FROM nginxinc/nginx-unprivileged:alpine AS runtime
COPY --from=builder /app/apps/web/dist /usr/share/nginx/html
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 8080
HEALTHCHECK --interval=10s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8080/ >/dev/null || exit 1
```

`nginx-unprivileged:alpine` already runs as `nginx` (uid 101) and listens on 8080 by default — satisfies non-root requirement without manual user mgmt.

**Compose shape:** `api` service builds `apps/api/Dockerfile`, mounts `todo-data:/data`, no host port. `web` builds `apps/web/Dockerfile`, `depends_on: api` with `condition: service_healthy`, publishes `127.0.0.1:8080:8080`. SPA continues calling `/api` (default) — nginx proxies to `api:3000`. No `VITE_API_BASE` change needed.

**Ask First resolutions (taken at impl time):**

- Node tag: kept floating `node:20-alpine` (overridable via `NODE_IMAGE` build arg).
- API runtime: kept `tsx` (no source/package.json change). Trade-off — skipped `npm prune --omit=dev` so `tsx` survives in the runtime image. Image is heavier; revisit if size becomes a constraint by either compiling to `dist/` or moving `tsx` to `dependencies`.

**Workspace install scope:** install in api/web Dockerfiles uses `npm ci --include-workspace-root --workspace=apps/<this> --workspace=packages/shared` to skip the e2e workspace and the unrelated app workspace. `e2e/package.json` is still copied so the lockfile resolves; nothing from `e2e` is installed.

## Verification

**Commands:**
- `docker compose build` — expected: both images build, no errors.
- `docker compose up -d && sleep 30 && docker compose ps` — expected: both services `healthy`.
- `curl -fsS http://127.0.0.1:8080/api/health` — expected: `{"ok":true}`.
- `curl -fsS http://127.0.0.1:8080/ | head -1` — expected: `<!doctype html>` (SPA shell).
- `docker compose exec api id -u` && `docker compose exec web id -u` — expected: both non-zero.
- `docker compose down && docker compose up -d && sleep 15 && curl -fsS http://127.0.0.1:8080/api/todos` — expected: prior todos returned.
- `docker compose stop` — expected: containers exit 0 within 10s.
