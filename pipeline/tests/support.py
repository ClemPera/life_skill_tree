"""Offline fixtures for content and lint tests."""

from __future__ import annotations

from typing import Any

from skill_tree_pipeline.content import (
    Capability,
    Content,
    ContentFile,
    Edge,
    LadderBinding,
    Region,
    RungDescriptor,
)
from skill_tree_pipeline.lint import Finding

UNSET: Any = object()


def region(region_id: str = "language", name: str | None = None, color: str | None = "#3b82f6") -> Region:
    return Region(id=region_id, name=name if name is not None else region_id.title(), color=color)


def rung(pos: int = 3, descriptor: str = "reads a short book") -> RungDescriptor:
    return RungDescriptor(pos=pos, descriptor=descriptor)


def ladder(
    ladder_id: str = "cefr",
    is_primary: bool = True,
    rungs: tuple[RungDescriptor, ...] | None = None,
) -> LadderBinding:
    return LadderBinding(
        ladder_id=ladder_id,
        is_primary=is_primary,
        rungs=rungs if rungs is not None else (rung(),),
    )


def edge(
    dst: str,
    kind: str = "member_of",
    role: str = "required",
    binding_id: str | None = None,
) -> Edge:
    return Edge(dst=dst, kind=kind, role=role, binding_id=binding_id)


def capability(
    cid: str = "can-read-a-book",
    kind: str = "atom",
    *,
    title: Any = UNSET,
    verb: str | None = "read",
    obj: str | None = "a book",
    conditions: str | None = None,
    foundation: bool = False,
    stale_after: int | None = None,
    regions: tuple[str, ...] | None = None,
    ladders: tuple[LadderBinding, ...] | None = None,
    edges: tuple[Edge, ...] = (),
) -> Capability:
    if title is UNSET:
        base = f"can {verb} {obj}"
        title = f"{base} under {conditions}" if conditions else base
    if ladders is None:
        ladders = (ladder(rungs=()),) if kind == "group" else (ladder(rungs=(rung(3), rung(4))),)
    return Capability(
        id=cid,
        kind=kind,
        title=title,
        verb=verb,
        object=obj,
        conditions=conditions,
        foundation=foundation,
        stale_after=stale_after,
        regions=("language",) if regions is None else regions,
        ladders=ladders,
        edges=edges,
    )


def content_file(
    stem: str = "language",
    reg: Region | None = None,
    capabilities: tuple[Capability, ...] = (),
) -> ContentFile:
    return ContentFile(stem=stem, region=reg or region(), capabilities=capabilities)


def content(*files: ContentFile) -> Content:
    return Content(files=tuple(files))


def codes(findings: list[Finding]) -> set[str]:
    return {finding.code for finding in findings}


def errors(findings: list[Finding]) -> list[Finding]:
    return [finding for finding in findings if finding.severity == "error"]


def warnings(findings: list[Finding]) -> list[Finding]:
    return [finding for finding in findings if finding.severity == "warning"]
