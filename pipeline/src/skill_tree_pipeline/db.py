"""Database URL resolution and connection helpers."""

from __future__ import annotations

import os
from pathlib import Path

import psycopg

DEFAULT_DATABASE_URL = "postgresql://skill_tree:skill_tree@localhost:5432/skill_tree"


class PipelineError(Exception):
    """Raised for pipeline failures that should exit non-zero."""


def database_url(explicit: str | None = None) -> str:
    """Resolve the URL from the flag, then DATABASE_URL, then the local default."""
    return explicit or os.environ.get("DATABASE_URL") or DEFAULT_DATABASE_URL


def connect(url: str) -> psycopg.Connection:
    return psycopg.connect(url)


def migrations_dir() -> Path:
    return Path(__file__).resolve().parents[3] / "db" / "migrations"


def content_dir() -> Path:
    return Path(__file__).resolve().parents[3] / "content" / "regions"
