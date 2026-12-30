import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, ChevronRight, Cpu, Lock, Swords } from 'lucide-react';
import {
  AlgorithmName,
  ChallengeLog,
  Coord,
  Direction,
  HistoryFrame,
  LevelInfo,
  SearchResult,
} from '../types/sokoban';
import {
  formatDuration,
  isSolved,
  parseLayout,
  tryMove,
} from '../utils/sokobanEngine';
import { soundEngine } from '../utils/audio';
import { SokobanBoardView } from './SokobanBoardView';
import { DPadControls } from './DPadControls';

interface HumanVsAIScreenProps {
  levels: LevelInfo[];
  selectedLevelId: number;
  onSelectLevel: (levelId: number) => void;
  challenges: ChallengeLog[];
  onProgressSaved: (
    levelId: number,
    moves: number,
    pushes: number,
    timeMs: number
  ) => Promise<void>;
  onChallengeRecorded: (entry: {
    level_id: number;
    human_moves: number;
    human_pushes: number;
    human_time_ms: number;
    ai_algorithm: string;
    ai_solved: boolean;
    ai_time_ms: number;
    ai_moves: number;
    ai_pushes: number;
    ai_nodes_expanded: number;
  }) => Promise<void>;
}

export const HumanVsAIScreen: React.FC<HumanVsAIScreenProps> = ({
  levels,
  selectedLevelId,
  onSelectLevel,
  challenges,
  onProgressSaved,
  onChallengeRecorded,
}) => {
  // Clamp Human vs AI level to highest unlocked campaign frontier
  const level = useMemo(() => {
    const requested = levels.find((l) => l.level_id === selectedLevelId);
    if (requested && requested.unlocked) return requested;
    const unlocked = levels.filter((l) => l.unlocked);
    return unlocked[unlocked.length - 1] || levels[0];
  }, [levels, selectedLevelId]);

  const parsedBoard = useMemo(
    () => (level ? parseLayout(level.layout) : null),
    [level]
  );

  const [aiAlgorithm, setAiAlgorithm] = useState<AlgorithmName>('A*');
  const [player, setPlayer] = useState<Coord>([0, 0]);
  const [boxes, setBoxes] = useState<Coord[]>([]);
  const [facing, setFacing] = useState<Direction>('D');
  const [moves, setMoves] = useState(0);
  const [pushes, setPushes] = useState(0);
  const [history, setHistory] = useState<HistoryFrame[]>([]);
  const [humanElapsedMs, setHumanElapsedMs] = useState(0);
  const [humanRunning, setHumanRunning] = useState(false);
  const [humanDone, setHumanDone] = useState(false);

  const [aiRunning, setAiRunning] = useState(false);
  const [aiResult, setAiResult] = useState<SearchResult | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);

  const [shakingLevelId, setShakingLevelId] = useState<number | null>(null);
  const [lockedNotice, setLockedNotice] = useState<string | null>(null);
  const [newlyUnlockedId, setNewlyUnlockedId] = useState<number | null>(null);

  const humanStartRef = useRef<number | null>(null);
  const challengeLoggedRef = useRef(false);

  const resetChallenge = useCallback(() => {
    if (!parsedBoard) return;
    setPlayer(parsedBoard.initialPlayer);
    setBoxes(parsedBoard.initialBoxes);
    setFacing('D');
    setMoves(0);
    setPushes(0);
    setHistory([]);
    setHumanElapsedMs(0);
    setHumanRunning(false);
    setHumanDone(false);
    setAiResult(null);
    setAiError(null);
    humanStartRef.current = null;
    challengeLoggedRef.current = false;
  }, [parsedBoard]);

  useEffect(() => {
    resetChallenge();
  }, [resetChallenge]);

  // Isolated human play timer (never includes AI computation duration)
  useEffect(() => {
    if (!humanRunning || humanDone) return;
    const id = window.setInterval(() => {
      if (humanStartRef.current !== null) {
        setHumanElapsedMs(Date.now() - humanStartRef.current);
      }
    }, 100);
    return () => window.clearInterval(id);
  }, [humanRunning, humanDone]);

  const runIndependentAI = useCallback(
    async (
      finalHumanMoves: number,
      finalHumanPushes: number,
      finalHumanTimeMs: number,
      humanFinished: boolean
    ) => {
      if (!level) return;
      setAiRunning(true);
      setAiError(null);

      try {
        const res = await fetch('/api/solve', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            level_id: level.level_id,
            algorithm: aiAlgorithm,
          }),
        });
        const data = await res.json();
        if (!res.ok || data.error) {
          throw new Error(data.error || 'AI solve failed');
        }
        const result: SearchResult = data.result;
        setAiResult(result);

        if (humanFinished && !challengeLoggedRef.current) {
          challengeLoggedRef.current = true;
          await onChallengeRecorded({
            level_id: level.level_id,
            human_moves: finalHumanMoves,
            human_pushes: finalHumanPushes,
            human_time_ms: finalHumanTimeMs,
            ai_algorithm: aiAlgorithm,
            ai_solved: result.solved,
            ai_time_ms: result.execution_time_ms,
            ai_moves: result.solution_length,
            ai_pushes: result.solution_pushes,
            ai_nodes_expanded: result.nodes_expanded,
          });
        }
      } catch (err) {
        setAiError(err instanceof Error ? err.message : 'AI execution error');
      } finally {
        setAiRunning(false);
      }
    },
    [level, aiAlgorithm, onChallengeRecorded]
  );

  const handleMove = useCallback(
    (dir: Direction) => {
      if (!parsedBoard || humanDone || !level) return;
      setFacing(dir);

      const out = tryMove(parsedBoard, player, boxes, dir);
      if (!out.moved) {
        soundEngine.playBlocked();
        return;
      }

      if (!humanRunning) {
        humanStartRef.current = Date.now();
        setHumanRunning(true);
      }

      setHistory((prev) => [...prev, { player, boxes, moves, pushes }]);
      const nextMoves = moves + 1;
      const nextPushes = pushes + (out.pushed ? 1 : 0);
      setPlayer(out.player);
      setBoxes(out.boxes);
      setMoves(nextMoves);
      setPushes(nextPushes);

      if (out.pushed) {
        soundEngine.playPush(out.pushedOntoTarget);
      } else {
        soundEngine.playStep();
      }

      if (isSolved(parsedBoard, out.boxes)) {
        const finalTime = humanStartRef.current
          ? Date.now() - humanStartRef.current
          : 0;
        setHumanElapsedMs(finalTime);
        setHumanRunning(false);
        setHumanDone(true);
        soundEngine.playVictory();

        // Sync human completion directly to shared SQLite Play Hub campaign progression
        const wasNextLocked =
          level.level_id < levels.length &&
          !levels.find((l) => l.level_id === level.level_id + 1)?.unlocked;

        onProgressSaved(level.level_id, nextMoves, nextPushes, finalTime)
          .then(() => {
            if (wasNextLocked) {
              setNewlyUnlockedId(level.level_id + 1);
              window.setTimeout(() => setNewlyUnlockedId(null), 1600);
            }
          })
          .catch(() => {});

        if (!aiResult) {
          runIndependentAI(nextMoves, nextPushes, finalTime, true);
        } else if (!challengeLoggedRef.current) {
          challengeLoggedRef.current = true;
          onChallengeRecorded({
            level_id: level.level_id,
            human_moves: nextMoves,
            human_pushes: nextPushes,
            human_time_ms: finalTime,
            ai_algorithm: aiAlgorithm,
            ai_solved: aiResult.solved,
            ai_time_ms: aiResult.execution_time_ms,
            ai_moves: aiResult.solution_length,
            ai_pushes: aiResult.solution_pushes,
            ai_nodes_expanded: aiResult.nodes_expanded,
          }).catch(() => {});
        }
      }
    },
    [
      parsedBoard,
      humanDone,
      level,
      levels,
      player,
      boxes,
      moves,
      pushes,
      humanRunning,
      aiResult,
      onProgressSaved,
      runIndependentAI,
      onChallengeRecorded,
      aiAlgorithm,
    ]
  );

  const handleUndo = useCallback(() => {
    if (humanDone || history.length === 0) return;
    const prev = history[history.length - 1];
    setPlayer(prev.player);
    setBoxes(prev.boxes);
    setMoves(prev.moves);
    setPushes(prev.pushes);
    setHistory((h) => h.slice(0, -1));
    soundEngine.playStep();
  }, [humanDone, history]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      const key = e.key.toLowerCase();
      if (key === 'arrowup' || key === 'w') {
        e.preventDefault();
        handleMove('U');
      } else if (key === 'arrowdown' || key === 's') {
        e.preventDefault();
        handleMove('D');
      } else if (key === 'arrowleft' || key === 'a') {
        e.preventDefault();
        handleMove('L');
      } else if (key === 'arrowright' || key === 'd') {
        e.preventDefault();
        handleMove('R');
      } else if (key === 'z' || key === 'u') {
        e.preventDefault();
        handleUndo();
      } else if (key === 'r') {
        e.preventDefault();
        resetChallenge();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleMove, handleUndo, resetChallenge]);

  const handleSelectStage = (lvl: LevelInfo) => {
    if (!lvl.unlocked) {
      soundEngine.playBlocked();
      setShakingLevelId(lvl.level_id);
      setLockedNotice(
        `Stage ${lvl.level_id} is locked. Clear Stage ${lvl.level_id - 1} in Play Hub or Human vs AI first.`
      );
      window.setTimeout(() => setShakingLevelId(null), 260);
      return;
    }
    setLockedNotice(null);
    onSelectLevel(lvl.level_id);
  };

  if (!level || !parsedBoard) return null;

  const hasNextLevel = level.level_id < levels.length;
  const nextLevelUnlocked =
    hasNextLevel &&
    Boolean(levels.find((l) => l.level_id === level.level_id + 1)?.unlocked);

  return (
    <div className="space-y-6">
      {/* Header + Synced Campaign Frontier Selector */}
      <div className="rounded-[38px] bg-[#FFFFFF] border border-[#DFDED7] p-6 sm:p-7 space-y-5">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-[#64645F]">
              Human vs AI Challenge · Synced with Personal Play Hub Progression
            </p>
            <h2 className="font-display text-2xl font-bold text-[#141413] mt-0.5">
              Stage 0{level.level_id}: {level.name} ({level.difficulty})
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="inline-flex items-center p-1 rounded-full bg-[#ECEBE5]">
              {(['A*', 'IDA*'] as AlgorithmName[]).map((alg) => (
                <button
                  key={alg}
                  type="button"
                  onClick={() => {
                    setAiAlgorithm(alg);
                    setAiResult(null);
                  }}
                  className={`px-4 py-2 rounded-full text-sm font-medium cursor-pointer transition-colors ${
                    aiAlgorithm === alg
                      ? 'bg-[#161615] text-[#FAF9F6]'
                      : 'text-[#5C5C57] hover:text-[#141413]'
                  }`}
                >
                  vs {alg}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() =>
                runIndependentAI(moves, pushes, humanElapsedMs, humanDone)
              }
              disabled={aiRunning}
              className="min-h-[46px] px-5 py-2.5 rounded-[26px] bg-[#161615] text-[#FAF9F6] text-sm font-medium flex items-center gap-2 hover:bg-[#2C2C2A] disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <Cpu className="w-4 h-4" />
              <span>
                {aiRunning ? 'Running AI...' : `Run ${aiAlgorithm} Benchmark`}
              </span>
            </button>
          </div>
        </div>

        {/* Synced Stage Pills with Padlock Icons & Shake Animation */}
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#ECEBE5]">
          {levels.map((lvl) => {
            const active = lvl.level_id === level.level_id;
            const unlocked = lvl.unlocked;
            const done = lvl.progress?.completed;
            const isShaking = shakingLevelId === lvl.level_id;
            const isNew = newlyUnlockedId === lvl.level_id;

            return (
              <button
                key={lvl.level_id}
                type="button"
                onClick={() => handleSelectStage(lvl)}
                aria-disabled={!unlocked}
                className={`min-h-[42px] px-4 py-2 rounded-[22px] text-sm font-medium transition-all flex items-center gap-2 cursor-pointer whitespace-nowrap ${
                  isShaking ? 'animate-lock-shake' : ''
                } ${isNew ? 'animate-unlock-pop' : ''} ${
                  !unlocked
                    ? 'bg-[#E6E5DE] text-[#7A7A74] border border-[#D4D3CB]'
                    : active
                    ? 'bg-[#161615] text-[#FAF9F6]'
                    : 'bg-[#ECEBE5] text-[#181817] hover:bg-[#E0DFD8]'
                }`}
              >
                {!unlocked ? (
                  <Lock className="w-3.5 h-3.5" />
                ) : done ? (
                  <CheckCircle2 className="w-3.5 h-3.5 opacity-80" />
                ) : null}
                <span>Stage {lvl.level_id}</span>
              </button>
            );
          })}
        </div>

        {lockedNotice && (
          <div className="rounded-[20px] bg-[#ECEBE5] border border-[#D4D3CB] px-4 py-2.5 text-xs font-medium text-[#141413] flex items-center gap-2">
            <Lock className="w-3.5 h-3.5 shrink-0" />
            <span>{lockedNotice}</span>
          </div>
        )}
      </div>

      {/* Arena Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Human Play Board */}
        <div className="lg:col-span-7 rounded-[36px] bg-[#FAF9F6] border border-[#DFDED7] p-4 sm:p-6 flex flex-col items-center justify-center min-h-[280px]">
          <SokobanBoardView
            board={parsedBoard}
            player={player}
            boxes={boxes}
            facing={facing}
            onSwipe={handleMove}
          />
          <p className="text-xs text-[#64645F] mt-5 font-mono-num">
            {humanDone
              ? 'Cleared · Next Stage Unlocked in Play Hub & Human vs AI'
              : 'Human Timer Starts on First Move · Independent from AI Time'}
          </p>
        </div>

        {/* Comparison Scorecard & Controls */}
        <div className="lg:col-span-5 space-y-5">
          <div className="rounded-[38px] bg-[#FFFFFF] border border-[#DFDED7] p-6 sm:p-7 space-y-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Swords className="w-5 h-5 text-[#141413]" />
                <h3 className="font-display text-lg font-semibold text-[#141413]">
                  Human vs {aiAlgorithm} Comparison
                </h3>
              </div>
              <span className="text-xs font-mono-num text-[#64645F]">
                {humanDone ? 'Completed' : 'In Progress'}
              </span>
            </div>

            {aiError && (
              <div className="rounded-[20px] bg-[#ECEBE5] p-3.5 text-xs text-[#141413]">
                {aiError}
              </div>
            )}

            <div className="overflow-hidden rounded-[26px] border border-[#E5E4DE]">
              <table className="w-full text-sm">
                <thead className="bg-[#FAF9F6] text-xs text-[#64645F]">
                  <tr>
                    <th className="text-left font-medium px-4 py-3">Metric</th>
                    <th className="text-right font-medium px-4 py-3">Human</th>
                    <th className="text-right font-medium px-4 py-3">
                      {aiAlgorithm} AI
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECEBE5] font-mono-num">
                  <tr>
                    <td className="px-4 py-3 font-sans text-[#5C5C57]">
                      Completion Time
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-[#141413]">
                      {formatDuration(humanElapsedMs)}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-[#141413]">
                      {aiResult ? `${aiResult.execution_time_ms.toFixed(2)} ms` : '—'}
                    </td>
                  </tr>
                  <tr>
                    <td className="px-4 py-3 font-sans text-[#5C5C57]">
                      Total Moves
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-[#141413]">
                      {moves}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-[#141413]">
                      {aiResult?.solved ? aiResult.solution_length : '—'}
                    </td>
                  </tr>
                  <tr>
                    <td className="px-4 py-3 font-sans text-[#5C5C57]">
                      Box Pushes
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-[#141413]">
                      {pushes}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-[#141413]">
                      {aiResult?.solved ? aiResult.solution_pushes : '—'}
                    </td>
                  </tr>
                  <tr>
                    <td className="px-4 py-3 font-sans text-[#5C5C57]">
                      Nodes Expanded
                    </td>
                    <td className="px-4 py-3 text-right text-[#8A8A83]">N/A</td>
                    <td className="px-4 py-3 text-right font-semibold text-[#141413]">
                      {aiResult ? aiResult.nodes_expanded.toLocaleString() : '—'}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            {humanDone && (
              <div className="space-y-3">
                {aiResult?.solved && (
                  <div className="rounded-[24px] bg-[#FAF9F6] border border-[#E5E4DE] p-4 text-xs text-[#5C5C57] leading-relaxed">
                    {pushes === aiResult.solution_pushes
                      ? `You matched the optimal ${aiResult.solution_pushes}-push solution found by ${aiAlgorithm}!`
                      : `You solved in ${pushes} pushes (${moves} moves) vs ${aiAlgorithm}'s optimal ${aiResult.solution_pushes} pushes (${aiResult.solution_length} moves).`}
                  </div>
                )}
                {hasNextLevel && nextLevelUnlocked && (
                  <button
                    type="button"
                    onClick={() => onSelectLevel(level.level_id + 1)}
                    className="w-full min-h-[46px] px-5 py-2.5 rounded-[24px] bg-[#161615] text-[#FAF9F6] text-sm font-medium flex items-center justify-center gap-2 hover:bg-[#2C2C2A] cursor-pointer"
                  >
                    <span>Challenge Stage 0{level.level_id + 1}</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="rounded-[36px] bg-[#FFFFFF] border border-[#DFDED7] p-6">
            <DPadControls
              onMove={handleMove}
              onUndo={handleUndo}
              onRestart={resetChallenge}
              canUndo={history.length > 0}
              disabled={humanDone}
            />
          </div>
        </div>
      </div>

      {/* Recent Challenge Matches */}
      {challenges.length > 0 && (
        <div className="rounded-[38px] bg-[#FFFFFF] border border-[#DFDED7] p-6 sm:p-7 space-y-4">
          <h3 className="font-display text-lg font-semibold text-[#141413]">
            Recorded Human vs AI Trials
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-xs text-[#64645F] border-b border-[#ECEBE5]">
                <tr>
                  <th className="text-left font-medium py-2.5 pr-4">Stage</th>
                  <th className="text-right font-medium py-2.5 px-3">
                    Human Time
                  </th>
                  <th className="text-right font-medium py-2.5 px-3">
                    Human Moves / Pushes
                  </th>
                  <th className="text-left font-medium py-2.5 px-3">
                    AI Solver
                  </th>
                  <th className="text-right font-medium py-2.5 px-3">
                    AI Time
                  </th>
                  <th className="text-right font-medium py-2.5 px-3">
                    AI Moves / Pushes
                  </th>
                  <th className="text-right font-medium py-2.5 pl-3">
                    Nodes Expanded
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F0EA] font-mono-num text-xs">
                {challenges.slice(0, 6).map((c) => (
                  <tr key={c.id}>
                    <td className="py-3 pr-4 font-sans font-medium text-[#141413]">
                      Stage 0{c.level_id}
                    </td>
                    <td className="py-3 px-3 text-right">
                      {formatDuration(c.human_time_ms)}
                    </td>
                    <td className="py-3 px-3 text-right">
                      {c.human_moves} / {c.human_pushes}
                    </td>
                    <td className="py-3 px-3 font-sans">{c.ai_algorithm}</td>
                    <td className="py-3 px-3 text-right">
                      {c.ai_time_ms.toFixed(2)} ms
                    </td>
                    <td className="py-3 px-3 text-right">
                      {c.ai_moves} / {c.ai_pushes}
                    </td>
                    <td className="py-3 pl-3 text-right">
                      {c.ai_nodes_expanded.toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
