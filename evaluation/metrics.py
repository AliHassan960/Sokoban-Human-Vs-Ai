"""
evaluation/metrics.py — Experimental Metrics & CSV Export
=========================================================
Defines structured experimental metric records and CSV/summary builders
for comparing A* and IDA* across all seven Sokoban levels.
"""

import csv
import io
from dataclasses import dataclass
from typing import Any, Dict, List, Optional


@dataclass
class BenchmarkMetric:
    level_id: int
    level_name: str
    difficulty: str
    box_count: int
    algorithm: str
    solved: bool
    timed_out: bool
    execution_time_ms: float
    nodes_expanded: int
    nodes_generated: int
    deadlocks_detected: int
    memory_peak_kb: float
    memory_current_kb: float
    solution_pushes: int
    solution_length: int
    error: Optional[str] = None

    def to_dict(self) -> Dict[str, Any]:
        return {
            "level_id": self.level_id,
            "level_name": self.level_name,
            "difficulty": self.difficulty,
            "box_count": self.box_count,
            "algorithm": self.algorithm,
            "solved": self.solved,
            "timed_out": self.timed_out,
            "execution_time_ms": round(self.execution_time_ms, 3),
            "nodes_expanded": self.nodes_expanded,
            "nodes_generated": self.nodes_generated,
            "deadlocks_detected": self.deadlocks_detected,
            "memory_peak_kb": round(self.memory_peak_kb, 2),
            "memory_current_kb": round(self.memory_current_kb, 2),
            "solution_pushes": self.solution_pushes,
            "solution_length": self.solution_length,
            "error": self.error,
        }


CSV_COLUMNS = [
    "level_id",
    "level_name",
    "difficulty",
    "box_count",
    "algorithm",
    "solved",
    "timed_out",
    "execution_time_ms",
    "nodes_expanded",
    "nodes_generated",
    "deadlocks_detected",
    "traced_python_peak_memory_kb",
    "traced_python_current_memory_kb",
    "solution_pushes",
    "solution_length",
    "error",
]


def export_metrics_to_csv(records: List[Dict[str, Any]]) -> str:
    """Serializes experimental benchmark results into RFC 4180 CSV text."""
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(CSV_COLUMNS)
    for r in records:
        writer.writerow(
            [
                r["level_id"],
                r["level_name"],
                r["difficulty"],
                r["box_count"],
                r["algorithm"],
                r["solved"],
                r["timed_out"],
                round(float(r["execution_time_ms"]), 3),
                r["nodes_expanded"],
                r["nodes_generated"],
                r["deadlocks_detected"],
                round(float(r["memory_peak_kb"]), 2),
                round(float(r["memory_current_kb"]), 2),
                r["solution_pushes"],
                r["solution_length"],
                r.get("error") or "",
            ]
        )
    return buf.getvalue()


def compute_summary(records: List[Dict[str, Any]]) -> Dict[str, Any]:
    """Computes aggregate summary comparisons between A* and IDA*."""
    astar_rows = [r for r in records if r["algorithm"] == "A*"]
    ida_rows = [r for r in records if r["algorithm"] == "IDA*"]

    def agg(rows: List[Dict[str, Any]]) -> Dict[str, Any]:
        if not rows:
            return {
                "levels_tested": 0,
                "levels_solved": 0,
                "avg_time_ms": 0.0,
                "total_expanded": 0,
                "total_generated": 0,
                "avg_peak_memory_kb": 0.0,
                "total_deadlocks": 0,
            }
        n = len(rows)
        return {
            "levels_tested": n,
            "levels_solved": sum(1 for r in rows if r["solved"]),
            "avg_time_ms": round(sum(float(r["execution_time_ms"]) for r in rows) / n, 2),
            "total_expanded": sum(int(r["nodes_expanded"]) for r in rows),
            "total_generated": sum(int(r["nodes_generated"]) for r in rows),
            "avg_peak_memory_kb": round(sum(float(r["memory_peak_kb"]) for r in rows) / n, 2),
            "total_deadlocks": sum(int(r["deadlocks_detected"]) for r in rows),
        }

    return {
        "astar": agg(astar_rows),
        "ida_star": agg(ida_rows),
    }
