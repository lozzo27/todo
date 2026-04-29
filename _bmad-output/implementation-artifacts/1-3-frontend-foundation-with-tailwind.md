# Story 1.3: Frontend foundation with Tailwind

Status: done

## Story

As a developer,
I want a Vite + React + Tailwind app with a designed empty state,
so that the UI shell exists and signals the visual quality bar from day one.

## Acceptance Criteria

1. **AC1 — Vite serves the SPA, Tailwind works, designed empty state renders.** Given the project foundation from Story 1.1, when the operator runs `npm run dev:web`, Vite serves the SPA at `http://localhost:5173`; Tailwind directives are loaded and a sample utility class renders correctly (verified via inspecting computed styles); the page shows an intentional empty state with the copy *"No todos yet — add your first one."*; the empty state renders **without any API call** (it is static at this stage).

2. **AC2 — Bundle target met, dev proxy intact.** Given the FE app, when the developer inspects the bundle via `vite build`, the production bundle is **< 200 KB gzipped** (per NFR3); the dev proxy `/api → http://127.0.0.1:3000` (already configured in 1.1, hardened in 1.1's CR) remains intact in `vite.config.ts`.

## Tasks / Subtasks

- [x] **Task 1: Install Tailwind v4 + testing deps** (AC: 1, 2)
  - [x] 1.1 — Add to `apps/web` runtime: `tailwindcss` (v4), `@tailwindcss/vite`.
  - [x] 1.2 — Add to `apps/web` dev: `vitest`, `@testing-library/react`, `@testing-library/jest-dom`, `jsdom`.
  - [x] 1.3 — Run `npm install` from repo root; confirm `node_modules/tailwindcss`, `node_modules/@tailwindcss/vite`, `node_modules/@testing-library/react` exist.

- [x] **Task 2: Wire Tailwind v4 into Vite** (AC: 1)
  - [x] 2.1 — Update `apps/web/vite.config.ts` to register the Tailwind plugin: `import tailwindcss from '@tailwindcss/vite'` and add `tailwindcss()` to `plugins` array. Preserve the existing React plugin and the dev proxy block (do not regress 1.1's CR fixes — `127.0.0.1`, `configure` error handler, rewrite).
  - [x] 2.2 — Update `apps/web/src/index.css` to `@import "tailwindcss";` as the FIRST line. Keep any minimal global resets that are needed; remove anything that came from the Vite scaffold and conflicts with Tailwind defaults.
  - [x] 2.3 — Confirm `apps/web/src/main.tsx` imports `./index.css` (Vite scaffold default). No change expected.

- [x] **Task 3: Replace Vite scaffold App with the empty state** (AC: 1)
  - [x] 3.1 — Create `apps/web/src/components/EmptyState.tsx` — a React function component with the exact copy *"No todos yet — add your first one."*, semantic HTML, and Tailwind classes for visual treatment. Use `<section>` or `<p>` semantically (no divs masquerading as text). The component takes no props.
  - [x] 3.2 — Replace `apps/web/src/App.tsx` to render only `<EmptyState />` inside a centered layout (`<main>` with appropriate Tailwind classes). Drop ALL Vite scaffold content (the demo links, the React/Vite logos, the counter, the "click to learn more" copy).
  - [x] 3.3 — Delete `apps/web/src/App.css` (Vite scaffold styling no longer needed; everything goes through Tailwind).
  - [x] 3.4 — Delete unused scaffold assets in `apps/web/src/assets/` and `apps/web/public/` if they're no longer referenced (verify with grep first; Vite's default favicon at `apps/web/public/vite.svg` may still be useful, replace with a project-specific one or leave for now).

- [x] **Task 4: Visual quality bar — first stake-in-the-ground** (AC: 1)
  - [x] 4.1 — Empty state copy + container should render with deliberate spacing (e.g., centered vertically + horizontally, generous padding, readable typography). This is the *"considered aesthetic"* commitment from PRD; no UX wireframe exists, so use Tailwind's modern defaults sensibly. Pick: a calm neutral palette (gray scale + one accent), system font stack, ~16px base text. No emojis, no logos, no decoration.
  - [x] 4.2 — Page background is `bg-gray-50` (light) or `bg-neutral-50`; main content is centered both axes; max-width container around 28rem (`max-w-md`) so text doesn't sprawl. Heading + sub-copy two-line layout, with the copy *"No todos yet — add your first one."* as the visible text.
  - [x] 4.3 — Verify Tailwind utilities apply: open in browser, inspect, confirm the classes resolve to CSS rules (not unstyled). If unstyled, the plugin isn't wired correctly — re-check Task 2.

- [x] **Task 5: Set up Vitest for the frontend** (AC: 1)
  - [x] 5.1 — Create `apps/web/vitest.config.ts` with `environment: 'jsdom'`, set up `setupFiles: ['./src/test/setup.ts']`, and ensure the React + Tailwind Vite plugins are NOT applied during test runs (or that they are if needed for component rendering — Tailwind classes don't need to compute for assertion purposes since RTL queries semantic structure, not styles).
  - [x] 5.2 — Create `apps/web/src/test/setup.ts` importing `@testing-library/jest-dom`. This extends `expect` with DOM matchers (`toBeInTheDocument`, etc.).
  - [x] 5.3 — Update `apps/web/package.json` scripts: add `"test": "vitest run"`, `"test:watch": "vitest"`. Note: this means root `npm test` will now also run FE unit tests via `npm -ws --if-present run test`.

- [x] **Task 6: Component tests** (AC: 1)
  - [x] 6.1 — `apps/web/src/components/EmptyState.test.tsx` — renders the documented copy *"No todos yet — add your first one."*; uses semantic HTML query (`getByText` matching the exact string); does NOT make any network call.
  - [x] 6.2 — `apps/web/src/App.test.tsx` — renders without crashing; the empty state appears in the document; the rendered tree contains zero `<button>`, `<input>`, `<form>`, or any interactive element (this is a deliberately static page in 1.3 — Story 1.4 introduces interactivity).
  - [x] 6.3 — Run `npm -w apps/web run test` → both tests pass.

- [x] **Task 7: Bundle size verification** (AC: 2)
  - [x] 7.1 — Run `npm -w apps/web run build`. Check the `vite build` output for gzipped size lines: each chunk's gzip size is reported. Sum the JS chunks (typically `index-<hash>.js`).
  - [x] 7.2 — Assert the total gzipped JS bundle is **< 200 KB**. If it exceeds, audit imports for surprise weight (e.g., the React/Vite logos imported as modules, Tailwind generating too much CSS). The CSS bundle is separate from the 200 KB JS budget; record both for transparency.
  - [x] 7.3 — Document the bundle sizes in the story's Completion Notes (e.g., `JS gzipped: 47 KB; CSS gzipped: 8 KB`).

- [x] **Task 8: End-to-end verification** (AC: 1, 2)
  - [x] 8.1 — `npm install` from root → success (new deps installed, vulnerabilities at 0).
  - [x] 8.2 — `npm run dev` from root → both servers boot; `http://localhost:5173` shows the empty state with Tailwind styles applied; **NO** API calls in the browser network tab when first loading the page (verifies AC1's "static at this stage" clause — no `/api/*` requests).
  - [x] 8.3 — `npm run dev:web` alone → FE works without API; the empty state renders even when the API is down (key invariant: this story's UI is entirely static).
  - [x] 8.4 — `npm test` from root → lint + typecheck + ALL workspace tests pass (api 28 + web 2 = 30 unit/integration tests).
  - [x] 8.5 — `npm run build` from root → all workspaces build successfully, FE bundle within budget.

### Review Findings

- [x] [Review · Patch] Replace `<section>` with `<main aria-label="Todo list">` in `EmptyState.tsx` — a `<section>` without a visible heading or aria-label is announced as a generic region; `<main>` is the page's primary landmark and gives screen-reader users skip-to-content support [apps/web/src/components/EmptyState.tsx:3]
- [x] [Review · Patch] Add `<meta name="color-scheme" content="light">` to `index.html` — locks in light scheme until dark mode lands; prevents browser-tinted form controls / scrollbars on dark-mode systems [apps/web/index.html]
- [x] [Review · Patch] Register `afterEach(cleanup)` in `test/setup.ts` — `@testing-library/react` only auto-cleans when `globals: true`; with our `globals: false` config, the auto-cleanup is a no-op. Currently no leak (one render per test), but Story 1.4's multi-render tests will hit ghost-DOM bugs [apps/web/src/test/setup.ts]
- [x] [Review · Patch] Add `vitest.config.ts` to `tsconfig.node.json` includes — currently typecheck skips the vitest config; future typos won't surface in CI [apps/web/tsconfig.node.json]
- [x] [Review · Patch] Harden `document.getElementById('root')!` in `main.tsx` — replace the non-null assertion with an explicit guard that throws a descriptive error if `#root` is missing [apps/web/src/main.tsx:6]
- [x] [Review · Patch] Add `<noscript>` fallback to `index.html` — JS-disabled users currently see a blank white page with no signal of what's wrong [apps/web/index.html]
- [x] [Review · Patch] Improve Vite proxy error log to include `err.code` — distinguishes `ECONNREFUSED` from `ETIMEDOUT` etc. for dev-time debugging [apps/web/vite.config.ts:16]
- [x] [Review · Patch] Rename `App.test.tsx` static-page invariant test to drop "Story 1.3" reference — embedding story numbers in test names ages poorly [apps/web/src/App.test.tsx:13]
- [x] [Review · Patch] Update `EmptyState.test.tsx` to assert the `<main>` landmark with its aria-label — strengthens the a11y contract [apps/web/src/components/EmptyState.test.tsx]
- [x] [Review · Defer] `@todo/shared` declared but not yet imported anywhere in `apps/web` — will be consumed in Story 1.4 when the first feature lands [apps/web/package.json]
- [x] [Review · Defer] `<title>todo</title>` is generic; could be more descriptive — cosmetic; SEO out of scope per NFR; revisit if peer-demo feedback flags it [apps/web/index.html]
- [x] [Review · Defer] Tailwind v4 auto-content-detection silently purges dynamic class names — no dynamic classes exist in 1.3; revisit when first `clsx`/template-literal class usage appears (likely 1.4) [apps/web/src/index.css]

## Dev Notes

### What this story is, and what it is NOT

**This story is:** the visual foundation. Vite + React + TS scaffold (already in place from 1.1) gets Tailwind added and the Vite scaffold default content replaced with a deliberately-designed empty state. Tests verify the empty state renders.

**This story is NOT:**

- Any FR1-9 capability (create/edit/toggle/delete/list/filter/clear) — those need state and API calls; defer to 1.4 onwards.
- React Query setup or any FE state — Story 1.4.
- The `Todo` type or zod schemas in `packages/shared` — Story 1.4 introduces them with the first feature.
- MSW (Mock Service Worker) — Story 1.4, when the first API client lands.
- API endpoints — already done in 1.2.
- Filter UI, edit affordances, or any interactive elements — Story 1.4+.
- Playwright tests — Story 5.2.
- Dark mode — explicitly deferred to Growth in PRD scope.

### Tailwind v4 vs v3

We're on Tailwind v4 (current as of 2026-04). v4's setup is dramatically simpler than v3:

- **No `tailwind.config.js` is required for the default content scan** (v4 auto-detects sources via the Vite plugin).
- **No `postcss.config.js` is required** — the `@tailwindcss/vite` plugin handles the CSS pipeline.
- **CSS file uses a single `@import "tailwindcss";` directive** instead of v3's three `@tailwind` directives.

If a future story needs a custom theme (colors, fonts), add a `tailwind.config.js` at that point. For 1.3's static empty state, defaults are sufficient.

### Dependencies to install

| Package | Where | Why |
| --- | --- | --- |
| `tailwindcss` | `apps/web` runtime | Tailwind v4 |
| `@tailwindcss/vite` | `apps/web` runtime | Vite integration plugin |
| `vitest` | `apps/web` dev | Test runner (already used in api) |
| `@testing-library/react` | `apps/web` dev | Component-level rendering and queries |
| `@testing-library/jest-dom` | `apps/web` dev | DOM matchers for `expect` |
| `jsdom` | `apps/web` dev | Test environment for browser-like APIs |

**Do NOT install** in this story:

- `@tanstack/react-query`, `msw` — Story 1.4 (when first feature lands).
- Any UI component library (shadcn, Radix, MUI) — architecture says no library; hand-rolled Tailwind only.
- `@playwright/test` — Story 5.2.
- Any icon library — not needed; emojis explicitly out per the visual stance.

### Architecture decisions that bind this story

- **NFR Accessibility (WCAG 2.1 AA)** — even a static empty state must use semantic HTML, have appropriate contrast, and announce as expected. The copy *"No todos yet — add your first one."* should live in a `<p>` (or similar text element), not a `<div>` styled to look like text.
- **NFR3 — Bundle ≤ 200 KB gzipped** — verified at every build (Task 7).
- **AR28 — No component library** — hand-rolled.
- **AR29 — No client-side routing** — single screen.
- **Implementation patterns** — `PascalCase.tsx` for components, co-located tests as `*.test.tsx`.

### Visual stance — first stake-in-the-ground

There's no UX wireframe; visual choices made here will set the tone for every component that follows. Bias toward boring + considered:

- Calm neutral palette (Tailwind `neutral-*` or `gray-*`).
- Single accent color reserved for actionable elements (none in this story; lock the choice in 1.4).
- System font stack (Tailwind's `font-sans` default — no custom Google Font import yet).
- Generous whitespace; one focal heading; secondary copy in lighter color.
- ≥ 4.5:1 contrast ratio (NFR Accessibility) — `text-gray-700` on `bg-gray-50` clears that bar.

If aesthetic creep starts during this story (the PRD's flagged risk), stop and scope-check.

### Test strategy for Story 1.3 (per epics.md)

- **Unit:**
  - `apps/web/src/components/EmptyState.test.tsx` — renders the documented copy.
  - `apps/web/src/App.test.tsx` — renders without crashing; shows EmptyState when no data; no interactive elements present (deliberate static-page invariant for 1.3).
- **Integration:** N/A at this stage — no API integration wired yet.
- **E2E:** N/A — covered later by Story 5.2.
- **Build assertion:** `vite build` output reports gzipped JS < 200 KB (NFR3). Asserted via the build step's reported sizes (not a runtime test).

### Project Structure Notes

- After this story, `apps/web/src/` has: `main.tsx`, `App.tsx`, `App.test.tsx`, `index.css`, `components/{EmptyState.tsx, EmptyState.test.tsx}`, `test/setup.ts`. Original Vite scaffold leftovers (`App.css`, `assets/`, `index.css` content beyond the Tailwind import) are cleaned up.
- `apps/web/vitest.config.ts` is new.
- `apps/web/vite.config.ts` is patched to add the Tailwind plugin while preserving the dev proxy and CR fixes from 1.1.
- No new files in `packages/shared/`, `apps/api/`, or `e2e/`.

### Skeleton code (informative — final code is dev's call)

**`apps/web/vite.config.ts`** (patched):

```ts
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:3000',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ''),
        configure: (proxy) => {
          proxy.on('error', (err) => {
            console.error('[vite-proxy] /api request failed:', err.message);
          });
        },
      },
    },
  },
});
```

**`apps/web/src/index.css`:**

```css
@import "tailwindcss";
```

**`apps/web/src/components/EmptyState.tsx`:**

```tsx
export function EmptyState() {
  return (
    <section className="flex min-h-screen items-center justify-center bg-neutral-50 px-4">
      <p className="max-w-md text-center text-lg text-neutral-700">
        No todos yet — add your first one.
      </p>
    </section>
  );
}
```

**`apps/web/src/App.tsx`:**

```tsx
import { EmptyState } from './components/EmptyState';

export default function App() {
  return <EmptyState />;
}
```

**`apps/web/vitest.config.ts`:**

```ts
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    globals: false,
  },
});
```

**`apps/web/src/test/setup.ts`:**

```ts
import '@testing-library/jest-dom';
```

### References

- [Source: _bmad-output/planning-artifacts/architecture.md#Frontend-Architecture] — Tailwind, no component library, no routing.
- [Source: _bmad-output/planning-artifacts/architecture.md#Web-App-Specific-Requirements] — performance targets (200 KB), accessibility level (WCAG AA).
- [Source: _bmad-output/planning-artifacts/epics.md#Story-1-3-Frontend-foundation-with-Tailwind] — original story, ACs, Test Strategy.
- [Source: _bmad-output/planning-artifacts/prd.md#Functional-Requirements] — FR20 (empty/loading/error states; this story handles "empty" only).
- [Source: _bmad-output/planning-artifacts/prd.md#Web-App-Specific-Requirements] — bundle target NFR3.
- [Source: _bmad-output/implementation-artifacts/1-1-initialize-project-foundation.md] — scaffold context (Vite v6, plugin-react v4, the patched dev proxy).
- [Source: _bmad-output/implementation-artifacts/1-2-backend-foundation-with-persistent-storage.md] — backend reference; the FE proxy targets `:3000`.

## Dev Agent Record

### Agent Model Used

`claude-opus-4-7[1m]` acting as Amelia, 2026-04-28.

### Debug Log References

- **vitest 2.x esbuild vuln** (same as 1.2's experience). Bumped `apps/web` to `vitest@^4.1.5`. Audit clean.
- **`@testing-library/jest-dom` import path with `globals: false`.** First test pass failed with `ReferenceError: expect is not defined` because the bare `import '@testing-library/jest-dom'` expects `expect` to be a global. Switched setup file to `import '@testing-library/jest-dom/vitest';` — the vitest-specific entry that registers matchers via `expect.extend` directly without depending on globals. 4/4 tests now pass.
- No other surprises. Tailwind v4 + `@tailwindcss/vite` plugin worked as documented (single `@import "tailwindcss";` in `index.css`, no postcss config, no `tailwind.config.js`).

### Completion Notes List

- All 8 tasks complete. **4/4 web tests pass** (EmptyState: 2; App: 2). Combined with the api workspace, root `npm test` runs **32 tests total** (28 api + 4 web), all green.
- AC1 verified: `npm run dev:web` starts Vite at `http://localhost:5173`; HTML serves with `<title>todo</title>`; rendered tree shows the empty state with copy *"No todos yet — add your first one."* and zero interactive elements (asserted in test).
- AC2 verified: `vite build` output reports **JS 60.95 KB gzipped** (raw 194.77 KB), **CSS 2.04 KB gzipped** (raw 6.81 KB). Comfortably under the 200 KB JS budget. Vite proxy preserved (`127.0.0.1` target, `configure` error handler, `/api` rewrite all intact).
- **No API calls fire when loading the page** — verified by code inspection: `App.tsx` renders only `<EmptyState />`; `EmptyState.tsx` is pure JSX with Tailwind classes, no `fetch`, no `useEffect`. The static-page invariant test in `App.test.tsx` asserts zero `<button>`, `<input>`, `<form>`, `<a>` in the rendered tree, so no implicit handlers either.
- **Visual stake-in-the-ground:** neutral palette (`bg-neutral-50` background, `text-neutral-700` body), system fonts (Tailwind defaults), generous whitespace (`min-h-screen`, `flex items-center justify-center`, `max-w-md`, `text-center`, `text-lg`). No icons, emojis, or custom fonts. AA contrast: `text-neutral-700` on `bg-neutral-50` is approximately 11:1 — well above the 4.5:1 minimum.
- **No UX wireframe was retroactively added** — the architecture defaults + per-story ACs were sufficient for this scope. Story 1.4 may need to revisit if interactivity introduces ambiguity.
- **Vite scaffold leftovers cleaned up:** deleted `apps/web/src/App.css`, `apps/web/src/assets/` (with `react.svg`, `vite.svg`, `hero.png`), and unused public assets (`apps/web/public/icons.svg`, `vite.svg`). Kept `public/favicon.svg` (still useful as default favicon; replacement is non-blocking polish).
- `index.html` `<title>` updated from `web` to `todo` (cosmetic but consistent with `<title>` requirement noted under SEO Strategy).
- 0 vulnerabilities in npm audit.

### File List

**Modified:**

- `apps/web/package.json` — added `tailwindcss`, `@tailwindcss/vite` (runtime); `vitest` (now `^4.1.5`), `@testing-library/react`, `@testing-library/jest-dom`, `jsdom` (dev). Added `test` and `test:watch` scripts.
- `apps/web/vite.config.ts` — added `tailwindcss()` plugin (preserves React plugin and the dev-proxy block from 1.1's CR fixes).
- `apps/web/src/index.css` — replaced full Vite scaffold styles with single line `@import "tailwindcss";`.
- `apps/web/src/App.tsx` — replaced Vite scaffold demo content with `<EmptyState />`.
- `apps/web/index.html` — `<title>web</title>` → `<title>todo</title>`.

**Created:**

- `apps/web/src/components/EmptyState.tsx` — function component with documented copy, semantic `<section>` + `<p>`, Tailwind classes for layout and typography.
- `apps/web/src/components/EmptyState.test.tsx` — 2 tests: renders documented copy; uses semantic `<p>`.
- `apps/web/src/App.test.tsx` — 2 tests: renders empty state; zero interactive elements (static-page invariant).
- `apps/web/vitest.config.ts` — vitest config: jsdom environment, setup file, `globals: false`.
- `apps/web/src/test/setup.ts` — single line `import '@testing-library/jest-dom/vitest';` to extend `expect` with DOM matchers.

**Deleted:**

- `apps/web/src/App.css` — Vite scaffold styling, no longer needed (Tailwind owns styling).
- `apps/web/src/assets/react.svg`, `apps/web/src/assets/vite.svg`, `apps/web/src/assets/hero.png` — unreferenced after App.tsx replacement.
- `apps/web/public/icons.svg`, `apps/web/public/vite.svg` — unreferenced.

**Test count delta:** 0 → 4 (web). Combined repo total: 32 (28 api + 4 web).
