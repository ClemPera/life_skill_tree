"""Apply authored v2 content to the database in one idempotent transaction."""

from __future__ import annotations

from typing import Any

import psycopg

from .content import Branch, Capability, Content, Domain, Template
from .db import PipelineError, connect, database_url
from .lint import Finding, lint


def _upsert_domains(conn: psycopg.Connection, domains: tuple[Domain, ...]) -> None:
    with conn.cursor() as cur:
        cur.executemany(
            """
            insert into domain (id, name, color, sort) values (%s, %s, %s, %s)
            on conflict (id) do update set
              name = excluded.name, color = excluded.color, sort = excluded.sort
            """,
            [(item.id, item.name, item.color, item.sort) for item in domains],
        )


def _upsert_templates(conn: psycopg.Connection, templates: tuple[Template, ...]) -> None:
    with conn.cursor() as cur:
        cur.executemany(
            """
            insert into template (id, domain_id, label, kind, sort)
            values (%s, %s, %s, %s, %s)
            on conflict (id) do update set
              domain_id = excluded.domain_id,
              label = excluded.label,
              kind = excluded.kind,
              sort = excluded.sort
            """,
            [
                (item.id, item.domain_id, item.label, item.kind, item.sort)
                for item in templates
            ],
        )


def _branch_depth(branch: Branch, by_id: dict[str, Branch]) -> int:
    depth = 0
    current = branch
    while current.parent_id is not None:
        parent = by_id.get(current.parent_id)
        if parent is None:
            break
        current = parent
        depth += 1
    return depth


def _upsert_branches(conn: psycopg.Connection, branches: tuple[Branch, ...]) -> None:
    by_id = {branch.id: branch for branch in branches}
    ordered = sorted(branches, key=lambda branch: (_branch_depth(branch, by_id), branch.sort, branch.id))
    with conn.cursor() as cur:
        for branch in ordered:
            cur.execute(
                """
                insert into specific
                  (id, parent_id, domain_id, template_id, label, is_suggested,
                   default_child_template_id, sort)
                values (%s, %s, %s, %s, %s, %s, %s, %s)
                on conflict (id) do update set
                  parent_id = excluded.parent_id,
                  domain_id = excluded.domain_id,
                  template_id = excluded.template_id,
                  label = excluded.label,
                  is_suggested = excluded.is_suggested,
                  default_child_template_id = excluded.default_child_template_id,
                  sort = excluded.sort
                """,
                (
                    branch.id,
                    branch.parent_id,
                    branch.domain_id,
                    branch.template_id,
                    branch.label,
                    branch.is_suggested,
                    branch.default_child_template_id,
                    branch.sort,
                ),
            )


def _upsert_capability(conn: psycopg.Connection, capability: Capability) -> None:
    conn.execute(
        """
        insert into capability
          (id, kind, title, verb, object, conditions, foundation, stale_after,
           domain_id, template_id)
        values (
          %s, %s, %s, %s, %s, %s, %s,
          case when %s::int is null then null else make_interval(months => %s::int) end,
          %s, %s
        )
        on conflict (id) do update set
          kind = excluded.kind,
          title = excluded.title,
          verb = excluded.verb,
          object = excluded.object,
          conditions = excluded.conditions,
          foundation = excluded.foundation,
          stale_after = excluded.stale_after,
          domain_id = excluded.domain_id,
          template_id = excluded.template_id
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
            capability.domain_id,
            capability.template_id,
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
    conn: psycopg.Connection, capability: Capability, dst: str, kind: str, role: str
) -> None:
    conn.execute(
        """
        insert into edge (src, dst, kind, role) values (%s, %s, %s, %s)
        on conflict (src, dst, kind) do update set role = excluded.role
        """,
        (capability.id, dst, kind, role),
    )


def _upsert_membership(conn: psycopg.Connection, capability: Capability, domain_id: str) -> None:
    conn.execute(
        """
        insert into domain_capability (domain_id, capability_id) values (%s, %s)
        on conflict do nothing
        """,
        (domain_id, capability.id),
    )


def _upsert(conn: psycopg.Connection, content: Content) -> None:
    _upsert_domains(conn, content.domains)
    _upsert_templates(conn, content.templates)
    _upsert_branches(conn, content.branches)
    for capability in content.capabilities:
        _upsert_capability(conn, capability)
    for capability in content.capabilities:
        # The one-primary index is not deferrable: clear first, then set the new primary.
        conn.execute(
            "update capability_ladder set is_primary = false where capability_id = %s and is_primary",
            (capability.id,),
        )
        for ladder in capability.ladders:
            _upsert_ladder(conn, capability, ladder.ladder_id, ladder.is_primary)
            for rung in ladder.rungs:
                _upsert_rung(conn, capability, ladder.ladder_id, rung.pos, rung.descriptor)
    for capability in content.capabilities:
        for edge in capability.edges:
            _upsert_edge(conn, capability, edge.dst, edge.kind, edge.role)
    for capability in content.capabilities:
        _upsert_membership(conn, capability, capability.domain_id)
        for domain_id in capability.domains:
            _upsert_membership(conn, capability, domain_id)


def _existing(conn: psycopg.Connection, sql: str) -> set[tuple[Any, ...]]:
    return set(conn.execute(sql).fetchall())


def _delete_rows(conn: psycopg.Connection, sql: str, rows: set[tuple[Any, ...]]) -> None:
    if not rows:
        return
    with conn.cursor() as cur:
        cur.executemany(sql, list(rows))


def _assessment_conflicts(
    conn: psycopg.Connection,
    capability_ids: set[str],
    specific_ids: set[str],
    rung_keys: set[tuple[str, str, int]],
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
        conflicts.extend(f"capability {cap_id} ({count} assessment(s))" for cap_id, count in rows)
    if specific_ids:
        rows = conn.execute(
            """
            select specific_id, count(*) from assessment
            where specific_id = any(%s::text[])
            group by specific_id order by specific_id
            """,
            (sorted(specific_ids),),
        ).fetchall()
        conflicts.extend(f"branch {branch_id} ({count} assessment(s))" for branch_id, count in rows)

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
    conn: psycopg.Connection,
    capability_ids: set[str],
    specific_ids: set[str],
    rung_keys: set[tuple[str, str, int]],
) -> None:
    if capability_ids:
        conn.execute(
            "delete from assessment where capability_id = any(%s::text[])",
            (sorted(capability_ids),),
        )
    if specific_ids:
        conn.execute(
            "delete from assessment where specific_id = any(%s::text[])",
            (sorted(specific_ids),),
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
    desired_domains = {domain.id for domain in content.domains}
    desired_templates = {template.id for template in content.templates}
    desired_branches = {branch.id for branch in content.branches}

    desired_edges = {(cap.id, edge.dst, edge.kind) for cap in capabilities for edge in cap.edges}
    edges_to_delete = {
        row
        for row in _existing(conn, "select src, dst, kind from edge")
        if row[0] in content_ids
    } - desired_edges

    desired_memberships = {
        (domain_id, cap.id)
        for cap in capabilities
        for domain_id in (cap.domain_id, *cap.domains)
    }
    memberships_to_delete = {
        row
        for row in _existing(conn, "select domain_id, capability_id from domain_capability")
        if row[1] in content_ids
    } - desired_memberships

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
    capabilities_to_delete = existing_capabilities - content_ids

    existing_branches = {row[0] for row in _existing(conn, "select id from specific")}
    branches_to_delete = existing_branches - desired_branches

    rungs_to_delete = {row for row in all_rungs if row[0] in content_ids} - desired_rungs
    rungs_to_delete |= {row for row in all_rungs if row[0] in capabilities_to_delete}
    ladders_to_delete = {row for row in all_ladders if row[0] in content_ids} - desired_ladders
    ladders_to_delete |= {row for row in all_ladders if row[0] in capabilities_to_delete}

    conflicts = _assessment_conflicts(
        conn, capabilities_to_delete, branches_to_delete, rungs_to_delete
    )
    if conflicts and not allow_assessment_loss:
        raise PipelineError(
            "assessment data would be lost: "
            + "; ".join(conflicts)
            + "; re-run with --allow-assessment-loss to delete it"
        )
    if allow_assessment_loss:
        _delete_assessments(conn, capabilities_to_delete, branches_to_delete, rungs_to_delete)

    _delete_rows(
        conn,
        "delete from domain_capability where domain_id = %s and capability_id = %s",
        memberships_to_delete,
    )
    _delete_rows(
        conn,
        "delete from edge where src = %s and dst = %s and kind = %s",
        edges_to_delete,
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

    # Children before parents so the self-referencing FK never blocks.
    branch_rows = conn.execute("select id, parent_id from specific").fetchall()
    depth: dict[str, int] = {}
    parents = {row[0]: row[1] for row in branch_rows}

    def branch_depth(branch_id: str) -> int:
        seen: set[str] = set()
        current = branch_id
        count = 0
        while parents.get(current) is not None and current not in seen:
            seen.add(current)
            current = parents[current]
            count += 1
        return count

    for branch_id in sorted(branches_to_delete, key=branch_depth, reverse=True):
        depth[branch_id] = branch_depth(branch_id)
        conn.execute("delete from specific where id = %s", (branch_id,))

    existing_templates = {row[0] for row in _existing(conn, "select id from template")}
    existing_domains = {row[0] for row in _existing(conn, "select id from domain")}
    _delete_rows(
        conn,
        "delete from template where id = %s",
        {(template_id,) for template_id in existing_templates - desired_templates},
    )
    _delete_rows(
        conn,
        "delete from domain where id = %s",
        {(domain_id,) for domain_id in existing_domains - desired_domains},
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
    if not content.capabilities:
        raise PipelineError("no capabilities found; refusing to clear the tree")

    url = database_url(url)
    with connect(url) as conn, conn.transaction():
        _upsert(conn, content)
        _delete_absent(conn, content, allow_assessment_loss)
