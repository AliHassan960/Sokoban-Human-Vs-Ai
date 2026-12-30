import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  Download,
  Play,
  RefreshCw,
  RotateCcw,
  Table2,
} from 'lucide-react';
import {
  AlgorithmAggregate,
  BenchmarkRecord,
  BenchmarkReport,
  LevelInfo,
} from '../types/sokoban';

interface EvaluationScreenProps {
  levels: LevelInfo[];
  report: BenchmarkReport | null;
  onReportUpdated: (report: BenchmarkReport) => void;
}

type EvalTab = 'results' | 'graphs';

interface PairedComparisonRow {
  level_id: number;
  level_name: string;
  difficulty: string;
  box_count: number;
  astar?: BenchmarkRecord;
  ida?: BenchmarkRecord;
}

const ZERO_AGG: AlgorithmAggregate = {
  levels_tested: 0,
  levels_solved: 0,
  avg_time_ms: 0,
  total_expanded: 0,
  total_generated: 0,
  avg_peak_memory_kb: 0,
  total_deadlocks: 0,
};

export const EvaluationScreen: React.FC<EvaluationScreenProps> = ({
  levels,
  report,
  onReportUpdated,
}) => {
  const [running, setRunning] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [selectedLevel, setSelectedLevel] = useState<string>('all');
  const [activeTab, setActiveTab] = useState<EvalTab>('results');
  const [lastBatchNotice, setLastBatchNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleRunBenchmark = async () => {
    setRunning(true);
    setError(null);
    setLastBatchNotice(null);
    try {
      const payload =
        selectedLevel === 'all' ? {} : { level_id: Number(selectedLevel) };
      const res = await fetch('/api/benchmark', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        throw new Error(data.error || 'Benchmark execution failed');
      }
      onReportUpdated(data);
      setActiveTab('results');
      setLastBatchNotice(
        selectedLevel === 'all'
          ? 'Completed AI vs AI experimental suite across all 7 levels.'
          : `Completed AI vs AI experimental run for Level ${selectedLevel}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to execute benchmark');
    } finally {
      setRunning(false);
    }
  };

  const handleClearResults = async () => {
    setClearing(true);
    setError(null);
    setLastBatchNotice(null);
    try {
      const res = await fetch('/api/benchmarks/clear', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        throw new Error(data.error || 'Failed to clear results');
      }
      onReportUpdated(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to clear results');
    } finally {
      setClearing(false);
    }
  };

  const handleExportCsv = async () => {
    try {
      const res = await fetch('/api/benchmarks/csv');
      if (!res.ok) throw new Error('CSV export failed');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'sokoban_astar_vs_idastar.csv';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to export CSV');
    }
  };

  const records = report?.records || [];
  const charts = report?.graphs?.charts ? Object.entries(report.graphs.charts) : [];
  const astarAgg = report?.summary?.astar || ZERO_AGG;
  const idaAgg = report?.summary?.ida_star || ZERO_AGG;

  const pairedRows = useMemo<PairedComparisonRow[]>(() => {
    const map = new Map<number, PairedComparisonRow>();
    for (const r of records) {
      const existing = map.get(r.level_id) || {
        level_id: r.level_id,
        level_name: r.level_name,
        difficulty: r.difficulty,
        box_count: r.box_count,
      };
      if (r.algorithm === 'A*') {
        existing.astar = r;
      } else if (r.algorithm === 'IDA*') {
        existing.ida = r;
      }
      map.set(r.level_id, existing);
    }
    return Array.from(map.values()).sort((a, b) => a.level_id - b.level_id);
  }, [records]);

  return (
    <div className="space-y-6">
      {/* Header & AI vs AI Benchmark Controls */}
      <section className="rounded-[40px] bg-[#FFFFFF] border border-[#DFDED7] p-6 sm:p-8 flex flex-col xl:flex-row xl:items-center justify-between gap-6 shadow-[0_8px_28px_rgba(17,17,16,0.04)]">
        <div className="space-y-1.5 max-w-2xl">
          <p className="text-xs font-medium text-[#64645F]">
            Comparative Evaluation · AI vs AI Python Experimental Suite
          </p>
          <h2 className="font-display text-3xl font-bold tracking-tight text-[#111110]">
            A* Search vs IDA* Search
          </h2>
          <p className="text-sm text-[#5C5C57] leading-relaxed">
            Click Run AI vs AI to execute both algorithms directly in Python on
            identical initial states. Memory reflects traced Python allocations
            via <span className="font-mono-num text-[#141413]">tracemalloc</span>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <select
            aria-label="Benchmark Scope"
            value={selectedLevel}
            onChange={(e) => setSelectedLevel(e.target.value)}
            disabled={running}
            className="min-h-[46px] px-4 py-2 rounded-[24px] bg-[#FAF9F6] border border-[#DFDED7] text-sm font-medium text-[#141413] cursor-pointer"
          >
            <option value="all">All 7 Levels (Full Suite)</option>
            {levels.map((l) => (
              <option key={l.level_id} value={String(l.level_id)}>
                Level {l.level_id} · {l.name} ({l.difficulty})
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleRunBenchmark}
            disabled={running || clearing}
            className="min-h-[46px] px-6 py-2.5 rounded-[26px] bg-[#161615] text-[#FAF9F6] text-sm font-medium flex items-center gap-2 hover:bg-[#2C2C2A] disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            {running ? (
              <RefreshCw className="w-4 h-4 animate-spin" />
            ) : (
              <Play className="w-4 h-4" />
            )}
            <span>
              {running
                ? 'Running AI vs AI...'
                : selectedLevel === 'all'
                ? 'Run AI vs AI (All 7)'
                : `Run AI vs AI (Level ${selectedLevel})`}
            </span>
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={records.length === 0}
            className="min-h-[46px] px-5 py-2.5 rounded-[26px] bg-[#ECEBE5] text-[#181817] text-sm font-medium flex items-center gap-2 hover:bg-[#E0DFD8] disabled:opacity-40 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            <span>Export CSV</span>
          </button>

          <button
            type="button"
            onClick={handleClearResults}
            disabled={running || clearing || records.length === 0}
            className="min-h-[46px] px-4 py-2.5 rounded-[26px] bg-[#ECEBE5] text-[#5C5C57] text-sm font-medium flex items-center gap-2 hover:bg-[#E0DFD8] hover:text-[#141413] disabled:opacity-40 cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Reset</span>
          </button>
        </div>
      </section>

      {error && (
        <div className="rounded-[28px] bg-[#ECEBE5] border border-[#C8C7BF] px-6 py-4 text-sm text-[#141413]">
          {error}
        </div>
      )}

      {lastBatchNotice && (
        <div className="rounded-[26px] bg-[#FFFFFF] border border-[#DFDED7] px-6 py-3.5 text-xs font-medium text-[#141413] flex items-center justify-between gap-4">
          <span>{lastBatchNotice}</span>
          <span className="font-mono-num text-[#64645F]">
            Batch {report?.batch_id || 'Latest'}
          </span>
        </div>
      )}

      {/* Evaluation View Tabs: Experimental Results vs Python Graphs */}
      <div className="flex flex-wrap items-center justify-between gap-4 px-1">
        <div
          role="tablist"
          aria-label="Evaluation views"
          className="inline-flex items-center p-1.5 rounded-full bg-[#ECEBE5]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'results'}
            onClick={() => setActiveTab('results')}
            className={`px-5 py-2.5 rounded-full text-sm font-medium flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'results'
                ? 'bg-[#161615] text-[#FAF9F6]'
                : 'text-[#5C5C57] hover:text-[#141413]'
            }`}
          >
            <Table2 className="w-4 h-4" />
            <span>Experimental Results</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'graphs'}
            onClick={() => setActiveTab('graphs')}
            className={`px-5 py-2.5 rounded-full text-sm font-medium flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'graphs'
                ? 'bg-[#161615] text-[#FAF9F6]'
                : 'text-[#5C5C57] hover:text-[#141413]'
            }`}
          >
            <BarChart3 className="w-4 h-4" />
            <span>Comparison Graphs</span>
          </button>
        </div>

        <span className="text-xs font-mono-num text-[#64645F]">
          {records.length} recorded runs · {pairedRows.length} levels evaluated
        </span>
      </div>

      {/* TAB 1: EXPERIMENTAL RESULTS (Starts at 0 until Run is clicked) */}
      {activeTab === 'results' && (
        <div className="space-y-6">
          {/* Aggregate Algorithm Summary Cards — always shown, 0 when unrun */}
          <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {[
              { name: 'A* Search (Best-First Priority Queue)', agg: astarAgg },
              { name: 'IDA* Search (Iterative Deepening DFS)', agg: idaAgg },
            ].map((item) => (
              <div
                key={item.name}
                className="rounded-[38px] bg-[#FFFFFF] border border-[#DFDED7] p-6 sm:p-7 space-y-5"
              >
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-lg font-semibold text-[#141413]">
                    {item.name}
                  </h3>
                  <span className="font-mono-num text-xs text-[#64645F]">
                    Solved {item.agg.levels_solved}/{item.agg.levels_tested}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="rounded-[22px] bg-[#FAF9F6] border border-[#E6E5DE] p-3.5">
                    <div className="text-[11px] text-[#64645F]">Avg Time</div>
                    <div className="font-mono-num text-base font-bold text-[#141413] mt-1">
                      {item.agg.avg_time_ms.toFixed(1)} ms
                    </div>
                  </div>
                  <div className="rounded-[22px] bg-[#FAF9F6] border border-[#E6E5DE] p-3.5">
                    <div className="text-[11px] text-[#64645F]">Total Expanded</div>
                    <div className="font-mono-num text-base font-bold text-[#141413] mt-1">
                      {item.agg.total_expanded.toLocaleString()}
                    </div>
                  </div>
                  <div className="rounded-[22px] bg-[#FAF9F6] border border-[#E6E5DE] p-3.5">
                    <div className="text-[11px] text-[#64645F]">Avg Peak Mem</div>
                    <div className="font-mono-num text-base font-bold text-[#141413] mt-1">
                      {item.agg.avg_peak_memory_kb.toFixed(1)} KB
                    </div>
                  </div>
                  <div className="rounded-[22px] bg-[#FAF9F6] border border-[#E6E5DE] p-3.5">
                    <div className="text-[11px] text-[#64645F]">Deadlocks Pruned</div>
                    <div className="font-mono-num text-base font-bold text-[#141413] mt-1">
                      {item.agg.total_deadlocks.toLocaleString()}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </section>

          {/* Paired AI vs AI Head-to-Head Summary Table */}
          {pairedRows.length > 0 && (
            <section className="rounded-[38px] bg-[#FFFFFF] border border-[#DFDED7] p-6 sm:p-8 space-y-4">
              <div>
                <h3 className="font-display text-xl font-semibold text-[#141413]">
                  AI vs AI Head-to-Head Findings
                </h3>
                <p className="text-xs text-[#64645F] mt-0.5">
                  Direct level-by-level comparison between A* and IDA* on identical initial states.
                </p>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-sm border-collapse">
                  <thead>
                    <tr className="border-b border-[#DFDED7] text-xs text-[#64645F]">
                      <th className="text-left font-medium py-3 pr-3">Level</th>
                      <th className="text-right font-medium py-3 px-3">A* Time</th>
                      <th className="text-right font-medium py-3 px-3">IDA* Time</th>
                      <th className="text-right font-medium py-3 px-3">Faster</th>
                      <th className="text-right font-medium py-3 px-3">A* Expanded</th>
                      <th className="text-right font-medium py-3 px-3">IDA* Expanded</th>
                      <th className="text-right font-medium py-3 px-3">A* Peak Mem</th>
                      <th className="text-right font-medium py-3 px-3">IDA* Peak Mem</th>
                      <th className="text-right font-medium py-3 pl-3">IDA* Mem Delta</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F0EFE9] font-mono-num text-xs">
                    {pairedRows.map((row) => {
                      const a = row.astar;
                      const i = row.ida;
                      const faster =
                        a && i
                          ? a.execution_time_ms <= i.execution_time_ms
                            ? 'A*'
                            : 'IDA*'
                          : '—';
                      const memPct =
                        a && i && a.memory_peak_kb > 0
                          ? ((i.memory_peak_kb - a.memory_peak_kb) /
                              a.memory_peak_kb) *
                            100
                          : null;

                      return (
                        <tr key={row.level_id}>
                          <td className="py-3 pr-3 font-sans font-medium text-[#141413] whitespace-nowrap">
                            L{row.level_id} · {row.level_name}
                          </td>
                          <td className="py-3 px-3 text-right">
                            {a ? `${a.execution_time_ms.toFixed(2)} ms` : '—'}
                          </td>
                          <td className="py-3 px-3 text-right">
                            {i ? `${i.execution_time_ms.toFixed(2)} ms` : '—'}
                          </td>
                          <td className="py-3 px-3 text-right font-sans font-semibold text-[#141413]">
                            {faster}
                          </td>
                          <td className="py-3 px-3 text-right">
                            {a ? a.nodes_expanded.toLocaleString() : '—'}
                          </td>
                          <td className="py-3 px-3 text-right">
                            {i ? i.nodes_expanded.toLocaleString() : '—'}
                          </td>
                          <td className="py-3 px-3 text-right">
                            {a ? `${a.memory_peak_kb.toFixed(1)} KB` : '—'}
                          </td>
                          <td className="py-3 px-3 text-right">
                            {i ? `${i.memory_peak_kb.toFixed(1)} KB` : '—'}
                          </td>
                          <td className="py-3 pl-3 text-right font-semibold text-[#141413]">
                            {memPct !== null
                              ? `${memPct > 0 ? '+' : ''}${memPct.toFixed(1)}%`
                              : '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* Full Raw Experimental Metrics Table */}
          <section className="rounded-[38px] bg-[#FFFFFF] border border-[#DFDED7] p-6 sm:p-8 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-xl font-semibold text-[#141413]">
                  Complete Experimental Log
                </h3>
                <p className="text-xs text-[#64645F] mt-0.5">
                  All 7 metrics collected directly from Python execution (push-optimal search with Manhattan matching).
                </p>
              </div>
              <span className="text-xs font-mono-num text-[#64645F]">
                {records.length} recorded runs
              </span>
            </div>

            {records.length === 0 ? (
              <div className="rounded-[26px] bg-[#FAF9F6] border border-[#E5E4DE] p-10 text-center space-y-2">
                <div className="font-display text-base font-semibold text-[#141413]">
                  All Experimental Metrics Are at Zero
                </div>
                <p className="text-sm text-[#5C5C57] max-w-md mx-auto">
                  Click <span className="font-semibold text-[#141413]">Run AI vs AI (All 7)</span>{' '}
                  or choose a single level above to execute A* and IDA* in Python and populate live results.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm border-collapse">
                  <thead>
                    <tr className="border-b border-[#DFDED7] text-xs text-[#64645F]">
                      <th className="text-left font-medium py-3 pr-3">Level</th>
                      <th className="text-left font-medium py-3 px-3">Difficulty</th>
                      <th className="text-left font-medium py-3 px-3">Algorithm</th>
                      <th className="text-left font-medium py-3 px-3">Status</th>
                      <th className="text-right font-medium py-3 px-3">Time (ms)</th>
                      <th className="text-right font-medium py-3 px-3">Expanded</th>
                      <th className="text-right font-medium py-3 px-3">Generated</th>
                      <th className="text-right font-medium py-3 px-3">Traced Mem (KB)</th>
                      <th className="text-right font-medium py-3 px-3">Pushes</th>
                      <th className="text-right font-medium py-3 px-3">Moves</th>
                      <th className="text-right font-medium py-3 pl-3">Deadlocks</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F0EFE9] font-mono-num text-xs">
                    {records.map((r, idx) => (
                      <tr
                        key={`${r.level_id}-${r.algorithm}-${idx}`}
                        className={r.algorithm === 'A*' ? 'bg-[#FFFFFF]' : 'bg-[#FAF9F6]'}
                      >
                        <td className="py-3 pr-3 font-sans font-medium text-[#141413] whitespace-nowrap">
                          L{r.level_id} · {r.level_name}
                        </td>
                        <td className="py-3 px-3 font-sans text-[#5C5C57] whitespace-nowrap">
                          {r.difficulty}
                        </td>
                        <td className="py-3 px-3 font-sans font-semibold text-[#141413]">
                          {r.algorithm}
                        </td>
                        <td className="py-3 px-3 font-sans text-[#141413]">
                          {r.solved
                            ? 'Solved'
                            : r.timed_out
                            ? 'Timeout'
                            : r.error || 'Failed'}
                        </td>
                        <td className="py-3 px-3 text-right">
                          {r.execution_time_ms.toFixed(2)}
                        </td>
                        <td className="py-3 px-3 text-right">
                          {r.nodes_expanded.toLocaleString()}
                        </td>
                        <td className="py-3 px-3 text-right">
                          {r.nodes_generated.toLocaleString()}
                        </td>
                        <td className="py-3 px-3 text-right">
                          {r.memory_peak_kb.toFixed(2)}
                        </td>
                        <td className="py-3 px-3 text-right">
                          {r.solved ? r.solution_pushes : '—'}
                        </td>
                        <td className="py-3 px-3 text-right">
                          {r.solved ? r.solution_length : '—'}
                        </td>
                        <td className="py-3 pl-3 text-right">
                          {r.deadlocks_detected.toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 2: PYTHON COMPARISON GRAPHS */}
      {activeTab === 'graphs' && (
        <section className="space-y-4">
          <div className="px-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <h3 className="font-display text-xl font-semibold text-[#141413]">
              Python Performance Comparison Graphs
            </h3>
            <span className="text-xs text-[#64645F]">
              Rendered by evaluation/graphs.py (
              {report?.graphs?.renderer === 'matplotlib'
                ? 'Matplotlib PNG'
                : 'Python Vector SVG'}
              )
            </span>
          </div>

          {charts.length === 0 ? (
            <div className="rounded-[38px] bg-[#FFFFFF] border border-[#DFDED7] p-10 text-center space-y-2">
              <div className="font-display text-base font-semibold text-[#141413]">
                No Graphs Generated Yet
              </div>
              <p className="text-sm text-[#5C5C57]">
                Run an AI vs AI benchmark first to generate Python comparison graphs.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {charts.map(([key, chart]) => {
                const imgSrc =
                  chart.png_data_uri ||
                  `data:image/svg+xml;utf8,${encodeURIComponent(chart.svg)}`;
                return (
                  <div
                    key={key}
                    className="rounded-[38px] bg-[#FFFFFF] border border-[#DFDED7] p-5 sm:p-6 space-y-3"
                  >
                    <img
                      src={imgSrc}
                      alt={`${chart.title} comparing A* and IDA* across levels`}
                      referrerPolicy="no-referrer"
                      className="w-full h-auto rounded-[24px] border border-[#ECEBE5]"
                    />
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
