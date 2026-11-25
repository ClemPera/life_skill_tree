"""Export database content to deterministic JSON files, one per region."""

from __future__ import annotations

import json
from collections import defaultdict
from pathlib import Path
from typing import Any

from .db import PipelineError, connect, database_url
from .seed_data import REGIONS

REGION_ORDER = {region.id: index for index, region in enumerate(REGIONS)}


def _region_sort_key(region_id: str) -> tuple[int, str]:
    return (REGION_ORDER.get(region_id, len(REGION_ORDER)), region_id)


def _read(conn: Any) -> dict[str, Any]:
    regions = conn.execute("select id, name, color from region order by id").fetchall()
    capabilities = conn.execute(
        """
        select id, kind, title, verb, object, conditions, foundation,
          (extract(year from stale_after) * 12 + extract(month from stale_after))::int
        from capability order by id
        """
    ).fetchall()
    ladders = conn.execute(
        "select capability_id, ladder_id, is_primary from capability_ladder"
    ).fetchall()
    rungs = conn.execute(
        "select capability_id, ladder_id, pos, descriptor from capability_rung"
    ).fetchall()
    edges = conn.execute("select src, dst, kind, role, binding_id from edge").fetchall()
    memberships = conn.execute(
        "select region_id, capability_id from region_capability"
    ).fetchall()

    ladders_by_cap: dict[str, list[tuple[str, bool]]] = defaultdict(list)
    for capability_id, ladder_id, is_primary in ladders:
        ladders_by_cap[capability_id].append((ladder_id, is_primary))

    rungs_by_key: dict[tuple[str, str], list[tuple[int, str]]] = defaultdict(list)
    for capability_id, ladder_id, pos, descriptor in rungs:
        rungs_by_key[(capability_id, ladder_id)].append((pos, descriptor))

    edges_by_cap: dict[str, list[tuple[str, str, str, str | None]]] = defaultdict(list)
    for src, dst, kind, role, binding_id in edges:
        edges_by_cap[src].append((dst, kind, role, binding_id))

    regions_by_cap: dict[str, list[str]] = defaultdict(list)
    for region_id, capability_id in memberships:
        regions_by_cap[capability_id].append(region_id)

    return {
        "regions": regions,
        "capabilities": {row[0]: row for row in capabilities},
        "ladders": ladders_by_cap,
        "rungs": rungs_by_key,
        "edges": edges_by_cap,
        "memberships": regions_by_cap,
    }


def _capability_payload(
    capability_id: str, row: tuple[Any, ...], data: dict[str, Any]
) -> dict[str, Any]:
    _, kind, title, verb, obj, conditions, foundation, stale_after = row

    memberships = sorted(data["memberships"].get(capability_id, []), key=_region_sort_key)
    if not memberships:
        raise PipelineError(f"capability {capability_id!r} has no region membership")
    regions = [memberships[0]] + sorted(memberships[1:])

    ladders = []
    for ladder_id, is_primary in sorted(
        data["ladders"].get(capability_id, []), key=lambda item: (0 if item[1] else 1, item[0])
    ):
        rungs = [
            {"pos": pos, "descriptor": descriptor}
            for pos, descriptor in sorted(data["rungs"].get((capability_id, ladder_id), []))
        ]
        ladders.append({"ladder_id": ladder_id, "is_primary": is_primary, "rungs": rungs})

    edges = [
        {"dst": dst, "kind": kind, "role": role, "binding_id": binding_id}
        for dst, kind, role, binding_id in sorted(
            data["edges"].get(capability_id, []),
            key=lambda item: (item[1], item[0], item[3] or ""),
        )
    ]

    return {
        "id": capability_id,
        "kind": kind,
        "title": title,
        "verb": verb,
        "object": obj,
        "conditions": conditions,
        "foundation": foundation,
        "stale_after": stale_after,
        "regions": regions,
        "ladders": ladders,
        "edges": edges,
    }


def export(url: str | None, content_dir: Path) -> int:
    """Write one JSON file per region row and return the file count."""
    url = database_url(url)
    directory = Path(content_dir)
    with connect(url) as conn:
        data = _read(conn)

    home: dict[str, str] = {}
    for capability_id in data["capabilities"]:
        memberships = sorted(data["memberships"].get(capability_id, []), key=_region_sort_key)
        if not memberships:
            raise PipelineError(f"capability {capability_id!r} has no region membership")
        home[capability_id] = memberships[0]

    by_region: dict[str, list[str]] = defaultdict(list)
    for capability_id, region_id in home.items():
        by_region[region_id].append(capability_id)

    directory.mkdir(parents=True, exist_ok=True)
    for region_id, name, color in data["regions"]:
        payload = {
            "region": {"id": region_id, "name": name, "color": color},
            "capabilities": [
                _capability_payload(capability_id, data["capabilities"][capability_id], data)
                for capability_id in sorted(by_region.get(region_id, []))
            ],
        }
        text = json.dumps(payload, indent=2, ensure_ascii=False) + "\n"
        (directory / f"{region_id}.json").write_text(text, encoding="utf-8")
    return len(data["regions"])
