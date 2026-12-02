"""Loading content files and shape errors."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from skill_tree_pipeline.content import Content, load
from skill_tree_pipeline.db import PipelineError, content_dir


def write_json(path: Path, payload: object) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload), encoding="utf-8")
    return path


def capability_payload(cid: str = "can-read-a-book") -> dict[str, object]:
    return {
        "id": cid,
        "kind": "atom",
        "title": "can read a book",
        "verb": "read",
        "object": "a book",
        "conditions": None,
        "foundation": False,
        "stale_after": None,
        "ladders": [
            {
                "ladder_id": "cefr",
                "is_primary": True,
                "rungs": [
                    {"pos": 3, "descriptor": "reads a short book"},
                    {"pos": 4, "descriptor": "reads a novel"},
                ],
            }
        ],
        "edges": [],
    }


def domain_payload(domain_id: str = "language") -> dict[str, object]:
    return {
        "domain": {"id": domain_id, "name": domain_id.title(), "color": "#3b82f6", "sort": 1},
        "capabilities": [capability_payload()],
    }


def template_payload(template_id: str = "language.natural") -> dict[str, object]:
    return {
        "template": {
            "id": template_id,
            "domain": "language",
            "label": "A natural language",
            "kind": "language",
            "sort": 1,
        },
        "capabilities": [capability_payload("can-hold-a-conversation")],
    }


def branch_payload(parent: str | None = None) -> dict[str, object]:
    return {
        "branch": {
            "parent": parent,
            "domain": "language",
            "template": "language.natural",
            "label": "Japanese",
            "suggested": True,
            "default_child_template": None,
            "sort": 1,
        }
    }


def write_content(
    root: Path,
    *,
    domain_id: str = "language",
    template_id: str = "language.natural",
    branch_path: str = "language/japanese",
    branch_parent: str | None = None,
) -> None:
    write_json(root / "domains" / f"{domain_id}.json", domain_payload(domain_id))
    write_json(root / "templates" / f"{template_id}.json", template_payload(template_id))
    write_json(root / "branches" / f"{branch_path}.json", branch_payload(branch_parent))


def test_load_parses_domains_templates_branches(tmp_path: Path) -> None:
    write_content(tmp_path)

    result = load(tmp_path)

    assert isinstance(result, Content)
    assert [item.id for item in result.domains] == ["language"]
    assert [item.id for item in result.templates] == ["language.natural"]
    assert [item.id for item in result.branches] == ["language/japanese"]
    assert result.domains[0].color == "#3b82f6"
    assert result.branches[0].is_suggested is True


def test_load_assigns_template_scope(tmp_path: Path) -> None:
    write_content(tmp_path)

    result = load(tmp_path)
    shared = next(cap for cap in result.capabilities if cap.id == "can-read-a-book")
    owned = next(cap for cap in result.capabilities if cap.id == "can-hold-a-conversation")

    assert shared.template_id is None
    assert owned.template_id == "language.natural"
    assert owned.domain_id == "language"


def test_load_keeps_stale_after_as_number(tmp_path: Path) -> None:
    payload = domain_payload()
    payload["capabilities"][0]["stale_after"] = 24  # type: ignore[index]
    write_json(tmp_path / "domains" / "language.json", payload)
    write_json(tmp_path / "templates" / "language.natural.json", template_payload())
    write_json(tmp_path / "branches" / "language" / "japanese.json", branch_payload())

    assert load(tmp_path).capabilities[0].stale_after == 24


def test_load_defers_stale_after_shape_to_lint(tmp_path: Path) -> None:
    payload = domain_payload()
    payload["capabilities"][0]["stale_after"] = "soon"  # type: ignore[index]
    write_json(tmp_path / "domains" / "language.json", payload)
    write_json(tmp_path / "templates" / "language.natural.json", template_payload())
    write_json(tmp_path / "branches" / "language" / "japanese.json", branch_payload())

    assert load(tmp_path).capabilities[0].stale_after == "soon"


def test_load_rejects_malformed_json(tmp_path: Path) -> None:
    write_content(tmp_path)
    (tmp_path / "domains" / "language.json").write_text("{not json", encoding="utf-8")

    with pytest.raises(PipelineError) as excinfo:
        load(tmp_path)

    assert "invalid JSON" in str(excinfo.value)
    assert "language.json" in str(excinfo.value)


def test_load_reports_missing_field_with_context(tmp_path: Path) -> None:
    write_content(tmp_path)
    payload = domain_payload()
    del payload["capabilities"][0]["kind"]  # type: ignore[index]
    write_json(tmp_path / "domains" / "language.json", payload)

    with pytest.raises(PipelineError) as excinfo:
        load(tmp_path)

    message = str(excinfo.value)
    assert "capabilities[0]" in message
    assert "kind" in message


def test_load_rejects_wrong_field_type(tmp_path: Path) -> None:
    write_content(tmp_path)
    payload = domain_payload()
    payload["capabilities"][0]["domains"] = "knowledge"  # type: ignore[index]
    write_json(tmp_path / "domains" / "language.json", payload)

    with pytest.raises(PipelineError) as excinfo:
        load(tmp_path)

    assert "domains" in str(excinfo.value)
    assert "array" in str(excinfo.value)


def test_load_rejects_non_object_file(tmp_path: Path) -> None:
    write_content(tmp_path)
    write_json(tmp_path / "domains" / "language.json", [])

    with pytest.raises(PipelineError) as excinfo:
        load(tmp_path)

    assert "expected an object" in str(excinfo.value)


def test_load_rejects_domain_stem_mismatch(tmp_path: Path) -> None:
    write_content(tmp_path)
    payload = domain_payload()
    payload["domain"]["id"] = "tool"  # type: ignore[index]
    write_json(tmp_path / "domains" / "language.json", payload)

    with pytest.raises(PipelineError) as excinfo:
        load(tmp_path)

    assert "does not match domain id" in str(excinfo.value)


def test_load_rejects_branch_path_mismatch(tmp_path: Path) -> None:
    write_content(tmp_path, branch_path="knowledge/japanese")

    with pytest.raises(PipelineError) as excinfo:
        load(tmp_path)

    assert "must be" in str(excinfo.value)


def test_load_missing_directory(tmp_path: Path) -> None:
    with pytest.raises(PipelineError):
        load(tmp_path / "absent")


def test_load_requires_subdirectories(tmp_path: Path) -> None:
    (tmp_path / "domains").mkdir()

    with pytest.raises(PipelineError) as excinfo:
        load(tmp_path)

    assert "templates" in str(excinfo.value)


def test_content_dir_points_at_repo_content() -> None:
    directory = content_dir()

    assert directory.name == "content"
    assert (directory / "domains").is_dir()
