"""Database integration tests; skipped unless SKILL_TREE_TEST_DATABASE_URL is set."""

from __future__ import annotations

import json
import os
from pathlib import Path

import pytest

from support import capability, content, domain, ladder, rung, template
from skill_tree_pipeline.apply import apply
from skill_tree_pipeline.content import load
from skill_tree_pipeline.db import PipelineError, connect
from skill_tree_pipeline.export import export
from skill_tree_pipeline.migrate import migrate
from skill_tree_pipeline.seed import seed

URL = os.environ.get("SKILL_TREE_TEST_DATABASE_URL")

pytestmark = pytest.mark.skipif(not URL, reason="SKILL_TREE_TEST_DATABASE_URL is not set")


@pytest.fixture(scope="session")
def url() -> str:
    assert URL is not None
    migrate(URL)
    seed(URL)
    return URL


@pytest.fixture(autouse=True)
def clean(url: str) -> None:
    with connect(url) as conn, conn.transaction():
        conn.execute("truncate capability cascade")
        conn.execute("delete from app_user")
        conn.execute("delete from specific")
        conn.execute("delete from template")
        conn.execute("delete from domain")
    yield


def apply_capabilities(url: str, *capabilities: object) -> None:
    apply(
        url,
        content(
            domains=(domain(),),
            templates=(template(),),
            capabilities=capabilities,  # type: ignore[arg-type]
        ),
    )


def test_primary_flip_applies_with_export_ordering(url: str, tmp_path: Path) -> None:
    first = capability(
        ladders=(
            ladder("cefr", True, (rung(3), rung(4))),
            ladder("bloom", False, (rung(1, "names the parts"),)),
        )
    )
    apply_capabilities(url, first)

    second = capability(
        ladders=(
            ladder("bloom", True, (rung(1, "names the parts"), rung(2, "explains the parts"))),
            ladder("cefr", False, (rung(3),)),
        )
    )
    apply_capabilities(url, second)

    export(url, tmp_path)
    payload = json.loads((tmp_path / "domains" / "language.json").read_text(encoding="utf-8"))
    ladders = payload["capabilities"][0]["ladders"]
    assert ladders[0]["ladder_id"] == "bloom"
    assert ladders[0]["is_primary"] is True


def test_rung_pruned_when_content_removes_it(url: str) -> None:
    three = capability(ladders=(ladder("cefr", True, (rung(3), rung(4), rung(5))),))
    apply_capabilities(url, three)

    two = capability(ladders=(ladder("cefr", True, (rung(3), rung(5))),))
    apply_capabilities(url, two)

    with connect(url) as conn:
        count = conn.execute(
            "select count(*) from capability_rung where capability_id = %s",
            ("can-read-a-book",),
        ).fetchone()[0]
    assert count == 2


def test_membership_pruned_for_present_capability_only(url: str) -> None:
    present = capability(cid="can-read-a-book", domains=("knowledge",))
    absent = capability(
        cid="can-write-a-letter",
        verb="write",
        obj="a letter",
        domains=("knowledge",),
    )
    apply(
        url,
        content(
            domains=(domain(), domain("knowledge")),
            templates=(template(),),
            capabilities=(present, absent),
        ),
    )

    reduced = capability(cid="can-read-a-book")
    apply(
        url,
        content(
            domains=(domain(), domain("knowledge")),
            templates=(template(),),
            capabilities=(reduced,),
        ),
    )

    with connect(url) as conn:
        present_domains = {
            row[0]
            for row in conn.execute(
                "select domain_id from domain_capability where capability_id = %s",
                ("can-read-a-book",),
            ).fetchall()
        }
        absent_domains = {
            row[0]
            for row in conn.execute(
                "select domain_id from domain_capability where capability_id = %s",
                ("can-write-a-letter",),
            ).fetchall()
        }
    assert present_domains == {"language"}
    assert absent_domains == {"language", "knowledge"}


def test_assessment_preflight_refuses_then_allows(url: str) -> None:
    initial = capability(ladders=(ladder("cefr", True, (rung(3), rung(4), rung(5))),))
    apply_capabilities(url, initial)

    with connect(url) as conn, conn.transaction():
        user_id = conn.execute(
            "insert into app_user (email) values ('integration@example.com') returning id"
        ).fetchone()[0]
        conn.execute(
            """
            insert into assessment (user_id, capability_id, domain_id, ladder_id, rung)
            values (%s, %s, %s, %s, %s)
            """,
            (user_id, "can-read-a-book", "language", "cefr", 4),
        )

    reduced = capability(ladders=(ladder("cefr", True, (rung(3), rung(5))),))
    with pytest.raises(PipelineError) as excinfo:
        apply_capabilities(url, reduced)

    message = str(excinfo.value)
    assert "assessment" in message
    assert "can-read-a-book/cefr@4" in message

    apply(
        url,
        content(
            domains=(domain(),),
            templates=(template(),),
            capabilities=(reduced,),
        ),
        allow_assessment_loss=True,
    )

    with connect(url) as conn:
        remaining = conn.execute("select count(*) from assessment").fetchone()[0]
    assert remaining == 0


def test_export_apply_export_byte_equal_with_stale_after(url: str, tmp_path: Path) -> None:
    apply_capabilities(url, capability(stale_after=24))

    first = tmp_path / "first"
    second = tmp_path / "second"
    export(url, first)
    apply(url, load(first))
    export(url, second)

    names = sorted(
        path.relative_to(first).as_posix() for path in first.rglob("*.json")
    )
    assert names
    for name in names:
        assert (first / name).read_bytes() == (second / name).read_bytes()

    payload = json.loads((first / "domains" / "language.json").read_text(encoding="utf-8"))
    assert payload["capabilities"][0]["stale_after"] == 24
