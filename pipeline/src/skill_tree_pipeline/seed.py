"""Idempotent seed of ladders, rungs, bindings and regions."""

from __future__ import annotations

import psycopg

from .db import PipelineError, connect, database_url
from .seed_data import BINDINGS, LADDERS, REGIONS, Binding, Ladder, Region

COUNTED_TABLES = ("ladder", "rung", "binding", "region")


def validate(ladders: tuple[Ladder, ...]) -> None:
    for ladder in ladders:
        positions = [pos for pos, _ in ladder.rungs]
        if ladder.solid_pos not in positions:
            raise PipelineError(
                f"ladder {ladder.id!r} has solid_pos {ladder.solid_pos}, "
                f"which is not one of its rung positions {sorted(positions)}"
            )


def upsert_ladder(conn: psycopg.Connection, ladder: Ladder) -> None:
    conn.execute(
        """
        insert into ladder (id, name, family, solid_pos, stale_after)
        values (%s, %s, %s, %s, %s::interval)
        on conflict (id) do update set
          name = excluded.name,
          family = excluded.family,
          solid_pos = excluded.solid_pos,
          stale_after = excluded.stale_after
        """,
        (ladder.id, ladder.name, ladder.family, ladder.solid_pos, ladder.stale_after),
    )


def upsert_rungs(conn: psycopg.Connection, ladder: Ladder) -> None:
    positions = [pos for pos, _ in ladder.rungs]
    with conn.cursor() as cur:
        cur.executemany(
            """
            insert into rung (ladder_id, pos, label) values (%s, %s, %s)
            on conflict (ladder_id, pos) do update set label = excluded.label
            """,
            [(ladder.id, pos, label) for pos, label in ladder.rungs],
        )
    conn.execute(
        "delete from rung where ladder_id = %s and pos <> all(%s::smallint[])",
        (ladder.id, positions),
    )


def upsert_binding(conn: psycopg.Connection, binding: Binding) -> None:
    conn.execute(
        """
        insert into binding (id, label, kind) values (%s, %s, %s)
        on conflict (id) do update set label = excluded.label, kind = excluded.kind
        """,
        (binding.id, binding.label, binding.kind),
    )


def upsert_region(conn: psycopg.Connection, region: Region) -> None:
    conn.execute(
        """
        insert into region (id, name, color) values (%s, %s, %s)
        on conflict (id) do update set name = excluded.name, color = excluded.color
        """,
        (region.id, region.name, region.color),
    )


def counts(conn: psycopg.Connection) -> dict[str, int]:
    result: dict[str, int] = {}
    for table in COUNTED_TABLES:
        row = conn.execute(f"select count(*) from {table}").fetchone()
        result[table] = int(row[0]) if row else 0
    return result


def seed(url: str | None = None) -> dict[str, int]:
    url = database_url(url)
    validate(LADDERS)
    with connect(url) as conn, conn.transaction():
        for ladder in LADDERS:
            upsert_ladder(conn, ladder)
            upsert_rungs(conn, ladder)
        for binding in BINDINGS:
            upsert_binding(conn, binding)
        for region in REGIONS:
            upsert_region(conn, region)
        result = counts(conn)
    print(
        f"ladders {result['ladder']}, rungs {result['rung']}, "
        f"bindings {result['binding']}, regions {result['region']}"
    )
    return result
