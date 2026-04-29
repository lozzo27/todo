# Story {{epic_num}}.{{story_num}}: {{story_title}}

Status: ready-for-dev

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a {{role}},
I want {{action}},
so that {{benefit}}.

## Acceptance Criteria

1. [Add acceptance criteria from epics/PRD]

## Tasks / Subtasks

- [ ] Task 1 (AC: #)
  - [ ] Subtask 1.1
- [ ] Task 2 (AC: #)
  - [ ] Subtask 2.1

## Spec Validation Checklist

> Spec author fills this BEFORE moving status to `ready-for-dev`. Each item is either checked with evidence (file:line, computed value, APG section reference) or marked `N/A` with one-line reason. Established by Epic 3 retro action item #2 (2026-04-29) to prevent the spec-time validation gaps surfaced in Stories 2.1 (WCAG miscalculation), 3.1 (ARIA toolbar missing keyboard nav), and 3.2 (AC self-contradiction).

- [ ] **ARIA roles list APG keyboard requirements.** Every `role="X"` prescribed in the spec includes the WAI-ARIA Authoring Practices Guide keyboard interaction pattern for that role (e.g., `role="toolbar"` requires arrow-key roving tabindex; `role="tablist"` requires Home/End + arrows; `role="menu"` requires Esc to close). Reference the APG section URL or anchor.
  - Evidence:
- [ ] **AC sub-clauses cross-checked against skeleton.** Every AC sub-clause (e.g., "Given X, when Y, then Z **and** W") is verified against the prescribed implementation pattern in Dev Notes / Skeleton. Native HTML behaviors (e.g., `disabled` removes from tab order, `<button>` default Enter/Space activation) are honored, not contradicted.
  - Evidence:
- [ ] **WCAG contrast ratios computed and stated.** Every new color class or visual state pair (text-on-background) has its measured contrast ratio computed and stated explicitly in the spec (`#XXXXXX on #YYYYYY ≈ N.N:1 (AA/AAA)`), not claimed. Include both enabled and disabled visual states. Disabled controls are exempt from WCAG 1.4.3 — note the exemption rather than skipping the calculation.
  - Evidence:
- [ ] **Architectural decisions referenced.** Spec cites the relevant `architecture.md` decisions (AR numbers or section anchors) that bind this story. New decisions surfaced during spec authoring are added to architecture, not just to the spec.
  - Evidence:
- [ ] **Carry-forward review patterns applied.** Spec lists the carry-forward patterns from prior stories' reviews that apply to this story (e.g., `focus-visible:ring-2` for any new focusable element, `hasAnySeededCache` guard for any new mutation). Patterns are referenced, not duplicated.
  - Evidence:

## Dev Notes

- Relevant architecture patterns and constraints
- Source tree components to touch
- Testing standards summary

### Project Structure Notes

- Alignment with unified project structure (paths, modules, naming)
- Detected conflicts or variances (with rationale)

### References

- Cite all technical details with source paths and sections, e.g. [Source: docs/<file>.md#Section]

## Dev Agent Record

### Agent Model Used

{{agent_model_name_version}}

### Debug Log References

### Completion Notes List

### File List
