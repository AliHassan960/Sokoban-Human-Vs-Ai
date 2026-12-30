"""
algorithms/astar.py — From-Scratch A* Search for Sokoban
========================================================
Implements push-based A* Search completely from scratch using Python's
standard `heapq` priority queue, closed set, parent tracking, deadlock pruning,
and exact walking path reconstruction.

Evaluation function:
  f(n) = g(n) + h(n)
where:
  g(n) = number of box pushes from initial state
  h(n) = minimum-cost Manhattan bipartite matching (admissible lower bound)
"""

import gc
import heapq
import time
import tracemalloc
from dataclasses import dataclass, field
from typing import Dict, List, Optional, Tuple, Any

from sokoban_state import SokobanBoard, SokobanState, Coord
from algorithms.deadlock import DeadlockDetector
from algorithms.heuristic import min_cost_matching_heuristic


@dataclass
class SearchStep:
    direction: str
    is_push: bool
    player_from: Coord
    player_to: Coord
    box_from: Optional[Coord] = None
    box_to: Optional[Coord] = None

    def to_dict(self) -> Dict[str, Any]:
        return {
            "direction": self.direction,
            "is_push": self.is_push,
            "player_from": list(self.player_from),
            "player_to": list(self.player_to),
            "box_from": list(self.box_from) if self.box_from else None,
            "box_to": list(self.box_to) if self.box_to else None,
        }


@dataclass
class SearchResult:
    algorithm: str
    solved: bool
    execution_time_ms: float
    nodes_expanded: int
    nodes_generated: int
    deadlocks_detected: int
    memory_peak_kb: float
    memory_current_kb: float
    solution_pushes: int
    solution_length: int
    steps: List[SearchStep] = field(default_factory=list)
    timed_out: bool = False
    error: Optional[str] = None

    def to_dict(self) -> Dict[str, Any]:
        return {
            "algorithm": self.algorithm,
            "solved": self.solved,
            "execution_time_ms": round(self.execution_time_ms, 3),
            "nodes_expanded": self.nodes_expanded,
            "nodes_generated": self.nodes_generated,
            "deadlocks_detected": self.deadlocks_detected,
            "memory_peak_kb": round(self.memory_peak_kb, 2),
            "memory_current_kb": round(self.memory_current_kb, 2),
            "solution_pushes": self.solution_pushes,
            "solution_length": self.solution_length,
            "steps": [s.to_dict() for s in self.steps],
            "timed_out": self.timed_out,
            "error": self.error,
        }


def reconstruct_full_steps(
    initial_state: SokobanState,
    push_chain: List[Tuple[SokobanState, Coord, Coord, str, Coord]],
) -> List[SearchStep]:
    """
    Given a sequence of push transitions, reconstructs every single player step
    (walking paths between pushes + the push steps themselves).
    """
    steps: List[SearchStep] = []
    cur_state = initial_state

    from sokoban_state import DIR_DELTA

    for next_state, box_from, box_to, push_dir, stand_pos in push_chain:
        # 1. Walk player from cur_state.player to stand_pos
        walk_dirs = cur_state.shortest_walk_path(cur_state.player, stand_pos)
        pr, pc = cur_state.player
        for wd in walk_dirs:
            dr, dc = DIR_DELTA[wd]
            nxt_p = (pr + dr, pc + dc)
            steps.append(
                SearchStep(
                    direction=wd,
                    is_push=False,
                    player_from=(pr, pc),
                    player_to=nxt_p,
                )
            )
            pr, pc = nxt_p

        # 2. Execute the box push from stand_pos -> box_from (pushing box_from -> box_to)
        steps.append(
            SearchStep(
                direction=push_dir,
                is_push=True,
                player_from=stand_pos,
                player_to=box_from,
                box_from=box_from,
                box_to=box_to,
            )
        )

        cur_state = next_state

    return steps


class AStarSolver:
    """From-scratch A* Search solver for Sokoban."""

    def __init__(
        self,
        board: SokobanBoard,
        time_limit_sec: float = 15.0,
        max_expansions: int = 250000,
    ) -> None:
        self.board = board
        self.deadlock = DeadlockDetector(board)
        self.time_limit_sec = time_limit_sec
        self.max_expansions = max_expansions

    def solve(
        self,
        start_state: Optional[SokobanState] = None,
        measure_memory: bool = True,
    ) -> SearchResult:
        initial = start_state if start_state is not None else self.board.initial_state()

        if measure_memory:
            gc.collect()
            tracemalloc.start()

        start_time = time.perf_counter()
        nodes_expanded = 0
        nodes_generated = 1
        deadlocks_detected = 0

        try:
            if initial.is_goal():
                elapsed = (time.perf_counter() - start_time) * 1000.0
                curr_mem, peak_mem = (0, 0)
                if measure_memory:
                    curr_mem, peak_mem = tracemalloc.get_traced_memory()
                return SearchResult(
                    algorithm="A*",
                    solved=True,
                    execution_time_ms=elapsed,
                    nodes_expanded=0,
                    nodes_generated=1,
                    deadlocks_detected=0,
                    memory_peak_kb=peak_mem / 1024.0,
                    memory_current_kb=curr_mem / 1024.0,
                    solution_pushes=0,
                    solution_length=0,
                    steps=[],
                )

            if self.deadlock.is_deadlock(initial):
                elapsed = (time.perf_counter() - start_time) * 1000.0
                curr_mem, peak_mem = (0, 0)
                if measure_memory:
                    curr_mem, peak_mem = tracemalloc.get_traced_memory()
                return SearchResult(
                    algorithm="A*",
                    solved=False,
                    execution_time_ms=elapsed,
                    nodes_expanded=0,
                    nodes_generated=1,
                    deadlocks_detected=1,
                    memory_peak_kb=peak_mem / 1024.0,
                    memory_current_kb=curr_mem / 1024.0,
                    solution_pushes=0,
                    solution_length=0,
                    error="Initial board state is in a deadlock.",
                )

            start_key = initial.canonical_key
            h0 = min_cost_matching_heuristic(initial)

            # Priority queue entries: (f_cost, h_cost, counter, g_cost, state_key, state)
            counter = 0
            open_heap: List[Tuple[int, int, int, int, Any, SokobanState]] = [
                (h0, h0, counter, 0, start_key, initial)
            ]

            best_g: Dict[Any, int] = {start_key: 0}
            closed: set = set()
            # Parent map: key -> (parent_key, (state, box_from, box_to, push_dir, stand_pos))
            parent: Dict[Any, Tuple[Any, Tuple[SokobanState, Coord, Coord, str, Coord]]] = {}

            while open_heap:
                if (time.perf_counter() - start_time) > self.time_limit_sec:
                    elapsed = (time.perf_counter() - start_time) * 1000.0
                    curr_mem, peak_mem = (0, 0)
                    if measure_memory:
                        curr_mem, peak_mem = tracemalloc.get_traced_memory()
                    return SearchResult(
                        algorithm="A*",
                        solved=False,
                        execution_time_ms=elapsed,
                        nodes_expanded=nodes_expanded,
                        nodes_generated=nodes_generated,
                        deadlocks_detected=deadlocks_detected,
                        memory_peak_kb=peak_mem / 1024.0,
                        memory_current_kb=curr_mem / 1024.0,
                        solution_pushes=0,
                        solution_length=0,
                        timed_out=True,
                        error=f"Time limit ({self.time_limit_sec}s) exceeded.",
                    )

                if nodes_expanded >= self.max_expansions:
                    elapsed = (time.perf_counter() - start_time) * 1000.0
                    curr_mem, peak_mem = (0, 0)
                    if measure_memory:
                        curr_mem, peak_mem = tracemalloc.get_traced_memory()
                    return SearchResult(
                        algorithm="A*",
                        solved=False,
                        execution_time_ms=elapsed,
                        nodes_expanded=nodes_expanded,
                        nodes_generated=nodes_generated,
                        deadlocks_detected=deadlocks_detected,
                        memory_peak_kb=peak_mem / 1024.0,
                        memory_current_kb=curr_mem / 1024.0,
                        solution_pushes=0,
                        solution_length=0,
                        timed_out=True,
                        error=f"Max expansion limit ({self.max_expansions}) reached.",
                    )

                f_val, h_val, _, g_val, cur_key, cur_state = heapq.heappop(open_heap)

                # Skip stale heap entries
                if cur_key in closed or g_val > best_g.get(cur_key, 10**9):
                    continue

                if cur_state.is_goal():
                    # Reconstruct push chain
                    push_chain: List[Tuple[SokobanState, Coord, Coord, str, Coord]] = []
                    k = cur_key
                    while k in parent:
                        p_key, transition = parent[k]
                        push_chain.append(transition)
                        k = p_key
                    push_chain.reverse()

                    full_steps = reconstruct_full_steps(initial, push_chain)
                    elapsed = (time.perf_counter() - start_time) * 1000.0
                    curr_mem, peak_mem = (0, 0)
                    if measure_memory:
                        curr_mem, peak_mem = tracemalloc.get_traced_memory()

                    return SearchResult(
                        algorithm="A*",
                        solved=True,
                        execution_time_ms=elapsed,
                        nodes_expanded=nodes_expanded,
                        nodes_generated=nodes_generated,
                        deadlocks_detected=deadlocks_detected,
                        memory_peak_kb=peak_mem / 1024.0,
                        memory_current_kb=curr_mem / 1024.0,
                        solution_pushes=len(push_chain),
                        solution_length=len(full_steps),
                        steps=full_steps,
                    )

                closed.add(cur_key)
                nodes_expanded += 1

                for next_state, box_from, box_to, push_dir, stand_pos in cur_state.generate_legal_pushes():
                    nodes_generated += 1

                    # Deadlock pruning before adding to open queue
                    if self.deadlock.is_deadlock(next_state, moved_box=box_to):
                        deadlocks_detected += 1
                        continue

                    nxt_key = next_state.canonical_key
                    if nxt_key in closed:
                        continue

                    tentative_g = g_val + 1
                    if tentative_g < best_g.get(nxt_key, 10**9):
                        best_g[nxt_key] = tentative_g
                        parent[nxt_key] = (
                            cur_key,
                            (next_state, box_from, box_to, push_dir, stand_pos),
                        )
                        h_nxt = min_cost_matching_heuristic(next_state)
                        counter += 1
                        heapq.heappush(
                            open_heap,
                            (tentative_g + h_nxt, h_nxt, counter, tentative_g, nxt_key, next_state),
                        )

            elapsed = (time.perf_counter() - start_time) * 1000.0
            curr_mem, peak_mem = (0, 0)
            if measure_memory:
                curr_mem, peak_mem = tracemalloc.get_traced_memory()
            return SearchResult(
                algorithm="A*",
                solved=False,
                execution_time_ms=elapsed,
                nodes_expanded=nodes_expanded,
                nodes_generated=nodes_generated,
                deadlocks_detected=deadlocks_detected,
                memory_peak_kb=peak_mem / 1024.0,
                memory_current_kb=curr_mem / 1024.0,
                solution_pushes=0,
                solution_length=0,
                error="Search space exhausted without finding a solution.",
            )
        finally:
            if measure_memory and tracemalloc.is_tracing():
                tracemalloc.stop()
