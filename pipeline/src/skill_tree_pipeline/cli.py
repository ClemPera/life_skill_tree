"""Command line entry point for the Skill Tree pipeline."""

from __future__ import annotations

import argparse
import sys

import psycopg

from .db import PipelineError, database_url
from .migrate import migrate
from .seed import seed


def _database_option(default: str | None) -> argparse.ArgumentParser:
    parent = argparse.ArgumentParser(add_help=False)
    parent.add_argument(
        "--database-url",
        default=default,
        help="Postgres connection URL (default: $DATABASE_URL or the local dev database).",
    )
    return parent


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="skill-tree",
        description="Skill Tree content pipeline.",
        parents=[_database_option(None)],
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
        help="Upsert ladders, rungs, bindings and regions.",
        parents=[_database_option(argparse.SUPPRESS)],
    )
    return parser


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    url = database_url(args.database_url)
    try:
        if args.command == "migrate":
            migrate(url)
        else:
            seed(url)
    except PipelineError as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 1
    except psycopg.Error as exc:
        print(f"database error: {exc}", file=sys.stderr)
        return 1
    return 0
