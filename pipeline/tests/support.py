"""Offline fixtures for content and lint tests."""

from __future__ import annotations

from typing import Any

from skill_tree_pipeline.content import (
    Branch,
    Capability,
    Content,
    Domain,
    Edge,
    LadderBinding,
    RungDescriptor,
    Template,
)
from skill_tree_pipeline.lint import Finding

UNSET: Any = object()


def domain(
    domain_id: str = "language",
    name: str | None = None,
    color: str | None = "#3b82f6",
    sort: int = 0,
) -> Domain:
    return Domain(
        id=domain_id,
        name=name if name is not None else domain_id.title(),
        color=color,
        sort=sort,
    )


def template(
    template_id: str = "language.natural",
    domain_id: str = "language",
    label: str | None = None,
    kind: str = "language",
    sort: int = 0,
) -> Template:
    return Template(
        id=template_id,
        domain_id=domain_id,
        label=label if label is not None else template_id,
        kind=kind,
        sort=sort,
    )


def branch(
    branch_id: str = "language/japanese",
    *,
    parent_id: str | None = None,
    domain_id: str = "language",
    template_id: str = "language.natural",
    label: str = "Japanese",
    is_suggested: bool = False,
    default_child_template_id: str | None = None,
    sort: int = 0,
) -> Branch:
    return Branch(
        id=branch_id,
        parent_id=parent_id,
        domain_id=domain_id,
        template_id=template_id,
        label=label,
        is_suggested=is_suggested,
        default_child_template_id=default_child_template_id,
        sort=sort,
    )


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


def edge(dst: str, kind: str = "member_of", role: str = "required") -> Edge:
    return Edge(dst=dst, kind=kind, role=role)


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
    domain_id: str = "language",
    template_id: str | None = None,
    domains: tuple[str, ...] = (),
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
        domain_id=domain_id,
        template_id=template_id,
        domains=domains,
        ladders=ladders,
        edges=edges,
    )


def content(
    *,
    domains: tuple[Domain, ...] | None = None,
    templates: tuple[Template, ...] = (),
    branches: tuple[Branch, ...] = (),
    capabilities: tuple[Capability, ...] = (),
) -> Content:
    if domains is None:
        domains = (domain(),)
    return Content(
        domains=domains,
        templates=templates,
        branches=branches,
        capabilities=capabilities,
    )


def codes(findings: list[Finding]) -> set[str]:
    return {finding.code for finding in findings}


def errors(findings: list[Finding]) -> list[Finding]:
    return [finding for finding in findings if finding.severity == "error"]


def warnings(findings: list[Finding]) -> list[Finding]:
    return [finding for finding in findings if finding.severity == "warning"]
