"""Flag parsing accepts options on either side of the subcommand."""

from __future__ import annotations

from skill_tree_pipeline.cli import build_parser


def test_lint_flags_before_subcommand() -> None:
    args = build_parser().parse_args(["--content-dir", "x", "--strict", "lint"])

    assert args.command == "lint"
    assert args.content_dir == "x"
    assert args.strict is True


def test_lint_flags_after_subcommand() -> None:
    args = build_parser().parse_args(["lint", "--content-dir", "x", "--strict"])

    assert args.command == "lint"
    assert args.content_dir == "x"
    assert args.strict is True


def test_flags_default_off() -> None:
    args = build_parser().parse_args(["lint"])

    assert args.content_dir is None
    assert args.strict is False


def test_database_url_after_subcommand() -> None:
    args = build_parser().parse_args(["apply", "--database-url", "postgresql://example/db"])

    assert args.database_url == "postgresql://example/db"


def test_require_regions_flag() -> None:
    args = build_parser().parse_args(["lint", "--require-regions"])

    assert args.require_regions is True
    assert build_parser().parse_args(["lint"]).require_regions is False


def test_allow_assessment_loss_flag() -> None:
    args = build_parser().parse_args(["apply", "--allow-assessment-loss"])

    assert args.allow_assessment_loss is True
    assert build_parser().parse_args(["apply"]).allow_assessment_loss is False
    assert build_parser().parse_args(["seed"]).allow_assessment_loss is False
