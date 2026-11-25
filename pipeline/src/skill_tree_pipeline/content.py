"""Load authored content files into typed structures."""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from .db import PipelineError


@dataclass(frozen=True)
class Region:
    id: str
    name: str
    color: str | None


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
    binding_id: str | None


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
    regions: tuple[str, ...]
    ladders: tuple[LadderBinding, ...]
    edges: tuple[Edge, ...]


@dataclass(frozen=True)
class ContentFile:
    stem: str
    region: Region
    capabilities: tuple[Capability, ...]


@dataclass(frozen=True)
class Content:
    files: tuple[ContentFile, ...]

    @property
    def capabilities(self) -> tuple[Capability, ...]:
        return tuple(cap for file in self.files for cap in file.capabilities)

    @property
    def regions(self) -> tuple[Region, ...]:
        return tuple(file.region for file in self.files)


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


def _string(value: Any, where: str, *, nullable: bool = False) -> str | None:
    if value is None and nullable:
        return None
    if not isinstance(value, str):
        raise _fail(where, "expected a string")
    return value


def _boolean(value: Any, where: str) -> bool:
    if not isinstance(value, bool):
        raise _fail(where, "expected a boolean")
    return value


def _integer(value: Any, where: str) -> int:
    if isinstance(value, bool) or not isinstance(value, int):
        raise _fail(where, "expected an integer")
    return value


def _optional_string(obj: dict[str, Any], key: str, where: str) -> str | None:
    if key not in obj:
        return None
    return _string(obj[key], f"{where}.{key}", nullable=True)


def _optional_bool(obj: dict[str, Any], key: str, where: str, default: bool) -> bool:
    if key not in obj:
        return default
    return _boolean(obj[key], f"{where}.{key}")


def _parse_region(raw: Any, where: str) -> Region:
    obj = _object(raw, where)
    return Region(
        id=_string(_required(obj, "id", where), f"{where}.id"),
        name=_string(_required(obj, "name", where), f"{where}.name"),
        color=_optional_string(obj, "color", where),
    )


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
        binding_id=_optional_string(obj, "binding_id", where),
    )


def _parse_capability(raw: Any, where: str) -> Capability:
    obj = _object(raw, where)
    ladders = _list(_required(obj, "ladders", where), f"{where}.ladders")
    edges = _list(_required(obj, "edges", where), f"{where}.edges")
    regions = _list(_required(obj, "regions", where), f"{where}.regions")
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
        regions=tuple(
            _string(value, f"{where}.regions[{index}]")
            for index, value in enumerate(regions)
        ),
        ladders=tuple(
            _parse_ladder(ladder, f"{where}.ladders[{index}]")
            for index, ladder in enumerate(ladders)
        ),
        edges=tuple(
            _parse_edge(edge, f"{where}.edges[{index}]") for index, edge in enumerate(edges)
        ),
    )


def _read_file(path: Path) -> Any:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        raise PipelineError(
            f"{path}: invalid JSON at line {exc.lineno}, column {exc.colno}: {exc.msg}"
        ) from exc
    except OSError as exc:
        raise PipelineError(f"{path}: cannot read file: {exc}") from exc


def load(content_dir: Path) -> Content:
    """Parse every ``*.json`` file under ``content_dir``."""
    directory = Path(content_dir)
    if not directory.is_dir():
        raise PipelineError(f"content directory not found: {directory}")
    files: list[ContentFile] = []
    for path in sorted(directory.glob("*.json")):
        where = str(path)
        raw = _read_file(path)
        obj = _object(raw, where)
        region = _parse_region(_required(obj, "region", where), f"{where}.region")
        capabilities = _list(_required(obj, "capabilities", where), f"{where}.capabilities")
        files.append(
            ContentFile(
                stem=path.stem,
                region=region,
                capabilities=tuple(
                    _parse_capability(cap, f"{where}.capabilities[{index}]")
                    for index, cap in enumerate(capabilities)
                ),
            )
        )
    return Content(files=tuple(files))
