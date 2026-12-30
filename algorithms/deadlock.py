"""
algorithms/deadlock.py — Custom Sokoban Deadlock Detection
========================================================
Implements sound deadlock pruning shared by both A* and IDA*:

1. Non-Goal Corner Deadlocks:
   A floor cell (not on a target) bounded by perpendicular walls cannot
   ever have a box pushed out of it.

2. Static Wall-Line / Pull-Unreachable Deadlocks:
   Using reverse pull-reachability from target squares on an otherwise empty
   board, any non-target floor cell from which a single box can NEVER be
   pulled to ANY target is provably dead. This catches all corners, sealed
   wall corridors, and pocket traps with zero false positives.

3. Dynamic 2x2 Freeze Deadlocks:
   If a 2x2 block consists entirely of walls and boxes, and at least one
   box in that 2x2 block is NOT on a target, none of those boxes can ever
   move horizontally or vertically again.
"""

from collections import deque
from typing import Set, Tuple, FrozenSet
from sokoban_state import SokobanBoard, SokobanState, DIRECTIONS, Coord


class DeadlockDetector:
    """
    Precomputes static deadlock squares for a given SokobanBoard and checks
    dynamic deadlocks during search expansion.
    """

    def __init__(self, board: SokobanBoard) -> None:
        self.board = board
        self.corner_deadlocks: FrozenSet[Coord] = self._find_corner_deadlocks()
        self.static_deadlocks: FrozenSet[Coord] = self._compute_static_deadlocks()

    def _find_corner_deadlocks(self) -> FrozenSet[Coord]:
        walls = self.board.walls
        targets = self.board.targets
        corners: Set[Coord] = set()

        for r, c in self.board.floor_cells:
            if (r, c) in targets:
                continue
            up = (r - 1, c) in walls
            down = (r + 1, c) in walls
            left = (r, c - 1) in walls
            right = (r, c + 1) in walls
            if (up and left) or (up and right) or (down and left) or (down and right):
                corners.add((r, c))

        return frozenset(corners)

    def _compute_static_deadlocks(self) -> FrozenSet[Coord]:
        """
        Backward pull-reachability from every target square.
        If a single box on `cell` can be pulled to a target cell (assuming no
        other boxes exist), then `cell` is pull-reachable (safe).
        Any interior floor cell NOT pull-reachable from any target is a static
        deadlock (includes all non-goal corners and wall-line traps).
        """
        walls = self.board.walls
        floor = self.board.floor_cells
        targets = self.board.targets

        pull_reachable: Set[Coord] = set(targets)
        queue: deque[Coord] = deque(targets)

        while queue:
            br, bc = queue.popleft()
            for dr, dc, _ in DIRECTIONS:
                # Reverse of pushing from prev_box -> (br, bc)
                # During a push from prev_box to (br, bc), the player stood at
                # (prev_box - delta) and pushed the box into (br, bc).
                # Pulling from (br, bc) back to prev_box requires both prev_box
                # and the player's pull-stand square (prev_box - delta) to be floor.
                prev_box = (br - dr, bc - dc)
                player_stand = (br - 2 * dr, bc - 2 * dc)
                if (
                    prev_box in floor
                    and prev_box not in walls
                    and player_stand in floor
                    and player_stand not in walls
                    and prev_box not in pull_reachable
                ):
                    pull_reachable.add(prev_box)
                    queue.append(prev_box)

        dead = floor - pull_reachable
        return frozenset(dead)

    def is_deadlock(self, state: SokobanState, moved_box: Coord | None = None) -> bool:
        """
        Checks whether `state` is in a provably unsolvable deadlock.
        If `moved_box` is provided, optimizes checks around the newly pushed box.
        """
        boxes = state.boxes
        targets = self.board.targets
        walls = self.board.walls

        # 1. Static deadlocks (corners + wall-line traps)
        if moved_box is not None:
            if moved_box in self.static_deadlocks:
                return True
        else:
            for box in boxes:
                if box in self.static_deadlocks:
                    return True

        # 2. Dynamic 2x2 freeze check (a 2x2 cluster of walls/boxes with >=1 non-target box)
        check_boxes = [moved_box] if moved_box is not None else list(boxes)
        solid = walls | boxes
        for br, bc in check_boxes:
            # Test the 4 possible 2x2 squares containing (br, bc)
            for dr in (-1, 0):
                for dc in (-1, 0):
                    cells = (
                        (br + dr, bc + dc),
                        (br + dr, bc + dc + 1),
                        (br + dr + 1, bc + dc),
                        (br + dr + 1, bc + dc + 1),
                    )
                    if all(cell in solid for cell in cells):
                        # Deadlock if any box in this locked 2x2 is NOT on a target
                        for cell in cells:
                            if cell in boxes and cell not in targets:
                                return True

        return False
