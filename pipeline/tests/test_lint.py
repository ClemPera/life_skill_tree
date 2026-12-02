"""Lint rules for v2 content."""

from __future__ import annotations

import pytest

from support import (
    branch,
    capability,
    codes,
    content,
    domain,
    edge,
    errors,
    ladder,
    rung,
    template,
    warnings,
)
from skill_tree_pipeline.lint import lint


def base_content():
    return content(
        domains=(domain(),),
        templates=(template(),),
        branches=(branch(),),
        capabilities=(
            capability("can-read-a-book"),
            capability("can-hold-a-conversation", kind="group", template_id="language.natural"),
            capability(
                "can-order-food",
                template_id="language.natural",
                edges=(edge("can-hold-a-conversation"),),
            ),
        ),
    )


def test_clean_content_has_no_findings() -> None:
    assert lint(base_content()) == []


def test_valid_variants_have_no_findings() -> None:
    value = base_content()
    value = content(
        domains=value.domains,
        templates=value.templates,
        branches=(
            branch("language/japanese"),
            branch(
                "language/japanese/script",
                parent_id="language/japanese",
                template_id="language.script.japanese",
                label="Script",
            ),
        ),
        capabilities=(
            *value.capabilities,
            capability(
                "can-decode-hiragana",
                template_id="language.script.japanese",
                domains=("knowledge",),
            ),
            capability(
                "can-explain-script",
                domain_id="knowledge",
                template_id=None,
            ),
        ),
    )
    value = content(
        domains=(domain(), domain("knowledge")),
        templates=(template(), template("language.script.japanese")),
        branches=value.branches,
        capabilities=value.capabilities,
    )
    findings = lint(value)
    assert errors(findings) == []
    assert codes(findings) == set()


def test_duplicate_domain() -> None:
    findings = lint(content(domains=(domain(), domain()), capabilities=(capability(),)))
    assert "domain-duplicate" in codes(findings)


def test_domain_name_empty() -> None:
    findings = lint(content(domains=(domain(name=""),), capabilities=(capability(),)))
    assert "domain-name-empty" in codes(findings)


def test_domain_empty_warns() -> None:
    findings = lint(content(domains=(domain("knowledge"),), capabilities=(capability(),)))
    assert "domain-empty" in codes(findings)


def test_template_id_format() -> None:
    findings = lint(
        content(
            templates=(template("natural"),),
            capabilities=(capability(template_id="natural"),),
        )
    )
    assert "template-id-format" in codes(findings)


def test_template_domain_unknown() -> None:
    findings = lint(
        content(
            templates=(template(domain_id="tool"),),
            capabilities=(capability(template_id="language.natural"),),
        )
    )
    assert "template-domain" in codes(findings)


def test_template_empty_warns() -> None:
    findings = lint(content(templates=(template(),), capabilities=(capability(),)))
    assert "template-empty" in codes(findings)


def test_branch_parent_unknown() -> None:
    findings = lint(
        content(
            branches=(branch("language/japanese/script", parent_id="language/nope"),),
            capabilities=(capability(),),
        )
    )
    assert "branch-parent" in codes(findings)


def test_branch_parent_domain_mismatch() -> None:
    findings = lint(
        content(
            domains=(domain(), domain("knowledge")),
            branches=(
                branch("language/japanese"),
                branch(
                    "language/japanese/script",
                    parent_id="language/japanese",
                    domain_id="knowledge",
                ),
            ),
            capabilities=(capability(),),
        )
    )
    assert "branch-parent-domain" in codes(findings)


def test_branch_template_unknown() -> None:
    findings = lint(
        content(
            branches=(branch(template_id="language.nope"),),
            capabilities=(capability(),),
        )
    )
    assert "branch-template" in codes(findings)


def test_branch_child_template_unknown() -> None:
    findings = lint(
        content(
            branches=(branch(default_child_template_id="language.nope"),),
            capabilities=(capability(),),
        )
    )
    assert "branch-child-template" in codes(findings)


def test_capability_duplicate() -> None:
    findings = lint(content(capabilities=(capability(), capability())))
    assert "cap-duplicate" in codes(findings)


def test_capability_id_format() -> None:
    findings = lint(content(capabilities=(capability("read-a-book"),)))
    assert "cap-id-format" in codes(findings)


def test_capability_kind() -> None:
    findings = lint(content(capabilities=(capability(kind="skill"),)))
    assert "cap-kind" in codes(findings)


def test_capability_title_empty() -> None:
    findings = lint(content(capabilities=(capability(title=""),)))
    assert "cap-title-empty" in codes(findings)


def test_capability_title_level() -> None:
    findings = lint(content(capabilities=(capability(title="can read at level 3"),)))
    assert "cap-title-level" in codes(findings)


@pytest.mark.parametrize("value", [0, -1, "soon", True])
def test_stale_after_must_be_positive_int_or_null(value: object) -> None:
    findings = lint(content(capabilities=(capability(stale_after=value),)))  # type: ignore[arg-type]
    assert "cap-stale-after" in codes(findings)


def test_stale_after_accepts_null_and_positive_int() -> None:
    assert "cap-stale-after" not in codes(
        lint(content(capabilities=(capability(stale_after=None),)))
    )
    assert "cap-stale-after" not in codes(
        lint(content(capabilities=(capability(stale_after=24),)))
    )


def test_capability_unknown_domain() -> None:
    findings = lint(content(capabilities=(capability(domain_id="tool"),)))
    assert "cap-domain" in codes(findings)


def test_capability_unknown_template() -> None:
    findings = lint(content(capabilities=(capability(template_id="language.nope"),)))
    assert "cap-template" in codes(findings)


def test_capability_membership_unknown() -> None:
    findings = lint(content(capabilities=(capability(domains=("tool",)),)))
    assert "cap-membership" in codes(findings)


def test_capability_membership_home_warns() -> None:
    findings = lint(content(capabilities=(capability(domains=("language",)),)))
    assert "cap-membership-home" in codes(findings)


def test_at_least_one_ladder_is_required() -> None:
    findings = lint(content(capabilities=(capability(ladders=()),)))
    assert "cap-ladders-empty" in codes(findings)


def test_exactly_one_primary_ladder() -> None:
    findings = lint(
        content(
            capabilities=(
                capability(ladders=(ladder(is_primary=False),)),
            )
        )
    )
    assert "cap-primary-count" in codes(findings)


def test_duplicate_ladder_ids() -> None:
    findings = lint(content(capabilities=(capability(ladders=(ladder(), ladder())),)))
    assert "cap-ladder-duplicate" in codes(findings)


def test_ladder_id_must_be_seeded() -> None:
    findings = lint(content(capabilities=(capability(ladders=(ladder("nope"),)),)))
    assert "cap-ladder-unknown" in codes(findings)


def test_rung_position_must_exist_on_ladder() -> None:
    findings = lint(content(capabilities=(capability(ladders=(ladder(rungs=(rung(9),)),)),)))
    assert "cap-rung-pos" in codes(findings)


def test_duplicate_rung_positions() -> None:
    findings = lint(
        content(capabilities=(capability(ladders=(ladder(rungs=(rung(3), rung(3))),)),))
    )
    assert "cap-rung-duplicate" in codes(findings)


def test_descriptor_must_be_non_empty() -> None:
    findings = lint(
        content(capabilities=(capability(ladders=(ladder(rungs=(rung(3, ""),)),)),))
    )
    assert "cap-rung-empty" in codes(findings)


def test_descriptor_must_not_name_a_level_number() -> None:
    findings = lint(
        content(
            capabilities=(capability(ladders=(ladder(rungs=(rung(3, "reads at level 3"),)),)),)
        )
    )
    assert "cap-rung-level" in codes(findings)


def test_descriptor_must_not_use_seeded_rung_label() -> None:
    findings = lint(
        content(
            capabilities=(capability(ladders=(ladder(rungs=(rung(3, "reaches B1 reading"),)),)),)
        )
    )
    assert "cap-rung-label" in codes(findings)


def test_edge_kind_and_role() -> None:
    findings = lint(
        content(
            capabilities=(
                capability("can-a", edges=(edge("can-b", kind="nope"),)),
                capability("can-b"),
            )
        )
    )
    assert "edge-kind" in codes(findings)
    findings = lint(
        content(
            capabilities=(
                capability("can-a", edges=(edge("can-b", role="nope"),)),
                capability("can-b"),
            )
        )
    )
    assert "edge-role" in codes(findings)


def test_edge_target_must_exist() -> None:
    findings = lint(content(capabilities=(capability(edges=(edge("can-nope"),)),)))
    assert "edge-target" in codes(findings)


def test_no_self_edge() -> None:
    findings = lint(content(capabilities=(capability(edges=(edge("can-read-a-book"),)),)))
    assert "edge-self" in codes(findings)


def test_duplicate_edges_rejected() -> None:
    findings = lint(
        content(
            capabilities=(
                capability("can-a", edges=(edge("can-b"), edge("can-b"))),
                capability("can-b"),
            )
        )
    )
    assert "edge-duplicate" in codes(findings)


def test_composition_cannot_cross_templates() -> None:
    findings = lint(
        content(
            templates=(template(), template("language.script.japanese")),
            capabilities=(
                capability("can-a", template_id="language.natural", edges=(edge("can-b"),)),
                capability("can-b", template_id="language.script.japanese"),
            ),
        )
    )
    assert "edge-scope" in codes(findings)


def test_shared_composition_cannot_cross_domains() -> None:
    findings = lint(
        content(
            domains=(domain(), domain("knowledge")),
            capabilities=(
                capability("can-a", edges=(edge("can-b"),)),
                capability("can-b", domain_id="knowledge"),
            ),
        )
    )
    assert "edge-shared-domain" in codes(findings)


def test_composition_target_must_be_group() -> None:
    findings = lint(
        content(
            capabilities=(
                capability("can-a", edges=(edge("can-b"),)),
                capability("can-b"),
            )
        )
    )
    assert "edge-atom-container" in codes(findings)


def test_group_without_children_warns() -> None:
    findings = lint(content(capabilities=(capability("can-a", kind="group"),)))
    assert "group-empty" in codes(findings)


def test_warning_is_not_an_error() -> None:
    findings = lint(content(capabilities=(capability("can-a", kind="group"),)))
    assert errors(findings) == []
    assert warnings(findings)
