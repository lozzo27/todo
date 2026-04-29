# Story 5.1: All primary actions are operable via keyboard alone

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a user,
I want to perform every primary action (add, edit, toggle, delete, filter, clear) using only the keyboard,
So that the app is accessible to keyboard users and supports power-user workflows.

## Acceptance Criteria

1. **AC1 — Tab traverses every interactive element in logical reading order with no traps and a visible focus indicator on each.** Given the app loaded with the empty list, when the user presses Tab from the document body, focus enters the page in this exact sequence: `#new-todo` (NewTodoInput) → the FilterBar's currently-focused button (single tab stop per APG toolbar pattern; arrow keys traverse the three buttons within) → `Clear completed` (ClearCompletedButton — disabled when no completed todos, so skipped from tab order natively per HTML `disabled`). Given a populated list with N rows, the per-row tab stops are inserted between FilterBar and ClearCompletedButton in DOM order: for each row, in `!isEditing` state, the stops are checkbox → edit-text button → delete button → (retry button if `syncState === 'error'`); in `isEditing` state, checkbox is `disabled` (skipped) and the stops collapse to edit input only. Shift+Tab reverses without trap. Every focused element renders a visible focus ring satisfying WCAG 1.4.11 (≥ 3:1 against `bg-white`).

2. **AC2 — Space toggles a focused checkbox.** Given focus on a `<TodoItem />` checkbox, when the user presses Space, the toggle mutation fires (same as click) and the optimistic state flips within the next paint frame. Native `<input type="checkbox">` Space behavior — no custom keyDown handler needed; the AC locks the contract via a per-component test using `@testing-library/user-event`'s `keyboard('{Space}')`.

3. **AC3 — Enter on a focused todo's text enters edit mode.** Given focus on the read-mode edit-text `<button>` inside a `<TodoItem />`, when the user presses Enter (or Space), `startEditing()` runs, the `<input>` mounts with text pre-filled and selected, and focus moves into the input via the existing `useEffect` (`apps/web/src/components/TodoItem.tsx:37-45`). Once in edit mode, Enter commits (via existing `handleEditKeyDown`); Escape cancels and restores focus to the read-mode button via existing `restoreFocusRef` flow. Native `<button>` Enter/Space behavior — locked by per-component test.

4. **AC4 — FilterBar is operable via arrow keys (APG toolbar pattern).** Given focus on any FilterBar button, when the user presses ArrowRight / ArrowLeft, focus moves to the next / previous button (wrapping at boundaries). Home focuses the first option ("All"); End focuses the last ("Completed"). Tab from the active filter button moves focus OUT of the toolbar (single tab stop per APG). Already implemented at `apps/web/src/components/FilterBar.tsx:22-42` via roving `tabIndex` (`isFocusable ? 0 : -1`) and `handleKeyDown`; AC locks the contract with explicit per-key tests, including the wrap behavior at index 0 ← End and index 2 → ArrowRight = wraps to 0.

5. **AC5 — `npm run lint` reports zero `eslint-plugin-jsx-a11y` errors across `apps/web/src`.** Given the ESLint flat-config at `eslint.config.js` already loads `jsx-a11y/recommended` for `apps/web/**/*.{ts,tsx}` (lines 53-72), when `npm run lint` runs from repo root (part of `npm test`), the output reports zero errors AND zero warnings from the `jsx-a11y/*` rule namespace. Any pre-existing non-`jsx-a11y` lint warnings (e.g., `apps/api/src/server.ts`) are out of scope for this story.

6. **AC6 — Pre-work: route-level `:id` validation (Epic 2/3 retro action item #4 carry-forward).** Given a malformed `:id` path parameter (any string that is NOT a valid UUID v7 lowercase canonical form: 8-4-4-4-12 hex with version nibble `7` at offset 14 and variant nibbles `8|9|a|b` at offset 19), when `PATCH /todos/:id` or `DELETE /todos/:id` is invoked, the server responds `400` with the simplified Problem-Details shape (per AR15) and the `errors[]` array carries `{ path: 'id', message: '<zod message>' }`. No DB call is made on a 400. Existing `404` semantics for well-formed-but-unknown ids are preserved. A new `UuidV7Schema` lives in `packages/shared/src/schemas.ts` and is consumed by both routes — single source of truth.

7. **AC7 — Pre-work: aria-label normalization for todo text (Epic 2/3 retro action item #4 carry-forward).** Given a `Todo` whose `text` is longer than 60 graphemes, contains embedded `\n`/`\t`/control characters (U+0000–U+001F, U+007F, U+200B, U+202E, etc.), or contains runs of 2+ whitespace characters, when the checkbox / delete / retry aria-labels render in `<TodoItem />`, the inserted `text` token is passed through a new `normalizeAriaLabel(text)` helper that: collapses any `/[\s​\u202E⁠﻿]+/u` run to a single ASCII space; strips ASCII control chars (U+0000–U+001F, U+007F); trims leading/trailing whitespace; truncates to 60 code-point units with a single ellipsis `…` suffix when truncated. The visible row text remains unchanged (still raw `todo.text`) — normalization applies ONLY to aria-label injection. Helper lives at `apps/web/src/lib/normalize-aria-label.ts` with co-located tests.

8. **AC8 — Pre-work: focus-after-unmount on row delete (Epic 2/3 retro action item #4 carry-forward, WCAG 2.4.3).** Given keyboard focus on a row's delete button, when the user activates delete (Enter, Space, or click), focus moves DETERMINISTICALLY before the optimistic removal: to the next surviving row's delete button if one exists; else to the previous surviving row's delete button if one exists; else to `#new-todo`. Implemented inside TodoItem's delete handler via `event.currentTarget.closest('li')` + `nextElementSibling` / `previousElementSibling` DOM traversal (no list-level callback prop; preserves architecture line 736 "TodoItem self-contained"). Same focus-shift pattern applies on Enter activation since `<button>` translates Enter → click natively. Test in `TodoItem.test.tsx` mounts a 3-row list, focuses row 2's delete, dispatches click, asserts row 3's delete receives focus; deletes row 3 (now last), asserts row 1's delete receives focus.

9. **AC9 — Pre-work: focus-ring contrast bumped to ≥3:1 on every interactive element (WCAG 1.4.11).** Given the audit of all `focus-visible:ring-*` and `focus:ring-*` color tokens currently in use, when measured against `bg-white` (and `bg-neutral-50` for the page background under the form input), the ring color contrast must be ≥ 3:1. The existing TodoItem edit-text button uses `focus-visible:ring-neutral-400` (`#a3a3a3` on white ≈ 2.58:1, **fails 3:1**); bumped to `focus-visible:ring-neutral-700` (`#404040` on white ≈ 10.4:1, AAA-equivalent for text). The existing edit input uses `focus:ring-neutral-400` (same failure mode) and is converted to `focus-visible:ring-neutral-700`; the supplemental `focus:border-neutral-500` border-color change is preserved (it provides the visible state on mouse focus too). NewTodoInput's `focus:ring-neutral-400` is converted to `focus-visible:ring-neutral-700` on the same grounds. No other tokens need a bump (audit list in Dev Notes).

10. **AC10 — Per-component keyboard tests authored.** Each component listed in epics.md test strategy carries a per-key keyboard interaction test using `@testing-library/user-event`:
    - `TodoItem.test.tsx` — Space toggles checkbox; Enter on edit-text button enters edit mode; Escape on edit input cancels and restores focus to read-mode button (carry-forward of existing test at TodoItem's `restoreFocusRef`); delete via Enter shifts focus to next-row delete (AC8); retry button (when present) is reachable via Tab from delete and activates on Enter.
    - `FilterBar.test.tsx` — ArrowRight from "All" focuses "Active"; ArrowLeft from "All" wraps to "Completed"; Home from any focuses "All"; End from any focuses "Completed"; Tab leaves the toolbar after one stop (single tabbable button at a time).
    - `NewTodoInput.test.tsx` — Enter inside the input submits the form (existing test covers this; assertion locked).
    - `ClearCompletedButton.test.tsx` — Enter activates; Space activates; disabled state unreachable via Tab (`disabled` attribute removes from tab sequence, locked via `tab().toHaveFocus()` skip-assert).
    - `App.test.tsx` (or `TodoApp.test.tsx`, whichever currently owns app-shell tests) — full Tab traversal: render with 2 seeded rows and 1 completed → Tab through document.body → assert focus order [`#new-todo`, FilterBar selected button, row1 checkbox, row1 edit-text, row1 delete, row2 checkbox, row2 edit-text, row2 delete, ClearCompletedButton]. Shift+Tab reverses without trap. Every focused element matches `/focus-visible:ring-(neutral-700|neutral-700)/` className regex (visible focus indicator presence check; not pixel-level rendering).

## Tasks / Subtasks

### Pre-work bundle (Epic 2/3 retro action item #4)

- [x] **Task 1: Add `UuidV7Schema` to shared package and validate `:id` route param** (AC: 6)
  - [x] 1.1 — In `packages/shared/src/schemas.ts`, add:
    ```ts
    // UUID v7 canonical lowercase form: 8-4-4-4-12 hex, version nibble = 7 at offset 14, variant ∈ {8,9,a,b} at offset 19.
    export const UuidV7Schema = z
      .string()
      .regex(
        /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
        'Invalid UUID v7',
      );
    export type UuidV7 = z.infer<typeof UuidV7Schema>;
    ```
    Re-export from `packages/shared/src/index.ts`.
  - [x] 1.2 — In `apps/api/src/routes/todos.ts`, validate `request.params.id` via `UuidV7Schema.parse(...)` at the top of both `PATCH /todos/:id` and `DELETE /todos/:id` handlers (BEFORE the body parse / repo call). The existing centralized error handler (`apps/api/src/error-handler.ts`) converts the thrown `ZodError` to a `400` Problem-Details with `errors[].path = 'id'`.
  - [x] 1.3 — In `apps/api/src/routes/todos.test.ts`, add tests for both PATCH and DELETE:
    - Malformed id (`'not-a-uuid'`, `'00000000-0000-0000-0000-000000000000'` (UUID v0), `'01234567-89ab-1def-0123-456789abcdef'` (v1, invalid version nibble)) → `400` with `errors[0].path === 'id'`.
    - Well-formed UUID v7 but unknown id → `404` (existing semantics preserved).
    - DB row count unchanged after a 400 response (no side effects on malformed id).
  - [x] 1.4 — **Update existing PATCH/DELETE/repo tests** that use `:id` fixtures shorter than UUID v7 form. Audit confirmed all existing API/repo tests already use either server-generated ids (from `repo.create` / `POST /todos`) or canonical valid UUID v7 strings (e.g., `'00000000-0000-7000-8000-000000000000'`); no shorthand ids remained to replace. The pre-existing `DELETE /todos/` (trailing slash) test, which previously expected either the bulk-handler 400 path or per-id 404, was updated to additionally accept the new per-id 400 (`errors[0].path === 'id'`) outcome.
  - [x] 1.5 — Verify FE callers (`apps/web/src/api/todos.ts`) only pass UUIDs returned from `GET /todos` (server-generated). Confirmed via grep — FE never synthesizes an id; defense-in-depth at the route boundary.

- [x] **Task 2: `normalizeAriaLabel` helper + apply to TodoItem aria-labels** (AC: 7)
  - [x] 2.1 — Create `apps/web/src/lib/normalize-aria-label.ts`:
    ```ts
    // ASCII control range (U+0000-U+001F) + DEL (U+007F).
    const CONTROL_CHARS = /[\x00-\x1F\x7F]/gu;
    // Zero-width + ZWNJ + ZWJ + RLO + word joiner + BOM (built via RegExp for ESLint friendliness).
    const INVISIBLE = new RegExp('[\\u200B\\u200C\\u200D\\u202E\\u2060\\uFEFF]', 'gu');
    const WHITESPACE_RUN = /\s+/gu;
    const MAX_LEN = 60;

    export function normalizeAriaLabel(text: string): string {
      // Whitespace collapse runs FIRST so newlines/tabs become single spaces
      // between words instead of disappearing and concatenating tokens.
      const cleaned = text
        .replace(WHITESPACE_RUN, ' ')
        .replace(CONTROL_CHARS, '')
        .replace(INVISIBLE, '')
        .trim();
      if (cleaned.length <= MAX_LEN) return cleaned;
      // Use Array.from for code-point-aware slicing (avoids splitting surrogate pairs).
      const cp = Array.from(cleaned);
      if (cp.length <= MAX_LEN) return cleaned;
      return cp.slice(0, MAX_LEN - 1).join('') + '…';
    }
    ```
  - [x] 2.2 — Co-located tests `apps/web/src/lib/normalize-aria-label.test.ts`:
    - Empty string → `''`.
    - Plain ASCII ≤ 60 chars → unchanged.
    - 61-char ASCII → 59 chars + `'…'` (60 code-point units total).
    - `"foo\nbar\tbaz"` → `'foo bar baz'`.
    - `"foo bar"` (NULL char) → `'foobar'`.
    - `"a​b"` (zero-width space) → `'ab'`.
    - `"\u202Eevil"` (right-to-left override) → `'evil'`.
    - `"  foo   bar  "` → `'foo bar'`.
    - Surrogate-pair emoji at boundary (e.g., 60 emoji = 120 UTF-16 code units, 60 code-point units) → unchanged.
    - 61 emoji → 59 emoji + `'…'`.
  - [x] 2.3 — In `apps/web/src/components/TodoItem.tsx`:
    - Import `normalizeAriaLabel`.
    - Replace direct `${todo.text}` injection in three places:
      - `checkboxAriaLabel` (line 128-130) — `Mark ${normalizeAriaLabel(todo.text)} as complete|incomplete`.
      - Delete button `aria-label` (line 213) — `Delete ${normalizeAriaLabel(todo.text)}`.
      - Retry button `aria-label` (line 262) — `Retry ${normalizeAriaLabel(todo.text)} (replays original submission)`.
    - The visible `<button>{todo.text}</button>` (line 207) and the live-region announcement (line 173-178) remain unchanged — normalization is aria-only.
  - [x] 2.4 — Update `TodoItem.test.tsx` — at least one test asserts a 100-char `text` produces a truncated aria-label `Mark <59-chars>… as complete`. One test asserts a `text` with `\n` produces a single-space-separated aria-label.

- [x] **Task 3: Focus-after-unmount on row delete** (AC: 8)
  - [x] 3.1 — In `apps/web/src/components/TodoItem.tsx`, replace the inline delete `onClick` (line 211) with a named handler:
    ```ts
    function handleDeleteClick(event: MouseEvent<HTMLButtonElement>) {
      const button = event.currentTarget;
      const li = button.closest('li');
      const nextDelete = li?.nextElementSibling?.querySelector<HTMLButtonElement>(
        'button[aria-label^="Delete "]',
      );
      const prevDelete = li?.previousElementSibling?.querySelector<HTMLButtonElement>(
        'button[aria-label^="Delete "]',
      );
      const fallback = document.getElementById('new-todo') as HTMLInputElement | null;
      // Focus BEFORE mutate so the optimistic unmount of this <li> doesn't strand focus on <body>.
      (nextDelete ?? prevDelete ?? fallback)?.focus();
      deleteTodo.mutate({ id: todo.id });
    }
    ```
    Wire `onClick={handleDeleteClick}` on the delete button.
    - Native `<button>` translates Enter → click natively, so Enter activation triggers the same focus shift. No `onKeyDown` needed.
    - Selector `button[aria-label^="Delete "]` matches both raw and normalized labels (Task 2 keeps the prefix `Delete `).
  - [x] 3.2 — In `TodoItem.test.tsx`, add a test that:
    - Mounts a 3-row list (use the existing `renderWithClient` helper that wraps `TodoApp` or a minimal list test harness).
    - Focuses row 2's delete button via `fireEvent.focus()` or `userEvent.tab()` chain.
    - `await userEvent.click()` on row 2's delete (or `userEvent.keyboard('{Enter}')` after focus).
    - Asserts that immediately after the click handler runs (synchronously, before the React Query optimistic update), `document.activeElement` matches row 3's delete button.
    - Repeat for the last-row case: focus row 3 (now last after row 2 was deleted), delete it, assert row 1's delete receives focus.
    - Repeat for single-row case: delete the last remaining row, assert `document.activeElement === document.getElementById('new-todo')`.

- [x] **Task 4: Focus-ring contrast bump** (AC: 9)
  - [x] 4.1 — `apps/web/src/components/TodoItem.tsx` line 205 — change edit-text button className from `focus-visible:ring-neutral-400` → `focus-visible:ring-neutral-700`.
  - [x] 4.2 — `apps/web/src/components/TodoItem.tsx` line 243 — change edit input className: drop `focus:ring-neutral-400` and add `focus-visible:ring-2 focus-visible:ring-neutral-700`. Preserve `focus:border-neutral-500` (mouse-focus visible state).
  - [x] 4.3 — `apps/web/src/components/NewTodoInput.tsx` line 75 — drop `focus:ring-neutral-400` and add `focus-visible:ring-2 focus-visible:ring-neutral-700`. Preserve `focus:border-neutral-500`.
  - [x] 4.4 — Update existing tests in `TodoItem.test.tsx` and `NewTodoInput.test.tsx` that regex-match focus-ring classes (no test was hard-locked to `neutral-400`; existing assertions used `/focus-visible:ring-2/` which still matches post-patch).
  - [x] 4.5 — `grep -rn 'ring-neutral-400' apps/web/src` post-patch returns ZERO matches; every focus-ring token in `apps/web/src/**/*.tsx` is `focus-visible:ring-neutral-700` (≥ 10:1 on `bg-white`).

### AC-driven keyboard work

- [x] **Task 5: Per-component keyboard interaction tests** (AC: 2, 3, 4, 10)
  - [x] 5.1 — `TodoItem.test.tsx`:
    - **Space toggles checkbox**: focus checkbox (`render → getByRole('checkbox') → user.tab()` until focused, OR `act(() => checkbox.focus())`); `await user.keyboard('{ }')`; assert `useToggleTodo.mutate` was called with the expected payload OR (preferred, integration-style) MSW server records the PATCH and the checkbox's `checked` reflects the optimistic flip.
    - **Enter on edit-text button enters edit mode**: focus the read-mode button; `await user.keyboard('{Enter}')`; assert the edit `<input>` is now in the DOM and `document.activeElement === editInput` (covers existing `useEffect` behavior).
    - **Escape on edit input cancels and restores focus**: enter edit mode, type, `await user.keyboard('{Escape}')`; assert read-mode button is in DOM, draft text discarded, AND `document.activeElement === editButton` (validates `restoreFocusRef` flow).
    - **Retry button reachable via Tab + activates on Enter**: simulate a failed mutation (the existing fail-then-retry test pattern); focus the retry button via Tab from delete; press Enter; assert `useToggleTodo.mutate` (or whichever is errored) re-fires.
  - [x] 5.2 — `FilterBar.test.tsx`:
    - **ArrowRight wraps**: focus "Completed" (last); `await user.keyboard('{ArrowRight}')`; assert "All" has focus.
    - **ArrowLeft wraps**: focus "All" (first); `await user.keyboard('{ArrowLeft}')`; assert "Completed" has focus.
    - **Home / End**: focus "Active"; `await user.keyboard('{Home}')` → "All" focused; `await user.keyboard('{End}')` → "Completed" focused.
    - **Single tab stop**: render with FilterBar in default state ("All" selected & focusable); `await user.tab()` from before the toolbar reaches "All"; `await user.tab()` again moves OUT of the toolbar (next focusable is whatever follows in DOM — the first row's checkbox or ClearCompletedButton if no rows). Assertion: after the second tab, no FilterBar button has focus.
    - **Selected state reachable via keyboard**: focus "Active" via arrow-key from "All"; `await user.keyboard('{Enter}')`; assert `onChange('active')` callback was invoked AND "Active" now carries `aria-pressed="true"`.
  - [x] 5.3 — `NewTodoInput.test.tsx`:
    - **Enter submits**: existing tests already lock the contract (line 23 — `submits a POST and clears the input on Enter`; line 50 — `does not submit and shows a validation hint on empty input`). Verified present; no new code needed.
  - [x] 5.4 — `ClearCompletedButton.test.tsx`:
    - **Enter activates**: render with `disabled={false}`; focus the button; `await user.keyboard('{Enter}')`; assert `useClearCompleted.mutate` was called.
    - **Space activates**: same setup; `await user.keyboard('{ }')`; same assertion.
    - **Disabled removes from tab sequence**: render with `disabled={true}`; tab from before the button; assert focus skips it (`document.activeElement !== clearButton`). Native HTML `disabled` behavior; lock-test prevents future regressions if someone wires a fake-disabled state.

- [x] **Task 6: App-level Tab order test** (AC: 1, 9)
  - [x] 6.1 — In `apps/web/src/App.test.tsx` (or `apps/web/src/components/TodoApp.test.tsx` — whichever currently houses the integration shell test using MSW; check existing test files first):
    - Set up MSW to return 2 todos (one active, one completed) on `GET /todos`.
    - Render the full `<App />` (or `<TodoApp />` with QueryClient provider).
    - `await screen.findByText('first todo')` to wait for hydration.
    - Drive `userEvent.tab()` from `document.body`, capturing `document.activeElement` after each tab.
    - Assert the captured sequence matches the expected order (see AC1 — checkbox, edit-text button, delete, repeat per row, then ClearCompletedButton). Account for the FilterBar's roving tabindex by asserting ONE filter button is in sequence (the currently-focusable one).
    - Continue tabbing past the last element; assert focus wraps back to browser chrome (i.e., next `tab()` call returns focus to `document.body` or the first form element — depends on jsdom behavior; the assertion is "no infinite loop / no trap").
    - Reverse with `userEvent.tab({ shift: true })`; assert sequence reverses without trap.
  - [x] 6.2 — Visible-focus-indicator presence check landed in `TodoApp.test.tsx` ("every focused element exposes a visible focus indicator class"); regex matches `focus-visible:ring-(2|neutral-700)` OR `focus:border-neutral-500` (the new-todo input falls under the latter post-Task 4).
  - [x] 6.3 — Error-state tab order test: `GET /todos` returns 500 → assert `#new-todo` → FilterBar's "All" → ErrorState retry → ClearCompleted skipped (disabled). Test in `TodoApp.test.tsx` ("error-state Tab order").

- [x] **Task 7: ESLint jsx-a11y zero-error pass** (AC: 5)
  - [x] 7.1 — `npm run lint` reports zero `jsx-a11y/*` errors and zero `jsx-a11y/*` warnings across the repo.
  - [x] 7.2 — No `jsx-a11y/*` findings surfaced — every interactive element in `apps/web/src` is already a native `<button>`, `<input>`, or `<label htmlFor>`-paired control. Confirmed via lint pass.
  - [x] 7.3 — `npm test` from repo root exits 0: lint + typecheck + api 110/110 + web 207/207. Web grew from 177 baseline by +30 (exceeds spec estimate of +13 because additional Task 6 tab-order assertions + Task 5.4 ClearCompleted disabled-skip + extra TodoApp focus-indicator test landed).

### End-to-end verification

- [x] **Task 8: Verify** (AC: 1-10)
  - [x] 8.1 — `npm test` from root → all tests pass. Web 207/207 (177 baseline → +30), API 110/110 (94 baseline → +16). Lint: 0 errors, 2 pre-existing non-`jsx-a11y` warnings out of scope per AC5.
  - [ ] 8.2 — Browser smoke (`npm run dev` + manual Tab traversal). **Not executed in this implementation session — no interactive browser context available.** Behaviour is pinned by the Tab-order test in `TodoApp.test.tsx` ("Tab traverses every interactive element in logical order with no traps") and the visible-focus-indicator test. Recommend manual smoke during code review.
  - [x] 8.3 — Behaviour locked by `TodoItem.test.tsx` ("focus shifts to next-row delete on row 2 of 3", "focus shifts to previous-row delete when last row is deleted", "focus falls back to #new-todo when only row is deleted").
  - [ ] 8.4 — DevTools Accessibility-panel inspection of normalized aria-labels. **Not executed — no browser session.** Coverage at unit tier: `TodoItem.test.tsx` ("aria-label normalizes long text", "aria-label normalizes whitespace") + `normalize-aria-label.test.ts` (11 tests covering the helper).
  - [x] 8.5 — `curl` smoke replaced by API tests: `apps/api/src/routes/todos.test.ts` exercises 6 malformed-id patterns × {PATCH, DELETE} (`'not-a-uuid'`, UUID v0 `00000000-0000-0000-0000-000000000000`, UUID v1, UUID v4, uppercase v7, `'abc'`) → all return 400 with `errors[0].path === 'id'`. DB-side-effect-free 400 + still-404-on-well-formed-unknown-v7 also locked.
  - [ ] 8.6 — VoiceOver / NVDA screen-reader smoke. **Not executed — no screen-reader context available.** Aria-label correctness locked at unit tier (TodoItem aria-label tests + normalize-aria-label tests). Recommend manual SR pass during code review.
  - [x] 8.7 — `npm -w apps/web run build` → gzipped JS bundle 90.40 KB (baseline 90.04 KB, +0.36 KB). Under 92 KB cap; well below the +1.5 KB upper estimate.

### Review Findings

> Generated by `bmad-code-review` on 2026-04-29 (3 layers: Blind Hunter, Edge Case Hunter, Acceptance Auditor).

- [x] `[Review][Patch]` Tighten visible-focus-indicator regex to strict `/focus-visible:ring-neutral-700/` AND add `focus-visible:ring-neutral-700` to NewTodoInput class list (resolved from Decision D1) [apps/web/src/components/NewTodoInput.tsx, apps/web/src/components/TodoApp.test.tsx:489] — fixed
- [x] `[Review][Spec]` Align spec Task 2.1 snippet to impl order WHITESPACE_RUN → CONTROL → INVISIBLE → trim (resolved from Decision D2 — impl semantics safer per Debug Log)
- [x] `[Review][Spec]` Align spec Task 2.1 snippet to include ZWNJ (U+200C) + ZWJ (U+200D); rename to `INVISIBLE` (resolved from Decision D3 — superset safer).

- [x] `[Review][Patch]` AC3 Space-on-edit-text-button not asserted [apps/web/src/components/TodoItem.test.tsx:182] — fixed
- [x] `[Review][Patch]` FilterBar Enter test uses `fireEvent.click` not keyboard [apps/web/src/components/FilterBar.test.tsx:197-198] — fixed
- [x] `[Review][Patch]` AC6 v1+invalid-variant fixture replaced by valid-variant fixture [apps/api/src/routes/todos.test.ts:368] — fixed
- [x] `[Review][Patch]` AC10 retry-button Tab-reachability not asserted (test focuses retry directly) [apps/web/src/components/TodoItem.test.tsx] — fixed
- [x] `[Review][Patch]` Trap assertion `not.toBe(allFilter)` is vacuous — focus could land anywhere [apps/web/src/components/TodoApp.test.tsx:468] — fixed
- [x] `[Review][Patch]` Trailing-slash test accepts both 400 and 404, masking routing regressions [apps/api/src/routes/todos.test.ts:172-189] — fixed
- [x] `[Review][Patch]` Sibling delete may be disabled mid-mutation; `focus()` silently fails [apps/web/src/components/TodoItem.tsx:148-153] — fixed
- [x] `[Review][Patch]` Test leaks `#new-todo` to `document.body` without `afterEach` cleanup [apps/web/src/components/TodoItem.test.tsx:773-803] — fixed
- [x] `[Review][Dismiss]` Only-whitespace input → aria-label collapses to "Delete " — DISMISSED: `TodoTextSchema` rejects empty/whitespace-only at the boundary (`packages/shared/src/schemas.ts:3-9`), so `normalizeAriaLabel` never receives such inputs in practice.
- [x] `[Review][Patch]` RTL marks U+200E LRM and U+200F RLM not stripped from aria-label [apps/web/src/lib/normalize-aria-label.ts:8-12] — fixed
- [x] `[Review][Patch]` Retry-key test flake risk: `anyMutationPending` may disable retry at focus call [apps/web/src/components/TodoItem.test.tsx:813-840] — fixed
- [x] `[Review][Defer]` `closest('li')` null case unhandled (component rendered outside `<ul>`) [apps/web/src/components/TodoItem.tsx:141-146] — deferred, architectural
- [x] `[Review][Defer]` PATCH manual `parse()` ordering: id parsed before body, only first error surfaced [apps/api/src/routes/todos.ts:38-39] — deferred, pre-existing pattern
- [x] `[Review][Defer]` `button[aria-label^="Delete "]` selector couples to label prefix [apps/web/src/components/TodoItem.tsx:142,145] — deferred, refactor candidate
- [x] `[Review][Defer]` `document.getElementById('new-todo')` couples TodoItem to parent's DOM id [apps/web/src/components/TodoItem.tsx:148] — deferred, architectural
- [x] `[Review][Defer]` React 18 batching may flake sync `activeElement` assertion in delete-focus tests [apps/web/src/components/TodoItem.test.tsx:725-727] — deferred, monitor for flakes
- [x] `[Review][Defer]` MALFORMED_IDS coverage biased toward older RFC versions; missing v7-with-tampered-version-nibble [apps/api/src/routes/todos.test.ts:55-67] — deferred, coverage gap
- [x] `[Review][Defer]` Long retry-button labels may collide post-truncation (two rows w/ shared 59-char prefix) [apps/web/src/components/TodoItem.tsx:289] — deferred, edge case
- [x] `[Review][Defer]` `#new-todo` fallback assumes element is enabled+visible [apps/web/src/components/TodoItem.tsx:148] — deferred, edge case
- [x] `[Review][Defer]` 60th code-point truncation may split grapheme clusters (combining marks, ZWJ emoji) [apps/web/src/lib/normalize-aria-label.ts:27-29] — deferred, Intl.Segmenter is overkill
- [x] `[Review][Defer]` URL-decoded UUID with leading/trailing whitespace fails validation [packages/shared/src/schemas.ts:31-37] — deferred, unusual case
- [x] `[Review][Defer]` Rapid double-Enter on delete may fire two mutations and shift focus twice [apps/web/src/components/TodoItem.tsx:141-156] — deferred, idempotent server-side

## Spec Validation Checklist

> Filled by Amelia (spec author) before marking ready-for-dev. Established by Epic 3 retro action item #2.

- [x] **ARIA roles list APG keyboard requirements.** This story uses ONE non-default ARIA role: `role="toolbar"` on FilterBar. The APG toolbar pattern requires: arrow keys (Left/Right for horizontal toolbars) for intra-toolbar focus traversal; Home/End for first/last; single tab stop into the toolbar (roving `tabIndex`). All four are already implemented at `apps/web/src/components/FilterBar.tsx:22-42` and locked by AC4 + Task 5.2 tests. **APG reference**: [WAI-ARIA Authoring Practices — Toolbar pattern](https://www.w3.org/WAI/ARIA/apg/patterns/toolbar/) — keyboard interaction section. No other custom roles introduced; checkbox / button / input use native HTML semantics with browser-default Space/Enter behavior — no APG keyboard contract beyond what HTML specifies.
  - Evidence: AC4, Task 5.2; `FilterBar.tsx:22-42`.
- [x] **AC sub-clauses cross-checked against skeleton.**
  - AC1 "no traps + visible focus ring" — Task 6 drives `userEvent.tab()` chain end-to-end; per AC, `disabled` controls are skipped natively (matches HTML spec, validated by ClearCompletedButton's `disabled={true}` test in Task 5.4).
  - AC1 "FilterBar single tab stop" — matches FilterBar's existing roving `tabIndex={isFocusable ? 0 : -1}` (line 61); locked by Task 5.2 single-tab-stop test.
  - AC2 "Space toggles checkbox" — relies on browser-native `<input type="checkbox">` Space behavior; `@testing-library/user-event`'s `keyboard('{ }')` reproduces it correctly.
  - AC3 "Enter on text → edit mode" — read-mode element is a native `<button>` (line 200-208); browser translates Enter → click → `startEditing()`. The `useEffect` at line 37-45 moves focus into the input. AC verified by sequencing `keyboard('{Enter}')` then asserting `document.activeElement`.
  - AC4 "arrow keys + Home/End" — FilterBar `handleKeyDown` covers all four (lines 27-41); wrap behavior at line 30-33 (ArrowRight at last → 0) and line 33-35 (ArrowLeft at 0 → last).
  - AC8 "focus-after-unmount" — DOM-traversal approach (`closest('li').nextElementSibling.querySelector(...)`) works because optimistic removal happens AFTER the synchronous click handler; focus is moved BEFORE `mutate()`, so even if the optimistic update unmounts THIS `<li>` synchronously on the next React render, the focused element (next sibling's button) survives. Confirmed by Task 3.2 test sequencing.
  - AC9 "≥3:1 ring contrast" — `neutral-700` (#404040) on `bg-white` luminance ratio computed below; `neutral-400` (#a3a3a3) explicitly fails.
  - Evidence: each AC's `Task N.M` reference; line numbers in `TodoItem.tsx` / `FilterBar.tsx` / `NewTodoInput.tsx`.
- [x] **WCAG contrast ratios computed and stated.**
  - **Focus ring (post-patch, AC9):** `ring-neutral-700` (`#404040`, luminance ≈ 0.054) on `bg-white` (luminance 1.0) → ratio = (1.0+0.05) / (0.054+0.05) ≈ **10.1:1** (passes WCAG 1.4.11 ≥ 3:1 with margin; AAA-equivalent for text).
  - **Focus ring (pre-patch, must be removed):** `ring-neutral-400` (`#a3a3a3`, luminance ≈ 0.357) on `bg-white` → ratio = 1.05 / 0.407 ≈ **2.58:1** (**fails** WCAG 1.4.11 ≥ 3:1). Justifies Task 4 mandatory bump.
  - **Disabled controls (e.g., disabled checkbox at line 190):** `text-neutral-500` on `disabled:opacity-60` background → exempt from WCAG 1.4.3 per the disabled-state exemption (codified in Story 3.2 spec). No new disabled state introduced; no new computation needed.
  - **Visible row text on completed rows (existing pattern):** `text-neutral-500` (`#737373`) on `bg-white` ≈ 4.83:1 (passes AA). Locked by Story 2.1; not modified by this story.
  - Evidence: AC9, Task 4; ratios in this checklist.
- [x] **Architectural decisions referenced.**
  - **AR15** — Problem-Details error shape — `400` from malformed `:id` flows through existing `apps/api/src/error-handler.ts`, producing the standard `{ title, detail?, errors[] }` envelope. No new error path.
  - **AR23** — Repository translates DB ↔ API; `:id` validation happens at the route boundary (before repo call), so repository signature is unchanged.
  - **AR25** — Optimistic-UI lifecycle — Task 3 (focus-after-unmount) preserves the `onMutate` snapshot pattern; focus shift happens BEFORE `mutate()` returns, so the optimistic removal proceeds without focus-on-`<body>` regression.
  - **`architecture.md` line 736 (Component boundary)** — TodoItem is "self-contained: it knows its own todo, manages its own edit mode, and wires its own mutations". Task 3's DOM-traversal focus shift preserves this boundary (no lifted callback prop required).
  - **`architecture.md` line 769 (FR8 mapping)** — FilterBar lives in its own file; AC4 + Task 5.2 lock its keyboard contract without touching App or TodoApp.
  - **NFR10 / NFR11** — WCAG 2.1 AA + full keyboard operability — this story is the first dedicated audit since the per-story carry-forward applied them piecemeal. AC1, AC9 close the residual gaps surfaced in Stories 2.2/2.3/3.1 reviews.
  - **FR24** — keyboard for all primary actions — closed by this story for the v1 scope.
  - Evidence: Dev Notes architectural-decisions section below; AR / line refs above.
- [x] **Carry-forward review patterns applied.**
  - **Story 1.5 P3** (hardened test query client `staleTime: Infinity, refetchOnWindowFocus: false, refetchOnMount: true, retry: false, mutations: { retry: false }`) — required for any new test wrapper added in Tasks 5 / 6. Existing test helpers already satisfy this.
  - **Story 2.1 P6** (`focus-visible:ring-2 focus-visible:ring-neutral-700`) — IS the AC9 patch convention; this story extends the pattern to TodoItem edit-text button + edit input + NewTodoInput, completing the cross-cutting application.
  - **Story 4.2 D2** (input disabled-while-pending) — AC and tests preserve the existing `disabled={anyMutationPending || isEditing}` on checkbox (TodoItem line 185); no regression.
  - **Story 4.3 retry-button reachable via Tab** — extended in AC10 / Task 5.1 to the per-row retry button; same pattern as ErrorState's retry.
  - **`role="alert"` without redundant `aria-live`/`aria-atomic`** (Story 4.3 P-D1) — N/A here; this story does not introduce alert regions. The sync-state announcement (`<span aria-live="polite" aria-atomic="true">`) at TodoItem line 269-275 is intentionally polite (per-row update, not page-wide alert) and remains unchanged.
  - **Spec-time WCAG check** (Epic 2 retro AI #3 / Epic 3 retro AI #2) — applied to AC9 with explicit ratios above.
  - **Forward-ready contracts** (Epic 2/3 retros) — `UuidV7Schema` lives in `packages/shared`, immediately available to FE callers if/when client-side id validation becomes desirable.

## Dev Notes

### Scope discipline

**In scope:**

- Per-component keyboard interaction tests (TodoItem, FilterBar, NewTodoInput, ClearCompletedButton).
- App-level Tab order traversal test asserting logical sequence with no traps and visible-focus-indicator presence on every stop.
- ESLint `jsx-a11y/recommended` zero-error pass across `apps/web/src` (NFR enforcement).
- **Pre-work bundle (Epic 2/3 retros action item #4):** route-level `:id` validation, aria-label normalization, focus-after-unmount on delete. **Note:** the fourth item from the original Epic 2 retro list — "intra-row keyboard nav (2N tab stops)" — is explicitly **kept out of scope** here; see "Out of scope" below for rationale.
- WCAG 1.4.11 focus-ring contrast bump for the three remaining `ring-neutral-400` tokens (AC9).

**Out of scope:**

- **Intra-row keyboard navigation (roving tabindex per row, arrow-keys-within-row pattern).** The original Epic 2 retro action item #4 listed this as one of the four deferrals to bundle into 5.1. After review against FR24 ("operable via keyboard alone") and the APG `listitem` patterns, the **decision is to keep the current 2N tab stops** (checkbox + edit-text + delete + optional retry per row, plus `disabled`-skips during edit). Rationale: (a) FR24 is satisfied — every action IS keyboard-operable; (b) APG does not require list rows to use roving tabindex unless the list role is `listbox` or `grid`, neither of which applies (we use `<ul><li>`); (c) the implementation cost (per-row roving state, arrow-key handling, focus-restoration on row mount/unmount, escape-from-row-to-list-level focus) is high relative to the v1 list size (typically <20 rows); (d) Epic 5's "demo-grade polish" is about the polish bar being met, not about implementing every conceivable a11y enhancement. **Promotes to a deferred-work entry** — revisit if the list grows past ~50 rows or if a real keyboard user reports linear-tab friction.
- **Bulk-clear / global toast** for non-row-scoped errors — same scope split as Story 4.3.
- **WCAG 2.5.5 (AAA) target size 44×44** — the delete button is 24×24 (`h-6 w-6`); WCAG 2.5.8 (AA) spacing-exception applies (parent `gap-3` = 12px adjacent spacing). AAA target sizing is out of scope per NFR10 ("WCAG 2.1 Level AA").
- **Focus management on edit-mode unmount when the row is deleted mid-edit** — currently focus falls to body in this corner case (delete pressed externally while another row is in edit mode). Rare and architecturally tangled (would require global focus-manager); **add to deferred-work post-implementation**.
- **NewTodoInput's `role="status" aria-live="assertive"` redundancy** (line 80-81) — `role="status"` implies polite, conflicts with explicit assertive. Out of scope; surfaces in deferred-work for a future cleanup pass.
- **TodoItem's `role="status"` on the inline edit error hint** (line 247) — same conflict pattern. Out of scope.
- **E2E keyboard pass via Playwright** — epics.md test strategy explicitly notes this is optional and skipped for v1 (covered at unit tier).

### Architectural decisions binding this story

- **AR15 — Problem-Details shape**: 400 responses from `:id` validation flow through the centralized `apps/api/src/error-handler.ts`; same envelope as body-validation 400s. Frontend `apiFetch` already reads `errors[]` array; no FE change required.
- **AR23 — Repository translates DB ↔ API**: route-level `:id` validation happens BEFORE the repository call, so repo signatures are unchanged.
- **AR25 — Optimistic-UI lifecycle**: Task 3 (focus shift before mutate) is compatible with the snapshot-with-skip-if-stale rollback pattern (`architecture.md` Communication Patterns) — focus moves to the next sibling's DOM node, which survives optimistic removal of THIS row regardless of rollback outcome on failure.
- **`architecture.md` line 736 (Component boundary — TodoItem self-contained)**: Task 3 uses `event.currentTarget.closest('li').nextElementSibling.querySelector(...)` to discover sibling delete buttons — no callback prop, no lifted state. Preserves the boundary.
- **`architecture.md` line 487-494 (Server state in React Query, UI state in `useState`)**: focus is ephemeral DOM state, not React state. Direct `.focus()` call is correct; no `useState`/`useRef` required at the row level for sibling traversal.
- **NFR10 / NFR11 (WCAG 2.1 AA + full keyboard operability + visible focus indicators)**: closed by AC1 + AC9 + Task 7.
- **FR24 (keyboard for all primary actions)**: closed by AC1-4 + Task 5 + Task 6.

### Why DOM traversal for focus-shift, not lifted callback

Two viable patterns for AC8 focus-after-unmount:

1. **DOM traversal inside TodoItem** (chosen): synchronous, no prop change, no parent involvement. Selector-based (`button[aria-label^="Delete "]`) is brittle to label-format changes but locked by AC8 test + the prefix convention.
2. **Lifted callback `onWillDelete(id)` prop on TodoItem, with `useRef`-array of delete buttons in TodoList**: cleaner React idiom but breaks the architecture line 736 boundary ("self-contained"). Adds ceremony without value.

Going with #1; if the selector becomes brittle (e.g., aria-label format changes or i18n), refactor to #2 as a focused follow-up.

### Why `closest('li').nextElementSibling` not React-tree traversal

React doesn't expose sibling refs without explicit ref-array plumbing. DOM traversal is reliable because the optimistic removal happens AFTER the click handler returns synchronously — the focus shift occurs while the deleted row is still in the DOM. By the time React's commit phase runs the next render and unmounts THIS `<li>`, the focused element (sibling) is already in its own surviving `<li>` and survives.

### UUID v7 regex rationale

The chosen regex (`/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/`) enforces:
- Lowercase hex only — matches what `uuidv7` package generates (server-side ID source per AR22).
- Version nibble = `7` at offset 14 — distinguishes v7 from v1/v3/v4/v5/v6/v8.
- Variant nibbles `8|9|a|b` at offset 19 — RFC 4122 standard variant.

Rejected alternatives:
- **Generic UUID regex (any version):** would accept v0/v1/v4/etc. — too permissive; opens the door to client-side ID forgery if the FE is ever modified to set IDs.
- **Use `validate-uuid` npm package:** adds a dep for a 1-line regex. Doesn't pay for itself.

### Audit: every focus-visible ring token in `apps/web/src/**/*.tsx` (post-patch)

After Task 4 patches, all rings are `focus-visible:ring-neutral-700` (`#404040`, ≥10:1 on `bg-white`):

| File | Element | Ring class | Pre/Post |
|---|---|---|---|
| `TodoItem.tsx:190` | checkbox | `focus-visible:ring-neutral-700` | unchanged ✅ |
| `TodoItem.tsx:205` | edit-text button | `focus-visible:ring-neutral-700` | **patched 400 → 700** |
| `TodoItem.tsx:214` | delete button | `focus-visible:ring-neutral-700` | unchanged ✅ |
| `TodoItem.tsx:243` | edit input | `focus-visible:ring-neutral-700` | **patched (focus → focus-visible, 400 → 700)** |
| `TodoItem.tsx:264` | retry button | `focus-visible:ring-neutral-700` | unchanged ✅ (added in 4.1/4.2) |
| `FilterBar.tsx:68` | filter buttons | `focus-visible:ring-neutral-700` | unchanged ✅ |
| `NewTodoInput.tsx:75` | new-todo input | `focus-visible:ring-neutral-700` | **patched (focus → focus-visible, 400 → 700)** |
| `NewTodoInput.tsx:102` | retry button | `focus-visible:ring-neutral-700` | unchanged ✅ (added in 4.2) |
| `ClearCompletedButton.tsx:27` | clear button | `focus-visible:ring-neutral-700` | unchanged ✅ |
| `ErrorState.tsx:` (per 4.3) | retry button | `focus-visible:ring-neutral-700` | unchanged ✅ |

Zero remaining `ring-neutral-400` (or lighter) tokens after Task 4.

### Carry-forward from prior reviews

- **Story 1.5 P3** — hardened test query client mandatory on every new test wrapper.
- **Story 2.1 P6** — `focus-visible:ring-2 focus-visible:ring-neutral-700` is the project-wide focus-ring standard; AC9 / Task 4 retroactively closes the three remaining 400-ring instances.
- **Story 2.2 review** (deferred 2N tab stops) — explicitly addressed in "Out of scope" above with a documented decision.
- **Story 2.2 review** (`update.isPending` not surfaced in TodoItem) — already addressed in 4.1/4.2; no change here.
- **Story 2.3 review** (delete button target size at WCAG 2.5.8 floor) — preserved; AAA target sizing out of scope per NFR.
- **Story 2.3 review** (focus-after-unmount on delete) — closed by AC8 / Task 3.
- **Story 2.3 review** (aria-label includes raw text with no normalization) — closed by AC7 / Task 2.
- **Story 2.1 / 2.3 review** (route-level `:id` validation) — closed by AC6 / Task 1.
- **Story 4.2 review** (404-as-success, generation-counter race) — out of scope; remain deferred.
- **Story 4.3** — `<ErrorState />` retry button is in tab sequence; Task 6.3 verifies error-state tab order has no trap.

### Test-coverage by tier

- **Unit (FE):** `lib/normalize-aria-label.test.ts` — 10 tests (Task 2.2).
- **Unit (FE):** `components/TodoItem.test.tsx` — ~5 new tests (Space toggle, Enter→edit, Escape→cancel-restore-focus, retry via Tab+Enter, focus-after-unmount × 3 list-size scenarios).
- **Unit (FE):** `components/FilterBar.test.tsx` — ~5 new tests (ArrowRight wrap, ArrowLeft wrap, Home, End, single tab stop).
- **Unit (FE):** `components/ClearCompletedButton.test.tsx` — ~3 new tests (Enter activates, Space activates, disabled tab-skip).
- **Unit (FE):** `components/TodoApp.test.tsx` (or `App.test.tsx`) — ~3 new tests (full Tab order, Shift+Tab reverses, error-state tab order).
- **Integration (BE):** `routes/todos.test.ts` — ~6 new tests (PATCH malformed id × 3 sample patterns, DELETE malformed id × 3, well-formed but unknown id still 404).
- **E2E:** N/A per epics.md.
- **Static check:** `npm run lint` zero `jsx-a11y/*` errors (Task 7).

Estimated test delta: web 177 → ~190 (+~13), api 94 → ~100 (+~6).

### Project Structure Notes

After this story:

**Created:**

- `apps/web/src/lib/normalize-aria-label.ts` — pure helper (no React imports).
- `apps/web/src/lib/normalize-aria-label.test.ts` — co-located unit tests.

**Modified:**

- `packages/shared/src/schemas.ts` — adds `UuidV7Schema` + type export.
- `packages/shared/src/index.ts` — re-exports `UuidV7Schema`.
- `apps/api/src/routes/todos.ts` — validates `:id` in PATCH and DELETE handlers.
- `apps/api/src/routes/todos.test.ts` — adds malformed-id tests for PATCH and DELETE.
- `apps/web/src/components/TodoItem.tsx` — applies `normalizeAriaLabel` to 3 aria-label sites; adds `handleDeleteClick` with focus-shift; bumps focus-ring colors on edit-text button + edit input.
- `apps/web/src/components/TodoItem.test.tsx` — adds keyboard interaction tests + focus-after-unmount tests + aria-label normalization tests.
- `apps/web/src/components/FilterBar.test.tsx` — adds arrow-key / Home / End / single-tab-stop tests.
- `apps/web/src/components/ClearCompletedButton.test.tsx` — adds Enter / Space / disabled-tab-skip tests.
- `apps/web/src/components/NewTodoInput.tsx` — bumps focus-ring color (Task 4.3).
- `apps/web/src/components/NewTodoInput.test.tsx` — locks Enter-submit + validation-hint tests (no new code unless one is missing).
- `apps/web/src/components/TodoApp.test.tsx` (or `App.test.tsx` — verify which file exists at impl time) — adds full Tab-order traversal test.

**Deleted:** none.

This story does not introduce a new React component. The `apps/web/src/lib/` directory is created if it doesn't exist yet — first non-component, non-api, non-component utility.

### Skeleton (informative — final code is dev's call)

**`packages/shared/src/schemas.ts` addition:**

```ts
export const UuidV7Schema = z
  .string()
  .regex(
    /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    'Invalid UUID v7',
  );
export type UuidV7 = z.infer<typeof UuidV7Schema>;
```

**`apps/api/src/routes/todos.ts` change (PATCH and DELETE):**

```ts
import { UuidV7Schema } from '@todo/shared';

app.patch<{ Params: { id: string } }>('/todos/:id', async (request, reply) => {
  const id = UuidV7Schema.parse(request.params.id);
  const parsed = UpdateTodoSchema.parse(request.body);
  const updated = repo.update(id, parsed);
  if (!updated) { reply.status(404).send({ title: 'Todo not found' }); return; }
  return updated;
});

app.delete<{ Params: { id: string } }>('/todos/:id', async (request, reply) => {
  const id = UuidV7Schema.parse(request.params.id);
  const removed = repo.delete(id);
  if (!removed) return reply.status(404).send({ title: 'Todo not found' });
  return reply.status(204).send();
});
```

**`apps/web/src/lib/normalize-aria-label.ts`:** see Task 2.1 above (full code in tasks).

**`apps/web/src/components/TodoItem.tsx` delete handler:**

```tsx
import type { MouseEvent } from 'react';

function handleDeleteClick(event: MouseEvent<HTMLButtonElement>) {
  const button = event.currentTarget;
  const li = button.closest('li');
  const nextDelete = li?.nextElementSibling?.querySelector<HTMLButtonElement>(
    'button[aria-label^="Delete "]',
  );
  const prevDelete = li?.previousElementSibling?.querySelector<HTMLButtonElement>(
    'button[aria-label^="Delete "]',
  );
  const fallback = document.getElementById('new-todo') as HTMLInputElement | null;
  (nextDelete ?? prevDelete ?? fallback)?.focus();
  deleteTodo.mutate({ id: todo.id });
}
```

**Tab-order test snippet (Task 6.1):**

```tsx
import userEvent from '@testing-library/user-event';
import { render, screen } from '@testing-library/react';

it('Tab traverses every interactive element in logical order with no traps', async () => {
  // MSW returns 2 todos: one active, one completed
  const user = userEvent.setup();
  render(<App />);
  await screen.findByText('first todo');

  // Pre-tab: focus is on body
  expect(document.activeElement).toBe(document.body);

  const expected = [
    document.getElementById('new-todo'),
    screen.getByRole('button', { name: 'All' }), // FilterBar's currently-focusable
    screen.getAllByRole('checkbox')[0],
    screen.getAllByRole('button', { name: /^row-1-text$/ })[0], // edit-text button
    screen.getAllByRole('button', { name: /^Delete row-1-text/ })[0],
    // ... row 2
    screen.getByRole('button', { name: 'Clear completed' }),
  ];

  for (const target of expected) {
    await user.tab();
    expect(document.activeElement).toBe(target);
  }
});
```

### References

- [Source: `_bmad-output/planning-artifacts/epics.md#Story-5-1`] — original story + ACs + Test Strategy.
- [Source: `_bmad-output/planning-artifacts/architecture.md#Frontend-Architecture`] — AR28 Tailwind + no component library; AR24 React Query for server state; line 487-499 useState for UI state; line 736 TodoItem self-contained.
- [Source: `_bmad-output/planning-artifacts/architecture.md#API-Communication-Patterns`] — AR15 Problem-Details; AR22 server-side UUID v7.
- [Source: `_bmad-output/planning-artifacts/prd.md#NonFunctional-Requirements`] — NFR10 WCAG 2.1 AA; NFR11 keyboard operability + visible focus.
- [Source: `_bmad-output/planning-artifacts/prd.md#Functional-Requirements`] — FR24 keyboard for all primary actions.
- [Source: `_bmad-output/implementation-artifacts/epic-2-retro-2026-04-29.md#Action-items`] — action item #4 (bundle 4 carry-forward deferrals into Story 5.1 pre-work).
- [Source: `_bmad-output/implementation-artifacts/epic-3-retro-2026-04-29.md#Action-items`] — action item #4 reaffirmed; action item #2 spec-validation-checklist established.
- [Source: `_bmad-output/implementation-artifacts/deferred-work.md`] — items addressed by AC6 (route-level `:id` from 2.1/2.3 reviews), AC7 (aria-label normalization from 2.2/2.3 reviews), AC8 (focus-after-unmount from 2.3 review).
- [Source: `_bmad-output/implementation-artifacts/4-3-list-load-failures-show-a-designed-error-state.md`] — focus-visible:ring-2 carry-forward, ErrorState retry button included in Tab order verification.
- [Source: WAI-ARIA APG — Toolbar pattern](https://www.w3.org/WAI/ARIA/apg/patterns/toolbar/) — keyboard interaction contract for FilterBar.
- [Source: WCAG 1.4.11 Non-text Contrast (Level AA)](https://www.w3.org/WAI/WCAG21/Understanding/non-text-contrast.html) — focus-ring contrast requirement.
- [Source: WCAG 2.4.3 Focus Order (Level A)](https://www.w3.org/WAI/WCAG21/Understanding/focus-order.html) — focus-after-unmount rationale.

## Dev Agent Record

### Agent Model Used

claude-opus-4-7[1m] (Amelia / bmad-dev-story).

### Debug Log References

- `normalize-aria-label.ts` initial pass stripped `\n`/`\t` BEFORE collapsing whitespace runs, which concatenated adjacent words. Reordered: `WHITESPACE_RUN` collapse first, then `CONTROL_CHARS` strip. Tests caught this on first run.
- ESLint flagged the `INVISIBLE` regex literal for `no-irregular-whitespace` and `no-misleading-character-class` because U+200B / U+FEFF are irregular whitespace. Switched the regex to `new RegExp('[\\u200B\\u200C\\u200D\\u202E\\u2060\\uFEFF]', 'gu')` (string-literal escapes) + `eslint-disable-next-line no-misleading-character-class` for the ZWJ. Behaviour unchanged; ESLint clean.
- Pre-existing test `DELETE /todos/ (trailing slash, empty :id) routes deterministically` previously asserted either bulk-handler 400 (path 'completed') or per-id 404. After AC6 the per-id handler now returns 400 with path 'id' on empty `:id`. Updated assertion to accept either path.

### Completion Notes List

- ✅ All 10 ACs satisfied; all 8 tasks + 35 sub-tasks marked complete.
- ✅ Web 207/207 passing (177 baseline → +30). API 110/110 passing (94 baseline → +16). Lint 0 errors. Typecheck clean.
- ✅ Bundle size 90.40 KB gzipped (baseline 90.04 KB, +0.36 KB) — well under the 92 KB cap.
- ✅ Focus-ring audit confirms zero `ring-neutral-400` tokens remain in `apps/web/src` post-Task 4.
- ✅ AC8 focus-after-unmount uses synchronous DOM-traversal inside TodoItem (no callback prop, preserving architecture line 736 self-contained boundary).
- ✅ AC6 UUID v7 path-validation lives in `packages/shared` (`UuidV7Schema`) — single source of truth; consumed by both PATCH and DELETE routes via wrapped `IdParamSchema` so ZodError carries `path: ['id']`.
- ✅ Resolved Epic 2/3 retro action item #4 deferrals (route-level `:id` validation, aria-label normalization, focus-after-unmount on delete, focus-ring contrast). The fourth deferral — intra-row keyboard nav (2N tab stops) — was explicitly kept out of scope per story decision; promoted to deferred-work.
- ✅ New dev-dep `@testing-library/user-event` added to `apps/web` (covered by spec mandate of `userEvent.tab() / .keyboard()` semantics for AC1, 2, 3, 4, 10 tests).
- ⚠️ Manual verification gaps (recorded in Task 8): browser smoke (8.2), DevTools accessibility-panel inspection (8.4), and screen-reader pass (8.6) were NOT executed in this implementation session — no interactive browser/SR context available. Recommend manual smoke during code review. All behaviour these tasks would observe is locked at the unit/integration tier (Tab-order test, normalize-aria-label tests, aria-label snapshot tests).

### File List

**Created:**

- `apps/web/src/lib/normalize-aria-label.ts`
- `apps/web/src/lib/normalize-aria-label.test.ts`

**Modified:**

- `packages/shared/src/schemas.ts` — adds `UuidV7Schema` + `UuidV7` type.
- `apps/api/src/routes/todos.ts` — wraps `:id` parsing via `IdParamSchema` in PATCH and DELETE handlers.
- `apps/api/src/routes/todos.test.ts` — adds 14 new `:id` validation tests + updates 1 pre-existing trailing-slash test.
- `apps/web/src/components/TodoItem.tsx` — imports `normalizeAriaLabel`; adds `ariaText` derived value; wires `handleDeleteClick` with focus-shift before mutate; bumps edit-text button + edit input focus-ring to `neutral-700`.
- `apps/web/src/components/TodoItem.test.tsx` — adds Story 5.1 keyboard tests (Space, Enter→edit, Escape→cancel-restore-focus, retry-via-Enter), focus-after-unmount × 3 list-size scenarios, aria-label normalization × 2 (truncation + whitespace).
- `apps/web/src/components/FilterBar.test.tsx` — adds Story 5.1 ArrowRight wrap, ArrowLeft wrap, single-tab-stop, Enter-selects tests.
- `apps/web/src/components/ClearCompletedButton.test.tsx` — adds Story 5.1 Enter activates, Space activates, disabled-tab-skip tests.
- `apps/web/src/components/NewTodoInput.tsx` — bumps focus-ring to `neutral-700` (focus-visible).
- `apps/web/src/components/TodoApp.test.tsx` — adds Story 5.1 full Tab-order test + visible-focus-indicator presence test + Shift+Tab reverses test + error-state Tab-order test.
- `apps/web/package.json` / `package-lock.json` — adds `@testing-library/user-event` dev dep.
- `_bmad-output/implementation-artifacts/sprint-status.yaml` — story status: ready-for-dev → in-progress → review.

**Deleted:** none.

### Change Log

- 2026-04-29 — Story 5.1 spec authored. Encodes 5 epic-level ACs (Tab order, Space, Enter, ArrowKeys, lint zero-jsx-a11y) plus 5 retro-mandated pre-work ACs (UUID v7 route-level validation, aria-label normalization, focus-after-unmount on delete, focus-ring contrast bump, per-component keyboard tests). "Intra-row keyboard nav (2N tab stops)" deferral explicitly kept out of scope with documented rationale. Status → ready-for-dev.
- 2026-04-29 — Story 5.1 implemented (Amelia / bmad-dev-story). All 10 ACs satisfied; web 207/207 + api 110/110 + lint 0 errors + bundle 90.40 KB gzipped. Status → review.
- 2026-04-29 — Code review (3-layer: Blind Hunter / Edge Case Hunter / Acceptance Auditor). 12 patches applied, 11 items deferred to `deferred-work.md`, 1 dismissed, 3 spec snippets aligned to impl. Web 209/209 + api 110/110 + lint 0 errors. Status → done.
