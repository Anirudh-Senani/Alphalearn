# Assistive-technology adapter review — preparation record

Status: **automated pre-review complete; human assistive-technology signoff not yet performed**

This record covers the manual assistive-technology (AT) adapter review gate from
`docs/product/implementation-plan.md` §7.7. It records the automated accessibility review
performed in this environment, the issues fixed, and the protocol a human reviewer must still
complete with real assistive technology before the release gate can pass. No screen-reader,
switch-control, or other real-AT user session, and no human signoff, is claimed here.

## 1. Surfaces in scope

| Surface | Implementation | Adapter / activity | Integration point |
| --- | --- | --- | --- |
| Orientation probe | `components/session/orientation-probe.tsx`, `app/sessions/[id]/orientation-actions.ts` | `orientation_probe` | Diagnostic entry before the timed diagnostic starts (`app/sessions/[id]/page.tsx`) |
| Lesson extension | `components/session/lesson-extension.tsx`, `app/sessions/[id]/extension-actions.ts` | `lesson_extension` | Cleared lesson panel (`components/session/lesson-workbench.tsx`) |
| Opportunity-cost compare/mark slice | `components/prototype/opportunity-cost-prototype.tsx`, `…module.css`, `app/prototype/opportunity-cost/page.tsx` | `opportunity_cost_marker` | Prototype route |
| Integrated opportunity-cost repair | `components/session/opportunity-cost-repair.tsx`, `components/session/activity-frame.tsx`, `lib/server/opportunity-cost.ts`, `app/sessions/[id]/opportunity-cost-actions.ts` | `opportunity_cost_marker` (lesson/repair) | Ordinary session learn route (`app/sessions/[id]/page.tsx` via `components/session/lesson-workbench.tsx`) |
| Activity evidence and correction in Memory | `app/memory/page.tsx`, `app/memory/actions.ts` | Host inspection surface | `/memory` "What AlphaLearn noticed" |
| Orientation / extension integration in learner flows | Session page and lesson workbench wiring | Host flow | Diagnostic entry and cleared-node panel |

Existing response-check, explain, and game surfaces keep their established host shells and were
not changed by this review beyond the shared activity evidence names they record.

## 2. Method used for the automated pre-review

- Chromium accessibility tree inspection through CDP (`Accessibility.getFullAXTree`) for roles,
  accessible names, descriptions, states (`aria-pressed`, `aria-expanded`, `aria-current`),
  landmarks and heading structure at each stable activity state.
- Keyboard-only operation in Playwright: Tab order, Enter/Space activation, arrow-key marker
  movement, Escape-free disclosure operation, and focus location after stage changes, skips,
  submissions, case changes and reset.
- Reduced-motion emulation (`prefers-reduced-motion: reduce`) with computed `animation-name` and
  `transition-duration` checks, plus the global reduced-motion rule in `app/globals.css`.
- Narrow-viewport checks at 375 × 812 px for horizontal overflow, reflow and target size.
- Automated browser specs: `tests/e2e/accessibility.spec.ts`, orientation focus assertions in
  `tests/e2e/scope.spec.ts`, extension focus assertions and the integrated opportunity-cost
  repair keyboard/focus/announcement/equivalence assertions in `tests/e2e/diagnostic.spec.ts`.
- Adapter-contract assertions for keyboard, focus order, state announcements, text equivalent and
  reduced-motion declarations in `tests/unit/activity-contract.test.ts` and
  `tests/unit/activity-opportunity-cost.test.ts`.

## 3. Findings fixed during the review

1. **Duplicate main landmark in the slice.** The prototype page wrapped its content in `<main>`
   inside the app shell’s existing `<main>`. It now renders a `<div>`, leaving one main landmark.
2. **Focus lost on stage transitions.** Choosing an option, switching case, and “Start over” in
   the opportunity-cost slice left keyboard focus on unmounted or stale controls. Focus now moves
   to the updated stage heading (`tabIndex={-1}` with a visible focus outline), and “Start over”
   returns focus to the first-stage heading.
3. **Orientation completion had no deterministic announcement.** After choosing focus or skipping,
   focus now moves to the completion heading. The redundant `aria-live` on the completion panel was
   removed so screen readers do not announce the panel twice; the inline pending status remains.
4. **Lesson-extension state changes did not manage focus.** The submitted result heading now
   receives focus, skipping focuses the skipped-state paragraph itself (rather than a generic
   container), and “Share a connection after all” returns focus to the textarea. Feedback group
   labels use `h5` headings under the result heading.
5. **Repeated Memory controls lacked per-item context.** “Confirm”, “Dismiss pattern”, “Save
   correction”, and the correction-note field in each tentative-pattern row now reference that
   pattern’s summary through `aria-describedby`. The observation correction disclosure and submit
   button include the trace action in their accessible names, while the text field already had an
   action-specific label.
6. **Decorative and state-bearing graphics in the slice.** Decorative icons, links, separators and
   check marks are hidden from AT; the one-hour resource diagram has `role="img"` with a full text
   label; progress steps expose `aria-current` plus hidden “current step / done / upcoming” text;
   marker cards expose `aria-pressed` and name the marker position; format buttons expose
   `aria-pressed`; explanation and condition disclosures expose `aria-expanded`; feedback and
   preview/condition updates use `role="status"`/`aria-live="polite"` regions.
7. **Small reset target.** “Start over” was below the 24 × 24 CSS px minimum target size; it now
   has `min-height: 24px` with padding and keeps its focus outline.
8. **Fresh-start honesty in the UI.** Orientation and extension completion copy explicitly says a
   fresh-start session is not stored in learner memory, and does not offer a Memory inspection link.
9. **Lesson-extension route refresh removed after submit.** `submitExtensionAction` invalidated the
   session route while the client had already rendered the returned result; the refresh could
   replace the panel under focus and detach its controls. The action now returns the view without
   route invalidation, and the dynamic session page reloads persisted extension evidence on the
   next refresh or navigation.
10. **Integrated repair uses the shared accessible frame and labels fresh-session evidence.**
    The integrated route adds a labeled Purpose/Action/Consequence/Handoff description list, a
    polite handoff live region, and a keyboard-operable evidence/source/correction disclosure
    around the existing accessible board. Fresh-start sessions label activity evidence rows as
    not stored rather than showing an unlabeled row. The automated pre-review of this changed
    path found no additional blocking accessibility issue beyond the slice fixes above.

## 4. Per-surface result of the automated pre-review

| Surface | Automated result | Covered by |
| --- | --- | --- |
| Orientation probe | Controls are labelled buttons in a named group; completion/skip focus lands on the heading; skip is available before and independent of choices; pending/error regions are exposed; heading hierarchy and text-equivalent disclosure are present; no reduced-motion dependency. | `tests/e2e/scope.spec.ts`, `tests/e2e/diagnostic.spec.ts`, contract tests |
| Lesson extension | Optional section has an accessible name; textarea is labelled; skip focuses its own paragraph; result focuses its heading; feedback groups are headings with plain-text grounding; no gate-impacting or motion-only cue. | `tests/e2e/diagnostic.spec.ts`, contract tests |
| Opportunity-cost slice | Single main landmark; full keyboard path through choice, marker placement, arrow movement, case switch, text-equivalent toggle, explanation/why disclosures, and reset; focus is managed on stage/case changes; marker state is in name and `aria-pressed`; status announcements are separate from focus moves; reduced motion removes stage animation; no horizontal overflow at 375 px; reset target ≥ 24 px. | `tests/e2e/accessibility.spec.ts`, `tests/unit/activity-opportunity-cost.test.ts` |
| Integrated opportunity-cost repair | Reached through the ordinary session learn route; single main landmark; labeled activity frame and stage headings; keyboard-only choice moves focus to the updated stage heading; marker state in name/`aria-pressed`; ArrowRight moves marker and focus; status announcements and live handoff update together; Explanation/Why disclosures expose `aria-expanded`; text-equivalent view exposes the same chosen/left-behind relationship and marker; correction disclosure is keyboard-operable and keeps the first placement on record; Memory inspection link appears for stored evidence; repair target ≥ 24 px; reduced motion removes transitions; no horizontal overflow at 375 px. | `tests/e2e/diagnostic.spec.ts` (integrated repair and assistive-tech journey), `tests/unit/activity-opportunity-cost.test.ts`, `tests/unit/activity-server.test.ts` |
| Non-target fallback frame | Unrelated lessons keep the existing check/game route and show the compact Purpose/Action/Consequence/Handoff frame without any opportunity-cost metaphor or unavailable-activity claim. | `tests/e2e/diagnostic.spec.ts` (unrelated lesson journey) |
| Memory activity evidence | Single main landmark; labelled sections and headings; pattern review controls and correction fields have context; correction disclosure and save button include the trace action; explicit preferences are visible as text, not color-only; details are keyboard-operable. | `tests/e2e/accessibility.spec.ts` |
| Diagnostic / lesson integration | Orientation appears before the diagnostic-start control; after skip or choice, focus rests on the orientation confirmation heading and the diagnostic start remains reachable; extension appears only after a cleared node and before Continue; focus assertions cover skipped and submitted states. | `tests/e2e/scope.spec.ts`, `tests/e2e/diagnostic.spec.ts` |

These results are automated-browser evidence only. They do not replace listening to real
screen-reader output, testing switch/voice control, or observing learners using their own AT.

## 5. Human review still required (release blocker)

A human reviewer (or accessibility specialist) must complete and record the following before
the gate can pass. Use at least one desktop screen reader in each major platform family available
to the team (for example VoiceOver + Safari on macOS/iOS and NVDA + Firefox/Chrome on Windows),
plus keyboard-only and, where available, switch or voice control.

For every surface in §1, record:

1. **Announcements:** role, name, state, description and live-region updates are spoken clearly
   and not duplicated; orientation completion, extension result/skip, marker movement, case
   changes, the integrated repair frame's handoff update, and Memory review actions are reported
   in a sensible order.
2. **Focus and order:** focus is always visible and never lost; logical reading/tab order matches
   the visual order; focus returns as described in §3; no keyboard trap.
3. **Accessible-name/state fidelity:** visible labels match spoken names; pressed/expanded/current
   states are reported correctly; repeated Memory controls are distinguishable when heard out of
   context.
4. **Text equivalents:** the opportunity-cost diagram, progress steps, marker meaning, and
   orientation/extension copy are understandable without sight or color; text mode provides the
   same comparison and correction capability.
5. **Motion and zoom:** reduced-motion OS/browser setting removes non-essential motion; at 200%
   and 400% zoom / narrow width, controls remain reachable without two-dimensional scrolling (the
   slice currently checks 375 px reflow only).
6. **Fresh-start copy:** fresh-start sessions clearly state that orientation/extension and
   integrated repair responses are not stored in learner memory.

Signoff record to attach to this document: reviewer, date, AT/browser/OS versions, surfaces
tested, task script and observations, issues found with severity, fixes and re-test result.
Any keyboard, screen-reader or reduced-motion blocker blocks release; two independent reports
of the same confusion require a revision per the D8 rules in §7.7.

## 6. Reproduce the automated pre-review

With the dev server running (`next dev --webpack -p 3000` using `ALPHALEARN_DATA_DIR=./.tmp-e2e`,
`ALPHALEARN_SECRET_BACKEND=file`, `ALPHALEARN_CONFIG_DIR=./.tmp-e2e-config`):

```sh
npm run typecheck
npm test -- --run
npx playwright test
```

`tests/e2e/accessibility.spec.ts` appends temporary activity fixtures to
`.tmp-e2e/learner/activity/observations.jsonl` and restores the file afterward.
