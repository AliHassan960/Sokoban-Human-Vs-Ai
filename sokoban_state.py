"""
sokoban_state.py — Canonical Push-Based State Representation
============================================================
Defines the immutable Sokoban board state, canonical player normalization
via BFS reachability, legal push generation, and walking path reconstruction.

Both A* Search and IDA* Search use this exact state representation so that
their performance comparison is strictly apples-to-apples.
"""

from collections import deque
from typing import FrozenSet, Tuple, List, Dict, Optional, Set

Coord = Tuple[int, int]

# Movement vectors: (delta_row, delta_col, direction_code)
DIRECTIONS: List[Tuple[int, int, str]] = [
    (-1, 0, "U"),
    (1, 0, "D"),
    (0, -1, "L"),
    (0, 1, "R"),
]

DIR_DELTA: Dict[str, Tuple[int, int]] = {d: (dr, dc) for dr, dc, d in DIRECTIONS}


class SokobanBoard:
    """Static geometry of a Sokoban level (walls, targets, interior floor)."""

    def __init__(self, layout: List[str]) -> None:
        self.height: int = len(layout)
        self.width: int = max((len(row) for row in layout), default=0)
        walls: Set[Coord] = set()
        targets: Set[Coord] = set()
        boxes: Set[Coord] = set()
        player: Optional[Coord] = None

        for r, row in enumerate(layout):
            for c in range(self.width):
                ch = row[c] if c < len(row) else " "
                pos = (r, c)
                if ch == "#":
                    walls.add(pos)
                elif ch == ".":
                    targets.add(pos)
                elif ch == "$":
                    boxes.add(pos)
                elif ch == "*":
                    boxes.add(pos)
                    targets.add(pos)
                elif ch == "@":
                    player = pos
                elif ch == "+":
                    player = pos
                    targets.add(pos)

        if player is None:
            raise ValueError("Level layout is missing a player ('@' or '+').")
        if len(boxes) != len(targets):
            raise ValueError(
                f"Box count ({len(boxes)}) does not match target count ({len(targets)})."
            )

        self.walls: FrozenSet[Coord] = frozenset(walls)
        self.targets: FrozenSet[Coord] = frozenset(targets)
        self.initial_boxes: FrozenSet[Coord] = frozenset(boxes)
        self.initial_player: Coord = player

        # Compute interior floor cells reachable from initial player (ignoring boxes)
        # so static deadlock analysis only evaluates reachable warehouse floor cells.
        self.floor_cells: FrozenSet[Coord] = self._compute_interior_floor()

    def _compute_interior_floor(self) -> FrozenSet[Coord]:
        visited: Set[Coord] = {self.initial_player}
        queue: deque[Coord] = deque([self.initial_player])
        while queue:
            r, c = queue.popleft()
            for dr, dc, _ in DIRECTIONS:
                nxt = (r + dr, c + dc)
                if (
                    0 <= nxt[0] < self.height
                    and 0 <= nxt[1] < self.width
                    and nxt not in self.walls
                    and nxt not in visited
                ):
                    visited.add(nxt)
                    queue.append(nxt)
        return frozenset(visited)

    def initial_state(self) -> "SokobanState":
        return SokobanState(
            board=self,
            player=self.initial_player,
            boxes=self.initial_boxes,
        )


class SokobanState:
    """
    Push-based Sokoban search state.

    Canonical Key:
      (boxes, normalized_player)
    where normalized_player is the lexicographically smallest (row, col)
    reachable by the player without pushing any box. This avoids treating
    equivalent player positions within the same reachable region as distinct
    search states.
    """

    __slots__ = (
        "board",
        "player",
        "boxes",
        "_reachable",
        "_norm_player",
        "_canonical_key",
    )

    def __init__(
        self,
        board: SokobanBoard,
        player: Coord,
        boxes: FrozenSet[Coord],
    ) -> None:
        self.board = board
        self.player = player
        self.boxes = boxes
        self._reachable: Optional[Set[Coord]] = None
        self._norm_player: Optional[Coord] = None
        self._canonical_key: Optional[Tuple[FrozenSet[Coord], Coord]] = None

    def is_goal(self) -> bool:
        return self.boxes == self.board.targets

    def compute_reachable(self) -> Tuple[Set[Coord], Coord]:
        """BFS over non-wall, non-box cells from current player position."""
        if self._reachable is not None and self._norm_player is not None:
            return self._reachable, self._norm_player

        walls = self.board.walls
        boxes = self.boxes
        h, w = self.board.height, self.board.width

        visited: Set[Coord] = {self.player}
        queue: deque[Coord] = deque([self.player])
        min_pos = self.player

        while queue:
            r, c = queue.popleft()
            if (r, c) < min_pos:
                min_pos = (r, c)
            for dr, dc, _ in DIRECTIONS:
                nr, nc = r + dr, c + dc
                nxt = (nr, nc)
                if (
                    0 <= nr < h
                    and 0 <= nc < w
                    and nxt not in walls
                    and nxt not in boxes
                    and nxt not in visited
                ):
                    visited.add(nxt)
                    queue.append(nxt)

        self._reachable = visited
        self._norm_player = min_pos
        return visited, min_pos

    @property
    def canonical_key(self) -> Tuple[FrozenSet[Coord], Coord]:
        if self._canonical_key is None:
            _, norm_p = self.compute_reachable()
            self._canonical_key = (self.boxes, norm_p)
        return self._canonical_key

    def generate_legal_pushes(
        self,
    ) -> List[Tuple["SokobanState", Coord, Coord, str, Coord]]:
        """
        Generates all legal single-box pushes from this state.
        Returns a list of tuples:
          (next_state, box_from, box_to, push_dir, push_stand_pos)
        """
        reachable, _ = self.compute_reachable()
        walls = self.board.walls
        boxes = self.boxes
        h, w = self.board.height, self.board.width
        successors: List[Tuple[SokobanState, Coord, Coord, str, Coord]] = []

        # Deterministic iteration order for reproducible search behavior
        for br, bc in sorted(boxes):
            for dr, dc, d_code in DIRECTIONS:
                # Position the player must stand at to push box in (dr, dc)
                stand_pos = (br - dr, bc - dc)
                # Destination cell for the pushed box
                dest_pos = (br + dr, bc + dc)

                if stand_pos not in reachable:
                    continue
                if not (0 <= dest_pos[0] < h and 0 <= dest_pos[1] < w):
                    continue
                if dest_pos in walls or dest_pos in boxes:
                    continue

                new_boxes = (boxes - {(br, bc)}) | {dest_pos}
                next_state = SokobanState(
                    board=self.board,
                    player=(br, bc),  # Player steps into box's former square
                    boxes=new_boxes,
                )
                successors.append(
                    (next_state, (br, bc), dest_pos, d_code, stand_pos)
                )

        return successors

    def shortest_walk_path(self, start: Coord, goal: Coord) -> List[str]:
        """
        Reconstructs the shortest sequence of walking directions ('U','D','L','R')
        from `start` to `goal` avoiding walls and current box positions.
        """
        if start == goal:
            return []

        walls = self.board.walls
        boxes = self.boxes
        h, w = self.board.height, self.board.width

        visited: Set[Coord] = {start}
        parent: Dict[Coord, Tuple[Coord, str]] = {}
        queue: deque[Coord] = deque([start])

        while queue:
            cur = queue.popleft()
            if cur == goal:
                break
            r, c = cur
            for dr, dc, d_code in DIRECTIONS:
                nr, nc = r + dr, c + dc
                nxt = (nr, nc)
                if (
                    0 <= nr < h
                    and 0 <= nc < w
                    and nxt not in walls
                    and nxt not in boxes
                    and nxt not in visited
                ):
                    visited.add(nxt)
                    parent[nxt] = (cur, d_code)
                    queue.append(nxt)

        if goal not in parent:
            raise RuntimeError(f"Unreachable walk target {goal} from {start}")

        path: List[str] = []
        curr = goal
        while curr != start:
            prev, d_code = parent[curr]
            path.append(d_code)
            curr = prev
        path.reverse()
        return path
