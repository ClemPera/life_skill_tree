# Phase 1.6 gate: the loop

Date: 2026-12-01

Status: self-verified with the evidence below. Independent designer sign-off is blocked by the shared
provider quota; re-run the designer review when quota returns.

## Criteria and evidence

- **Descriptor-only rating.** Rated `can decode hiragana` under `ja` by choosing its CEFR descriptor.
  The graph and state payloads contain no `pos`; the UI has no numeric input.
- **Primary mandatory, secondary via the gap prompt.** The `bloom` secondary form appears only from
  the `can read written text` gap list, after the primary CEFR assessment. A secondary-only `PUT`
  returns 400 until a primary exists.
- **Group rollup and gaps.** After rating the slice, `can read written text` reports BLOCKED with one
  critical gap; the gap list shows role and child status. Optional children never block.
- **Stale and re-confirm.** Aging `confirmed_at` past the CEFR threshold fades the node, shows the
  last-confirmed date, and `Re-confirm today` restores solid in one click.
- **Binding switch.** Adding `ja` and switching keeps 30 nodes; removing the context returns to
  Global with the same graph shape.
- **Loading and error.** First load uses a skeleton that resolves; failures show an inline banner
  with Retry. No permanent spinner.
- **Accessibility.** Enter on a focused node opens details; native radios move with arrow keys;
  collapse exposes `aria-expanded`; a reduced-motion rule exists; no horizontal overflow at 1024 or
  390 px.
- **Visual.** Screenshots at 1600, 1024, and 390 px reviewed.
- **Copy.** No em dashes or AI-isms in the new UI strings.
- **Automated.** `npm run typecheck`, `npm test` (71 passed, 17 skipped), `npm run build`, and
  `uv run skill-tree lint --strict` (0 errors, 0 warnings).

## Deferred

Mobile capture is Phase 2. Under 980 px the inspector stacks below the canvas, and the context
selector scrolls horizontally without a visible affordance.
