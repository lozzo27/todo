---
stepsCompleted:
  - step-01-init
  - step-02-discovery
  - step-02b-vision
  - step-02c-executive-summary
  - step-03-success
  - step-04-journeys
  - step-05-domain (skipped — low complexity, no regulated domain)
  - step-06-innovation (skipped — intentionally non-differentiated, no innovation signals)
  - step-07-project-type
  - step-08-scoping
  - step-09-functional
  - step-10-nonfunctional
  - step-11-polish
  - step-12-complete
releaseMode: phased
inputDocuments:
  - docs/prd
documentCounts:
  briefs: 0
  research: 0
  brainstorming: 0
  projectDocs: 1
classification:
  projectType: web_app
  domain: general
  complexity: low
  projectContext: greenfield
workflowType: 'prd'
---

# Product Requirements Document - todo

**Author:** Dani
**Date:** 2026-04-27

## Executive Summary

The Todo App is a single-user, locally-deployed full-stack web application for personal task management. It provides a focused subset of CRUD operations — create, edit, complete, delete, filter, and bulk-clear — over a single `Todo` entity with text, completion status, and creation timestamp. The product runs on the user's machine, persists data to local storage with crash-resilient durability, and requires no authentication or multi-tenant infrastructure.

The user is the developer-builder. The problem being solved is not a market gap — it is the absence of a personal-use task tool that doubles as the demonstrable artifact of a complete BMad-driven engineering workflow, executed end-to-end with reference quality.

### What Makes This Special

This product is intentionally non-differentiated at the feature level. It does not aim to compete with established task managers. Its value lies entirely in execution quality:

- **Build process as deliverable.** The PRD, architecture, story breakdown, and tested implementation are themselves the showcase. The app is the vehicle for exercising BMad's planning-through-implementation flow end-to-end.
- **Demo-grade polish.** Visual design, motion, and interaction details are treated as non-negotiable. Peers form judgment on aesthetic and feel before reading code.
- **Bulletproof persistence.** Data survives process crashes, abrupt restarts, and invalid input. No silent loss, no orphan records.
- **Reference-quality code.** Idiomatic React + Node, comprehensive automated test coverage (unit + API integration + at least one E2E happy path), enforceable via single-command `npm test`. Single-command project run/setup.

**Core insight:** in a commodity feature space, *how it is built* is the only meaningful axis of differentiation. Every requirement below biases toward execution discipline over feature surface area.

## Project Classification

| Field | Value |
| --- | --- |
| **Project Type** | `web_app` (React SPA + Node API) |
| **Domain** | `general` (no regulated vertical) |
| **Complexity** | `low` (single-user, no auth, no integrations, simple CRUD) |
| **Project Context** | `greenfield` (no existing codebase) |

The `web_app` classification activates: browser support matrix, responsive design, performance targets, accessibility level. `seo_strategy` is N/A given solo-local deployment and will be flagged as such. Skipped sections: `native_features`, `cli_commands`.

## Success Criteria

### User Success

The single user (Dani) achieves task management without friction:

- **Cold start to interactive:** opening the app from a fresh load reaches an interactive state in under 2 seconds.
- **Add a todo:** input → visible-in-list in under 100 ms (optimistic UI; server confirmation is asynchronous).
- **Toggle complete / edit / delete / filter switch:** all under 100 ms perceived response.
- **Empty, loading, error states:** every state has a non-default visual — no blank screens, no raw stack traces, no console-only errors.
- **Cross-device:** works correctly on viewports from 320 px (small phone) to 1920 px+ (desktop).
- **Zero data loss** across 100+ test sessions including unclean shutdowns (process kill, OS reboot during write).
- **Aha moment:** opening the app the next morning and seeing yesterday's list intact, exactly as left.

### Project Success

This project has no commercial dimension; what would conventionally be "Business Success" is replaced with project-execution success criteria. The project succeeds when:

- **BMad workflow exercised end-to-end:** every required phase artifact produced and validated — PRD, architecture, epics & stories, sprint plan, implemented stories, code review, retrospective.
- **Demo readiness in under 2 minutes:** a peer can clone the repo and have the app running locally with `docker compose up` (or equivalent single command) in under 2 minutes, no manual config edits.
- **Quality bar met before "done":** all stories pass code review with no outstanding critical issues; full test suite green; lint and type-checks clean.
- **Reusable as reference:** another developer can read the PRD, architecture, and one story's code and understand the "shape" of a BMad-driven build.

### Technical Success

The system passes its quality bar when these gates clear. Binding numerical targets are defined in [Non-Functional Requirements](#non-functional-requirements); this list summarizes the gates:

- **Performance:** API and UI interactions meet sub-100 ms p95 perceived latency on the local environment.
- **Resilience:** committed writes survive abrupt termination; ≥ 10 successive crash-recover cycles show 100 % retention.
- **Tested:** ≥ 80 % line coverage on FE + BE; every API endpoint has integration coverage; ≥ 1 E2E happy-path test.
- **Build cleanliness:** `npm test` passes lint + type-check + unit + integration + E2E on a clean clone.
- **Browser support:** current stable Chrome, Firefox, Safari, Edge (desktop + mobile per [Browser Support Matrix](#browser-support-matrix)).
- **Accessibility:** WCAG 2.1 AA across primary actions, contrast, keyboard, and announced state changes.

### Measurable Outcomes

This table covers success-criteria-distinct outcomes. Performance metrics (FCP, LCP, TTI, CLS, bundle size, API p95) are defined once in [Performance Targets](#performance-targets) and not duplicated here.

| Outcome | Target | Measured By |
| --- | --- | --- |
| Test coverage (FE + BE lines, measured separately) | ≥ 80 % | Coverage report from `npm test` |
| API endpoints with integration tests | 100 % | Test inventory cross-reference |
| E2E happy-path tests | ≥ 1 | Playwright/Cypress run output |
| Single-command run | Works first try | Fresh clone + documented command |
| Zero data loss in crash test | 100 % retention | `kill -9` test, ≥ 10 trials |

## Product Scope

### MVP — Minimum Viable Product

Everything required for the app to be **useful, demo-able, and reference-quality**:

- Create / edit / complete / delete a single todo (text + completion + creation timestamp).
- Filter view: all / active / completed.
- Bulk action: clear all completed.
- Visual treatment: completed items show strikethrough + muted color, kept inline (not hidden).
- Persistent storage that survives restart and crash (specific tech TBD at architecture step — likely SQLite or atomic-write JSON).
- Empty / loading / error states for the list view.
- Responsive layout: 320 px – 1920 px.
- Full test pyramid (unit + API integration + ≥ 1 E2E).
- Single-command run/setup (`docker compose up` or equivalent).
- Lint + format + type-check enforced via `npm test`.
- Keyboard support for primary actions; AA contrast.

### Growth Features (Post-MVP, not committed)

- Drag-to-reorder (intentionally deferred).
- Due dates / reminders.
- Tags or simple categorization.
- Search / filter-by-text.
- Keyboard shortcuts (beyond basic accessibility).
- Undo on delete.
- Dark mode toggle (unless MVP UI design wants it from day one).

### Vision (Future)

- Multi-user with authentication (architecture must not preclude this).
- Real-time sync / multi-device.
- Mobile PWA install.
- Recurring tasks.
- Collaboration / sharing.

## Project Scoping & Phased Development

> **Cross-reference:** Phase contents (feature lists per phase) are defined in [Product Scope](#product-scope) above. This section adds strategic framing, resource model, and risk mitigation only.

### MVP Strategy & Philosophy

**Approach: Experience MVP, not Feature MVP.**

The MVP is intentionally feature-thin — the full feature set is *create, edit, complete, delete, filter, clear-completed*. What is **not** thin is the quality envelope around those features:

- Full test pyramid before "done."
- Demo-grade visual design before "done."
- Crash-resilient persistence before "done."
- Single-command setup before "done."

This inverts a typical lean-startup MVP, which ships features fast and polishes later. Here, polish *is* the deliverable; features are the vehicle. Cutting MVP further would not accelerate delivery — it would defeat the project's purpose.

### Resource Requirements

- **Team size:** 1 developer (Dani), with BMad agent collaboration through the workflow.
- **Skill level:** intermediate (per BMad config). React, Node, REST, SQL or basic file I/O assumed.
- **External dependencies:** none. No paid APIs, no cloud services, no third-party auth — everything runs locally.
- **Time horizon:** intentionally unbounded. Not deadline-driven. Quality bar is the gate, not calendar.

### Risk Mitigation Strategy

| Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- |
| **Persistence layer fails crash test** — chosen storage doesn't survive `kill -9` mid-write | Medium | High — undermines core promise | Default to SQLite with WAL mode (proven primitive). Evaluate during architecture step. Require explicit crash-test acceptance as story DoD |
| **Aesthetic creep** — endless polish iteration on UI | Medium | Medium — delays "done" indefinitely | UX step produces wireframe + style guide. When implementation matches documented design, polish stops. New design ideas go to a separate backlog, not the current sprint |
| **Scope creep** — new "small" features sneak into MVP | Medium | High — violates "experience over features" stance | Hard rule: any feature not currently listed under Product Scope → MVP goes to Product Scope → Growth. PRD is source of truth; sprint planning enforces |
| **Test theater** — 80 % coverage achieved while real behaviors are untested | Low | Medium — undermines "well-tested" claim | Coverage % is a floor, not a ceiling. Integration tests must hit every endpoint. ≥ 1 E2E test must cover the documented happy path. Code review checks behavioral coverage, not just % |
| **Architectural over-engineering** — preparing for multi-user / scale that will never happen | Medium | Low — wastes effort | Architect deliberately chooses boring, simple primitives. "Solo-local" is the optimization target. Multi-user readiness means schema-allows-it, not infrastructure-supports-it |

### Risks NOT covered

- **Market risk:** N/A — no market.
- **Team / resource risk:** N/A — single-developer project.
- **Funding risk:** N/A — no funding.
- **Compliance risk:** N/A — `general` domain, no regulated data.

## User Journeys

> Coverage note: This is a solo-local single-user app. The standard "admin / support / API consumer" journeys are intentionally omitted — those roles do not exist. Three journeys cover the actual surface: primary happy path, primary edge case, and operator/setup.

### Journey 1 — Primary User, Daily Use (Happy Path)

**Persona — Dani:** Software engineer, working on multiple side projects. Wants a quick scratchpad for "what am I doing today" that survives sleep/restart and feels nice to use.

**Opening Scene:** It's 9 a.m. Dani brings up the local dev stack and opens the bookmarked tab pointing to `localhost:3000`. The Todo app loads in under a second.

**Rising Action:**

- Yesterday's list appears intact — three uncompleted tasks from the previous day, exactly where Dani left them.
- Dani adds three new tasks for the day, one after another — types, presses Enter, sees each appear immediately.
- Mid-morning, Dani completes two tasks by clicking the checkbox; they fade to muted strikethrough but stay visible.
- One task has a typo. Dani clicks the text, edits it inline, clicks away — the change saves silently.
- Around lunch, Dani filters to **Active** to see only what's left.
- One task is no longer relevant — Dani deletes it. It disappears.

**Climax:** End of day. Dani filters to **Completed**, reviews what got done, hits **Clear Completed**. The list is clean — only the unfinished ones remain, ready for tomorrow.

**Resolution:** Dani closes the laptop. Next morning, the list reappears exactly as left. No data lost. No friction.

**Requirements revealed:**

- Persistent storage that survives full restart.
- Inline create with immediate visual feedback (optimistic UI).
- Toggle-complete with visual distinction (strikethrough + muted, item kept inline).
- Inline edit of todo text with click-away-to-save semantics.
- Filter view: all / active / completed.
- Bulk action: clear all completed.
- Single-click delete.
- Default-to-"all" view on cold start.

### Journey 2 — Primary User, Edge Case (Failure Mid-Action)

**Persona:** same Dani.

**Opening Scene:** Dani is firing off six tasks in a row before a meeting — types, Enter, types, Enter, fast.

**Rising Action:** Mid-flurry, the backend process hiccups (e.g., `nodemon` restarting after an unrelated save). One write never reaches the server. The optimistic UI has shown the task as added — but the server doesn't have it.

**Climax:** Dani notices the task is in a distinct visual state — a "pending" / "syncing" indicator (dim, badge, subtle icon — TBD UX). The UI does **not** silently swallow the error. Either: (a) it auto-retries and resolves, indicator clears; or (b) it surfaces a clear error with a one-click retry. **Crucially**, the typed text is preserved — Dani never has to retype.

**Resolution:** The task commits, the indicator clears, Dani moves on. No data lost, no silent corruption.

**Requirements revealed:**

- Optimistic UI with reconciliation against server state.
- Visible "pending / synced / error" states distinct from each other.
- Surfaced errors with retry affordance (no silent failures).
- Client-side retry mechanism for transient failures.
- Designed empty / loading / error states (not browser defaults).

### Journey 3 — Operator (Setup & Demonstration)

**Persona:** Dani-as-operator on a fresh laptop, or a peer Dani is showing the project to.

**Opening Scene:** Repo is cloned. `cd todo`. README open in another tab.

**Rising Action:**

- README has one prominent run command at the top — no scattered setup steps.
- Single command (`docker compose up` or `npm install && npm run dev` — chosen at architecture step). No manual `.env` editing, no DB migration script, no port juggling.
- The app starts. Browser opens to `localhost:3000`. The empty state appears, clean and intentional: *"No todos yet — add your first one."*

**Climax:** Dani adds a task. It persists to local storage. Dani `Ctrl-C`'s the server, restarts it, refreshes the browser — the task is still there.

**Resolution:** Dani (or peer) knows: this is a working app, not a demo-only fixture. Setup took under two minutes. The peer reviewing the repo is impressed before reading any code.

**Requirements revealed:**

- Single-command run/setup with zero manual configuration.
- Deterministic local persistence (SQLite file or atomic-write JSON in a known location).
- Sensible defaults (port, storage path) requiring no env editing.
- Clear README with run command prominently placed.
- Designed empty state copy + visual.
- Survival across `Ctrl-C` and process restart (smoke test doubles as crash test).

### Journey Requirements Summary

| Capability | Source Journey(s) |
| --- | --- |
| Inline create with optimistic UI | 1, 2 |
| Toggle-complete with visual distinction (strikethrough + muted, kept inline) | 1 |
| Inline edit of todo text | 1 |
| Single-click delete | 1 |
| Filter: all / active / completed | 1 |
| Bulk clear completed | 1 |
| Default-to-"all" filter on cold load | 1 |
| Persistent storage across full restart | 1, 3 |
| Pending / synced / error visual states | 2 |
| Client-side retry on transient failure | 2 |
| Surfaced errors (no silent swallowing) | 2 |
| Designed empty / loading / error states | 1, 2, 3 |
| Single-command setup and run | 3 |
| Crash recovery (no partial-write corruption) | 1, 3 |
| Prominent README with run command | 3 |

## Web App Specific Requirements

### Project-Type Overview

A single-page React application served by a Node.js backend over a small REST API. Single user, single browser session at a time. No service worker, no offline mode, no PWA install (deferred to Vision). Runs locally on the developer's machine; not deployed to the public internet.

### Browser Support Matrix

| Browser | Desktop | Mobile | Notes |
| --- | --- | --- | --- |
| Chrome | Latest 2 stable | Latest 2 stable | Primary target |
| Firefox | Latest 2 stable | — | Primary target |
| Safari | Latest 2 stable | iOS 16+ | Primary target |
| Edge | Latest 2 stable | — | Inherits from Chromium; no extra effort |

No Internet Explorer. No obsolete-browser polyfills. Build target: ES2020 or newer.

### Responsive Design

- **Viewport range:** 320 px – 1920 px+ (small phone to large desktop).
- **Breakpoints:** mobile (< 640 px), tablet (640–1024 px), desktop (> 1024 px). Exact values finalized at UX step.
- **Touch targets:** minimum 44 × 44 px on mobile (Apple HIG / WCAG 2.5.5).
- **Layout posture:** content-first single-column on mobile; layout choice for wider viewports decided at UX step but expected to stay simple.
- **Input parity:** keyboard-first on desktop, tap-first on mobile, same component tree handles both.

### Performance Targets

| Metric | Target | Measurement |
| --- | --- | --- |
| First Contentful Paint (FCP) | < 1 s | Lighthouse, local |
| Largest Contentful Paint (LCP) | < 1.5 s | Lighthouse, local |
| Time to Interactive (TTI) | < 2 s | Lighthouse, local |
| Cumulative Layout Shift (CLS) | < 0.1 | Lighthouse, local |
| Frontend JS bundle | < 200 KB gzipped | Build output / `vite build` report |
| API p95 latency | < 100 ms | Logged in dev runs over 100+ requests |

Targets measured locally. Production / hosted deployment is not in scope.

### SEO Strategy

**Not applicable.** The app is solo-local and never indexed by search engines. The app needs only:

- A readable `<title>` for browser-tab clarity.
- A favicon.

No meta descriptions, no structured data, no sitemap, no Open Graph tags. Anything more would be wasted effort.

### Accessibility Level

WCAG 2.1 Level AA, scoped to what matters for this app:

- **Keyboard:** all primary actions (add, complete, edit, delete, filter, clear) reachable and operable via keyboard alone.
- **Focus:** visible focus indicator on every interactive element; logical tab order; no focus traps.
- **Semantics:** native `<button>`, `<input>`, `<form>`, `<ul>`/`<li>` elements. ARIA only where native semantics are insufficient (e.g., live regions for state-change announcements).
- **Color contrast:** AA ratios — body text 4.5:1, UI components 3:1. The muted-color strikethrough on completed items must still meet 4.5:1 contrast (not faded into the background).
- **Screen reader:** todo list announced as a list; state changes (added / completed / deleted) announced via `aria-live="polite"`.
- **No color-only signaling:** completion state uses *strikethrough + muted color together*, not muted color alone.

### Implementation Considerations

The following are architectural choices, deferred to the architect. The PRD constrains them but does not pick them:

- **State management:** local component state, Zustand, or React Query — selected at architecture step based on data-flow needs.
- **CSS approach:** Tailwind, CSS Modules, vanilla, or library — selected at architecture step. Whichever supports the "considered aesthetic" goal best.
- **Build tool:** Vite is the default expectation (modern defaults, fast HMR). Architect may override with rationale.
- **API style:** REST + JSON. No GraphQL, no tRPC for v1.
- **Skipped areas (per project-type config):** `native_features`, `cli_commands` — neither applies to a web app.

## Functional Requirements

> **Capability contract.** Every feature in the final product traces to one of these requirements. Anything not listed here will not exist unless explicitly added. UX, architecture, and story breakdown all derive from this list.

### Todo Management

- **FR1:** User can create a new todo by providing text and confirming the action.
- **FR2:** User can edit the text of an existing todo.
- **FR3:** User can toggle a todo between active and completed states.
- **FR4:** User can delete an individual todo.
- **FR5:** Each todo carries a textual description, a completion status, and a creation timestamp.
- **FR6:** System rejects creation or edit of a todo whose text is empty or whitespace-only.

### List Views & Filtering

- **FR7:** User can view all todos in a single list whose ordering is consistent across sessions.
- **FR8:** User can filter the visible list to show only active todos, only completed todos, or all todos.
- **FR9:** User can clear all completed todos in a single action.
- **FR10:** System defaults to the "all todos" view on cold load.
- **FR11:** Completed todos are visually distinguishable from active todos while remaining inline in the list.

### Persistence & Reliability

- **FR12:** System persists every confirmed create, edit, toggle, and delete to durable local storage.
- **FR13:** System restores the exact prior state of every todo on application restart.
- **FR14:** System maintains data integrity through abrupt termination (process kill, host restart) without partial-write corruption or orphan records.
- **FR15:** System rejects writes that would violate data-integrity rules (FR6 or future invariants) and reports the rejection to the user.

### Feedback & Error Handling

- **FR16:** User receives immediate visual feedback for create, edit, toggle, and delete actions, with eventual confirmation that the change has been persisted.
- **FR17:** System visually distinguishes between *synced*, *pending*, and *error* states for individual todos.
- **FR18:** System surfaces backend or network errors to the user with an actionable message; no error is silently swallowed.
- **FR19:** User can retry a failed action without re-entering any data.
- **FR20:** System renders distinct visual states for an empty list, a loading list, and a list-load failure.

### Operability

- **FR21:** Operator can run the application locally with a single documented command, requiring no manual configuration.
- **FR22:** Operator can locate the persistent data file at a documented, predictable location on the host filesystem.
- **FR23:** README documents the run command prominently and accurately reflects the actual setup procedure.
- **FR24:** User can perform every primary action (create, edit, toggle, delete, filter, clear-completed) via keyboard alone.

## Non-Functional Requirements

> Selective: only categories with material impact on this product are included. Scalability is omitted (single-user, single-device, no growth dimension). Detailed numeric targets that already appear in earlier sections are cross-referenced rather than restated.

### Performance

- Targets: see [Performance Targets](#performance-targets) and [Measurable Outcomes](#measurable-outcomes).
- Headline bars (binding):
  - p95 add-todo perceived latency < 100 ms.
  - p95 API endpoint latency < 100 ms (local).
  - Time to Interactive < 2 s on cold load.
- Optimistic UI: any user action must produce visible feedback within the next paint frame, regardless of server round-trip time.

### Reliability & Durability

- **Zero data loss** for all confirmed writes, across:
  - Process termination (`SIGTERM`, `SIGKILL`).
  - Host abrupt restart / power loss simulation.
  - At least 10 successive crash-and-recover cycles must show 100 % retention.
- No partial-write corruption under any failure mode.
- No orphan records — persistence-layer changes are atomic.
- Application starts cleanly from any persisted state (no migration-required-to-boot scenarios for v1).

### Accessibility

- WCAG 2.1 Level AA, scoped per [Accessibility Level](#accessibility-level).
- Full keyboard operability is binding: every primary action (FR24) reachable without a pointer device.
- Color contrast and screen-reader announcements as specified in the Accessibility Level section.

### Maintainability & Code Quality

- **Test pyramid:** unit + API integration + ≥ 1 E2E happy path; ≥ 80 % line coverage on frontend and backend, measured separately.
- **Single-command verification:** `npm test` runs lint + type-check + unit + integration + E2E and exits 0 on a clean clone.
- **Static analysis:** TypeScript `strict` mode (or equivalent), ESLint at `recommended` minimum, Prettier formatting enforced.
- **No commented-out code on the main branch.** TODO markers permitted only when paired with a tracked issue or story reference.
- **Code-review gate:** every story passes the BMad code-review skill before being marked done.
- **Dependencies:** prefer the standard library and small, well-maintained packages. Adding any dependency > 100 KB minified, or with < 1k weekly npm downloads, requires a one-line justification in the PR description.

### Security (Baseline Only)

> Solo-local context: no auth, no sensitive data, no compliance regime. The bar is "no embarrassing vulnerabilities," not "production-grade hardening."

- **Input validation:** all user-provided text is validated server-side (length cap, type, non-empty per FR6) before persistence.
- **Output encoding:** todo text is rendered via React's default escaping; no `dangerouslySetInnerHTML`. Backend responses are JSON-encoded, never raw-string-interpolated into HTML.
- **No SQL injection:** if SQL is used, all queries use parameterized / prepared statements. Never concatenate user input into SQL.
- **No secrets in repo:** `.gitignore` covers any local config, environment files, and persisted data files.
- **Bind to localhost only:** server listens on `127.0.0.1` by default, not `0.0.0.0`. No accidental LAN exposure.

### Portability

- Application runs on macOS and Linux out of the box.
- Windows support: best-effort. If the architect selects a Windows-incompatible primitive, the trade-off is documented at the architecture step.
- No platform-specific binaries committed to the repo. Native dependencies, if any, must build cleanly via the package manager on supported OSes.

### Observability

- Backend logs every API request to stdout: timestamp, method, path, status, duration.
- Backend logs uncaught exceptions with full stack trace.
- Frontend logs uncaught errors to the browser console.
- No metrics export (Prometheus, OpenTelemetry, etc.). No third-party error reporting (Sentry, Rollbar). Solo-local does not warrant it.

### Categories Explicitly NOT Covered

- **Scalability:** single user, single device. No load tests, no horizontal scaling, no caching layers.
- **Availability / SLA:** N/A — desktop tool, not a service.
- **Disaster recovery / backup:** out of scope. The user is expected to back up the data file via OS-level mechanisms if they choose.
- **Authentication / authorization:** explicitly deferred to Vision (Phase 3+) if multi-user is ever added.
- **Internationalization / localization:** out of scope. UI is English-only.
- **Compliance (GDPR, HIPAA, PCI-DSS, SOC 2, etc.):** N/A — `general` domain, no regulated data.
- **Rate limiting:** N/A — single user, no abuse vector.
