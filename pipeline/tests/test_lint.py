"""One positive and negative case for every lint rule."""

from __future__ import annotations

import pytest

from support import (
    capability,
    codes,
    content,
    content_file,
    edge,
    errors,
    ladder,
    region,
    rung,
    warnings,
)
from skill_tree_pipeline.lint import SKELETON_REGIONS, lint
from skill_tree_pipeline.seed_data import REGIONS


def lint_one(*capabilities):  # type: ignore[no-untyped-def]
    return lint(content(content_file(capabilities=tuple(capabilities))))


def test_clean_content_has_no_findings() -> None:
    parent = capability(cid="can-read", kind="group", verb="read", obj="written material")
    first = capability(cid="can-read-a-book", edges=(edge("can-read"),))
    second = capability(cid="can-read-a-poem", obj="a poem", edges=(edge("can-read"),))

    findings = lint(content(content_file(capabilities=(parent, first, second))))

    assert findings == []


def test_valid_variants_have_no_findings() -> None:
    parent = capability(cid="can-read", kind="group", verb="read", obj="written material")
    conditioned = capability(
        cid="can-read-aloud",
        verb="read",
        obj="a paragraph",
        conditions="given time",
        edges=(edge("can-read"),),
    )
    foundation = capability(
        cid="can-wash-hands",
        verb="wash",
        obj="hands",
        foundation=True,
        ladders=(ladder(rungs=(rung(1, "washes hands with soap"),)),),
    )
    cross_region = capability(
        cid="can-use-a-lathe",
        verb="use",
        obj="a lathe",
        regions=("language", "tool"),
        ladders=(
            ladder("cefr", True, (rung(3), rung(4))),
            ladder("tool", False, (rung(1, "uses a lathe with guidance"),)),
        ),
        edges=(edge("can-read"), edge("can-read", kind="suggests", binding_id="ja")),
    )

    findings = lint(
        content(content_file(capabilities=(parent, conditioned, foundation, cross_region)))
    )

    assert findings == []


# --- file and region metadata -------------------------------------------------


def test_file_stem_must_match_region_id() -> None:
    findings = lint(content(content_file(stem="wrong", reg=region("language"))))
    assert "file-stem" in codes(findings)


def test_file_stem_matches_region_id() -> None:
    findings = lint(content(content_file(stem="language", reg=region("language"))))
    assert "file-stem" not in codes(findings)


def test_region_id_must_be_non_empty() -> None:
    findings = lint(content(content_file(stem="", reg=region(""))))
    assert "region-id-empty" in codes(findings)


def test_region_name_must_be_non_empty() -> None:
    findings = lint(content(content_file(reg=region("language", name=""))))
    assert "region-name-empty" in codes(findings)


# --- capability identity ------------------------------------------------------


def test_capability_id_format() -> None:
    findings = lint_one(capability(cid="read-a-book"))
    assert "cap-id-format" in codes(findings)


def test_capability_id_format_accepts_can_prefix() -> None:
    findings = lint_one(capability(cid="can-read-a-book"))
    assert "cap-id-format" not in codes(findings)


def test_capability_id_unique_across_files() -> None:
    first = content_file("language", region("language"), (capability(),))
    second = content_file("tool", region("tool"), (capability(regions=("tool",)),))
    findings = lint(content(first, second))
    assert "cap-id-duplicate" in codes(findings)


def test_capability_kind_must_be_atom_or_group() -> None:
    findings = lint_one(capability(kind="task"))
    assert "cap-kind" in codes(findings)


def test_capability_title_must_match_verb_and_object() -> None:
    findings = lint_one(capability(title="read a book"))
    assert "cap-title" in codes(findings)


def test_capability_title_with_conditions() -> None:
    findings = lint_one(capability(conditions="given time"))
    assert "cap-title" not in codes(findings)


def test_capability_verb_must_be_one_token() -> None:
    findings = lint_one(capability(verb="read aloud"))
    assert "cap-verb" in codes(findings)


def test_capability_object_must_be_non_empty() -> None:
    findings = lint_one(capability(obj=""))
    assert "cap-object" in codes(findings)


# --- stale_after --------------------------------------------------------------


@pytest.mark.parametrize("value", [0, -1, True, "24 months", 1.5])
def test_stale_after_must_be_positive_int_or_null(value: object) -> None:
    findings = lint_one(capability(stale_after=value))  # type: ignore[arg-type]
    assert "stale-after" in codes(findings)


@pytest.mark.parametrize("value", [None, 1, 24])
def test_stale_after_accepts_null_and_positive_int(value: int | None) -> None:
    findings = lint_one(capability(stale_after=value))
    assert "stale-after" not in codes(findings)


# --- ladders ------------------------------------------------------------------


def test_at_least_one_ladder_is_required() -> None:
    findings = lint_one(capability(ladders=()))
    assert "ladder-missing" in codes(findings)


def test_exactly_one_primary_ladder() -> None:
    findings = lint_one(
        capability(
            ladders=(
                ladder("cefr", True, (rung(3),)),
                ladder("bloom", True, (rung(1, "names the parts"),)),
            )
        )
    )
    assert "ladder-primary" in codes(findings)


def test_duplicate_ladder_ids() -> None:
    findings = lint_one(
        capability(
            ladders=(
                ladder("cefr", True, (rung(3), rung(4))),
                ladder("cefr", False, (rung(3),)),
            )
        )
    )
    assert "ladder-duplicate" in codes(findings)


def test_ladder_id_must_be_seeded() -> None:
    findings = lint_one(capability(ladders=(ladder("nope", rungs=(rung(1), rung(2))),)))
    assert "ladder-unknown" in codes(findings)


def test_rung_position_must_exist_on_ladder() -> None:
    findings = lint_one(capability(ladders=(ladder(rungs=(rung(3), rung(9))),)))
    assert "ladder-pos" in codes(findings)


def test_rungs_must_be_ascending_and_unique() -> None:
    findings = lint_one(capability(ladders=(ladder(rungs=(rung(4), rung(3))),)))
    assert "ladder-rung-order" in codes(findings)


# --- rung counts --------------------------------------------------------------


def test_non_foundation_atom_needs_two_primary_rungs() -> None:
    findings = lint_one(capability(ladders=(ladder(rungs=(rung(3),)),)))
    assert "atom-rungs" in codes(findings)


def test_atom_rungs_only_count_the_primary_ladder() -> None:
    findings = lint_one(
        capability(
            ladders=(
                ladder("cefr", True, ()),
                ladder("bloom", False, (rung(1, "names the parts"), rung(2, "explains the parts"))),
            )
        )
    )
    assert "atom-rungs" in codes(findings)


def test_atom_with_two_primary_rungs_is_fine() -> None:
    findings = lint_one(
        capability(
            ladders=(
                ladder("cefr", True, (rung(3), rung(4))),
                ladder("bloom", False, (rung(1, "names the parts"),)),
            )
        )
    )
    assert "atom-rungs" not in codes(findings)


def test_foundation_atom_needs_one_primary_rung() -> None:
    findings = lint_one(
        capability(
            foundation=True,
            ladders=(
                ladder("cefr", True, ()),
                ladder("bloom", False, (rung(1, "names the parts"),)),
            ),
        )
    )
    assert "foundation-rungs" in codes(findings)


def test_foundation_atom_with_one_primary_rung_is_fine() -> None:
    findings = lint_one(
        capability(foundation=True, ladders=(ladder(rungs=(rung(3),)),))
    )
    assert "foundation-rungs" not in codes(findings)


def test_group_must_have_zero_rungs() -> None:
    findings = lint_one(capability(kind="group", ladders=(ladder(rungs=(rung(3),)),)))
    assert "group-rungs" in codes(findings)


def test_skeleton_region_atom_needs_no_rungs() -> None:
    findings = lint(
        content(
            content_file(
                stem="domestic",
                reg=region("domestic"),
                capabilities=(
                    capability(
                        cid="can-fold-a-fitted-sheet",
                        verb="fold",
                        obj="a fitted sheet",
                        regions=("domestic",),
                        ladders=(ladder("life_admin", True, ()),),
                    ),
                ),
            )
        )
    )
    assert "atom-rungs" not in codes(findings)


def test_skeleton_region_still_validates_present_rungs() -> None:
    findings = lint(
        content(
            content_file(
                stem="domestic",
                reg=region("domestic"),
                capabilities=(
                    capability(
                        cid="can-fold-a-fitted-sheet",
                        verb="fold",
                        obj="a fitted sheet",
                        regions=("domestic",),
                        ladders=(ladder("life_admin", True, (rung(3, "   "),)),),
                    ),
                ),
            )
        )
    )
    assert "descriptor-empty" in codes(findings)


def test_skeleton_region_group_still_needs_no_rungs() -> None:
    findings = lint(
        content(
            content_file(
                stem="domestic",
                reg=region("domestic"),
                capabilities=(
                    capability(
                        cid="can-run-a-household",
                        kind="group",
                        verb="run",
                        obj="a household",
                        regions=("domestic",),
                        ladders=(ladder("life_admin", True, (rung(3),)),),
                    ),
                ),
            )
        )
    )
    assert "group-rungs" in codes(findings)


def test_skeleton_region_foundation_atom_needs_no_rungs() -> None:
    findings = lint(
        content(
            content_file(
                stem="domestic",
                reg=region("domestic"),
                capabilities=(
                    capability(
                        cid="can-wash-hands",
                        verb="wash",
                        obj="hands",
                        foundation=True,
                        regions=("domestic",),
                        ladders=(ladder("life_admin", True, ()),),
                    ),
                ),
            )
        )
    )
    assert "foundation-rungs" not in codes(findings)


def test_skeleton_regions_are_pinned() -> None:
    assert SKELETON_REGIONS == {"domestic", "motor", "knowledge", "social", "creative"}


# --- descriptors --------------------------------------------------------------


def test_descriptor_must_be_non_empty() -> None:
    findings = lint_one(capability(ladders=(ladder(rungs=(rung(3, "   "), rung(4))),)))
    assert "descriptor-empty" in codes(findings)


def test_descriptor_must_not_name_a_level_number() -> None:
    findings = lint_one(capability(ladders=(ladder(rungs=(rung(3, "Level 3 reader"), rung(4))),)))
    assert "descriptor-level" in codes(findings)


def test_descriptor_without_level_number_is_fine() -> None:
    findings = lint_one(capability(ladders=(ladder(rungs=(rung(3, "reads a short book"), rung(4))),)))
    assert "descriptor-level" not in codes(findings)


def test_descriptor_must_not_use_seeded_rung_label() -> None:
    findings = lint_one(capability(ladders=(ladder(rungs=(rung(3, "reads at B1"), rung(4))),)))
    assert "descriptor-label" in codes(findings)


def test_descriptor_label_check_is_case_insensitive() -> None:
    findings = lint_one(capability(ladders=(ladder(rungs=(rung(3, "reads at b1"), rung(4))),)))
    assert "descriptor-label" in codes(findings)


def test_descriptor_label_must_match_a_whole_word() -> None:
    findings = lint_one(capability(ladders=(ladder(rungs=(rung(3, "reads a B1x text"), rung(4))),)))
    assert "descriptor-label" not in codes(findings)


# --- flags --------------------------------------------------------------------


def test_foundation_only_on_atoms() -> None:
    findings = lint_one(capability(kind="group", foundation=True))
    assert "foundation-kind" in codes(findings)


# --- regions ------------------------------------------------------------------


def test_regions_must_be_non_empty() -> None:
    findings = lint_one(capability(regions=()))
    assert "regions-empty" in codes(findings)


def test_regions_must_be_unique() -> None:
    findings = lint_one(capability(regions=("language", "language")))
    assert "regions-duplicate" in codes(findings)


def test_regions_first_entry_is_home() -> None:
    findings = lint_one(capability(regions=("tool",)))
    assert "region-home" in codes(findings)


def test_home_must_be_earliest_seeded_region() -> None:
    findings = lint(
        content(
            content_file(
                stem="tool",
                reg=region("tool"),
                capabilities=(capability(regions=("tool", "language")),),
            )
        )
    )
    assert "region-home" in codes(findings)


def test_regions_must_be_seeded() -> None:
    findings = lint_one(capability(regions=("language", "nope")))
    assert "region-unknown" in codes(findings)


def test_require_regions_flags_missing_regions() -> None:
    findings = lint(content(content_file(capabilities=(capability(),))), require_regions=True)
    assert "region-uncovered" in codes(findings)


def test_require_regions_is_off_by_default() -> None:
    findings = lint(content(content_file(capabilities=(capability(),))))
    assert "region-uncovered" not in codes(findings)


def test_require_regions_accepts_full_coverage() -> None:
    files = tuple(
        content_file(
            seed_region.id,
            region(seed_region.id),
            (capability(cid=f"can-read-book-{seed_region.id}", regions=(seed_region.id,)),),
        )
        for seed_region in REGIONS
    )

    findings = lint(content(*files), require_regions=True)

    assert "region-uncovered" not in codes(findings)
    assert findings == []


# --- edges --------------------------------------------------------------------


def target() -> object:
    return capability(cid="can-write-a-letter", verb="write", obj="a letter")


def test_edge_kind_must_be_allowed() -> None:
    source = capability(edges=(edge("can-write-a-letter", kind="contains"),))
    assert "edge-kind" in codes(lint_one(source, target()))


def test_edge_role_must_be_allowed() -> None:
    source = capability(edges=(edge("can-write-a-letter", role="maybe"),))
    assert "edge-role" in codes(lint_one(source, target()))


def test_edge_binding_must_be_seeded() -> None:
    source = capability(edges=(edge("can-write-a-letter", binding_id="nope"),))
    assert "edge-binding" in codes(lint_one(source, target()))


def test_edge_target_must_exist() -> None:
    findings = lint_one(capability(edges=(edge("can-missing"),)))
    assert "edge-dst" in codes(findings)


def test_no_self_edge() -> None:
    findings = lint_one(capability(edges=(edge("can-read-a-book"),)))
    assert "edge-self" in codes(findings)


def test_duplicate_edges_rejected() -> None:
    source = capability(edges=(edge("can-write-a-letter"), edge("can-write-a-letter")))
    assert "edge-duplicate" in codes(lint_one(source, target()))


def test_bound_and_generic_edge_overlap_rejected() -> None:
    source = capability(
        edges=(edge("can-write-a-letter"), edge("can-write-a-letter", binding_id="ja"))
    )
    assert "edge-binding-overlap" in codes(lint_one(source, target()))


def test_distinct_bound_edges_are_fine() -> None:
    source = capability(
        edges=(
            edge("can-write-a-letter", binding_id="ja"),
            edge("can-write-a-letter", binding_id="ru"),
        )
    )
    findings = codes(lint_one(source, target()))
    assert "edge-duplicate" not in findings
    assert "edge-binding-overlap" not in findings


def test_composition_target_must_be_group() -> None:
    source = capability(edges=(edge("can-write-a-letter"),))
    assert "edge-target-group" in codes(lint_one(source, target()))


def test_composition_target_group_is_fine() -> None:
    parent = capability(cid="can-read", kind="group", verb="read", obj="written material")
    child = capability(edges=(edge("can-read"),))
    assert "edge-target-group" not in codes(lint_one(parent, child))


def test_graph_must_be_acyclic_across_all_kinds() -> None:
    first = capability(
        cid="can-read", kind="group", verb="read", obj="texts", edges=(edge("can-write"),)
    )
    second = capability(
        cid="can-write", kind="group", verb="write", obj="texts", edges=(edge("can-read"),)
    )
    assert "graph-cycle" in codes(lint_one(first, second))


def test_requires_cycle_is_detected() -> None:
    first = capability(cid="can-read-a-book", edges=(edge("can-write-a-letter", kind="requires"),))
    second = capability(
        cid="can-write-a-letter",
        verb="write",
        obj="a letter",
        edges=(edge("can-read-a-book", kind="requires"),),
    )
    assert "graph-cycle" in codes(lint_one(first, second))


# --- group arity --------------------------------------------------------------


def test_group_without_children_errors() -> None:
    group = capability(cid="can-read", kind="group", verb="read", obj="written material")
    findings = lint_one(group)
    assert "group-empty" in codes(findings)


def test_group_with_one_child_warns() -> None:
    group = capability(cid="can-read", kind="group", verb="read", obj="written material")
    child = capability(edges=(edge("can-read"),))
    findings = lint_one(group, child)
    assert "group-single-child" in codes(findings)
    assert warnings(findings)


def test_group_with_two_children_is_fine() -> None:
    group = capability(cid="can-read", kind="group", verb="read", obj="written material")
    first = capability(cid="can-read-a-book", edges=(edge("can-read"),))
    second = capability(cid="can-read-a-poem", obj="a poem", edges=(edge("can-read"),))
    findings = lint_one(group, first, second)
    assert "group-empty" not in codes(findings)
    assert "group-single-child" not in codes(findings)


# --- warnings -----------------------------------------------------------------


def test_atom_title_with_and_warns() -> None:
    findings = lint_one(capability(obj="a book and a letter"))
    assert "atom-title-and" in codes(findings)
    assert warnings(findings)
    assert not errors(findings)


def test_atom_title_without_and_does_not_warn() -> None:
    findings = lint_one(capability(obj="a book"))
    assert "atom-title-and" not in codes(findings)


def test_atom_implied_by_parent_warns() -> None:
    parent = capability(cid="can-read", kind="group", verb="read", obj="written material")
    child = capability(cid="can-read-material", verb="read", obj="material", edges=(edge("can-read"),))
    findings = lint_one(parent, child)
    assert "atom-implied" in codes(findings)
    assert warnings(findings)
    assert not errors(findings)


def test_atom_not_implied_by_parent_does_not_warn() -> None:
    parent = capability(cid="can-read", kind="group", verb="read", obj="written material")
    child = capability(cid="can-read-a-poem", verb="read", obj="a poem", edges=(edge("can-read"),))
    findings = lint_one(parent, child)
    assert "atom-implied" not in codes(findings)
