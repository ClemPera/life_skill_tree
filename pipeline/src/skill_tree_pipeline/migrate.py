"""Apply SQL migrations once each, guarded by checksums and an advisory lock."""

from __future__ import annotations

import hashlib
from pathlib import Path

import psycopg

from .db import PipelineError, connect, database_url, migrations_dir

ADVISORY_LOCK_KEY = 918_273_645

CREATE_TABLE_SQL = """
create table if not exists schema_migration (
  filename   text primary key,
  checksum   text not null,
  applied_at timestamptz not null default now()
)
"""


def checksum(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def recorded_checksums(conn: psycopg.Connection) -> dict[str, str]:
    with conn.cursor() as cur:
        cur.execute("select filename, checksum from schema_migration")
        return {name: digest for name, digest in cur.fetchall()}


def apply_file(conn: psycopg.Connection, path: Path, digest: str) -> None:
    with conn.transaction():
        conn.execute(path.read_text(encoding="utf-8"))
        conn.execute(
            "insert into schema_migration (filename, checksum) values (%s, %s)",
            (path.name, digest),
        )


def migrate(url: str | None = None) -> tuple[int, int]:
    url = database_url(url)
    files = sorted(migrations_dir().glob("*.sql"))
    applied = 0
    skipped = 0
    with connect(url) as conn:
        conn.autocommit = True
        if not conn.execute("select pg_try_advisory_lock(%s)", (ADVISORY_LOCK_KEY,)).fetchone()[0]:
            raise PipelineError("another migrate is already running (advisory lock is held)")
        try:
            conn.execute(CREATE_TABLE_SQL)
            recorded = recorded_checksums(conn)
            missing = set(recorded) - {path.name for path in files}
            if missing:
                raise PipelineError(
                    "applied migration(s) missing from disk: " + ", ".join(sorted(missing))
                )
            for path in files:
                digest = checksum(path)
                previous = recorded.get(path.name)
                if previous is not None:
                    if previous != digest:
                        raise PipelineError(
                            f"{path.name} changed after it was applied "
                            f"(recorded {previous[:12]}, now {digest[:12]}); "
                            "edit it with a new migration instead"
                        )
                    skipped += 1
                    continue
                apply_file(conn, path, digest)
                applied += 1
                print(f"applied {path.name}")
        finally:
            conn.execute("select pg_advisory_unlock(%s)", (ADVISORY_LOCK_KEY,))
    print(f"applied {applied}, skipped {skipped}")
    return applied, skipped
