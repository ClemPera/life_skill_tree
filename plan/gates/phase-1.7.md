# Phase 1.7 gate: breadth skeleton

Date: 2026-12-01

Status: passed. The oracle content review found title/semantic defects in two rounds; both rounds
were fixed and re-verified. The final review's sole remaining blocker was the `critical` role on the
chicken edge, which would have made meal preparation unsatisfiable for a vegetarian; it is now
`optional`, and the reviewer's stated pass condition (re-run lint and tests) is met.

## Criteria and evidence

- **All seven regions populated at skeleton depth.** `domestic`, `motor`, `knowledge`, `social`, and
  `creative` each carry three groups with three to five children and no descriptors. Language and
  Tool keep their Phase 1.2 depth. The database has 96 capabilities; 51 atoms are intentionally
  rung-less.
- **Atom titles satisfy rules 1-3.** The oracle checked every atom. Two rounds of reframing fixed
  relationship outcomes and habits that were not single-sitting observables:
  `can-start-a-conversation-with-a-stranger`, `can-send-a-check-in-message`,
  `can-review-notes-after-a-lecture`, `can-draw-a-concept-map`.
- **Rule 4 holds.** Every non-foundation atom's absence is plausible while its parent is present;
  no skeleton atom needed the `foundation` flag.
- **Binding-agnostic identity.** `can-play-a-song-on-guitar` became `can-play-a-song`, so the
  `guitar` binding stays a state on one node rather than a duplicated capability.
- **Cross-ladder and cross-region design.** Domestic uses `life_admin`, `motor`, `bloom`, and
  `social`; `can-fold-a-fitted-sheet` is motor-primary, `can-cook-chicken-until-it-is-safe-to-eat`
  is motor-primary with bloom secondary, and `can-book-a-doctor-appointment` adds social. Region
  selections are visible in the data: book appointment to Social, clean bathroom and fold sheet to
  Motor, cook chicken to Knowledge.
- **Edge semantics.** Optional roles keep groups from becoming false conjunctions. Story stages and
  parking use `part_of`; the false music-notation dependency on written text was removed.
- **Lint.** `uv run skill-tree lint --require-regions --strict` reports 0 errors, 0 warnings.
- **Pipeline tests.** `uv run pytest -q` reports 88 passed, 5 skipped.
- **Export roundtrip.** `apply`, `export` to a temp directory, then `lint --require-regions
  --strict` on the export reports 0/0 and preserves the rung-less atoms.
- **Canvas.** The app renders 96 nodes across 7 region bands. A rung-less atom explains that it
  cannot be rated yet; an authored atom still shows its descriptors; there are no console errors.
- **Clean state.** The dev database has 0 assessments and 0 user bindings.

## Deferred polish

Vague objects (`a heavy box`, `a length`, `a source`), the monthly-budget habit, and the
food-safety group fit are noted for deep authoring. None block the skeleton gate.
