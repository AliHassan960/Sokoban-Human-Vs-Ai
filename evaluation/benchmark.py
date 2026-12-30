"""
evaluation/benchmark.py — Experimental Runner for A* vs IDA*
============================================================
Executes both A* Search and IDA* Search on identical initial states for
either a single level or all seven levels. Uses `tracemalloc` to measure
traced Python memory allocations and `time.perf_counter()` for wall-clock
execution time. Saves all experimental records to SQLite.
"""

import uuid
from typing import Any, Dict, List, Optional

from levels import LEVELS, get_level, serialize_level
from sokoban_state import SokobanBoard
from algorithms.astar import AStarSolver
from algorithms.ida_star import IDAStarSolver
from evaluation.metrics import BenchmarkMetric, compute_summary, export_metrics_to_csv
from evaluation.graphs import generate_all_graphs
from database import save_benchmark_records, get_latest_benchmarks


def run_level_pair(
    level_id: int,
    time_limit_sec: float = 20.0,
) -> List[Dict[str, Any]]:
    """Runs A* and IDA* sequentially on the exact same initial board state."""
    lvl = get_level(level_id)
    meta = serialize_level(lvl)
    board = SokobanBoard(lvl.layout)

    astar_solver = AStarSolver(board, time_limit_sec=time_limit_sec)
    res_a = astar_solver.solve(measure_memory=True)

    ida_solver = IDAStarSolver(board, time_limit_sec=time_limit_sec)
    res_i = ida_solver.solve(measure_memory=True)

    records: List[Dict[str, Any]] = []
    for res in (res_a, res_i):
        metric = BenchmarkMetric(
            level_id=lvl.level_id,
            level_name=lvl.name,
            difficulty=lvl.difficulty,
            box_count=meta["box_count"],
            algorithm=res.algorithm,
            solved=res.solved,
            timed_out=res.timed_out,
            execution_time_ms=res.execution_time_ms,
            nodes_expanded=res.nodes_expanded,
            nodes_generated=res.nodes_generated,
            deadlocks_detected=res.deadlocks_detected,
            memory_peak_kb=res.memory_peak_kb,
            memory_current_kb=res.memory_current_kb,
            solution_pushes=res.solution_pushes,
            solution_length=res.solution_length,
            error=res.error,
        )
        records.append(metric.to_dict())

    return records


def run_benchmark(
    level_id: Optional[int] = None,
    time_limit_sec: float = 20.0,
) -> Dict[str, Any]:
    """
    Runs A* vs IDA* comparison for one level (if level_id provided) or all 7 levels.
    Persists results to SQLite and regenerates comparison graphs from the full
    latest dataset.
    """
    batch_id = str(uuid.uuid4())[:8]
    target_levels = [level_id] if level_id is not None else [l.level_id for l in LEVELS]

    new_records: List[Dict[str, Any]] = []
    for lid in target_levels:
        new_records.extend(run_level_pair(lid, time_limit_sec=time_limit_sec))

    save_benchmark_records(batch_id, new_records)
    latest_records = get_latest_benchmarks()
    summary = compute_summary(latest_records)
    graphs = generate_all_graphs(latest_records)

    return {
        "batch_id": batch_id,
        "tested_levels": target_levels,
        "records": latest_records,
        "summary": summary,
        "graphs": graphs,
    }


def get_saved_benchmark_report() -> Dict[str, Any]:
    """Returns latest stored benchmark data, summary, and freshly generated graphs."""
    latest_records = get_latest_benchmarks()
    summary = compute_summary(latest_records)
    graphs = generate_all_graphs(latest_records) if latest_records else {}
    return {
        "records": latest_records,
        "summary": summary,
        "graphs": graphs,
    }


def get_benchmark_csv() -> str:
    latest_records = get_latest_benchmarks()
    return export_metrics_to_csv(latest_records)
