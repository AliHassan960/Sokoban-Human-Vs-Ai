"""
evaluation/graphs.py — Monochromatic Comparison Graph Generator
=================================================================
Generates comparison graphs directly in Python from real experimental results.

Supports Matplotlib (`matplotlib.pyplot`) when installed in the Python environment,
and includes a native Python SVG renderer with identical strict monochromatic
Samsung One UI styling (#161615 charcoal for A*, #8D8D87 stone-grey for IDA*,
#FAF9F6 soft ivory surface) so crisp vector charts are always produced directly
by Python without external dependencies.
"""

import base64
import html
import io
import os
from typing import Any, Dict, List, Tuple

try:
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    HAS_MATPLOTLIB = True
except ImportError:
    HAS_MATPLOTLIB = False

GRAPH_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "generated_graphs")


def _extract_series(
    records: List[Dict[str, Any]], metric_key: str
) -> Tuple[List[str], List[float], List[float]]:
    by_level: Dict[int, Dict[str, float]] = {}
    labels_map: Dict[int, str] = {}

    for r in records:
        lid = int(r["level_id"])
        labels_map[lid] = f"L{lid}"
        by_level.setdefault(lid, {})[r["algorithm"]] = float(r[metric_key])

    sorted_lids = sorted(by_level.keys())
    labels = [labels_map[lid] for lid in sorted_lids]
    astar_vals = [by_level[lid].get("A*", 0.0) for lid in sorted_lids]
    ida_vals = [by_level[lid].get("IDA*", 0.0) for lid in sorted_lids]
    return labels, astar_vals, ida_vals


def _format_tick(val: float, is_int: bool = False) -> str:
    if is_int:
        iv = int(round(val))
        if iv >= 1000:
            return f"{iv / 1000:.1f}k" if iv % 1000 != 0 else f"{iv // 1000}k"
        return str(iv)
    if val >= 1000:
        return f"{val / 1000:.1f}k"
    if val >= 10:
        return f"{val:.0f}"
    if val >= 1:
        return f"{val:.1f}"
    return f"{val:.2f}"


def _render_matplotlib_bar_png(
    title: str,
    y_label: str,
    labels: List[str],
    astar_vals: List[float],
    ida_vals: List[float],
    filename: str,
) -> str:
    """Renders PNG graph via Matplotlib in strict neutral monochromatic palette."""
    fig, ax = plt.subplots(figsize=(6.4, 3.6), dpi=160)
    fig.patch.set_facecolor("#FFFFFF")
    ax.set_facecolor("#FAF9F6")

    x = list(range(len(labels)))
    width = 0.36
    ax.bar(
        [i - width / 2 for i in x],
        astar_vals,
        width=width,
        label="A* Search",
        color="#181817",
        edgecolor="#181817",
    )
    ax.bar(
        [i + width / 2 for i in x],
        ida_vals,
        width=width,
        label="IDA* Search",
        color="#9B9B94",
        edgecolor="#6B6B66",
        hatch="///",
    )

    ax.set_title(title, fontsize=11, fontweight="bold", color="#141413", pad=10)
    ax.set_ylabel(y_label, fontsize=9, color="#5C5C58")
    ax.set_xticks(x)
    ax.set_xticklabels(labels, fontsize=9, color="#1C1C1B")
    ax.tick_params(axis="y", labelsize=8, colors="#5C5C58")
    ax.grid(axis="y", linestyle="--", linewidth=0.6, color="#DCDCD6", alpha=0.9)
    ax.set_axisbelow(True)
    for spine in ("top", "right"):
        ax.spines[spine].set_visible(False)
    for spine in ("left", "bottom"):
        ax.spines[spine].set_color("#D2D2CC")

    ax.legend(frameon=False, fontsize=8.5, loc="upper left")
    fig.tight_layout()

    os.makedirs(GRAPH_DIR, exist_ok=True)
    out_path = os.path.join(GRAPH_DIR, filename)
    fig.savefig(out_path, format="png")

    buf = io.BytesIO()
    fig.savefig(buf, format="png")
    plt.close(fig)
    encoded = base64.b64encode(buf.getvalue()).decode("ascii")
    return f"data:image/png;base64,{encoded}"


def _render_python_svg_bar(
    title: str,
    y_label: str,
    labels: List[str],
    astar_vals: List[float],
    ida_vals: List[float],
    is_int: bool = False,
) -> str:
    """
    Pure-Python monochromatic SVG grouped bar chart renderer.
    Uses zero external colors (only #FFFFFF, #FAF9F6, #E5E5DF, #181817, #8E8E87).
    """
    w, h = 640, 320
    pad_l, pad_r, pad_t, pad_b = 64, 24, 52, 46
    plot_w = w - pad_l - pad_r
    plot_h = h - pad_t - pad_b

    max_val = max(astar_vals + ida_vals + [1.0])
    # Nice rounded ceiling
    nice_max = max_val * 1.15

    n = max(len(labels), 1)
    group_w = plot_w / n
    bar_w = min(26.0, group_w * 0.30)
    gap = min(6.0, group_w * 0.08)

    lines: List[str] = [
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" role="img" aria-label="{html.escape(title)}">',
        '<defs>',
        '  <pattern id="idaHatch" width="6" height="6" patternTransform="rotate(45 0 0)" patternUnits="userSpaceOnUse">',
        '    <rect width="6" height="6" fill="#9E9E97"/>',
        '    <line x1="0" y1="0" x2="0" y2="6" stroke="#686862" stroke-width="1.5"/>',
        '  </pattern>',
        '</defs>',
        f'<rect x="0" y="0" width="{w}" height="{h}" rx="20" fill="#FAF9F6"/>',
        f'<text x="{pad_l}" y="26" font-family="Plus Jakarta Sans, sans-serif" font-size="14" font-weight="600" fill="#141413">{html.escape(title)}</text>',
        f'<text x="{pad_l}" y="42" font-family="DM Sans, sans-serif" font-size="11" fill="#6B6B66">{html.escape(y_label)}</text>',
        # Legend top right
        f'<rect x="{w - 178}" y="17" width="11" height="11" rx="3" fill="#181817"/>',
        f'<text x="{w - 162}" y="26" font-family="DM Sans, sans-serif" font-size="11" fill="#1C1C1B">A*</text>',
        f'<rect x="{w - 122}" y="17" width="11" height="11" rx="3" fill="url(#idaHatch)" stroke="#686862" stroke-width="0.75"/>',
        f'<text x="{w - 106}" y="26" font-family="DM Sans, sans-serif" font-size="11" fill="#1C1C1B">IDA*</text>',
    ]

    # Horizontal gridlines (4 intervals)
    ticks = 4
    for i in range(ticks + 1):
        frac = i / ticks
        y_pos = pad_t + plot_h * (1.0 - frac)
        val = nice_max * frac
        stroke = "#D4D4CE" if i == 0 else "#E8E8E2"
        dash = "" if i == 0 else ' stroke-dasharray="4 4"'
        lines.append(
            f'<line x1="{pad_l}" y1="{y_pos:.1f}" x2="{w - pad_r}" y2="{y_pos:.1f}" stroke="{stroke}" stroke-width="1"{dash}/>'
        )
        lines.append(
            f'<text x="{pad_l - 8}" y="{y_pos + 3.5:.1f}" text-anchor="end" font-family="JetBrains Mono, monospace" font-size="10" fill="#6B6B66">{_format_tick(val, is_int=is_int)}</text>'
        )

    # Bars
    for idx, lbl in enumerate(labels):
        cx = pad_l + (idx + 0.5) * group_w
        a_val = astar_vals[idx]
        i_val = ida_vals[idx]

        a_h = (a_val / nice_max) * plot_h if nice_max > 0 else 0.0
        i_h = (i_val / nice_max) * plot_h if nice_max > 0 else 0.0

        a_h = max(a_h, 2.0) if a_val > 0 else 0.0
        i_h = max(i_h, 2.0) if i_val > 0 else 0.0

        ax = cx - bar_w - gap / 2
        ix = cx + gap / 2
        ay = pad_t + plot_h - a_h
        iy = pad_t + plot_h - i_h

        lines.append(
            f'<rect x="{ax:.1f}" y="{ay:.1f}" width="{bar_w:.1f}" height="{a_h:.1f}" rx="5" fill="#181817"><title>A* {lbl}: {a_val}</title></rect>'
        )
        lines.append(
            f'<rect x="{ix:.1f}" y="{iy:.1f}" width="{bar_w:.1f}" height="{i_h:.1f}" rx="5" fill="url(#idaHatch)" stroke="#686862" stroke-width="0.8"><title>IDA* {lbl}: {i_val}</title></rect>'
        )

        # Value labels above bars when readable
        a_lbl = _format_tick(a_val, is_int=is_int)
        i_lbl = _format_tick(i_val, is_int=is_int)
        lines.append(
            f'<text x="{ax + bar_w / 2:.1f}" y="{max(ay - 4, pad_t + 9):.1f}" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="9" fill="#181817">{a_lbl}</text>'
        )
        lines.append(
            f'<text x="{ix + bar_w / 2:.1f}" y="{max(iy - 4, pad_t + 9):.1f}" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="9" fill="#545450">{i_lbl}</text>'
        )

        # X-axis level label
        lines.append(
            f'<text x="{cx:.1f}" y="{h - 18}" text-anchor="middle" font-family="DM Sans, sans-serif" font-size="11" font-weight="500" fill="#1C1C1B">{html.escape(lbl)}</text>'
        )

    lines.append("</svg>")
    return "\n".join(lines)


def generate_all_graphs(records: List[Dict[str, Any]]) -> Dict[str, Any]:
    """
    Generates all 5 comparative charts in Python from real benchmark records.
    Returns SVG strings (and PNG data URIs if Matplotlib is available).
    """
    if not records:
        return {}

    specs = [
        ("execution_time", "Execution Time (ms)", "Milliseconds (lower is faster)", "execution_time_ms", False, "time_comparison.png"),
        ("nodes_expanded", "Nodes Expanded", "Search states expanded", "nodes_expanded", True, "nodes_expanded.png"),
        ("nodes_generated", "Nodes Generated", "Total successor states generated", "nodes_generated", True, "nodes_generated.png"),
        ("memory_peak", "Traced Python Peak Memory (KB)", "tracemalloc peak KB (lower is leaner)", "memory_peak_kb", False, "memory_comparison.png"),
        ("solution_length", "Solution Length (Player Moves)", "Total steps to goal", "solution_length", True, "solution_length.png"),
    ]

    output: Dict[str, Any] = {
        "renderer": "matplotlib" if HAS_MATPLOTLIB else "python_svg",
        "charts": {},
    }

    for key, title, y_label, metric_col, is_int, filename in specs:
        labels, a_vals, i_vals = _extract_series(records, metric_col)
        svg_str = _render_python_svg_bar(title, y_label, labels, a_vals, i_vals, is_int=is_int)
        png_data_uri = None
        if HAS_MATPLOTLIB:
            png_data_uri = _render_matplotlib_bar_png(title, y_label, labels, a_vals, i_vals, filename)

        output["charts"][key] = {
            "title": title,
            "y_label": y_label,
            "svg": svg_str,
            "png_data_uri": png_data_uri,
            "labels": labels,
            "astar": a_vals,
            "ida_star": i_vals,
        }

    return output
