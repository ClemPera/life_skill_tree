"""Loading content files and shape errors."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from skill_tree_pipeline.content import Content, load
from skill_tree_pipeline.db import PipelineError, content_dir


def write_region(directory: Path, stem: str, payload: object) -> Path:
    path = directory / f"{stem}.json"
    path.write_text(json.dumps(payload), encoding="utf-8")
    return path


def valid_payload(region_id: str = "language") -> dict[str, object]:
    return {
        "region": {"id": region_id, "name": region_id.title(), "color": "#3b82f6"},
        "capabilities": [
            {
                "id": "can-read-a-book",
                "kind": "atom",
                "title": "can read a book",
                "verb": "read",
                "object": "a book",
                "conditions": None,
                "foundation": False,
                "stale_after": None,
                "regions": [region_id],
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
                "edges": [
                    {"dst": "can-read", "kind": "member_of", "role": "required", "binding_id": None}
                ],
            }
        ],
    }


def test_load_parses_every_file_in_stem_order(tmp_path: Path) -> None:
    write_region(tmp_path, "tool", valid_payload("tool"))
    write_region(tmp_path, "language", valid_payload("language"))

    result = load(tmp_path)

    assert isinstance(result, Content)
    assert [file.stem for file in result.files] == ["language", "tool"]
    capability = result.capabilities[0]
    assert capability.id == "can-read-a-book"
    assert capability.ladders[0].rungs[1].descriptor == "reads a novel"
    assert capability.edges[0].dst == "can-read"
    assert result.regions[0].color == "#3b82f6"


def test_load_keeps_stale_after_as_number(tmp_path: Path) -> None:
    payload = valid_payload()
    payload["capabilities"][0]["stale_after"] = 24  # type: ignore[index]
    write_region(tmp_path, "language", payload)

    assert load(tmp_path).capabilities[0].stale_after == 24


def test_load_defers_stale_after_shape_to_lint(tmp_path: Path) -> None:
    payload = valid_payload()
    payload["capabilities"][0]["stale_after"] = "soon"  # type: ignore[index]
    write_region(tmp_path, "language", payload)

    assert load(tmp_path).capabilities[0].stale_after == "soon"


def test_load_rejects_malformed_json(tmp_path: Path) -> None:
    (tmp_path / "language.json").write_text("{not json", encoding="utf-8")

    with pytest.raises(PipelineError) as excinfo:
        load(tmp_path)

    assert "invalid JSON" in str(excinfo.value)
    assert "language.json" in str(excinfo.value)


def test_load_reports_missing_field_with_context(tmp_path: Path) -> None:
    payload = valid_payload()
    del payload["capabilities"][0]["kind"]  # type: ignore[index]
    write_region(tmp_path, "language", payload)

    with pytest.raises(PipelineError) as excinfo:
        load(tmp_path)

    message = str(excinfo.value)
    assert "capabilities[0]" in message
    assert "kind" in message


def test_load_rejects_wrong_field_type(tmp_path: Path) -> None:
    payload = valid_payload()
    payload["capabilities"][0]["regions"] = "language"  # type: ignore[index]
    write_region(tmp_path, "language", payload)

    with pytest.raises(PipelineError) as excinfo:
        load(tmp_path)

    assert "regions" in str(excinfo.value)
    assert "array" in str(excinfo.value)


def test_load_rejects_non_object_file(tmp_path: Path) -> None:
    write_region(tmp_path, "language", [])

    with pytest.raises(PipelineError) as excinfo:
        load(tmp_path)

    assert "expected an object" in str(excinfo.value)


def test_load_missing_directory(tmp_path: Path) -> None:
    with pytest.raises(PipelineError):
        load(tmp_path / "absent")


def test_content_dir_points_at_repo_content() -> None:
    directory = content_dir()

    assert directory.name == "regions"
    assert directory.parent.name == "content"
