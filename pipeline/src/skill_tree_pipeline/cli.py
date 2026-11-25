"""Command line entry point for the Skill Tree pipeline."""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

import psycopg

from .apply import apply
from .content import load
from .db import PipelineError, content_dir, database_url
from .export import export
from .lint import format_finding, lint
from .migrate import migrate
from .seed import seed


def _database_option(default: object) -> argparse.ArgumentParser:
    parent = argparse.ArgumentParser(add_help=False)
    parent.add_argument(
        "--database-url",
        default=default,
        help="Postgres connection URL (default: $DATABASE_URL or the local dev database).",
    )
    return parent


def _content_option(default: object) -> argparse.ArgumentParser:
    parent = argparse.ArgumentParser(add_help=False)
    parent.add_argument(
        "--content-dir",
        default=default,
        help="Directory of region JSON files (default: content/regions).",
    )
    return parent


def _strict_option(default: object) -> argparse.ArgumentParser:
    parent = argparse.ArgumentParser(add_help=False)
    parent.add_argument(
        "--strict",
        action="store_true",
        default=default,
        help="Treat lint warnings as errors.",
    )
    return parent


def _require_regions_option(default: object) -> argparse.ArgumentParser:
    parent = argparse.ArgumentParser(add_help=False)
    parent.add_argument(
        "--require-regions",
        action="store_true",
        default=default,
        help="Require every seeded region to have a content file with capabilities.",
    )
    return parent


def _allow_assessment_loss_option(default: object) -> argparse.ArgumentParser:
    parent = argparse.ArgumentParser(add_help=False)
    parent.add_argument(
        "--allow-assessment-loss",
        action="store_true",
        default=default,
        help="Delete assessments that reference content being removed.",
    )
    return parent


def _shared(default: object) -> list[argparse.ArgumentParser]:
    return [
        _database_option(default),
        _content_option(default),
        _strict_option(default),
    ]


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="skill-tree",
        description="Skill Tree content pipeline.",
        parents=[_database_option(None), _content_option(None), _strict_option(False)],
    )
    commands = parser.add_subparsers(dest="command", required=True)
    # SUPPRESS keeps a flag given before the subcommand instead of resetting it.
    commands.add_parser(
        "migrate",
        help="Apply db/migrations/*.sql in order.",
        parents=[_database_option(argparse.SUPPRESS)],
    )
    commands.add_parser(
        "seed",
        help="Upsert ladders, rungs, bindings and regions, then apply content.",
        parents=_shared(argparse.SUPPRESS) + [_allow_assessment_loss_option(False)],
    )
    commands.add_parser(
        "lint",
        help="Validate content against the seed constants (offline).",
        parents=[
            _content_option(argparse.SUPPRESS),
            _strict_option(argparse.SUPPRESS),
            _require_regions_option(False),
        ],
    )
    commands.add_parser(
        "apply",
        help="Write content to the database atomically.",
        parents=_shared(argparse.SUPPRESS) + [_allow_assessment_loss_option(False)],
    )
    commands.add_parser(
        "export",
        help="Write deterministic region JSON files from the database.",
        parents=_shared(argparse.SUPPRESS),
    )
    return parser


def _run_lint(directory: Path, strict: bool, require_regions: bool) -> int:
    findings = lint(load(directory), require_regions=require_regions)
    for finding in findings:
        print(format_finding(finding))
    errors = sum(1 for finding in findings if finding.severity == "error")
    warnings = len(findings) - errors
    print(f"{errors} error(s), {warnings} warning(s)")
    return 1 if errors or (strict and warnings) else 0


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    url = database_url(args.database_url)
    directory = Path(args.content_dir) if args.content_dir else content_dir()
    try:
        if args.command == "migrate":
            migrate(url)
        elif args.command == "lint":
            return _run_lint(directory, args.strict, args.require_regions)
        elif args.command == "seed":
            seed(url)
            apply(url, load(directory), allow_assessment_loss=args.allow_assessment_loss)
            print("applied content")
        elif args.command == "apply":
            apply(url, load(directory), allow_assessment_loss=args.allow_assessment_loss)
            print("applied content")
        elif args.command == "export":
            count = export(url, directory)
            print(f"wrote {count} region file(s) to {directory}")
    except PipelineError as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 1
    except psycopg.Error as exc:
        print(f"database error: {exc}", file=sys.stderr)
        return 1
    return 0
