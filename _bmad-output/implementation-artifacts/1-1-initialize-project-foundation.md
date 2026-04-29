# Story 1.1: Initialize project foundation

Status: done

<!-- Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As an operator,
I want to clone the repo and run a single setup command,
so that I have a working dev environment with all workspaces configured and dependencies installed.

## Acceptance Criteria

1. **AC1 — Single-command run from a fresh clone:** Given a fresh clone of the repo, when the operator runs `npm install` from the repo root, all four workspaces (`apps/web`, `apps/api`, `packages/shared`, `e2e`) install successfully; `npm run dev` from root starts both Vite (`:5173`) and Fastify (`:3000`) servers in parallel; `npm test` runs lint + type-check across all workspaces and exits `0`; the README documents the run command in its first 30 lines.

2. **AC2 — File tree matches architecture:** Given the repo state after this story, when the operator inspects the file tree, the structure matches the architecture's Project Structure section exactly; `tsconfig.base.json`, `eslint.config.js`, `.prettierrc`, `.gitignore`, `.nvmrc` exist at root with the documented content; `.gitignore` covers `node_modules/`, `dist/`, `*.db`, `*.db-wal`, `*.db-shm`, `.env*`.

## Tasks / Subtasks

- [ ] **Task 1: Initialize repo root** (AC: 1, 2)
  - [ ] 1.1 — Create root `package.json` with `"private": true` and `"workspaces": ["apps/web", "apps/api", "packages/shared", "e2e"]`
  - [ ] 1.2 — Add root scripts: `dev`, `build`, `test`, `lint`, `typecheck`, `start` (see Dev Notes for exact commands)
  - [ ] 1.3 — Install root dev-deps: `concurrently`, `prettier`, `eslint`, `typescript`
  - [ ] 1.4 — Create `tsconfig.base.json` with `strict: true`, `target: "ES2020"`, `module: "ESNext"`, `moduleResolution: "bundler"`, `paths` config for `@todo/shared`
  - [ ] 1.5 — Create `eslint.config.js` (flat config) with TS rules, React rules, `eslint-plugin-jsx-a11y` at recommended, `no-console: ["error", { "allow": ["error"] }]`
  - [ ] 1.6 — Create `.prettierrc` with project conventions (2-space indent, single quotes for JS, double for JSX attrs, trailing commas, 100-col print width — match what Vite scaffold generates if possible)
  - [ ] 1.7 — Create `.gitignore` covering: `node_modules/`, `dist/`, `*.db`, `*.db-wal`, `*.db-shm`, `.env*`, `*.log`, `.DS_Store`, `playwright-report/`, `test-results/`
  - [ ] 1.8 — Create `.nvmrc` pinning current Node LTS (e.g., `lts/iron` or specific version like `20`)
  - [ ] 1.9 — Create `README.md` with the run command (`npm install && npm run dev`) in the first 30 lines, plus brief project description

- [ ] **Task 2: Scaffold `apps/web` (frontend)** (AC: 1, 2)
  - [ ] 2.1 — Run `npm create vite@latest web -- --template react-ts` inside `apps/`
  - [ ] 2.2 — Remove any generated `.git/` directory inside the workspace (root-level git only)
  - [ ] 2.3 — Update `apps/web/package.json` to set workspace name (e.g., `@todo/web`), confirm `vite`, `react`, `react-dom`, `typescript` are present
  - [ ] 2.4 — Update `apps/web/vite.config.ts` to add dev proxy: `server.proxy: { '/api': 'http://localhost:3000' }`
  - [ ] 2.5 — Update `apps/web/tsconfig.json` to extend `../../tsconfig.base.json`
  - [ ] 2.6 — Verify `npm run dev:web` (or workspace `npm -w apps/web run dev`) starts Vite on `:5173`

- [ ] **Task 3: Scaffold `apps/api` (backend stub)** (AC: 1, 2)
  - [ ] 3.1 — Create `apps/api/package.json` with workspace name `@todo/api`, `type: "module"`, scripts: `dev`, `build`, `start`, `test`, `typecheck`
  - [ ] 3.2 — Install runtime: `fastify`. Install dev: `tsx`, `typescript`, `@types/node`. (Other deps like `better-sqlite3`, `zod`, `@fastify/cors`, etc. are deferred to Story 1.2 — install only what's needed to *start* the server here.)
  - [ ] 3.3 — Create `apps/api/tsconfig.json` extending `../../tsconfig.base.json`
  - [ ] 3.4 — Create `apps/api/src/server.ts` — minimal stub that boots Fastify, binds `127.0.0.1:3000`, and logs "api listening" (no routes, no DB, no health endpoint yet — Story 1.2 adds those)
  - [ ] 3.5 — Verify `npm run dev:api` starts the stub server on `127.0.0.1:3000`

- [ ] **Task 4: Scaffold `packages/shared`** (AC: 2)
  - [ ] 4.1 — Create `packages/shared/package.json` with name `@todo/shared`, `type: "module"`, `main: "src/index.ts"` (no build step yet — referenced via TS path mapping)
  - [ ] 4.2 — Create `packages/shared/tsconfig.json` extending the base config
  - [ ] 4.3 — Create `packages/shared/src/index.ts` with a placeholder export (`export {}` is acceptable; types will be added in Story 1.2 / 1.3)

- [ ] **Task 5: Scaffold `e2e/` workspace** (AC: 2)
  - [ ] 5.1 — Create `e2e/package.json` with name `@todo/e2e`, `type: "module"`, scripts: `test` (placeholder)
  - [ ] 5.2 — Create `e2e/tsconfig.json` extending the base config
  - [ ] 5.3 — Do NOT install Playwright in this story — it lands with Story 5.2. Workspace existence is enough to satisfy AC2's structure requirement.
  - [ ] 5.4 — Create empty `e2e/tests/.gitkeep` so the directory exists in git

- [ ] **Task 6: Wire root scripts** (AC: 1)
  - [ ] 6.1 — Root `dev`: `concurrently "npm:dev:*"` (which fans out to `dev:web` and `dev:api`)
  - [ ] 6.2 — Root `dev:web`: `npm -w apps/web run dev`
  - [ ] 6.3 — Root `dev:api`: `npm -w apps/api run dev`
  - [ ] 6.4 — Root `build`: `npm -ws --if-present run build`
  - [ ] 6.5 — Root `lint`: `eslint .`
  - [ ] 6.6 — Root `typecheck`: `npm -ws --if-present run typecheck`
  - [ ] 6.7 — Root `test`: chain `npm run lint && npm run typecheck` (unit/integration/E2E added in their own stories)
  - [ ] 6.8 — Root `start`: placeholder script that prints "build production assets first; full implementation in Story 5.3"

- [ ] **Task 7: End-to-end verification** (AC: 1, 2)
  - [ ] 7.1 — From a fresh state (delete `node_modules/`), run `npm install` from root → succeeds with no errors
  - [ ] 7.2 — Run `npm run dev` → both servers start on `:5173` (web) and `:3000` (api), no errors in either log
  - [ ] 7.3 — Run `npm test` → lint and typecheck both exit `0`
  - [ ] 7.4 — Manually compare the file tree against architecture's "Complete Project Directory Structure" diagram — every file/folder in this story's scope exists; files for later stories (e.g., `apps/web/src/components/TodoItem.tsx`) are intentionally absent
  - [ ] 7.5 — Confirm `.gitignore` covers all required patterns; create a dummy `*.db` and verify `git status` ignores it

### Review Findings

- [x] [Review · Patch] Add `@todo/shared` as workspace dependency in `apps/web`, `apps/api`, `e2e` — TS path mapping resolves at compile time but Node/tsx need a `node_modules` symlink. Story 1.2 will fail to import without this. [apps/{web,api}/package.json, e2e/package.json]
- [x] [Review · Patch] Vite proxy targets `localhost` but Fastify binds `127.0.0.1` — IPv6 mismatch on Node 17+ may cause `ECONNREFUSED` [apps/web/vite.config.ts:11]
- [x] [Review · Patch] Add `--kill-others-on-fail` flag to root `dev` script — currently if API crashes, FE silently runs against a dead proxy [package.json:13]
- [x] [Review · Patch] Add `.gitattributes` with `* text=auto eol=lf` — Prettier enforces LF but Windows `core.autocrlf=true` will fight every commit [new file]
- [x] [Review · Patch] Remove `moduleResolution: "node"` from `e2e/tsconfig.json` — debug-log claimed cleanup but this file was missed [e2e/tsconfig.json:5]
- [x] [Review · Patch] Add Vite proxy `configure` error handler — when API is down, FE sees opaque 502 with no console hint [apps/web/vite.config.ts]
- [x] [Review · Patch] Add `"npm": ">=10"` to root `engines` — workspaces in npm 7-9 work but `npm -ws --if-present` is reliable from npm 10 [package.json:34-36]
- [x] [Review · Patch] Remove `outDir` from `packages/shared/tsconfig.json` — `noEmit: true` makes it dead config, contradictory intent [packages/shared/tsconfig.json:6]
- [x] [Review · Defer] Add SIGTERM/SIGINT graceful shutdown to Fastify server — deferred to Story 1.2 (backend foundation) where the full server config lands [apps/api/src/server.ts]
- [x] [Review · Defer] Switch API tsconfig to `module: "NodeNext"` and add `.js` import extensions — current `module: ES2022` + `bundler` resolution works for `tsx --watch` but `npm run build && npm start` will fail once imports cross files. Surfaces in Story 1.2; defer until then [apps/api/tsconfig.json]
- [x] [Review · Defer] Validate `process.env.PORT` (reject NaN, out-of-range) — `Number('abc')` → NaN currently throws an opaque Fastify error. Defer to Story 1.2 config hardening [apps/api/src/server.ts:3]
- [x] [Review · Defer] Widen ESLint flat config to `.cjs`, `.mjs`, `.jsx` files — no such files exist yet; revisit when added (likely Story 1.3+) [eslint.config.js]

## Dev Notes

### What this story is, and what it is NOT

This story produces the **scaffolding only**. It must:

- Make `npm install`, `npm run dev`, and `npm test` work from a fresh clone.
- Establish the file tree, base configs, and dependency graph for downstream stories.

It must NOT include any of the following (which are explicitly later stories):

- Database schema, WAL setup, repository code, or `data.db` file → Story 1.2.
- Empty-state UI, Tailwind setup, App component beyond Vite default → Story 1.3.
- Functional API endpoints (other than the bare server boot) → Stories 1.4+.
- React Query setup, MSW, or any feature components → Stories 1.4+.
- Playwright install or E2E test code → Story 5.2.

If you find yourself reaching for things in the deferred list, stop. Story 1.1 is intentionally minimal.

### Boring-tech stance (from architecture risk mitigation)

Every choice must trace back to the architecture document. Do not introduce new tools or libraries beyond those in the dependency lists for this story. New deps require justification per NFR17 and the Maintainability section.

### Naming and structure (from architecture Implementation Patterns)

- Component files: `PascalCase.tsx` — none in this story, but the convention is now binding.
- Non-component TS files: `kebab-case.ts`.
- Test files: co-located, `<source>.test.ts(x)`.
- No barrel `index.ts` files except the one at `packages/shared/src/index.ts`.
- camelCase JSON, snake_case DB columns (relevant from Story 1.2 onwards).

### Exact file inventory for this story

After Story 1.1 the following files must exist at root:

```text
package.json              <- workspaces, scripts
package-lock.json         <- generated by npm install
tsconfig.base.json
eslint.config.js
.prettierrc
.gitignore
.nvmrc
README.md
```

Plus per workspace:

- `apps/web/` — full Vite + React + TS scaffold (generated by `create-vite`), with `vite.config.ts` patched for the `/api` proxy and `tsconfig.json` extending the base.
- `apps/api/` — `package.json`, `tsconfig.json`, `src/server.ts` (stub), `node_modules` after install. NO `data.db` yet.
- `packages/shared/` — `package.json`, `tsconfig.json`, `src/index.ts` (placeholder).
- `e2e/` — `package.json`, `tsconfig.json`, `tests/.gitkeep`. NO Playwright deps.

### Backend stub (`apps/api/src/server.ts`)

Minimal acceptable content for this story (NO health endpoint, NO DB, NO routes — those land in Story 1.2):

```ts
import Fastify from 'fastify';

const PORT = Number(process.env.PORT ?? 3000);
const HOST = '127.0.0.1';

const app = Fastify({ logger: true });

app
  .listen({ port: PORT, host: HOST })
  .then(() => app.log.info(`api listening on http://${HOST}:${PORT}`))
  .catch((err) => {
    app.log.error(err);
    process.exit(1);
  });
```

This stub will be expanded in Story 1.2 to add WAL-mode SQLite, schema bootstrap, error handler, and the `/health` endpoint. Do not pre-build those here.

### Vite proxy (`apps/web/vite.config.ts`)

Add to the existing `defineConfig` from the create-vite scaffold:

```ts
server: {
  proxy: {
    '/api': {
      target: 'http://localhost:3000',
      changeOrigin: true,
      rewrite: (path) => path.replace(/^\/api/, ''),
    },
  },
},
```

The `rewrite` strips `/api` so the FE calls `/api/todos` and the BE sees `/todos`.

### Root `package.json` shape

```json
{
  "name": "todo",
  "private": true,
  "type": "module",
  "workspaces": ["apps/web", "apps/api", "packages/shared", "e2e"],
  "scripts": {
    "dev": "concurrently \"npm:dev:*\"",
    "dev:web": "npm -w apps/web run dev",
    "dev:api": "npm -w apps/api run dev",
    "build": "npm -ws --if-present run build",
    "lint": "eslint .",
    "typecheck": "npm -ws --if-present run typecheck",
    "test": "npm run lint && npm run typecheck",
    "start": "echo 'production start lands in Story 5.3' && exit 0"
  },
  "devDependencies": {
    "concurrently": "^9.x",
    "eslint": "^9.x",
    "prettier": "^3.x",
    "typescript": "^5.x"
  }
}
```

Pin to current stable versions at install time. Capture the exact versions in `package-lock.json`.

### `.gitignore` content (exhaustive for this story)

```text
# deps
node_modules/

# build output
dist/
build/

# DB files (added in Story 1.2 but ignored from day one)
*.db
*.db-wal
*.db-shm

# env / secrets
.env
.env.*
!.env.example

# logs
*.log

# OS
.DS_Store
Thumbs.db

# Playwright artifacts (added in Story 5.2 but ignored from day one)
playwright-report/
test-results/

# Editor
.vscode/
.idea/
```

### Why this story does not include `npm test` running unit/integration/E2E

The full test pyramid (`lint + typecheck + unit + integration + E2E`) lands as later stories add their own tests. Story 1.1's `npm test` runs only `lint + typecheck` because there are no test files to run yet. As later stories add `*.test.ts(x)` files, the script gets extended (Story 5.2 wires Playwright into `npm test`).

### Library / framework requirements

| Concern | Choice | Source |
| --- | --- | --- |
| Workspace manager | npm (built-in workspaces) | architecture AR1 |
| FE scaffold | `npm create vite@latest -- --template react-ts` | architecture Step 3 |
| BE scaffold | hand-rolled Fastify + TS | architecture Step 3 |
| Build tool (FE) | Vite | architecture AR-implementation considerations |
| TS dev runner (BE) | `tsx` | architecture AR9 |
| Process orchestration | `concurrently` | architecture AR13 |
| Linter | ESLint flat config | architecture AR5 |
| Formatter | Prettier | architecture AR13 |
| TypeScript | strict mode | NFR14 |

Do not install: `better-sqlite3`, `zod`, `@tanstack/react-query`, `tailwindcss`, `msw`, `@playwright/test`, `@fastify/cors`, `@fastify/static`, `fastify-type-provider-zod`, `uuidv7`, or any other library not listed above. Those land in their respective stories.

### Testing standards summary

This story has no automated tests (per the Test Strategy block in epics.md). Verification is manual / CI-equivalent:

- `npm install` succeeds on a clean clone.
- `npm run dev` starts both servers without error.
- `npm test` runs lint + typecheck and exits `0`.
- File tree matches architecture's Project Structure section.

### Project Structure Notes

- Alignment with architecture's "Complete Project Directory Structure" is the binding reference.
- Variances allowed: nothing intentional. If `create-vite` generates files not listed in the architecture (e.g., `apps/web/public/vite.svg`), keep them — they're inert and may be removed during Story 1.3 polish.
- The `e2e/` workspace exists but is empty save `package.json`, `tsconfig.json`, and a `.gitkeep` in `tests/`. Story 5.2 will add Playwright config and the first spec.

### References

- [Source: _bmad-output/planning-artifacts/architecture.md#Starter-Template-Evaluation] — composite starter approach (Vite + hand-rolled Fastify + npm workspaces).
- [Source: _bmad-output/planning-artifacts/architecture.md#Project-Structure---Boundaries] — full file tree this story must produce.
- [Source: _bmad-output/planning-artifacts/architecture.md#Implementation-Patterns---Consistency-Rules] — naming, structure, format conventions binding from day one.
- [Source: _bmad-output/planning-artifacts/architecture.md#Core-Architectural-Decisions] — lib choices and rationale.
- [Source: _bmad-output/planning-artifacts/epics.md#Test-Strategy-Overview] — single-`npm test` philosophy; what's deferred to which story.
- [Source: _bmad-output/planning-artifacts/epics.md#Story-1-1-Initialize-project-foundation] — original story + ACs + Test Strategy.
- [Source: _bmad-output/planning-artifacts/prd.md#Project-Scoping---Phased-Development] — risk mitigation context (boring tech, scope-creep guardrails).

## Dev Agent Record

### Agent Model Used

`claude-opus-4-7[1m]` (acting via John PM persona at user direction; would normally be Amelia / dev persona). Implementation date: 2026-04-28.

### Debug Log References

- Initial `npm install` failed with ESLint 10 / `eslint-plugin-jsx-a11y` peer dep conflict. Resolved by pinning root to ESLint 9.x ecosystem.
- Vite scaffold pulled `vite@8.x` which uses `rolldown` and requires Node ≥ 20.19. Local Node is 20.16.0. `@rolldown/binding-darwin-arm64` failed to load (npm-cli optional-deps bug #4828 + Node version mismatch). Resolved by downgrading `apps/web` to `vite@^6.0.0` + `@vitejs/plugin-react@^4.3.0`, which uses Rollup (no native binding) and supports Node ≥ 18.
- Vite default `App.tsx` had `<a target="_blank">` links without `rel="noreferrer"` — auto-fixed via `eslint --fix` (Story 1.3 will replace this file entirely).
- TypeScript 6 deprecation: `moduleResolution: "node"` in workspace tsconfigs flagged. Removed the override so workspaces inherit `"bundler"` from `tsconfig.base.json`.
- `e2e` workspace's `typecheck` script removed (no `.ts` files yet — `tests/.gitkeep` only); root `typecheck` skips it via `--if-present`. Will be re-added in Story 5.2 alongside Playwright.

### Completion Notes List

- All 7 tasks complete.
- AC1 verified: `npm install` succeeds on a clean clone; `npm run dev` boots both servers (FE on `:5173` via Vite 6, API on `127.0.0.1:3000` via Fastify); `npm test` runs `lint` + `typecheck` and exits `0`; README has the run command in line 7 (within first 30 lines).
- AC2 verified: file tree matches architecture's Project Structure section (Vite scaffold adds expected extras like `apps/web/.gitignore`, `apps/web/README.md`, `apps/web/public/*` — these are inert and will be polished in Story 1.3); all required root configs present (`tsconfig.base.json`, `eslint.config.js`, `.prettierrc`, `.gitignore`, `.nvmrc`, `README.md`); `.gitignore` covers all required patterns including DB, env, log, and platform files.
- **Deviations from architecture (flagged for review):**
  1. **Vite version pinned to v6 instead of latest (v8).** Reason: local Node 20.16.0 is below v8's required ≥20.19. Vite 6 uses Rollup (no native binding), supports Node ≥18, and is otherwise functionally equivalent for this project. To upgrade to Vite 8, the user must run Node ≥20.19 (currently `.nvmrc` resolves to `lts/iron`; ensure `nvm install lts/iron && nvm use` picks up a recent 20.x). Revisit during Story 5.3 polish if Node is upgraded.
  2. **TypeScript 6.0.2 ecosystem (per Vite scaffold) rather than TS 5.x.** Architecture didn't pin a specific TS version; this matches what `create-vite@latest` generated as of 2026-04-28. ESLint pinned to v9 (downgraded from v10 in Vite scaffold) for plugin-ecosystem compatibility — primarily `eslint-plugin-jsx-a11y` which doesn't yet support ESLint 10.
- Backend stub is intentionally minimal: no health endpoint, no DB, no routes. Story 1.2 adds those.
- Frontend is the unmodified Vite default React-TS template (with `target="_blank"` links auto-fixed). Story 1.3 replaces `App.tsx` with the empty-state component.
- `packages/shared/src/index.ts` is `export {};` — types/schemas land in Story 1.2 / 1.3.
- `e2e/tests/.gitkeep` only — Playwright setup is Story 5.2.

### File List

**Created at repo root:**

- `package.json` — workspaces array + aggregated scripts + root devDeps.
- `package-lock.json` — generated by `npm install`.
- `tsconfig.base.json` — strict TS config + `paths` for `@todo/shared`.
- `eslint.config.js` — flat config (TS + React + jsx-a11y + `no-console`).
- `.prettierrc` — formatting conventions.
- `.gitignore` — node_modules, dist, *.db, env, log, OS, Playwright, editor.
- `.nvmrc` — `lts/iron`.
- `README.md` — run command + scripts table + project layout.

**`apps/web` (Vite-scaffolded + patched):**

- `apps/web/package.json` — renamed to `@todo/web`; pinned to Vite 6 + plugin-react 4 (deviation noted above).
- `apps/web/vite.config.ts` — added dev proxy `/api → http://localhost:3000` with rewrite.
- `apps/web/tsconfig.app.json` — extends `../../tsconfig.base.json`; FE-specific overrides (lib DOM, jsx react-jsx, vite/client types, allowImportingTsExtensions).
- `apps/web/tsconfig.json`, `apps/web/tsconfig.node.json` — Vite scaffold defaults retained.
- `apps/web/src/App.tsx` — Vite default with `rel="noreferrer"` auto-fix applied (will be replaced in Story 1.3).
- `apps/web/src/{main.tsx, index.css, App.css}` — Vite scaffold defaults (replaced/refined by later stories).
- `apps/web/index.html`, `apps/web/.gitignore`, `apps/web/README.md`, `apps/web/public/{favicon.svg, icons.svg}` — Vite scaffold defaults.
- **Deleted:** `apps/web/eslint.config.js` — workspace-local ESLint config removed; root config applies via `files: ['apps/web/**/*.{ts,tsx}']` glob.

**`apps/api` (hand-rolled):**

- `apps/api/package.json` — `@todo/api`, scripts (dev/build/start/typecheck), deps (`fastify`), devDeps (`tsx`, `typescript`, `@types/node`).
- `apps/api/tsconfig.json` — extends base; `outDir: ./dist`, `rootDir: ./src`, `noEmit: false`.
- `apps/api/src/server.ts` — minimal Fastify boot binding `127.0.0.1:3000` with logging. **NO health endpoint, NO DB, NO routes** — those are Story 1.2.

**`packages/shared`:**

- `packages/shared/package.json` — `@todo/shared`, exports `./src/index.ts`.
- `packages/shared/tsconfig.json` — extends base; `noEmit: true`.
- `packages/shared/src/index.ts` — placeholder `export {};`.

**`e2e/`:**

- `e2e/package.json` — `@todo/e2e`, placeholder `test` script (no Playwright yet).
- `e2e/tsconfig.json` — extends base; `noEmit: true`.
- `e2e/tests/.gitkeep` — empty placeholder so the directory persists in git.

**Total files created:** 22 (excluding `node_modules/`, `package-lock.json`, and Vite-generated assets in `apps/web/public/`).
