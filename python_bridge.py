"""
python_bridge.py — JSON CLI Bridge for Node/Express Backend
===========================================================
Invoked by `server.ts` so every AI solve, AI hint, benchmark run, SQLite query,
graph generation, and CSV export executes strictly inside Python 3.
"""

import json
import sys
from typing import Any, Dict, List

from levels import LEVELS, get_level, serialize_level
from sokoban_state import SokobanBoard, SokobanState, Coord, DIR_DELTA
from algorithms.astar import AStarSolver
from algorithms.ida_star import IDAStarSolver
from algorithms.deadlock import DeadlockDetector
from database import (
    get_all_progress,
    save_human_progress,
    save_challenge_log,
    get_challenge_logs,
    reset_progress,
    clear_benchmarks,
)
from evaluation.benchmark import (
    run_benchmark,
    get_saved_benchmark_report,
    get_benchmark_csv,
)


def _attach_unlock_flags(progress: Dict[int, Dict[str, Any]]) -> Dict[int, bool]:
    unlocks: Dict[int, bool] = {}
    for idx, lvl in enumerate(LEVELS):
        if idx == 0:
            unlocks[lvl.level_id] = True
        else:
            prev_id = LEVELS[idx - 1].level_id
            prev_prog = progress.get(prev_id)
            unlocks[lvl.level_id] = bool(prev_prog and prev_prog.get("completed"))
    return unlocks


def handle_get_levels(_payload: Dict[str, Any]) -> Dict[str, Any]:
    progress = get_all_progress()
    unlocks = _attach_unlock_flags(progress)
    levels_data = []
    for lvl in LEVELS:
        item = serialize_level(lvl)
        prog = progress.get(lvl.level_id)
        item["progress"] = prog or {
            "level_id": lvl.level_id,
            "completed": False,
            "best_moves": None,
            "best_pushes": None,
            "best_time_ms": None,
        }
        item["unlocked"] = unlocks[lvl.level_id]
        levels_data.append(item)
    return {"levels": levels_data, "challenges": get_challenge_logs()}


def handle_solve(payload: Dict[str, Any]) -> Dict[str, Any]:
    level_id = int(payload["level_id"])
    algorithm = str(payload.get("algorithm", "A*")).upper()
    time_limit = float(payload.get("time_limit_sec", 20.0))

    lvl = get_level(level_id)
    board = SokobanBoard(lvl.layout)

    if algorithm in ("A*", "ASTAR"):
        solver = AStarSolver(board, time_limit_sec=time_limit)
    elif algorithm in ("IDA*", "IDASTAR", "IDA_STAR"):
        solver = IDAStarSolver(board, time_limit_sec=time_limit)
    else:
        raise ValueError(f"Unsupported algorithm: {algorithm}")

    result = solver.solve(measure_memory=True)
    return {
        "level_id": level_id,
        "result": result.to_dict(),
    }


def handle_hint(payload: Dict[str, Any]) -> Dict[str, Any]:
    """
    Analyzes the player's current board state in Python and returns the optimal
    next move (or push) with a clear technical explanation.
    """
    level_id = int(payload["level_id"])
    player_list = payload["player"]
    boxes_list = payload["boxes"]

    lvl = get_level(level_id)
    board = SokobanBoard(lvl.layout)

    player: Coord = (int(player_list[0]), int(player_list[1]))
    boxes = frozenset((int(b[0]), int(b[1])) for b in boxes_list)
    cur_state = SokobanState(board=board, player=player, boxes=boxes)

    if cur_state.is_goal():
        return {
            "solved": True,
            "deadlocked": False,
            "has_hint": False,
            "explanation": "All crates are already positioned on their target markers.",
        }

    detector = DeadlockDetector(board)
    if detector.is_deadlock(cur_state):
        return {
            "solved": False,
            "deadlocked": True,
            "has_hint": False,
            "explanation": "Current board state contains a deadlock trap. Undo or restart to recover.",
        }

    solver = AStarSolver(board, time_limit_sec=10.0)
    result = solver.solve(start_state=cur_state, measure_memory=False)

    if not result.solved or not result.steps:
        return {
            "solved": False,
            "deadlocked": True,
            "has_hint": False,
            "explanation": result.error or "No valid solution exists from this board configuration. Try Undoing recent pushes.",
        }

    next_step = result.steps[0]
    dir_names = {"U": "Up", "D": "Down", "L": "Left", "R": "Right"}
    dir_word = dir_names.get(next_step.direction, next_step.direction)

    # Check if immediately pushing a crate or walking to align behind the next target crate
    first_push_step = next((s for s in result.steps if s.is_push), None)

    if next_step.is_push:
        explanation = (
            f"Push crate {dir_word} from ({next_step.box_from[0]}, {next_step.box_from[1]}) "
            f"to ({next_step.box_to[0]}, {next_step.box_to[1]}). "
            f"Optimal path requires {result.solution_pushes} push(es) and {result.solution_length} total move(s)."
        )
    elif first_push_step is not None:
        push_dir_word = dir_names.get(first_push_step.direction, first_push_step.direction)
        explanation = (
            f"Step {dir_word} to reposition around the crate at "
            f"({first_push_step.box_from[0]}, {first_push_step.box_from[1]}) and push it {push_dir_word}. "
            f"Remaining optimal distance: {result.solution_pushes} push(es), {result.solution_length} move(s)."
        )
    else:
        explanation = f"Move {dir_word} along the shortest optimal sequence."

    return {
        "solved": False,
        "deadlocked": False,
        "has_hint": True,
        "next_step": next_step.to_dict(),
        "remaining_pushes": result.solution_pushes,
        "remaining_moves": result.solution_length,
        "explanation": explanation,
    }


def handle_save_progress(payload: Dict[str, Any]) -> Dict[str, Any]:
    level_id = int(payload["level_id"])
    moves = int(payload["moves"])
    pushes = int(payload["pushes"])
    time_ms = int(payload["time_ms"])
    progress = save_human_progress(level_id, moves, pushes, time_ms)
    refreshed = handle_get_levels({})
    return {"progress": progress, "levels": refreshed["levels"]}


def handle_save_challenge(payload: Dict[str, Any]) -> Dict[str, Any]:
    save_challenge_log(payload)
    return {"challenges": get_challenge_logs()}


def handle_benchmark(payload: Dict[str, Any]) -> Dict[str, Any]:
    level_id = payload.get("level_id")
    lid = int(level_id) if level_id is not None else None
    time_limit = float(payload.get("time_limit_sec", 20.0))
    return run_benchmark(level_id=lid, time_limit_sec=time_limit)


def handle_benchmarks_get(_payload: Dict[str, Any]) -> Dict[str, Any]:
    return get_saved_benchmark_report()


def handle_benchmarks_csv(_payload: Dict[str, Any]) -> Dict[str, Any]:
    return {"csv": get_benchmark_csv()}


def handle_benchmarks_clear(_payload: Dict[str, Any]) -> Dict[str, Any]:
    clear_benchmarks()
    return get_saved_benchmark_report()


def handle_reset_progress(_payload: Dict[str, Any]) -> Dict[str, Any]:
    reset_progress()
    return handle_get_levels({})


DISPATCH = {
    "levels": handle_get_levels,
    "solve": handle_solve,
    "hint": handle_hint,
    "save_progress": handle_save_progress,
    "save_challenge": handle_save_challenge,
    "benchmark": handle_benchmark,
    "benchmarks_get": handle_benchmarks_get,
    "benchmarks_csv": handle_benchmarks_csv,
    "benchmarks_clear": handle_benchmarks_clear,
    "reset_progress": handle_reset_progress,
}


def main() -> None:
    if len(sys.argv) < 2:
        print(json.dumps({"error": "Missing command"}))
        sys.exit(1)

    cmd = sys.argv[1]
    raw_input = sys.stdin.read().strip()
    payload = json.loads(raw_input) if raw_input else {}

    handler = DISPATCH.get(cmd)
    if handler is None:
        print(json.dumps({"error": f"Unknown command: {cmd}"}))
        sys.exit(1)

    try:
        output = handler(payload)
        print(json.dumps(output))
    except Exception as exc:
        print(json.dumps({"error": str(exc)}))
        sys.exit(1)


if __name__ == "__main__":
    main()
