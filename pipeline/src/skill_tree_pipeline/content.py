"""Load authored v2 content: domains, templates, branches and capabilities."""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from .db import PipelineError


@dataclass(frozen=True)
class Domain:
    id: str
    name: str
    color: str | None
    sort: int


@dataclass(frozen=True)
class Template:
    id: str
    domain_id: str
    label: str
    kind: str
    sort: int


@dataclass(frozen=True)
class Branch:
    id: str
    parent_id: str | None
    domain_id: str
    template_id: str
    label: str
    is_suggested: bool
    default_child_template_id: str | None
    sort: int


@dataclass(frozen=True)
class RungDescriptor:
    pos: int
    descriptor: str


@dataclass(frozen=True)
class LadderBinding:
    ladder_id: str
    is_primary: bool
    rungs: tuple[RungDescriptor, ...]


@dataclass(frozen=True)
class Edge:
    dst: str
    kind: str
    role: str


@dataclass(frozen=True)
class Capability:
    id: str
    kind: str
    title: str
    verb: str | None
    object: str | None
    conditions: str | None
    foundation: bool
    stale_after: int | None
    domain_id: str
    template_id: str | None
    domains: tuple[str, ...]
    ladders: tuple[LadderBinding, ...]
    edges: tuple[Edge, ...]

    @property
    def location(self) -> str:
        return f"{self.template_id or self.domain_id}:{self.id}"


@dataclass(frozen=True)
class Content:
    domains: tuple[Domain, ...]
    templates: tuple[Template, ...]
    branches: tuple[Branch, ...]
    capabilities: tuple[Capability, ...]

    def domain(self, domain_id: str) -> Domain | None:
        return next((domain for domain in self.domains if domain.id == domain_id), None)

    def template(self, template_id: str) -> Template | None:
        return next((template for template in self.templates if template.id == template_id), None)

    def branch(self, branch_id: str) -> Branch | None:
        return next((branch for branch in self.branches if branch.id == branch_id), None)


def _fail(where: str, message: str) -> PipelineError:
    return PipelineError(f"{where}: {message}")


def _object(value: Any, where: str) -> dict[str, Any]:
    if not isinstance(value, dict):
        raise _fail(where, "expected an object")
    return value


def _list(value: Any, where: str) -> list[Any]:
    if not isinstance(value, list):
        raise _fail(where, "expected an array")
    return value


def _required(obj: dict[str, Any], key: str, where: str) -> Any:
    if key not in obj:
        raise _fail(where, f"missing required field {key!r}")
    return obj[key]


def _string(value: Any, where: str) -> str:
    if not isinstance(value, str):
        raise _fail(where, "expected a string")
    return value


def _optional_string(obj: dict[str, Any], key: str, where: str) -> str | None:
    if key not in obj or obj[key] is None:
        return None
    return _string(obj[key], f"{where}.{key}")


def _boolean(value: Any, where: str) -> bool:
    if not isinstance(value, bool):
        raise _fail(where, "expected a boolean")
    return value


def _optional_bool(obj: dict[str, Any], key: str, where: str, default: bool) -> bool:
    if key not in obj:
        return default
    return _boolean(obj[key], f"{where}.{key}")


def _integer(value: Any, where: str) -> int:
    if isinstance(value, bool) or not isinstance(value, int):
        raise _fail(where, "expected an integer")
    return value


def _optional_int(obj: dict[str, Any], key: str, where: str, default: int) -> int:
    if key not in obj:
        return default
    return _integer(obj[key], f"{where}.{key}")


def _read_file(path: Path) -> Any:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        raise PipelineError(
            f"{path}: invalid JSON at line {exc.lineno}, column {exc.colno}: {exc.msg}"
        ) from exc
    except OSError as exc:
        raise PipelineError(f"{path}: cannot read file: {exc}") from exc


def _parse_domain(raw: Any, where: str) -> Domain:
    obj = _object(raw, where)
    return Domain(
        id=_string(_required(obj, "id", where), f"{where}.id"),
        name=_string(_required(obj, "name", where), f"{where}.name"),
        color=_optional_string(obj, "color", where),
        sort=_optional_int(obj, "sort", where, 0),
    )


def _parse_template(raw: Any, where: str) -> Template:
    obj = _object(raw, where)
    return Template(
        id=_string(_required(obj, "id", where), f"{where}.id"),
        domain_id=_string(_required(obj, "domain", where), f"{where}.domain"),
        label=_string(_required(obj, "label", where), f"{where}.label"),
        kind=_string(_required(obj, "kind", where), f"{where}.kind"),
        sort=_optional_int(obj, "sort", where, 0),
    )


def _parse_branch(raw: Any, where: str, branch_id: str) -> Branch:
    obj = _object(raw, where)
    parent = _optional_string(obj, "parent", where)
    domain_id = _string(_required(obj, "domain", where), f"{where}.domain")
    if parent is None:
        expected = f"{domain_id}/{_slug(branch_id)}"
    else:
        expected = f"{parent}/{_slug(branch_id)}"
    if branch_id != expected:
        raise _fail(where, f"branch path {branch_id!r} must be {expected!r}")
    return Branch(
        id=branch_id,
        parent_id=parent,
        domain_id=domain_id,
        template_id=_string(_required(obj, "template", where), f"{where}.template"),
        label=_string(_required(obj, "label", where), f"{where}.label"),
        is_suggested=_optional_bool(obj, "suggested", where, False),
        default_child_template_id=_optional_string(obj, "default_child_template", where),
        sort=_optional_int(obj, "sort", where, 0),
    )


def _slug(branch_id: str) -> str:
    return branch_id.rsplit("/", 1)[-1]


def _parse_rung(raw: Any, where: str) -> RungDescriptor:
    obj = _object(raw, where)
    return RungDescriptor(
        pos=_integer(_required(obj, "pos", where), f"{where}.pos"),
        descriptor=_string(_required(obj, "descriptor", where), f"{where}.descriptor"),
    )


def _parse_ladder(raw: Any, where: str) -> LadderBinding:
    obj = _object(raw, where)
    rungs = _list(_required(obj, "rungs", where), f"{where}.rungs")
    return LadderBinding(
        ladder_id=_string(_required(obj, "ladder_id", where), f"{where}.ladder_id"),
        is_primary=_boolean(_required(obj, "is_primary", where), f"{where}.is_primary"),
        rungs=tuple(
            _parse_rung(rung, f"{where}.rungs[{index}]") for index, rung in enumerate(rungs)
        ),
    )


def _parse_edge(raw: Any, where: str) -> Edge:
    obj = _object(raw, where)
    return Edge(
        dst=_string(_required(obj, "dst", where), f"{where}.dst"),
        kind=_string(_required(obj, "kind", where), f"{where}.kind"),
        role=_string(_required(obj, "role", where), f"{where}.role"),
    )


def _parse_capability(
    raw: Any,
    where: str,
    *,
    domain_id: str,
    template_id: str | None,
) -> Capability:
    obj = _object(raw, where)
    ladders = _list(_required(obj, "ladders", where), f"{where}.ladders")
    edges = _list(_required(obj, "edges", where), f"{where}.edges")
    domains = _list(obj.get("domains", []), f"{where}.domains")
    return Capability(
        id=_string(_required(obj, "id", where), f"{where}.id"),
        kind=_string(_required(obj, "kind", where), f"{where}.kind"),
        title=_string(_required(obj, "title", where), f"{where}.title"),
        verb=_optional_string(obj, "verb", where),
        object=_optional_string(obj, "object", where),
        conditions=_optional_string(obj, "conditions", where),
        foundation=_optional_bool(obj, "foundation", where, False),
        # Shape is lint's job: a bad stale_after must reach lint as a finding, not a load error.
        stale_after=obj.get("stale_after"),
        domain_id=domain_id,
        template_id=template_id,
        domains=tuple(
            _string(value, f"{where}.domains[{index}]")
            for index, value in enumerate(domains)
        ),
        ladders=tuple(
            _parse_ladder(ladder, f"{where}.ladders[{index}]")
            for index, ladder in enumerate(ladders)
        ),
        edges=tuple(
            _parse_edge(edge, f"{where}.edges[{index}]") for index, edge in enumerate(edges)
        ),
    )


def _load_domains(directory: Path) -> tuple[tuple[Domain, ...], list[Capability]]:
    domains: list[Domain] = []
    capabilities: list[Capability] = []
    for path in sorted(directory.glob("*.json")):
        where = str(path)
        obj = _object(_read_file(path), where)
        domain = _parse_domain(_required(obj, "domain", where), f"{where}.domain")
        if path.stem != domain.id:
            raise _fail(where, f"file stem {path.stem!r} does not match domain id {domain.id!r}")
        domains.append(domain)
        for index, raw in enumerate(_list(_required(obj, "capabilities", where), f"{where}.capabilities")):
            capabilities.append(
                _parse_capability(
                    raw,
                    f"{where}.capabilities[{index}]",
                    domain_id=domain.id,
                    template_id=None,
                )
            )
    return tuple(domains), capabilities


def _load_templates(directory: Path) -> tuple[tuple[Template, ...], list[Capability]]:
    templates: list[Template] = []
    capabilities: list[Capability] = []
    for path in sorted(directory.glob("*.json")):
        where = str(path)
        obj = _object(_read_file(path), where)
        template = _parse_template(_required(obj, "template", where), f"{where}.template")
        if path.stem != template.id:
            raise _fail(where, f"file stem {path.stem!r} does not match template id {template.id!r}")
        templates.append(template)
        for index, raw in enumerate(_list(_required(obj, "capabilities", where), f"{where}.capabilities")):
            capabilities.append(
                _parse_capability(
                    raw,
                    f"{where}.capabilities[{index}]",
                    domain_id=template.domain_id,
                    template_id=template.id,
                )
            )
    return tuple(templates), capabilities


def _load_branches(directory: Path) -> tuple[Branch, ...]:
    branches: list[Branch] = []
    for path in sorted(directory.rglob("*.json")):
        where = str(path)
        branch_id = path.relative_to(directory).with_suffix("").as_posix()
        obj = _object(_read_file(path), where)
        branches.append(_parse_branch(_required(obj, "branch", where), f"{where}.branch", branch_id))
    return tuple(branches)


def load(content_dir: Path) -> Content:
    """Parse ``content/domains``, ``content/templates`` and ``content/branches``."""
    root = Path(content_dir)
    if not root.is_dir():
        raise PipelineError(f"content directory not found: {root}")
    for required in ("domains", "templates", "branches"):
        if not (root / required).is_dir():
            raise PipelineError(f"content directory is missing {required}/: {root}")

    domains, shared = _load_domains(root / "domains")
    templates, owned = _load_templates(root / "templates")
    branches = _load_branches(root / "branches")

    if not domains:
        raise PipelineError("no domain files found")

    return Content(
        domains=domains,
        templates=templates,
        branches=branches,
        capabilities=tuple(shared + owned),
    )
