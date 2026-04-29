# Security Review — 2026-04-29

**Reviewer:** Amelia (Senior Software Engineer)
**Scope:** Full repo — apps/api (Fastify + better-sqlite3), apps/web (React 19 + TanStack Query), packages/shared, docker, nginx, configs.
**Method:** Manual code review focused on OWASP top-10 categories: injection (SQL/cmd), XSS, broken access control, security misconfiguration, vulnerable dependencies, SSRF, insecure deserialization.

## Summary

Single-user local todo app with no auth, no PII, SQLite-backed JSON API, React SPA. Overall posture is **solid**: SQL injection blocked by parameterized statements, XSS blocked by React's default escaping, no `dangerouslySetInnerHTML`, no `eval`/`Function`/`exec` sinks, `npm audit` 0 vulns. Main gaps are **missing hardening** (security headers, rate limit, input length cap), not active vulnerabilities.

| Severity | Count |
|---|---|
| High | 0 |
| Medium | 3 |
| Low | 4 |
| Info | 6 |

---

## Findings

### M1 — Missing HTTP security headers (Medium)

**Where:** [apps/web/nginx.conf](apps/web/nginx.conf), [apps/api/src/app.ts](apps/api/src/app.ts)

Neither nginx nor Fastify sets `Content-Security-Policy`, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, or `Strict-Transport-Security`. Clickjacking, MIME-sniff, and defense-in-depth XSS protection all absent.

**Remediation:**
- Add `@fastify/helmet` to [apps/api/src/app.ts](apps/api/src/app.ts) for API responses, or
- Add `add_header` directives in [apps/web/nginx.conf:5](apps/web/nginx.conf#L5):
  ```nginx
  add_header X-Frame-Options "DENY" always;
  add_header X-Content-Type-Options "nosniff" always;
  add_header Referrer-Policy "no-referrer" always;
  add_header Content-Security-Policy "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'" always;
  ```
- Tailwind injects inline styles → `style-src 'self' 'unsafe-inline'` required. Verify via browser console after deploy.

### M2 — No request rate limiting (Medium)

**Where:** [apps/api/src/app.ts](apps/api/src/app.ts), [apps/web/nginx.conf](apps/web/nginx.conf)

API has no rate limiting. `better-sqlite3` is **synchronous** — every write blocks the event loop. A single client can flood `POST /api/todos` and stall the server. nginx `limit_req` also unset.

**Remediation:** Add `@fastify/rate-limit` to [apps/api/src/app.ts:28](apps/api/src/app.ts#L28):
```ts
await app.register(import('@fastify/rate-limit'), {
  max: 100,
  timeWindow: '1 minute',
});
```
Or add nginx `limit_req_zone` + `limit_req` per IP.

### M3 — `TodoTextSchema` has no maximum length (Medium)

**Where:** [packages/shared/src/schemas.ts:3-9](packages/shared/src/schemas.ts#L3-L9)

```ts
export const TodoTextSchema = z
  .string()
  .min(1, 'Text cannot be empty')
  ...
```

No `.max(N)`. Combined with Fastify's default 1 MiB body limit, a single todo can be ~1 MB of text. The synchronous SQLite write blocks the event loop for the duration; `list()` returns the full payload and ships it to every client. The DB schema column is `TEXT` with no length check either.

**Remediation:**
1. Cap text length:
   ```ts
   export const TodoTextSchema = z
     .string()
     .min(1, 'Text cannot be empty')
     .max(1000, 'Text too long')
     .transform((v) => v.trim())
     .refine((v) => v.length > 0, { message: 'Text cannot be only whitespace' });
   ```
2. Add a CHECK in [apps/api/src/db/schema.ts:9](apps/api/src/db/schema.ts#L9) so existing rows can't violate post-deploy:
   ```sql
   CHECK (length(text) <= 1000)
   ```
3. Optional: tighten Fastify body limit explicitly: `Fastify({ bodyLimit: 16 * 1024 })` in [apps/api/src/app.ts:29](apps/api/src/app.ts#L29).

---

### L1 — No connection / keep-alive timeouts on Fastify (Low)

**Where:** [apps/api/src/app.ts:29](apps/api/src/app.ts#L29)

Fastify defaults: `connectionTimeout: 0` (unbounded), `keepAliveTimeout: 72000` (72 s). A slow-loris client can hold connections indefinitely, magnifying the M2 DoS exposure.

**Remediation:**
```ts
const app = Fastify({
  logger: options.logger ?? false,
  connectionTimeout: 30_000,
  keepAliveTimeout: 5_000,
});
```

### L2 — `trustProxy` not set despite X-Forwarded-* from nginx (Low)

**Where:** [apps/web/nginx.conf:21-23](apps/web/nginx.conf#L21-L23) sets `X-Real-IP` / `X-Forwarded-For`, but [apps/api/src/app.ts:29](apps/api/src/app.ts#L29) does not pass `trustProxy: true` to Fastify. `request.ip` therefore reports the nginx container IP, not the real client. No security impact today (no IP-based logic) but will silently break any future rate limit / audit log keyed on client IP.

**Remediation:** `Fastify({ ..., trustProxy: true })` once a proxy hop is part of the deployment topology.

### L3 — Web build does not emit `Content-Security-Policy` `<meta>` (Low)

**Where:** [apps/web/index.html:3-9](apps/web/index.html#L3-L9)

Belt-and-braces complement to M1: an inline CSP meta in `index.html` protects users when the SPA is served over a path that bypasses the configured nginx (e.g. file:// preview, alternate proxy). Same policy as M1.

### L4 — No explicit max length in DB schema (Low)

**Where:** [apps/api/src/db/schema.ts](apps/api/src/db/schema.ts)

Column `text TEXT NOT NULL` has no length cap. Defense-in-depth pairing with M3.

---

### Info / Already-clean

- **I1 — SQL injection: clean.** All queries in [apps/api/src/db/todo-repository.ts](apps/api/src/db/todo-repository.ts) use prepared statements with `?` placeholders. No string concatenation. `db.exec()` only runs the static `SCHEMA_DDL` constant in [apps/api/src/db/schema.ts:20](apps/api/src/db/schema.ts#L20).
- **I2 — XSS: clean.** No `dangerouslySetInnerHTML`, no `innerHTML`, no `document.write`, no `eval`/`new Function`. React 19 auto-escapes `{todo.text}` in [apps/web/src/components/TodoItem.tsx:244](apps/web/src/components/TodoItem.tsx#L244). `aria-label` is sanitized of control/bidi/invisible chars in [apps/web/src/lib/normalize-aria-label.ts:17](apps/web/src/lib/normalize-aria-label.ts#L17).
- **I3 — Command injection: not applicable.** No `child_process`, `exec`, `spawn` in app code.
- **I4 — Path traversal on static SPA: clean.** `fastifyStatic` registered with `wildcard: false` and an explicit notFound handler that calls `reply.sendFile('index.html')` (literal, not user input) — [apps/api/src/app.ts:53-67](apps/api/src/app.ts#L53-L67).
- **I5 — Prototype pollution: blocked by default.** Fastify v5 defaults: `onProtoPoisoning: 'error'`, `onConstructorPoisoning: 'error'`. Verified by absence of overrides.
- **I6 — `npm audit`: 0 vulnerabilities** across 856 deps (160 prod / 596 dev / 104 optional / 15 peer) as of 2026-04-29.
- **I7 — Error handler does not leak internals.** [apps/api/src/error-handler.ts:45-49](apps/api/src/error-handler.ts#L45-L49) returns `{ title: 'Internal Server Error' }` for 5xx and logs the stack server-side only. ZodError surfaces field paths/messages but not source — acceptable.
- **I8 — `:id` param validated at the edge.** [apps/api/src/routes/todos.ts:21](apps/api/src/routes/todos.ts#L21) parses every `:id` against `UuidV7Schema` ([packages/shared/src/schemas.ts:35](packages/shared/src/schemas.ts#L35)) before any DB lookup — defense-in-depth even though prepared statements would also block injection.
- **I9 — No auth / no CSRF / no CORS by design.** Single-origin, single-user local app. State-changing endpoints accept `application/json` only; browser SOP + lack of `@fastify/cors` blocks cross-origin write attempts. **Acceptable today; reassess the moment any of {auth, cookies, multi-user, third-party origin} is added.**
- **I10 — Docker images run as non-root.** [apps/api/Dockerfile:29](apps/api/Dockerfile#L29) `USER node`; web image uses `nginxinc/nginx-unprivileged` ([apps/web/Dockerfile:2](apps/web/Dockerfile#L2)).
- **I11 — `.gitignore` / `.dockerignore` exclude `.env`, `*.db`, `_bmad-output/`** — secrets and local DB won't ship in images or commits.

---

## Recommended remediation order

1. **M3** — add `.max(1000)` to `TodoTextSchema` + DB CHECK. ~5 lines, no behavior change for normal users.
2. **M1** — add security headers (helmet or nginx `add_header`).
3. **M2** — add `@fastify/rate-limit`.
4. **L1, L2** — Fastify timeouts + `trustProxy`.
5. **L3, L4** — defense-in-depth duplicates of M1/M3.

No High-severity items, no immediate live exploit. Ship M3 + M1 before the app is exposed beyond `127.0.0.1`.
