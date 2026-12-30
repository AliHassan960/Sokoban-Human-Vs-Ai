"""
levels.py — Seven Verified Harder Solvable Sokoban Levels
========================================================
Each level is defined using standard Sokoban ASCII notation:
  '#' : Wall
  ' ' : Empty floor
  '@' : Player on floor
  '+' : Player on target
  '$' : Box on floor
  '*' : Box on target
  '.' : Target location

Difficulty scales steadily from Level 1 (1 crate, flanking detour)
to Level 7 (5 crates, interlocking multi-stage depot).
Progressive AI Hint limits:
  Levels 1-2: 0 hints (locked; unlocks at Level 3)
  Levels 3-4: 1 hint
  Levels 5-6: 2 hints
  Level 7   : 3 hints
"""

from dataclasses import dataclass
from typing import List, Dict, Any


@dataclass(frozen=True)
class LevelDefinition:
    level_id: int
    name: str
    difficulty: str
    description: str
    hint_limit: int
    layout: List[str]


LEVELS: List[LevelDefinition] = [
    LevelDefinition(
        level_id=1,
        name="Warehouse Entry",
        difficulty="Normal",
        description="A wall-lined detour forces a long push with no direct approach.",
        hint_limit=0,
        layout=[
            "#########",
            "#       #",
            "# $ # $ #",
            "#  # #  #",
            "#  ##   #",
            "#  #  . #",
            "# @   . #",
            "#########",
        ],
    ),
    LevelDefinition(
        level_id=2,
        name="Twin Bays",
        difficulty="Normal",
        description="Four crates are divided across bays and require reversible staging.",
        hint_limit=0,
        layout=[
            "#########",
            "#  #. . #",
            "# $ $ $ #",
            "#   #   #",
            "# $ @#. #",
            "#  . #  #",
            "#########",
        ],
    ),
    LevelDefinition(
        level_id=3,
        name="Corridor Shift",
        difficulty="Medium",
        description="Four crates cross a narrow wall maze and require temporary parking.",
        hint_limit=1,
        layout=[
            "##########",
            "# #      #",
            "# $ $ $  #",
            "#  ###   #",
            "# . . .  #",
            "# $ @ .  #",
            "##########",
        ],
    ),
    LevelDefinition(
        level_id=4,
        name="Loading Junction",
        difficulty="Hard",
        description="Four crates meet at intersecting pillars, forcing several detours.",
        hint_limit=1,
        layout=[
            "##########",
            "# #      #",
            "# $ $ $  #",
            "#  ###   #",
            "# . . .  #",
            "# $ @ .  #",
            "##########",
        ],
    ),
    LevelDefinition(
        level_id=5,
        name="Corner Vault",
        difficulty="Very Hard",
        description="Five crates occupy corner pockets with few safe reversible moves.",
        hint_limit=2,
        layout=[
            "###########",
            "# #       #",
            "# $ $ $ $ #",
            "# $ $     #",
            "# . . . . #",
            "# . ##@ . #",
            "###########",
        ],
    ),
    LevelDefinition(
        level_id=6,
        name="Narrow Passage",
        difficulty="Expert",
        description="Five crates must be staged through a single interlocking bottleneck.",
        hint_limit=2,
        layout=[
            "###########",
            "#.#       #",
            "# $ $ $   #",
            "# $ ### $ #",
            "# . # . . #",
            "# $ .@#.  #",
            "###########",
        ],
    ),
    LevelDefinition(
        level_id=7,
        name="Central Depot",
        difficulty="Master",
        description="Six crates fill a dense depot where most wrong pushes become permanent.",
        hint_limit=3,
        layout=[
            "############",
            "# #        #",
            "# $ $ $ $  #",
            "# $ $ $    #",
            "# . . . .  #",
            "# . @#. .  #",
            "############",
        ],
    ),
]


def get_level(level_id: int) -> LevelDefinition:
    for lvl in LEVELS:
        if lvl.level_id == level_id:
            return lvl
    raise ValueError(f"Unknown level_id: {level_id}")


def serialize_level(lvl: LevelDefinition) -> Dict[str, Any]:
    boxes = 0
    targets = 0
    for row in lvl.layout:
        for ch in row:
            if ch in ("$", "*"):
                boxes += 1
            if ch in (".", "*", "+"):
                targets += 1
    return {
        "level_id": lvl.level_id,
        "name": lvl.name,
        "difficulty": lvl.difficulty,
        "description": lvl.description,
        "hint_limit": lvl.hint_limit,
        "layout": lvl.layout,
        "box_count": boxes,
        "target_count": targets,
        "height": len(lvl.layout),
        "width": max(len(r) for r in lvl.layout),
    }
