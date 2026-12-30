"""
algorithms/ida_star.py — From-Scratch IDA* Search for Sokoban
=============================================================
Implements Iterative Deepening A* (IDA*) completely from scratch in pure Python.

Components:
  - Initial threshold = h(start)
  - Depth-first search bounded by current f-threshold
  - Evaluation function f(n) = g(n) + h(n)
  - Threshold updating to the minimum f-cost exceeding the current threshold
  - Path cycle avoidance + per-iteration best-g transposition table (sound
    for fixed-threshold DFS)
  - Custom deadlock pruning via DeadlockDetector
  - Exact walking + pushing path reconstruction
"""

import gc
import time
import tracemalloc
from typing import Dict, List, Optional, Tuple, Any, Set

from sokoban_state import SokobanBoard, SokobanState, Coord
from algorithms.deadlock import DeadlockDetector
from algorithms.heuristic import min_cost_matching_heuristic
from algorithms.astar import SearchResult, reconstruct_full_steps

INF = 10**9


class _ResourceLimitExceeded(Exception):
    def __init__(self, reason: str) -> None:
        super().__init__(reason)
        self.reason = reason


class IDAStarSolver:
    """From-scratch IDA* Search solver for Sokoban."""

    def __init__(
        self,
        board: SokobanBoard,
        time_limit_sec: float = 15.0,
        max_expansions: int = 500000,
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
                    algorithm="IDA*",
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
                    algorithm="IDA*",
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

            threshold = min_cost_matching_heuristic(initial)
            push_chain: List[Tuple[SokobanState, Coord, Coord, str, Coord]] = []
            start_key = initial.canonical_key

            def dfs(
                cur_state: SokobanState,
                cur_key: Any,
                g: int,
                bound: int,
                on_path: Set[Any],
                iter_best_g: Dict[Any, int],
            ) -> Tuple[bool, int]:
                nonlocal nodes_expanded, nodes_generated, deadlocks_detected

                if (nodes_expanded & 255) == 0:
                    if (time.perf_counter() - start_time) > self.time_limit_sec:
                        raise _ResourceLimitExceeded(
                            f"Time limit ({self.time_limit_sec}s) exceeded."
                        )
                    if nodes_expanded >= self.max_expansions:
                        raise _ResourceLimitExceeded(
                            f"Max expansion limit ({self.max_expansions}) reached."
                        )

                h = min_cost_matching_heuristic(cur_state)
                f = g + h
                if f > bound:
                    return False, f

                if cur_state.is_goal():
                    return True, bound

                # Within a single fixed-threshold iteration, if we already visited
                # this canonical state with an equal or smaller g, exploring again
                # cannot reach the goal within `bound`.
                prev_best = iter_best_g.get(cur_key)
                if prev_best is not None and g >= prev_best:
                    return False, INF
                iter_best_g[cur_key] = g

                nodes_expanded += 1
                min_exceeded = INF

                # Order successors by heuristic f-estimate for faster DFS pruning
                candidates = []
                for next_state, box_from, box_to, push_dir, stand_pos in cur_state.generate_legal_pushes():
                    nodes_generated += 1
                    if self.deadlock.is_deadlock(next_state, moved_box=box_to):
                        deadlocks_detected += 1
                        continue
                    nxt_key = next_state.canonical_key
                    if nxt_key in on_path:
                        continue
                    h_nxt = min_cost_matching_heuristic(next_state)
                    candidates.append((h_nxt, next_state, nxt_key, box_from, box_to, push_dir, stand_pos))

                candidates.sort(key=lambda item: item[0])

                for _, next_state, nxt_key, box_from, box_to, push_dir, stand_pos in candidates:
                    on_path.add(nxt_key)
                    push_chain.append((next_state, box_from, box_to, push_dir, stand_pos))

                    found, t = dfs(next_state, nxt_key, g + 1, bound, on_path, iter_best_g)
                    if found:
                        return True, bound

                    push_chain.pop()
                    on_path.remove(nxt_key)

                    if t < min_exceeded:
                        min_exceeded = t

                return False, min_exceeded

            while True:
                on_path: Set[Any] = {start_key}
                iter_best_g: Dict[Any, int] = {}
                push_chain.clear()

                try:
                    found, next_threshold = dfs(
                        initial, start_key, 0, threshold, on_path, iter_best_g
                    )
                except _ResourceLimitExceeded as exc:
                    elapsed = (time.perf_counter() - start_time) * 1000.0
                    curr_mem, peak_mem = (0, 0)
                    if measure_memory:
                        curr_mem, peak_mem = tracemalloc.get_traced_memory()
                    return SearchResult(
                        algorithm="IDA*",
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
                        error=exc.reason,
                    )

                if found:
                    full_steps = reconstruct_full_steps(initial, push_chain)
                    elapsed = (time.perf_counter() - start_time) * 1000.0
                    curr_mem, peak_mem = (0, 0)
                    if measure_memory:
                        curr_mem, peak_mem = tracemalloc.get_traced_memory()
                    return SearchResult(
                        algorithm="IDA*",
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

                if next_threshold >= INF:
                    elapsed = (time.perf_counter() - start_time) * 1000.0
                    curr_mem, peak_mem = (0, 0)
                    if measure_memory:
                        curr_mem, peak_mem = tracemalloc.get_traced_memory()
                    return SearchResult(
                        algorithm="IDA*",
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

                threshold = next_threshold
        finally:
            if measure_memory and tracemalloc.is_tracing():
                tracemalloc.stop()
