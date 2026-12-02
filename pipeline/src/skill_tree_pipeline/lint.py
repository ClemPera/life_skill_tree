"""Offline lint of authored v2 content against the seed constants."""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Literal

from .content import Capability, Content
from .seed_data import LADDERS

CAP_ID_RE = re.compile(r"^can-[a-z0-9]+(-[a-z0-9]+)*$")
LEVEL_RE = re.compile(r"\b(level|rung|lvl)\s*#?\s*\d+\b", re.IGNORECASE)
TEMPLATE_ID_RE = re.compile(r"^[a-z0-9]+(\.[a-z0-9-]+)+$")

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

Severity = Literal["error", "warning"]


@dataclass(frozen=True)
class Finding:
    severity: Severity
    code: str
    location: str
    message: str


def format_finding(finding: Finding) -> str:
    return f"{finding.severity}: {finding.code} {finding.location}: {finding.message}"


def _error(findings: list[Finding], code: str, location: str, message: str) -> None:
    findings.append(Finding("error", code, location, message))


def _warning(findings: list[Finding], code: str, location: str, message: str) -> None:
    findings.append(Finding("warning", code, location, message))


def _descriptor_label(descriptor: str) -> str | None:
    for label, pattern in RUNG_LABEL_RES:
        if pattern.search(descriptor):
            return label
    return None


def _lint_domains(content: Content, findings: list[Finding]) -> None:
    seen: set[str] = set()
    for domain in content.domains:
        location = f"domains/{domain.id}.json"
        if not domain.id.strip():
            _error(findings, "domain-id-empty", location, "domain id is empty")
        if domain.id in seen:
            _error(findings, "domain-duplicate", location, f"duplicate domain id {domain.id!r}")
        seen.add(domain.id)
        if not domain.name.strip():
            _error(findings, "domain-name-empty", location, "domain name is empty")


def _lint_templates(content: Content, findings: list[Finding]) -> None:
    domains = {domain.id for domain in content.domains}
    seen: set[str] = set()
    for template in content.templates:
        location = f"templates/{template.id}.json"
        if not TEMPLATE_ID_RE.match(template.id):
            _error(
                findings,
                "template-id-format",
                location,
                f"template id {template.id!r} must look like 'area.topic'",
            )
        if template.id in seen:
            _error(findings, "template-duplicate", location, f"duplicate template id {template.id!r}")
        seen.add(template.id)
        if template.domain_id not in domains:
            _error(
                findings,
                "template-domain",
                location,
                f"template domain {template.domain_id!r} is not an authored domain",
            )
        if not template.label.strip():
            _error(findings, "template-label-empty", location, "template label is empty")
        if not template.kind.strip():
            _error(findings, "template-kind-empty", location, "template kind is empty")
        owned = [cap for cap in content.capabilities if cap.template_id == template.id]
        if not owned:
            _warning(findings, "template-empty", location, "template has no capabilities")


def _lint_branches(content: Content, findings: list[Finding]) -> None:
    domains = {domain.id for domain in content.domains}
    templates = {template.id for template in content.templates}
    branches = {branch.id: branch for branch in content.branches}
    for branch in content.branches:
        location = f"branches/{branch.id}.json"
        if branch.domain_id not in domains:
            _error(
                findings,
                "branch-domain",
                location,
                f"branch domain {branch.domain_id!r} is not an authored domain",
            )
        if branch.template_id not in templates:
            _error(
                findings,
                "branch-template",
                location,
                f"branch template {branch.template_id!r} is not authored",
            )
        if branch.default_child_template_id is not None and (
            branch.default_child_template_id not in templates
        ):
            _error(
                findings,
                "branch-child-template",
                location,
                f"default child template {branch.default_child_template_id!r} is not authored",
            )
        if branch.parent_id is not None:
            parent = branches.get(branch.parent_id)
            if parent is None:
                _error(
                    findings,
                    "branch-parent",
                    location,
                    f"parent branch {branch.parent_id!r} is not authored",
                )
            elif parent.domain_id != branch.domain_id:
                _error(
                    findings,
                    "branch-parent-domain",
                    location,
                    "branch and parent must share a domain",
                )
        if not branch.label.strip():
            _error(findings, "branch-label-empty", location, "branch label is empty")
        if branch.is_suggested and branch.parent_id is None:
            _warning(
                findings,
                "branch-suggested-root",
                location,
                "top-level branches are always offered; suggested has no effect",
            )


def _lint_identity(capability: Capability, location: str, findings: list[Finding]) -> None:
    if not CAP_ID_RE.match(capability.id):
        _error(
            findings,
            "cap-id-format",
            location,
            f"capability id {capability.id!r} must be kebab-case starting with 'can-'",
        )
    if capability.kind not in KINDS:
        _error(findings, "cap-kind", location, f"kind {capability.kind!r} must be atom or group")
    if not capability.title.strip():
        _error(findings, "cap-title-empty", location, "title is empty")
    if LEVEL_RE.search(capability.title):
        _error(findings, "cap-title-level", location, "title must not reference a numeric level")
    if capability.stale_after is not None and (
        isinstance(capability.stale_after, bool)
        or not isinstance(capability.stale_after, int)
        or capability.stale_after <= 0
    ):
        _error(findings, "cap-stale-after", location, "stale_after must be a positive integer")


def _lint_ladders(capability: Capability, location: str, findings: list[Finding]) -> None:
    if not capability.ladders:
        _error(findings, "cap-ladders-empty", location, "at least one ladder is required")
        return
    primaries = [ladder for ladder in capability.ladders if ladder.is_primary]
    if len(primaries) != 1:
        _error(
            findings,
            "cap-primary-count",
            location,
            f"exactly one primary ladder is required, found {len(primaries)}",
        )
    seen: set[str] = set()
    for ladder in capability.ladders:
        if ladder.ladder_id in seen:
            _error(
                findings,
                "cap-ladder-duplicate",
                location,
                f"ladder {ladder.ladder_id!r} is listed twice",
            )
        seen.add(ladder.ladder_id)
        if ladder.ladder_id not in LADDER_IDS:
            _error(
                findings,
                "cap-ladder-unknown",
                location,
                f"unknown ladder {ladder.ladder_id!r}",
            )
            continue
        positions = RUNG_POSITIONS[ladder.ladder_id]
        rung_positions: set[int] = set()
        for rung in ladder.rungs:
            if rung.pos not in positions:
                _error(
                    findings,
                    "cap-rung-pos",
                    location,
                    f"ladder {ladder.ladder_id!r} has no position {rung.pos}",
                )
            if rung.pos in rung_positions:
                _error(
                    findings,
                    "cap-rung-duplicate",
                    location,
                    f"ladder {ladder.ladder_id!r} lists position {rung.pos} twice",
                )
            rung_positions.add(rung.pos)
            if not rung.descriptor.strip():
                _error(findings, "cap-rung-empty", location, "descriptor is empty")
            if LEVEL_RE.search(rung.descriptor):
                _error(
                    findings,
                    "cap-rung-level",
                    location,
                    "descriptor must not reference a numeric level",
                )
            label = _descriptor_label(rung.descriptor)
            if label is not None:
                _warning(
                    findings,
                    "cap-rung-label",
                    location,
                    f"descriptor repeats the ladder label {label!r}",
                )


def _lint_edges(
    content: Content, capability: Capability, location: str, findings: list[Finding]
) -> None:
    by_id = {item.id: item for item in content.capabilities}
    seen: set[tuple[str, str]] = set()
    for edge in capability.edges:
        if edge.kind not in EDGE_KINDS:
            _error(findings, "edge-kind", location, f"unknown edge kind {edge.kind!r}")
        if edge.role not in EDGE_ROLES:
            _error(findings, "edge-role", location, f"unknown edge role {edge.role!r}")
        if edge.dst == capability.id:
            _error(findings, "edge-self", location, "an edge cannot point at itself")
            continue
        target = by_id.get(edge.dst)
        if target is None:
            _error(findings, "edge-target", location, f"edge target {edge.dst!r} is not authored")
            continue
        key = (edge.dst, edge.kind)
        if key in seen:
            _error(
                findings,
                "edge-duplicate",
                location,
                f"edge to {edge.dst!r} with kind {edge.kind!r} is duplicated",
            )
        seen.add(key)
        if edge.kind in COMPOSITION_KINDS:
            if target.template_id != capability.template_id:
                _error(
                    findings,
                    "edge-scope",
                    location,
                    f"composition edge to {edge.dst!r} crosses templates",
                )
            elif capability.template_id is None and target.domain_id != capability.domain_id:
                _error(
                    findings,
                    "edge-shared-domain",
                    location,
                    f"shared composition edge to {edge.dst!r} crosses domains",
                )
            if target.kind == "atom":
                _error(
                    findings,
                    "edge-atom-container",
                    location,
                    f"composition edge targets atom {edge.dst!r}; only groups can contain",
                )


def _lint_groups(content: Content, findings: list[Finding]) -> None:
    has_children: set[str] = set()
    for capability in content.capabilities:
        for edge in capability.edges:
            if edge.kind in COMPOSITION_KINDS:
                has_children.add(edge.dst)
    for capability in content.capabilities:
        if capability.kind == "group" and capability.id not in has_children:
            _warning(
                findings,
                "group-empty",
                f"{capability.template_id or capability.domain_id}:{capability.id}",
                "group has no members",
            )


def lint(content: Content, *, require_domains: bool = True) -> list[Finding]:
    findings: list[Finding] = []
    _lint_domains(content, findings)
    _lint_templates(content, findings)
    _lint_branches(content, findings)

    domains = {domain.id for domain in content.domains}
    templates = {template.id for template in content.templates}
    seen: set[str] = set()
    for capability in content.capabilities:
        location = f"{capability.template_id or capability.domain_id}:{capability.id}"
        if capability.id in seen:
            _error(findings, "cap-duplicate", location, f"duplicate capability id {capability.id!r}")
        seen.add(capability.id)
        if capability.domain_id not in domains:
            _error(
                findings,
                "cap-domain",
                location,
                f"home domain {capability.domain_id!r} is not authored",
            )
        if capability.template_id is not None:
            if capability.template_id not in templates:
                _error(
                    findings,
                    "cap-template",
                    location,
                    f"template {capability.template_id!r} is not authored",
                )
        for domain_id in capability.domains:
            if domain_id not in domains:
                _error(
                    findings,
                    "cap-membership",
                    location,
                    f"membership domain {domain_id!r} is not authored",
                )
            if domain_id == capability.domain_id:
                _warning(
                    findings,
                    "cap-membership-home",
                    location,
                    "membership repeats the home domain",
                )
        _lint_identity(capability, location, findings)
        _lint_ladders(capability, location, findings)
        _lint_edges(content, capability, location, findings)

    _lint_groups(content, findings)

    if require_domains:
        for domain in content.domains:
            populated = any(cap.domain_id == domain.id for cap in content.capabilities)
            branched = any(branch.domain_id == domain.id for branch in content.branches)
            if not populated and not branched:
                _warning(
                    findings,
                    "domain-empty",
                    f"domains/{domain.id}.json",
                    "domain has no capabilities or branches",
                )
    return findings
