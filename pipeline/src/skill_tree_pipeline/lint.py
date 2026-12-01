"""Offline lint of authored content against the seed constants."""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Literal

from .content import Capability, Content, ContentFile
from .seed_data import BINDINGS, LADDERS, REGIONS

CAP_ID_RE = re.compile(r"^can-[a-z0-9]+(-[a-z0-9]+)*$")
LEVEL_RE = re.compile(r"\b(level|rung|lvl)\s*#?\s*\d+\b", re.IGNORECASE)

KINDS = {"atom", "group"}
EDGE_KINDS = {"part_of", "member_of", "specializes", "requires", "suggests"}
EDGE_ROLES = {"required", "optional", "alternative", "critical"}
COMPOSITION_KINDS = {"part_of", "member_of"}

LADDER_IDS = {ladder.id for ladder in LADDERS}
RUNG_POSITIONS = {ladder.id: {pos for pos, _ in ladder.rungs} for ladder in LADDERS}
RUNG_LABELS = sorted({label for ladder in LADDERS for _, label in ladder.rungs})
RUNG_LABEL_RES = tuple(
    (label, re.compile(rf"\b{re.escape(label)}\b", re.IGNORECASE)) for label in RUNG_LABELS
)
BINDING_IDS = {binding.id for binding in BINDINGS}
REGION_IDS = {region.id for region in REGIONS}
REGION_ORDER = {region.id: index for index, region in enumerate(REGIONS)}
SKELETON_REGIONS = {region.id for region in REGIONS if region.skeleton}

Severity = Literal["error", "warning"]


@dataclass(frozen=True)
class Finding:
    severity: Severity
    code: str
    location: str
    message: str


def _error(findings: list[Finding], code: str, location: str, message: str) -> None:
    findings.append(Finding("error", code, location, message))


def _warning(findings: list[Finding], code: str, location: str, message: str) -> None:
    findings.append(Finding("warning", code, location, message))


def _location(file: ContentFile, capability: Capability) -> str:
    return f"{file.stem}.json:{capability.id}"


def _descriptor_label(descriptor: str) -> str | None:
    for label, pattern in RUNG_LABEL_RES:
        if pattern.search(descriptor):
            return label
    return None


def _lint_file(file: ContentFile, findings: list[Finding]) -> None:
    if file.stem != file.region.id:
        _error(
            findings,
            "file-stem",
            f"{file.stem}.json",
            f"file stem {file.stem!r} does not match region id {file.region.id!r}",
        )
    if not file.region.id.strip():
        _error(findings, "region-id-empty", f"{file.stem}.json", "region id is empty")
    if not file.region.name.strip():
        _error(findings, "region-name-empty", f"{file.stem}.json", "region name is empty")


def _lint_identity(capability: Capability, location: str, findings: list[Finding]) -> None:
    if not CAP_ID_RE.match(capability.id):
        _error(
            findings,
            "cap-id-format",
            location,
            f"id {capability.id!r} is not kebab-case prefixed 'can-'",
        )
    if capability.kind not in KINDS:
        _error(findings, "cap-kind", location, f"kind {capability.kind!r} is not atom or group")

    verb = (capability.verb or "").strip()
    obj = (capability.object or "").strip()
    if len(verb.split()) != 1:
        _error(findings, "cap-verb", location, f"verb {capability.verb!r} must be one word")
    if not obj:
        _error(findings, "cap-object", location, "object is empty")

    if capability.conditions:
        expected = f"can {verb} {obj} under {capability.conditions}"
    else:
        expected = f"can {verb} {obj}"
    if capability.title != expected:
        _error(findings, "cap-title", location, f"title should be {expected!r}")


def _lint_stale_after(capability: Capability, location: str, findings: list[Finding]) -> None:
    value = capability.stale_after
    if value is None:
        return
    if isinstance(value, bool) or not isinstance(value, int) or value <= 0:
        _error(
            findings,
            "stale-after",
            location,
            f"stale_after must be a positive number of months or null, got {value!r}",
        )


def _lint_ladders(capability: Capability, location: str, findings: list[Finding]) -> None:
    if not capability.ladders:
        _error(findings, "ladder-missing", location, "at least one ladder is required")
        return

    primaries = sum(1 for ladder in capability.ladders if ladder.is_primary)
    if primaries != 1:
        _error(
            findings,
            "ladder-primary",
            location,
            f"expected exactly one primary ladder, found {primaries}",
        )

    seen: set[str] = set()
    for ladder in capability.ladders:
        if ladder.ladder_id in seen:
            _error(
                findings,
                "ladder-duplicate",
                location,
                f"ladder {ladder.ladder_id!r} appears more than once",
            )
        seen.add(ladder.ladder_id)

        known = ladder.ladder_id in LADDER_IDS
        if not known:
            _error(
                findings,
                "ladder-unknown",
                location,
                f"ladder {ladder.ladder_id!r} is not seeded",
            )

        positions = [rung.pos for rung in ladder.rungs]
        if positions != sorted(positions) or len(set(positions)) != len(positions):
            _error(
                findings,
                "ladder-rung-order",
                location,
                f"rungs on {ladder.ladder_id!r} must be unique and ascending, got {positions}",
            )

        for rung in ladder.rungs:
            if not rung.descriptor.strip():
                _error(
                    findings,
                    "descriptor-empty",
                    location,
                    f"descriptor at {ladder.ladder_id} pos {rung.pos} is empty",
                )
            if LEVEL_RE.search(rung.descriptor):
                _error(
                    findings,
                    "descriptor-level",
                    location,
                    f"descriptor at {ladder.ladder_id} pos {rung.pos} names a level number",
                )
            label = _descriptor_label(rung.descriptor)
            if label is not None:
                _error(
                    findings,
                    "descriptor-label",
                    location,
                    f"descriptor at {ladder.ladder_id} pos {rung.pos} uses rung label {label!r}",
                )
            if known and rung.pos not in RUNG_POSITIONS[ladder.ladder_id]:
                _error(
                    findings,
                    "ladder-pos",
                    location,
                    f"pos {rung.pos} is not a rung of {ladder.ladder_id!r}",
                )


def _primary_rung_count(capability: Capability) -> int:
    return sum(len(ladder.rungs) for ladder in capability.ladders if ladder.is_primary)


def _lint_rungs(
    capability: Capability, location: str, findings: list[Finding], *, skeleton: bool
) -> None:
    if capability.kind == "group":
        total = sum(len(ladder.rungs) for ladder in capability.ladders)
        if total:
            _error(findings, "group-rungs", location, "groups must not carry rungs")
        return
    if capability.kind != "atom":
        return
    # Skeleton regions carry titles only; descriptors arrive in the deep-authoring phases.
    if skeleton:
        return

    primary = _primary_rung_count(capability)
    if capability.foundation:
        if primary < 1:
            _error(
                findings,
                "foundation-rungs",
                location,
                "foundation atom needs at least one rung on its primary ladder",
            )
        return
    if primary < 2:
        _error(
            findings,
            "atom-rungs",
            location,
            f"non-foundation atom needs at least two rungs on its primary ladder, found {primary}",
        )


def _lint_flags(capability: Capability, location: str, findings: list[Finding]) -> None:
    if capability.foundation and capability.kind != "atom":
        _error(findings, "foundation-kind", location, "only atoms may be foundation")


def _lint_regions(
    capability: Capability, home_region: str, location: str, findings: list[Finding]
) -> None:
    if not capability.regions:
        _error(findings, "regions-empty", location, "regions must not be empty")
        return
    if len(set(capability.regions)) != len(capability.regions):
        _error(findings, "regions-duplicate", location, "regions contain duplicates")
    if capability.regions[0] != home_region:
        _error(
            findings,
            "region-home",
            location,
            f"regions[0] {capability.regions[0]!r} is not the file region {home_region!r}",
        )
    elif any(region_id in REGION_IDS for region_id in capability.regions):
        earliest = min(
            (region_id for region_id in capability.regions if region_id in REGION_IDS),
            key=REGION_ORDER.__getitem__,
        )
        if earliest != home_region:
            _error(
                findings,
                "region-home",
                location,
                f"home {home_region!r} is not the earliest seeded region {earliest!r}",
            )
    for region_id in capability.regions:
        if region_id not in REGION_IDS:
            _error(findings, "region-unknown", location, f"region {region_id!r} is not seeded")


def _lint_edges(capability: Capability, location: str, findings: list[Finding]) -> None:
    seen_triples: set[tuple[str, str, str | None]] = set()
    binding_states: dict[tuple[str, str], set[bool]] = {}
    for edge in capability.edges:
        if edge.kind not in EDGE_KINDS:
            _error(findings, "edge-kind", location, f"edge kind {edge.kind!r} is not allowed")
        if edge.role not in EDGE_ROLES:
            _error(findings, "edge-role", location, f"edge role {edge.role!r} is not allowed")
        if edge.binding_id is not None and edge.binding_id not in BINDING_IDS:
            _error(
                findings,
                "edge-binding",
                location,
                f"binding {edge.binding_id!r} is not seeded",
            )
        if edge.dst == capability.id:
            _error(findings, "edge-self", location, "edge points at its own capability")

        triple = (edge.dst, edge.kind, edge.binding_id)
        if triple in seen_triples:
            _error(
                findings,
                "edge-duplicate",
                location,
                f"duplicate edge to {edge.dst!r} ({edge.kind}, binding {edge.binding_id!r})",
            )
        seen_triples.add(triple)
        binding_states.setdefault((edge.dst, edge.kind), set()).add(edge.binding_id is None)

    for (dst, kind), states in binding_states.items():
        if states == {True, False}:
            _error(
                findings,
                "edge-binding-overlap",
                location,
                f"edge to {dst!r} ({kind}) mixes binding-agnostic and bound variants",
            )


def _lint_capability(
    capability: Capability, file: ContentFile, findings: list[Finding]
) -> None:
    location = _location(file, capability)
    _lint_identity(capability, location, findings)
    _lint_stale_after(capability, location, findings)
    _lint_ladders(capability, location, findings)
    _lint_rungs(capability, location, findings, skeleton=file.region.id in SKELETON_REGIONS)
    _lint_flags(capability, location, findings)
    _lint_regions(capability, file.region.id, location, findings)
    _lint_edges(capability, location, findings)


def _cycle(adjacency: dict[str, list[str]]) -> list[str] | None:
    white, gray, black = 0, 1, 2
    color = {node: white for node in adjacency}
    for start in adjacency:
        if color[start] != white:
            continue
        color[start] = gray
        path = [start]
        stack = [(start, iter(adjacency[start]))]
        while stack:
            node, children = stack[-1]
            advanced = False
            for child in children:
                if color[child] == white:
                    color[child] = gray
                    path.append(child)
                    stack.append((child, iter(adjacency[child])))
                    advanced = True
                    break
                if color[child] == gray:
                    return path[path.index(child) :] + [child]
            if not advanced:
                color[node] = black
                path.pop()
                stack.pop()
    return None


def _lint_graph(index: dict[str, Capability], locations: dict[str, str], findings: list[Finding]) -> None:
    adjacency = {cap_id: [] for cap_id in index}
    for cap_id, capability in index.items():
        for edge in capability.edges:
            if edge.dst not in index:
                _error(
                    findings,
                    "edge-dst",
                    locations[cap_id],
                    f"edge target {edge.dst!r} does not exist",
                )
                continue
            adjacency[cap_id].append(edge.dst)
            if edge.kind in COMPOSITION_KINDS and index[edge.dst].kind != "group":
                _error(
                    findings,
                    "edge-target-group",
                    locations[cap_id],
                    f"{edge.kind} target {edge.dst!r} is not a group",
                )

    cycle = _cycle(adjacency)
    if cycle is not None:
        _error(findings, "graph-cycle", "graph", "cycle: " + " -> ".join(cycle))


def _lint_group_arity(
    index: dict[str, Capability], locations: dict[str, str], findings: list[Finding]
) -> None:
    children: dict[str, set[str]] = {
        cap_id: set() for cap_id, capability in index.items() if capability.kind == "group"
    }
    for src, capability in index.items():
        for edge in capability.edges:
            if edge.kind in COMPOSITION_KINDS and edge.dst in children:
                children[edge.dst].add(src)

    for group_id, sources in children.items():
        if not sources:
            _error(
                findings,
                "group-empty",
                locations[group_id],
                "group has no part_of or member_of children",
            )
        elif len(sources) == 1:
            _warning(
                findings,
                "group-single-child",
                locations[group_id],
                "group has exactly one child",
            )


def _lint_warnings(index: dict[str, Capability], locations: dict[str, str], findings: list[Finding]) -> None:
    for cap_id, capability in index.items():
        location = locations[cap_id]
        if capability.kind == "atom" and " and " in capability.title:
            _warning(
                findings,
                "atom-title-and",
                location,
                "title contains ' and ' and may describe two actions",
            )
        if capability.kind != "atom":
            continue
        child_verb = (capability.verb or "").strip().lower()
        child_object = (capability.object or "").strip().lower()
        if not child_verb or not child_object:
            continue
        for edge in capability.edges:
            if edge.kind not in COMPOSITION_KINDS or edge.dst not in index:
                continue
            parent = index[edge.dst]
            parent_verb = (parent.verb or "").strip().lower()
            parent_object = (parent.object or "").strip().lower()
            if child_verb == parent_verb and child_object in parent_object:
                _warning(
                    findings,
                    "atom-implied",
                    location,
                    f"object {capability.object!r} is implied by parent {edge.dst!r}",
                )
                break


def _lint_region_coverage(content: Content, findings: list[Finding]) -> None:
    covered = {file.region.id for file in content.files if file.capabilities}
    for region in REGIONS:
        if region.id not in covered:
            _error(
                findings,
                "region-uncovered",
                f"{region.id}.json",
                f"region {region.id!r} has no content file with at least one capability",
            )


def lint(content: Content, require_regions: bool = False) -> list[Finding]:
    """Return every finding for ``content``; an empty list means clean."""
    findings: list[Finding] = []
    index: dict[str, Capability] = {}
    locations: dict[str, str] = {}

    for file in content.files:
        _lint_file(file, findings)
        for capability in file.capabilities:
            location = _location(file, capability)
            _lint_capability(capability, file, findings)
            if capability.id in index:
                _error(
                    findings,
                    "cap-id-duplicate",
                    location,
                    f"id also defined at {locations[capability.id]}",
                )
                continue
            index[capability.id] = capability
            locations[capability.id] = location

    _lint_graph(index, locations, findings)
    _lint_group_arity(index, locations, findings)
    _lint_warnings(index, locations, findings)
    if require_regions:
        _lint_region_coverage(content, findings)
    return findings


def format_finding(finding: Finding) -> str:
    return f"{finding.severity} {finding.code} {finding.location}: {finding.message}"
