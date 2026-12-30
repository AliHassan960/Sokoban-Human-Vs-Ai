"""
database.py — SQLite Persistence for Progress, Matches, and Benchmarks
=======================================================================
Stores:
  1. level_progress : Best human completion stats per level (moves, pushes, time_ms)
  2. benchmark_runs : Real experimental A* vs IDA* comparison metrics
  3. challenge_logs : Human vs AI match comparison history
"""

import os
import sqlite3
import json
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

DB_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "sokoban_data.db")


def get_connection() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    with get_connection() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS level_progress (
                level_id INTEGER PRIMARY KEY,
                completed INTEGER NOT NULL DEFAULT 0,
                best_moves INTEGER,
                best_pushes INTEGER,
                best_time_ms INTEGER,
                updated_at TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS benchmark_runs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                batch_id TEXT NOT NULL,
                level_id INTEGER NOT NULL,
                level_name TEXT NOT NULL,
                difficulty TEXT NOT NULL,
                box_count INTEGER NOT NULL,
                algorithm TEXT NOT NULL,
                solved INTEGER NOT NULL,
                timed_out INTEGER NOT NULL,
                execution_time_ms REAL NOT NULL,
                nodes_expanded INTEGER NOT NULL,
                nodes_generated INTEGER NOT NULL,
                deadlocks_detected INTEGER NOT NULL,
                memory_peak_kb REAL NOT NULL,
                memory_current_kb REAL NOT NULL,
                solution_pushes INTEGER NOT NULL,
                solution_length INTEGER NOT NULL,
                error TEXT,
                created_at TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS challenge_logs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                level_id INTEGER NOT NULL,
                human_moves INTEGER NOT NULL,
                human_pushes INTEGER NOT NULL,
                human_time_ms INTEGER NOT NULL,
                ai_algorithm TEXT NOT NULL,
                ai_solved INTEGER NOT NULL,
                ai_time_ms REAL NOT NULL,
                ai_moves INTEGER NOT NULL,
                ai_pushes INTEGER NOT NULL,
                ai_nodes_expanded INTEGER NOT NULL,
                created_at TEXT NOT NULL
            )
            """
        )
        conn.commit()


def save_human_progress(
    level_id: int, moves: int, pushes: int, time_ms: int
) -> Dict[str, Any]:
    init_db()
    now = datetime.now(timezone.utc).isoformat()
    with get_connection() as conn:
        row = conn.execute(
            "SELECT * FROM level_progress WHERE level_id = ?", (level_id,)
        ).fetchone()
        if row is None:
            conn.execute(
                """
                INSERT INTO level_progress
                (level_id, completed, best_moves, best_pushes, best_time_ms, updated_at)
                VALUES (?, 1, ?, ?, ?, ?)
                """,
                (level_id, moves, pushes, time_ms, now),
            )
        else:
            best_moves = (
                moves
                if row["best_moves"] is None or moves < row["best_moves"]
                else row["best_moves"]
            )
            best_pushes = (
                pushes
                if row["best_pushes"] is None or pushes < row["best_pushes"]
                else row["best_pushes"]
            )
            best_time = (
                time_ms
                if row["best_time_ms"] is None or time_ms < row["best_time_ms"]
                else row["best_time_ms"]
            )
            conn.execute(
                """
                UPDATE level_progress
                SET completed = 1,
                    best_moves = ?,
                    best_pushes = ?,
                    best_time_ms = ?,
                    updated_at = ?
                WHERE level_id = ?
                """,
                (best_moves, best_pushes, best_time, now, level_id),
            )
        conn.commit()
    return get_all_progress()


def get_all_progress() -> Dict[int, Dict[str, Any]]:
    init_db()
    with get_connection() as conn:
        rows = conn.execute("SELECT * FROM level_progress ORDER BY level_id").fetchall()
    return {
        int(r["level_id"]): {
            "level_id": int(r["level_id"]),
            "completed": bool(r["completed"]),
            "best_moves": r["best_moves"],
            "best_pushes": r["best_pushes"],
            "best_time_ms": r["best_time_ms"],
            "updated_at": r["updated_at"],
        }
        for r in rows
    }


def save_challenge_log(entry: Dict[str, Any]) -> None:
    init_db()
    now = datetime.now(timezone.utc).isoformat()
    with get_connection() as conn:
        conn.execute(
            """
            INSERT INTO challenge_logs (
                level_id, human_moves, human_pushes, human_time_ms,
                ai_algorithm, ai_solved, ai_time_ms, ai_moves, ai_pushes,
                ai_nodes_expanded, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                entry["level_id"],
                entry["human_moves"],
                entry["human_pushes"],
                entry["human_time_ms"],
                entry["ai_algorithm"],
                1 if entry["ai_solved"] else 0,
                entry["ai_time_ms"],
                entry["ai_moves"],
                entry["ai_pushes"],
                entry["ai_nodes_expanded"],
                now,
            ),
        )
        conn.commit()


def get_challenge_logs(limit: int = 12) -> List[Dict[str, Any]]:
    init_db()
    with get_connection() as conn:
        rows = conn.execute(
            "SELECT * FROM challenge_logs ORDER BY id DESC LIMIT ?", (limit,)
        ).fetchall()
    return [dict(r) for r in rows]


def save_benchmark_records(batch_id: str, records: List[Dict[str, Any]]) -> None:
    init_db()
    now = datetime.now(timezone.utc).isoformat()
    with get_connection() as conn:
        for rec in records:
            # Remove older record for same (level_id, algorithm) if updating single level,
            # or keep latest per level+algorithm by storing full batch history and querying latest.
            conn.execute(
                """
                INSERT INTO benchmark_runs (
                    batch_id, level_id, level_name, difficulty, box_count,
                    algorithm, solved, timed_out, execution_time_ms,
                    nodes_expanded, nodes_generated, deadlocks_detected,
                    memory_peak_kb, memory_current_kb, solution_pushes,
                    solution_length, error, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    batch_id,
                    rec["level_id"],
                    rec["level_name"],
                    rec["difficulty"],
                    rec["box_count"],
                    rec["algorithm"],
                    1 if rec["solved"] else 0,
                    1 if rec["timed_out"] else 0,
                    rec["execution_time_ms"],
                    rec["nodes_expanded"],
                    rec["nodes_generated"],
                    rec["deadlocks_detected"],
                    rec["memory_peak_kb"],
                    rec["memory_current_kb"],
                    rec["solution_pushes"],
                    rec["solution_length"],
                    rec.get("error"),
                    now,
                ),
            )
        conn.commit()


def get_latest_benchmarks() -> List[Dict[str, Any]]:
    """Returns the most recent experimental result for each (level_id, algorithm)."""
    init_db()
    with get_connection() as conn:
        rows = conn.execute(
            """
            SELECT b.*
            FROM benchmark_runs b
            INNER JOIN (
                SELECT level_id, algorithm, MAX(id) AS max_id
                FROM benchmark_runs
                GROUP BY level_id, algorithm
            ) latest
            ON b.id = latest.max_id
            ORDER BY b.level_id ASC, b.algorithm ASC
            """
        ).fetchall()
    results = []
    for r in rows:
        d = dict(r)
        d["solved"] = bool(d["solved"])
        d["timed_out"] = bool(d["timed_out"])
        results.append(d)
    return results


def clear_benchmarks() -> None:
    init_db()
    with get_connection() as conn:
        conn.execute("DELETE FROM benchmark_runs")
        conn.commit()


def reset_progress() -> None:
    init_db()
    with get_connection() as conn:
        conn.execute("DELETE FROM level_progress")
        conn.execute("DELETE FROM challenge_logs")
        conn.commit()
