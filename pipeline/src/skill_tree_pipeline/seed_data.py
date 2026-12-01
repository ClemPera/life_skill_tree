"""Seed and validation constants for ladders, rungs, bindings and regions."""

from __future__ import annotations

from typing import NamedTuple


class Ladder(NamedTuple):
    id: str
    name: str
    family: str
    solid_pos: int
    stale_after: str
    rungs: tuple[tuple[int, str], ...]


class Binding(NamedTuple):
    id: str
    label: str
    kind: str


class Region(NamedTuple):
    id: str
    name: str
    color: str
    skeleton: bool = False


LADDERS: tuple[Ladder, ...] = (
    Ladder(
        id="cefr",
        name="CEFR",
        family="language",
        solid_pos=3,
        stale_after="24 months",
        rungs=((1, "A1"), (2, "A2"), (3, "B1"), (4, "B2"), (5, "C1"), (6, "C2")),
    ),
    Ladder(
        id="bloom",
        name="Bloom",
        family="knowledge",
        solid_pos=3,
        stale_after="36 months",
        rungs=(
            (1, "Remember"),
            (2, "Understand"),
            (3, "Apply"),
            (4, "Analyze"),
            (5, "Evaluate"),
            (6, "Create"),
        ),
    ),
    Ladder(
        id="motor",
        name="Motor",
        family="motor",
        solid_pos=3,
        stale_after="24 months",
        rungs=((1, "Copy"), (2, "With cues"), (3, "Unaided"), (4, "Fluent"), (5, "Adaptive")),
    ),
    Ladder(
        id="life_admin",
        name="Life admin",
        family="admin",
        solid_pos=3,
        stale_after="24 months",
        rungs=((1, "With help"), (2, "With a checklist"), (3, "Unaided"), (4, "Handles exceptions")),
    ),
    Ladder(
        id="tool",
        name="Tool",
        family="tool",
        solid_pos=2,
        stale_after="18 months",
        rungs=(
            (1, "Guided"),
            (2, "Familiar tasks"),
            (3, "Unfamiliar tasks"),
            (4, "Extends the tool"),
        ),
    ),
    Ladder(
        id="social",
        name="Social",
        family="social",
        solid_pos=3,
        stale_after="24 months",
        rungs=(
            (1, "With support"),
            (2, "Familiar settings"),
            (3, "Varied settings"),
            (4, "Repairs conflict"),
        ),
    ),
    Ladder(
        id="creative",
        name="Creative",
        family="creative",
        solid_pos=3,
        stale_after="36 months",
        rungs=((1, "Imitates"), (2, "From reference"), (3, "Independent"), (4, "Own voice")),
    ),
)

BINDINGS: tuple[Binding, ...] = (
    Binding(id="global", label="Global", kind="global"),
    Binding(id="ja", label="Japanese", kind="language"),
    Binding(id="ru", label="Russian", kind="language"),
    Binding(id="guitar", label="Guitar", kind="instrument"),
)

REGIONS: tuple[Region, ...] = (
    Region(id="language", name="Language", color="#3b82f6"),
    Region(id="tool", name="Tool", color="#8b5cf6"),
    Region(id="domestic", name="Domestic", color="#f59e0b", skeleton=True),
    Region(id="motor", name="Motor", color="#ef4444", skeleton=True),
    Region(id="knowledge", name="Knowledge", color="#06b6d4", skeleton=True),
    Region(id="social", name="Social", color="#ec4899", skeleton=True),
    Region(id="creative", name="Creative", color="#84cc16", skeleton=True),
)
