"""Export database content to deterministic v2 JSON files."""

from __future__ import annotations

import json
from collections import defaultdict
from pathlib import Path
from typing import Any

from .db import PipelineError, connect, database_url

EDGE_KINDS = ("part_of", "member_of", "specializes", "requires", "suggests")


def _dump(path: Path, value: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def _read(conn: Any) -> dict[str, Any]:
    domains = conn.execute("select id, name, color, sort from domain order by sort, id").fetchall()
    templates = conn.execute(
        "select id, domain_id, label, kind, sort from template order by domain_id, sort, id"
    ).fetchall()
    branches = conn.execute(
        """
        select id, parent_id, domain_id, template_id, label, is_suggested,
               default_child_template_id, sort
        from specific order by domain_id, sort, id
        """
    ).fetchall()
    capabilities = conn.execute(
        """
        select id, kind, title, verb, object, conditions, foundation,
          (extract(year from stale_after) * 12 + extract(month from stale_after))::int,
          domain_id, template_id
        from capability order by id
        """
    ).fetchall()
    ladders = conn.execute(
        "select capability_id, ladder_id, is_primary from capability_ladder"
    ).fetchall()
    rungs = conn.execute(
        "select capability_id, ladder_id, pos, descriptor from capability_rung"
    ).fetchall()
    edges = conn.execute("select src, dst, kind, role from edge").fetchall()
    memberships = conn.execute(
        "select domain_id, capability_id from domain_capability"
    ).fetchall()

    ladders_by_cap: dict[str, list[tuple[str, bool]]] = defaultdict(list)
    for capability_id, ladder_id, is_primary in ladders:
        ladders_by_cap[capability_id].append((ladder_id, is_primary))

    rungs_by_key: dict[tuple[str, str], list[tuple[int, str]]] = defaultdict(list)
    for capability_id, ladder_id, pos, descriptor in rungs:
        rungs_by_key[(capability_id, ladder_id)].append((pos, descriptor))

    edges_by_cap: dict[str, list[tuple[str, str, str]]] = defaultdict(list)
    for src, dst, kind, role in edges:
        edges_by_cap[src].append((dst, kind, role))

    domains_by_cap: dict[str, list[str]] = defaultdict(list)
    for domain_id, capability_id in memberships:
        domains_by_cap[capability_id].append(domain_id)

    return {
        "domains": domains,
        "templates": templates,
        "branches": branches,
        "capabilities": {row[0]: row for row in capabilities},
        "ladders": ladders_by_cap,
        "rungs": rungs_by_key,
        "edges": edges_by_cap,
        "domains_by_cap": domains_by_cap,
    }


def _capability(data: dict[str, Any], capability_id: str) -> dict[str, Any]:
    row = data["capabilities"][capability_id]
    _, kind, title, verb, obj, conditions, foundation, stale_after, domain_id, template_id = row
    extras = sorted(
        domain for domain in data["domains_by_cap"][capability_id] if domain != domain_id
    )
    ladders = []
    for ladder_id, is_primary in sorted(
        data["ladders"][capability_id], key=lambda item: (not item[1], item[0])
    ):
        rungs = sorted(data["rungs"][(capability_id, ladder_id)])
        ladders.append(
            {
                "ladder_id": ladder_id,
                "is_primary": is_primary,
                "rungs": [{"pos": pos, "descriptor": text} for pos, text in rungs],
            }
        )
    edges = [
        {"dst": dst, "kind": kind, "role": role}
        for dst, kind, role in sorted(
            data["edges"][capability_id], key=lambda item: (item[0], item[1])
        )
    ]
    return {
        "id": capability_id,
        "kind": kind,
        "title": title,
        "verb": verb,
        "object": obj,
        "conditions": conditions,
        "foundation": bool(foundation),
        "stale_after": stale_after,
        **({"domains": extras} if extras else {}),
        "ladders": ladders,
        "edges": edges,
    }


def export(url: str | None = None, content_dir: Path | None = None) -> int:
    url = database_url(url)
    root = Path(content_dir) if content_dir is not None else Path("content")
    if not root.is_dir():
        raise PipelineError(f"content directory not found: {root}")
    with connect(url) as conn:
        data = _read(conn)

    for directory in ("domains", "templates", "branches"):
        target = root / directory
        target.mkdir(parents=True, exist_ok=True)
        for path in sorted(target.rglob("*.json")):
            path.unlink()

    shared: dict[str, list[str]] = defaultdict(list)
    owned: dict[str, list[str]] = defaultdict(list)
    for capability_id, row in data["capabilities"].items():
        template_id = row[9]
        if template_id is None:
            shared[row[8]].append(capability_id)
        else:
            owned[template_id].append(capability_id)

    for domain_id, name, color, sort in data["domains"]:
        _dump(
            root / "domains" / f"{domain_id}.json",
            {
                "domain": {"id": domain_id, "name": name, "color": color, "sort": sort},
                "capabilities": [
                    _capability(data, capability_id) for capability_id in sorted(shared[domain_id])
                ],
            },
        )

    for template_id, domain_id, label, kind, sort in data["templates"]:
        _dump(
            root / "templates" / f"{template_id}.json",
            {
                "template": {
                    "id": template_id,
                    "domain": domain_id,
                    "label": label,
                    "kind": kind,
                    "sort": sort,
                },
                "capabilities": [
                    _capability(data, capability_id) for capability_id in sorted(owned[template_id])
                ],
            },
        )

    parents = {row[0]: row[1] for row in data["branches"]}

    def depth(branch_id: str) -> int:
        count = 0
        current = branch_id
        while parents.get(current) is not None:
            current = parents[current]
            count += 1
        return count

    for branch_id, parent_id, domain_id, template_id, label, suggested, child_template, sort in sorted(
        data["branches"], key=lambda row: (depth(row[0]), row[0])
    ):
        _dump(
            root / "branches" / f"{branch_id}.json",
            {
                "branch": {
                    "parent": parent_id,
                    "domain": domain_id,
                    "template": template_id,
                    "label": label,
                    "suggested": bool(suggested),
                    "default_child_template": child_template,
                    "sort": sort,
                }
            },
        )

    return len(data["domains"]) + len(data["templates"]) + len(data["branches"])
