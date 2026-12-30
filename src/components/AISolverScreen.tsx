import React, { useEffect, useMemo, useState } from 'react';
import { Pause, Play, RotateCcw, SkipBack, SkipForward, Cpu } from 'lucide-react';
import { AlgorithmName, Coord, Direction, LevelInfo, SearchResult } from '../types/sokoban';
import { parseLayout, tryMove } from '../utils/sokobanEngine';
import { soundEngine } from '../utils/audio';
import { SokobanBoardView } from './SokobanBoardView';

interface AISolverScreenProps {
  levels: LevelInfo[];
  selectedLevelId: number;
  onSelectLevel: (levelId: number) => void;
}

export const AISolverScreen: React.FC<AISolverScreenProps> = ({
  levels,
  selectedLevelId,
  onSelectLevel,
}) => {
  const level = useMemo(
    () => levels.find((l) => l.level_id === selectedLevelId) || levels[0],
    [levels, selectedLevelId]
  );

  const parsedBoard = useMemo(
    () => (level ? parseLayout(level.layout) : null),
    [level]
  );

  const [algorithm, setAlgorithm] = useState<AlgorithmName>('A*');
  const [solving, setSolving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SearchResult | null>(null);

  // Playback state
  const [stepIndex, setStepIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speedMultiplier, setSpeedMultiplier] = useState<number>(1);

  // Reset solver state when switching level or algorithm
  useEffect(() => {
    setResult(null);
    setError(null);
    setStepIndex(0);
    setPlaying(false);
  }, [selectedLevelId, algorithm]);

  // Compute board snapshot at `stepIndex`
  const snapshot = useMemo(() => {
    if (!parsedBoard) return null;
    let p: Coord = parsedBoard.initialPlayer;
    let b: Coord[] = parsedBoard.initialBoxes;
    let facing: Direction = 'D';
    let pushesSoFar = 0;

    if (result && result.solved && result.steps.length > 0) {
      const limit = Math.min(stepIndex, result.steps.length);
      for (let i = 0; i < limit; i++) {
        const s = result.steps[i];
        facing = s.direction;
        const out = tryMove(parsedBoard, p, b, s.direction);
        if (out.moved) {
          p = out.player;
          b = out.boxes;
          if (out.pushed) pushesSoFar += 1;
        }
      }
    }
    return { player: p, boxes: b, facing, pushesSoFar };
  }, [parsedBoard, result, stepIndex]);

  // Animation loop
  useEffect(() => {
    if (!playing || !result || !result.solved) return;
    if (stepIndex >= result.steps.length) {
      setPlaying(false);
      return;
    }

    const intervalMs = Math.round(260 / speedMultiplier);
    const timer = window.setTimeout(() => {
      const step = result.steps[stepIndex];
      if (step?.is_push) {
        soundEngine.playPush(false);
      } else {
        soundEngine.playStep();
      }
      const nextIdx = stepIndex + 1;
      setStepIndex(nextIdx);
      if (nextIdx >= result.steps.length) {
        setPlaying(false);
        soundEngine.playVictory();
      }
    }, intervalMs);

    return () => window.clearTimeout(timer);
  }, [playing, result, stepIndex, speedMultiplier]);

  const handleSolve = async () => {
    if (!level) return;
    setSolving(true);
    setError(null);
    setPlaying(false);
    setStepIndex(0);

    try {
      const res = await fetch('/api/solve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          level_id: level.level_id,
          algorithm,
        }),
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        throw new Error(data.error || 'Failed to run Python solver');
      }
      setResult(data.result);
      if (data.result.solved && data.result.steps.length > 0) {
        setPlaying(true);
      } else if (!data.result.solved) {
        setError(data.result.error || 'Solver did not find a solution within limits.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Solver request failed');
    } finally {
      setSolving(false);
    }
  };

  if (!level || !parsedBoard || !snapshot) return null;

  const totalSteps = result?.steps?.length ?? 0;

  return (
    <div className="space-y-6">
      {/* Control Header */}
      <div className="rounded-[38px] bg-[#FFFFFF] border border-[#DFDED7] p-6 sm:p-7 flex flex-col xl:flex-row xl:items-center justify-between gap-5">
        <div>
          <p className="text-xs font-medium text-[#64645F]">
            AI Solver · Pure Python Search Execution
          </p>
          <h2 className="font-display text-2xl font-bold text-[#141413] mt-0.5">
            Level {level.level_id}: {level.name}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Level Selector */}
          <select
            aria-label="Select Level"
            value={level.level_id}
            onChange={(e) => onSelectLevel(Number(e.target.value))}
            className="min-h-[46px] px-4 py-2 rounded-[24px] bg-[#FAF9F6] border border-[#DFDED7] text-sm font-medium text-[#141413] cursor-pointer"
          >
            {levels.map((l) => (
              <option key={l.level_id} value={l.level_id}>
                Level {l.level_id} · {l.name} ({l.difficulty})
              </option>
            ))}
          </select>

          {/* Algorithm Segmented Control */}
          <div className="inline-flex items-center p-1 rounded-full bg-[#ECEBE5]">
            {(['A*', 'IDA*'] as AlgorithmName[]).map((alg) => (
              <button
                key={alg}
                type="button"
                onClick={() => setAlgorithm(alg)}
                className={`px-5 py-2 rounded-full text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  algorithm === alg
                    ? 'bg-[#161615] text-[#FAF9F6]'
                    : 'text-[#5C5C57] hover:text-[#141413]'
                }`}
              >
                {alg} Search
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleSolve}
            disabled={solving}
            className="min-h-[46px] px-6 py-2.5 rounded-[26px] bg-[#161615] text-[#FAF9F6] text-sm font-medium flex items-center gap-2 hover:bg-[#2C2C2A] disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <Cpu className="w-4 h-4" />
            <span>{solving ? 'Calculating in Python...' : `Solve with ${algorithm}`}</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-[28px] bg-[#ECEBE5] border border-[#C8C7BF] px-6 py-4 text-sm text-[#141413]">
          {error}
        </div>
      )}

      {/* Main Solver Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Animated Board + Playback Bar */}
        <div className="lg:col-span-7 space-y-4">
          <div className="rounded-[36px] bg-[#FAF9F6] border border-[#DFDED7] p-4 sm:p-6 flex flex-col items-center justify-center min-h-[280px]">
            <SokobanBoardView
              board={parsedBoard}
              player={snapshot.player}
              boxes={snapshot.boxes}
              facing={snapshot.facing}
            />
          </div>

          {/* Playback Controls */}
          <div className="rounded-[34px] bg-[#FFFFFF] border border-[#DFDED7] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setPlaying(false);
                    setStepIndex(0);
                  }}
                  disabled={!result?.solved}
                  aria-label="Restart animation"
                  className="w-11 h-11 rounded-[22px] bg-[#ECEBE5] text-[#181817] flex items-center justify-center hover:bg-[#E0DFD8] disabled:opacity-40 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPlaying(false);
                    setStepIndex((i) => Math.max(0, i - 1));
                  }}
                  disabled={!result?.solved || stepIndex === 0}
                  aria-label="Previous step"
                  className="w-11 h-11 rounded-[22px] bg-[#ECEBE5] text-[#181817] flex items-center justify-center hover:bg-[#E0DFD8] disabled:opacity-40 cursor-pointer"
                >
                  <SkipBack className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (stepIndex >= totalSteps) setStepIndex(0);
                    setPlaying((p) => !p);
                  }}
                  disabled={!result?.solved || totalSteps === 0}
                  className="min-h-[44px] px-6 py-2 rounded-[24px] bg-[#161615] text-[#FAF9F6] text-sm font-medium flex items-center gap-2 hover:bg-[#2C2C2A] disabled:opacity-40 cursor-pointer whitespace-nowrap"
                >
                  {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                  <span>{playing ? 'Pause' : 'Play'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPlaying(false);
                    setStepIndex((i) => Math.min(totalSteps, i + 1));
                  }}
                  disabled={!result?.solved || stepIndex >= totalSteps}
                  aria-label="Next step"
                  className="w-11 h-11 rounded-[22px] bg-[#ECEBE5] text-[#181817] flex items-center justify-center hover:bg-[#E0DFD8] disabled:opacity-40 cursor-pointer"
                >
                  <SkipForward className="w-4 h-4" />
                </button>
              </div>

              {/* Speed Selector */}
              <div className="inline-flex items-center gap-1 p-1 rounded-full bg-[#ECEBE5]">
                {[0.5, 1, 2, 4].map((spd) => (
                  <button
                    key={spd}
                    type="button"
                    onClick={() => setSpeedMultiplier(spd)}
                    className={`px-3 py-1.5 rounded-full text-xs font-mono-num font-medium cursor-pointer transition-colors ${
                      speedMultiplier === spd
                        ? 'bg-[#161615] text-[#FAF9F6]'
                        : 'text-[#5C5C57] hover:text-[#141413]'
                    }`}
                  >
                    {spd}×
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs font-mono-num text-[#64645F]">
                <span>
                  Step {stepIndex} / {totalSteps}
                </span>
                <span>
                  Pushes Executed: {snapshot.pushesSoFar} /{' '}
                  {result?.solution_pushes ?? 0}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={Math.max(totalSteps, 1)}
                value={stepIndex}
                disabled={!result?.solved}
                onChange={(e) => {
                  setPlaying(false);
                  setStepIndex(Number(e.target.value));
                }}
                className="w-full accent-[#161615] cursor-pointer"
                aria-label="Solution step scrubber"
              />
            </div>
          </div>
        </div>

        {/* Performance Metrics Panel */}
        <div className="lg:col-span-5 rounded-[38px] bg-[#FFFFFF] border border-[#DFDED7] p-6 sm:p-7 space-y-5">
          <div>
            <h3 className="font-display text-lg font-semibold text-[#141413]">
              Python Search Statistics
            </h3>
            <p className="text-xs text-[#64645F] mt-1">
              Push-based search with minimum-cost Manhattan matching and deadlock pruning.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3.5">
            <div className="rounded-[24px] bg-[#FAF9F6] border border-[#E5E4DE] p-4">
              <div className="text-xs text-[#64645F]">Execution Time</div>
              <div className="font-mono-num text-xl font-bold text-[#141413] mt-1">
                {result ? `${result.execution_time_ms.toFixed(2)} ms` : '—'}
              </div>
            </div>
            <div className="rounded-[24px] bg-[#FAF9F6] border border-[#E5E4DE] p-4">
              <div className="text-xs text-[#64645F]">Traced Python Peak</div>
              <div className="font-mono-num text-xl font-bold text-[#141413] mt-1">
                {result ? `${result.memory_peak_kb.toFixed(1)} KB` : '—'}
              </div>
            </div>
            <div className="rounded-[24px] bg-[#FAF9F6] border border-[#E5E4DE] p-4">
              <div className="text-xs text-[#64645F]">Nodes Expanded</div>
              <div className="font-mono-num text-xl font-bold text-[#141413] mt-1">
                {result ? result.nodes_expanded.toLocaleString() : '—'}
              </div>
            </div>
            <div className="rounded-[24px] bg-[#FAF9F6] border border-[#E5E4DE] p-4">
              <div className="text-xs text-[#64645F]">Nodes Generated</div>
              <div className="font-mono-num text-xl font-bold text-[#141413] mt-1">
                {result ? result.nodes_generated.toLocaleString() : '—'}
              </div>
            </div>
            <div className="rounded-[24px] bg-[#FAF9F6] border border-[#E5E4DE] p-4">
              <div className="text-xs text-[#64645F]">Solution Pushes</div>
              <div className="font-mono-num text-xl font-bold text-[#141413] mt-1">
                {result ? result.solution_pushes : '—'}
              </div>
            </div>
            <div className="rounded-[24px] bg-[#FAF9F6] border border-[#E5E4DE] p-4">
              <div className="text-xs text-[#64645F]">Total Movements</div>
              <div className="font-mono-num text-xl font-bold text-[#141413] mt-1">
                {result ? result.solution_length : '—'}
              </div>
            </div>
          </div>

          <div className="rounded-[24px] bg-[#FAF9F6] border border-[#E5E4DE] p-4 flex items-center justify-between">
            <span className="text-sm text-[#5C5C57]">Deadlocks Pruned</span>
            <span className="font-mono-num text-lg font-bold text-[#141413]">
              {result ? result.deadlocks_detected.toLocaleString() : '—'}
            </span>
          </div>

          {result && result.solved && result.steps.length > 0 && (
            <div className="space-y-2 pt-1">
              <div className="text-xs font-medium text-[#64645F]">
                Step Sequence Preview
              </div>
              <div className="max-h-[140px] overflow-y-auto rounded-[22px] bg-[#FAF9F6] border border-[#E5E4DE] p-3 flex flex-wrap gap-1.5 font-mono-num text-xs">
                {result.steps.map((s, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      setPlaying(false);
                      setStepIndex(idx + 1);
                    }}
                    className={`px-2 py-1 rounded-[10px] cursor-pointer transition-colors ${
                      idx < stepIndex
                        ? 'bg-[#161615] text-[#FAF9F6]'
                        : idx === stepIndex
                        ? 'bg-[#DCDAD2] text-[#141413] font-bold'
                        : 'bg-[#FFFFFF] text-[#64645F] border border-[#E5E4DE]'
                    }`}
                  >
                    {s.is_push ? s.direction : s.direction.toLowerCase()}
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-[#787872]">
                Uppercase = box push · Lowercase = worker walk step
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
