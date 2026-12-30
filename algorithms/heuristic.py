"""
algorithms/heuristic.py — Admissible Minimum-Cost Matching Heuristic
==================================================================
Computes an admissible lower bound h(n) on the number of remaining box pushes
using exact Minimum-Cost Bipartite Matching over Manhattan distances between
the current box positions and the target positions.

Because each box must travel at least its Manhattan distance |r_b - r_t| + |c_b - c_t|
to reach its assigned target, and targets must be occupied by distinct boxes,
the minimum-cost bipartite matching is strictly admissible (never overestimates)
and consistent, supporting push-optimal A* and IDA* search.
"""

from typing import List, Tuple, Dict
from sokoban_state import SokobanState, Coord


def manhattan(a: Coord, b: Coord) -> int:
    return abs(a[0] - b[0]) + abs(a[1] - b[1])


def min_cost_matching_heuristic(state: SokobanState) -> int:
    """
    Exact Minimum-Cost Perfect Bipartite Matching via bitmask dynamic programming.
    For k boxes (k <= 8), O(k * 2^k) runs in microseconds in pure Python and
    returns the exact optimal assignment cost over Manhattan distances.
    """
    boxes: List[Coord] = sorted(state.boxes)
    targets: List[Coord] = sorted(state.board.targets)
    k = len(boxes)
    if k == 0:
        return 0

    # Fast exact bitmask DP: dp[mask] = min cost assigning first popcount(mask) boxes
    # to the subset of targets represented by `mask`.
    inf = 10**9
    size = 1 << k
    dp = [inf] * size
    dp[0] = 0

    # Precompute distance matrix dist[i][j]
    dist = [[manhattan(boxes[i], targets[j]) for j in range(k)] for i in range(k)]

    for mask in range(size):
        box_idx = mask.bit_count()
        if box_idx >= k:
            continue
        cur_cost = dp[mask]
        if cur_cost >= inf:
            continue
        row_dist = dist[box_idx]
        for tgt_idx in range(k):
            bit = 1 << tgt_idx
            if not (mask & bit):
                nxt_mask = mask | bit
                cand = cur_cost + row_dist[tgt_idx]
                if cand < dp[nxt_mask]:
                    dp[nxt_mask] = cand

    return dp[size - 1]
