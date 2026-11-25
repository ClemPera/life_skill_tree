"""Apply authored content to the database in one idempotent transaction."""

from __future__ import annotations

from typing import Any

import psycopg

from .content import Capability, Content
from .db import PipelineError, connect, database_url
from .lint import Finding, lint


def _upsert_region(conn: psycopg.Connection, content: Content) -> None:
    with conn.cursor() as cur:
        cur.executemany(
            """
            insert into region (id, name, color) values (%s, %s, %s)
            on conflict (id) do update set name = excluded.name, color = excluded.color
            """,
            [(file.region.id, file.region.name, file.region.color) for file in content.files],
        )


def _upsert_capability(conn: psycopg.Connection, capability: Capability) -> None:
    conn.execute(
        """
        insert into capability
          (id, kind, title, verb, object, conditions, foundation, stale_after)
        values (
          %s, %s, %s, %s, %s, %s, %s,
          case when %s::int is null then null else make_interval(months => %s::int) end
        )
        on conflict (id) do update set
          kind = excluded.kind,
          title = excluded.title,
          verb = excluded.verb,
          object = excluded.object,
          conditions = excluded.conditions,
          foundation = excluded.foundation,
          stale_after = excluded.stale_after
        """,
        (
            capability.id,
            capability.kind,
            capability.title,
            capability.verb,
            capability.object,
            capability.conditions,
            capability.foundation,
            capability.stale_after,
            capability.stale_after,
        ),
    )


def _upsert_ladder(
    conn: psycopg.Connection, capability: Capability, ladder_id: str, is_primary: bool
) -> None:
    conn.execute(
        """
        insert into capability_ladder (capability_id, ladder_id, is_primary)
        values (%s, %s, %s)
        on conflict (capability_id, ladder_id) do update set is_primary = excluded.is_primary
        """,
        (capability.id, ladder_id, is_primary),
    )


def _upsert_rung(
    conn: psycopg.Connection,
    capability: Capability,
    ladder_id: str,
    pos: int,
    descriptor: str,
) -> None:
    conn.execute(
        """
        insert into capability_rung (capability_id, ladder_id, pos, descriptor)
        values (%s, %s, %s, %s)
        on conflict (capability_id, ladder_id, pos) do update set descriptor = excluded.descriptor
        """,
        (capability.id, ladder_id, pos, descriptor),
    )


def _upsert_edge(
    conn: psycopg.Connection,
    capability: Capability,
    dst: str,
    kind: str,
    role: str,
    binding_id: str | None,
) -> None:
    if binding_id is None:
        conn.execute(
            """
            insert into edge (src, dst, kind, role, binding_id)
            values (%s, %s, %s, %s, null)
            on conflict (src, dst, kind) where binding_id is null
            do update set role = excluded.role
            """,
            (capability.id, dst, kind, role),
        )
    else:
        conn.execute(
            """
            insert into edge (src, dst, kind, role, binding_id)
            values (%s, %s, %s, %s, %s)
            on conflict (src, dst, kind, binding_id) where binding_id is not null
            do update set role = excluded.role
            """,
            (capability.id, dst, kind, role, binding_id),
        )


def _upsert_membership(conn: psycopg.Connection, capability: Capability, region_id: str) -> None:
    conn.execute(
        """
        insert into region_capability (region_id, capability_id) values (%s, %s)
        on conflict do nothing
        """,
        (region_id, capability.id),
    )


def _upsert(conn: psycopg.Connection, content: Content) -> None:
    _upsert_region(conn, content)
    capabilities = content.capabilities
    for capability in capabilities:
        _upsert_capability(conn, capability)
    for capability in capabilities:
        # The one-primary index is not deferrable: clear first, then set the new primary.
        conn.execute(
            "update capability_ladder set is_primary = false where capability_id = %s and is_primary",
            (capability.id,),
        )
        for ladder in capability.ladders:
            _upsert_ladder(conn, capability, ladder.ladder_id, ladder.is_primary)
            for rung in ladder.rungs:
                _upsert_rung(conn, capability, ladder.ladder_id, rung.pos, rung.descriptor)
    for capability in capabilities:
        for edge in capability.edges:
            _upsert_edge(conn, capability, edge.dst, edge.kind, edge.role, edge.binding_id)
    for capability in capabilities:
        for region_id in capability.regions:
            _upsert_membership(conn, capability, region_id)


def _existing(conn: psycopg.Connection, sql: str) -> set[tuple[Any, ...]]:
    return set(conn.execute(sql).fetchall())


def _delete_rows(conn: psycopg.Connection, sql: str, rows: set[tuple[Any, ...]]) -> None:
    if not rows:
        return
    with conn.cursor() as cur:
        cur.executemany(sql, list(rows))


def _managed_capabilities(conn: psycopg.Connection, present_regions: set[str]) -> set[str]:
    """Capabilities owned entirely by regions present in this content set."""
    rows = conn.execute(
        """
        select c.id from capability c
        where not exists (
          select 1 from region_capability rc
          where rc.capability_id = c.id and rc.region_id <> all(%s::text[])
        )
        """,
        (sorted(present_regions),),
    ).fetchall()
    return {row[0] for row in rows}


def _assessment_conflicts(
    conn: psycopg.Connection, capability_ids: set[str], rung_keys: set[tuple[str, str, int]]
) -> list[str]:
    conflicts: list[str] = []
    if capability_ids:
        rows = conn.execute(
            """
            select capability_id, count(*) from assessment
            where capability_id = any(%s::text[])
            group by capability_id order by capability_id
            """,
            (sorted(capability_ids),),
        ).fetchall()
        conflicts.extend(
            f"capability {cap_id} ({count} assessment(s))" for cap_id, count in rows
        )

    rung_only = [key for key in rung_keys if key[0] not in capability_ids]
    if rung_only:
        caps = [key[0] for key in rung_only]
        ladders = [key[1] for key in rung_only]
        positions = [key[2] for key in rung_only]
        rows = conn.execute(
            """
            select a.capability_id, a.ladder_id, a.rung, count(*)
            from assessment a
            join unnest(%s::text[], %s::text[], %s::smallint[])
              as d(capability_id, ladder_id, pos)
              on a.capability_id = d.capability_id
             and a.ladder_id = d.ladder_id
             and a.rung = d.pos
            group by a.capability_id, a.ladder_id, a.rung
            order by a.capability_id, a.ladder_id, a.rung
            """,
            (caps, ladders, positions),
        ).fetchall()
        conflicts.extend(
            f"rung {cap_id}/{ladder_id}@{pos} ({count} assessment(s))"
            for cap_id, ladder_id, pos, count in rows
        )
    return conflicts


def _delete_assessments(
    conn: psycopg.Connection, capability_ids: set[str], rung_keys: set[tuple[str, str, int]]
) -> None:
    if capability_ids:
        conn.execute(
            "delete from assessment where capability_id = any(%s::text[])",
            (sorted(capability_ids),),
        )
    if rung_keys:
        caps = [key[0] for key in rung_keys]
        ladders = [key[1] for key in rung_keys]
        positions = [key[2] for key in rung_keys]
        conn.execute(
            """
            delete from assessment a
            using unnest(%s::text[], %s::text[], %s::smallint[])
              as d(capability_id, ladder_id, pos)
            where a.capability_id = d.capability_id
              and a.ladder_id = d.ladder_id
              and a.rung = d.pos
            """,
            (caps, ladders, positions),
        )


def _delete_absent(
    conn: psycopg.Connection, content: Content, allow_assessment_loss: bool
) -> None:
    capabilities = content.capabilities
    content_ids = {cap.id for cap in capabilities}
    present_regions = {file.region.id for file in content.files}
    managed = _managed_capabilities(conn, present_regions)

    desired_memberships = {(region_id, cap.id) for cap in capabilities for region_id in cap.regions}
    memberships_to_delete = {
        row
        for row in _existing(conn, "select region_id, capability_id from region_capability")
        if row[1] in content_ids
    } - desired_memberships

    desired_edges = {
        (cap.id, edge.dst, edge.kind, edge.binding_id)
        for cap in capabilities
        for edge in cap.edges
    }
    edges_to_delete = {
        row
        for row in _existing(conn, "select src, dst, kind, binding_id from edge")
        if row[0] in content_ids
    } - desired_edges

    desired_rungs = {
        (cap.id, ladder.ladder_id, rung.pos)
        for cap in capabilities
        for ladder in cap.ladders
        for rung in ladder.rungs
    }
    all_rungs = _existing(conn, "select capability_id, ladder_id, pos from capability_rung")
    desired_ladders = {
        (cap.id, ladder.ladder_id) for cap in capabilities for ladder in cap.ladders
    }
    all_ladders = _existing(conn, "select capability_id, ladder_id from capability_ladder")

    existing_capabilities = {row[0] for row in _existing(conn, "select id from capability")}
    capabilities_to_delete = (existing_capabilities & managed) - content_ids

    rungs_to_delete = {row for row in all_rungs if row[0] in content_ids} - desired_rungs
    rungs_to_delete |= {row for row in all_rungs if row[0] in capabilities_to_delete}
    ladders_to_delete = {row for row in all_ladders if row[0] in content_ids} - desired_ladders
    ladders_to_delete |= {row for row in all_ladders if row[0] in capabilities_to_delete}

    conflicts = _assessment_conflicts(conn, capabilities_to_delete, rungs_to_delete)
    if conflicts and not allow_assessment_loss:
        raise PipelineError(
            "assessment data would be lost: "
            + "; ".join(conflicts)
            + "; re-run with --allow-assessment-loss to delete it"
        )
    if allow_assessment_loss:
        _delete_assessments(conn, capabilities_to_delete, rungs_to_delete)

    _delete_rows(
        conn,
        "delete from region_capability where region_id = %s and capability_id = %s",
        memberships_to_delete,
    )
    for src, dst, kind, binding_id in edges_to_delete:
        if binding_id is None:
            conn.execute(
                "delete from edge where src = %s and dst = %s and kind = %s and binding_id is null",
                (src, dst, kind),
            )
        else:
            conn.execute(
                "delete from edge where src = %s and dst = %s and kind = %s and binding_id = %s",
                (src, dst, kind, binding_id),
            )
    _delete_rows(
        conn,
        "delete from capability_rung where capability_id = %s and ladder_id = %s and pos = %s",
        rungs_to_delete,
    )
    _delete_rows(
        conn,
        "delete from capability_ladder where capability_id = %s and ladder_id = %s",
        ladders_to_delete,
    )
    _delete_rows(
        conn,
        "delete from capability where id = %s",
        {(cap_id,) for cap_id in capabilities_to_delete},
    )


def apply(
    url: str | None, content: Content, allow_assessment_loss: bool = False
) -> None:
    """Lint then write content to the database atomically."""
    findings: list[Finding] = lint(content)
    errors = [finding for finding in findings if finding.severity == "error"]
    if errors:
        details = "\n".join(f"{finding.code} {finding.location}: {finding.message}" for finding in errors)
        raise PipelineError(f"{len(errors)} lint error(s), refusing to apply:\n{details}")
    if not content.files:
        raise PipelineError("no content files found; refusing to clear capabilities")

    url = database_url(url)
    with connect(url) as conn, conn.transaction():
        _upsert(conn, content)
        _delete_absent(conn, content, allow_assessment_loss)
