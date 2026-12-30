import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  Lightbulb,
  Lock,
  RotateCcw,
} from 'lucide-react';
import {
  Coord,
  Direction,
  HintResult,
  HistoryFrame,
  LevelInfo,
} from '../types/sokoban';
import {
  formatDuration,
  isSolved,
  keyOf,
  parseLayout,
  tryMove,
} from '../utils/sokobanEngine';
import { soundEngine } from '../utils/audio';
import { SokobanBoardView } from './SokobanBoardView';
import { DPadControls } from './DPadControls';

interface PlayHubScreenProps {
  levels: LevelInfo[];
  selectedLevelId: number;
  onSelectLevel: (levelId: number) => void;
  onProgressSaved: (
    levelId: number,
    moves: number,
    pushes: number,
    timeMs: number
  ) => Promise<void>;
  onResetCampaign: () => Promise<void>;
}

export const PlayHubScreen: React.FC<PlayHubScreenProps> = ({
  levels,
  selectedLevelId,
  onSelectLevel,
  onProgressSaved,
  onResetCampaign,
}) => {
  // Always ensure Play Hub stays on an unlocked level
  const activeLevel = useMemo(() => {
    const requested = levels.find((l) => l.level_id === selectedLevelId);
    if (requested && requested.unlocked) return requested;
    const unlockedLevels = levels.filter((l) => l.unlocked);
    return unlockedLevels[unlockedLevels.length - 1] || levels[0];
  }, [levels, selectedLevelId]);

  const parsedBoard = useMemo(
    () => (activeLevel ? parseLayout(activeLevel.layout) : null),
    [activeLevel]
  );

  // Core game state
  const [player, setPlayer] = useState<Coord>([0, 0]);
  const [boxes, setBoxes] = useState<Coord[]>([]);
  const [facing, setFacing] = useState<Direction>('D');
  const [moves, setMoves] = useState(0);
  const [pushes, setPushes] = useState(0);
  const [history, setHistory] = useState<HistoryFrame[]>([]);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [timerActive, setTimerActive] = useState(false);
  const [won, setWon] = useState(false);

  // Level-gated AI Hint state (L1-2: 0, L3-4: 1, L5-6: 2, L7: 3)
  const [hintsUsed, setHintsUsed] = useState(0);
  const [hintLoading, setHintLoading] = useState(false);
  const [hint, setHint] = useState<HintResult | null>(null);
  const [hintError, setHintError] = useState<string | null>(null);

  // Lock shake & unlock animation feedback
  const [shakingLevelId, setShakingLevelId] = useState<number | null>(null);
  const [lockedNotice, setLockedNotice] = useState<string | null>(null);
  const [newlyUnlockedId, setNewlyUnlockedId] = useState<number | null>(null);
  const [transitionBanner, setTransitionBanner] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [shareStatus, setShareStatus] = useState<string | null>(null);

  const startTimeRef = useRef<number | null>(null);
  const savedForRunRef = useRef(false);
  const advanceTimerRef = useRef<number | null>(null);
  const bannerTimerRef = useRef<number | null>(null);
  const activeLevelIdRef = useRef<number>(activeLevel?.level_id ?? 1);

  useEffect(() => {
    activeLevelIdRef.current = activeLevel?.level_id ?? 1;
  }, [activeLevel]);

  useEffect(() => {
    return () => {
      if (advanceTimerRef.current !== null) {
        window.clearTimeout(advanceTimerRef.current);
      }
      if (bannerTimerRef.current !== null) {
        window.clearTimeout(bannerTimerRef.current);
      }
    };
  }, []);

  const resetStage = useCallback(() => {
    if (!parsedBoard) return;
    if (advanceTimerRef.current !== null) {
      window.clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
    setPlayer(parsedBoard.initialPlayer);
    setBoxes(parsedBoard.initialBoxes);
    setFacing('D');
    setMoves(0);
    setPushes(0);
    setHistory([]);
    setElapsedMs(0);
    setTimerActive(false);
    setWon(false);
    setHintsUsed(0);
    setHint(null);
    setHintError(null);
    startTimeRef.current = null;
    savedForRunRef.current = false;
  }, [parsedBoard]);

  useEffect(() => {
    resetStage();
  }, [resetStage]);

  useEffect(() => {
    if (!timerActive || won) return;
    const id = window.setInterval(() => {
      if (startTimeRef.current !== null) {
        setElapsedMs(Date.now() - startTimeRef.current);
      }
    }, 100);
    return () => window.clearInterval(id);
  }, [timerActive, won]);

  const handleMove = useCallback(
    (dir: Direction) => {
      if (!parsedBoard || won) return;
      setFacing(dir);

      const out = tryMove(parsedBoard, player, boxes, dir);
      if (!out.moved) {
        soundEngine.playBlocked();
        return;
      }

      if (!timerActive) {
        startTimeRef.current = Date.now();
        setTimerActive(true);
      }

      setHistory((prev) => [...prev, { player, boxes, moves, pushes }]);
      const nextMoves = moves + 1;
      const nextPushes = pushes + (out.pushed ? 1 : 0);
      setPlayer(out.player);
      setBoxes(out.boxes);
      setMoves(nextMoves);
      setPushes(nextPushes);
      setHint(null);
      setHintError(null);

      if (out.pushed) {
        soundEngine.playPush(out.pushedOntoTarget);
      } else {
        soundEngine.playStep();
      }

      if (isSolved(parsedBoard, out.boxes)) {
        const finalTime = startTimeRef.current
          ? Date.now() - startTimeRef.current
          : 0;
        setElapsedMs(finalTime);
        setTimerActive(false);
        setWon(true);
        soundEngine.playVictory();

        if (!savedForRunRef.current && activeLevel) {
          savedForRunRef.current = true;
          const completedId = activeLevel.level_id;
          const nextId = completedId + 1;
          const hasNext = completedId < levels.length;
          const wasNextLocked =
            hasNext && !levels.find((l) => l.level_id === nextId)?.unlocked;

          if (hasNext) {
            setTransitionBanner(
              `Stage 0${completedId} cleared! Unlocking & loading Stage 0${nextId}...`
            );
          }

          const savePromise = onProgressSaved(
            completedId,
            nextMoves,
            nextPushes,
            finalTime
          );
          const delayPromise = hasNext
            ? new Promise<void>((resolve) => {
                advanceTimerRef.current = window.setTimeout(resolve, 650);
              })
            : Promise.resolve();

          Promise.all([savePromise, delayPromise])
            .then(() => {
              if (wasNextLocked) {
                setNewlyUnlockedId(nextId);
                window.setTimeout(() => setNewlyUnlockedId(null), 1600);
              }
              if (hasNext && activeLevelIdRef.current === completedId) {
                setTransitionBanner(
                  `Stage 0${completedId} cleared · Stage 0${nextId} unlocked`
                );
                if (bannerTimerRef.current !== null) {
                  window.clearTimeout(bannerTimerRef.current);
                }
                bannerTimerRef.current = window.setTimeout(
                  () => setTransitionBanner(null),
                  3200
                );
                onSelectLevel(nextId);
              }
            })
            .catch(() => {});
        }
      }
    },
    [
      parsedBoard,
      won,
      player,
      boxes,
      moves,
      pushes,
      timerActive,
      activeLevel,
      levels,
      onProgressSaved,
      onSelectLevel,
    ]
  );

  const handleUndo = useCallback(() => {
    if (won || history.length === 0) return;
    const prev = history[history.length - 1];
    setPlayer(prev.player);
    setBoxes(prev.boxes);
    setMoves(prev.moves);
    setPushes(prev.pushes);
    setHistory((h) => h.slice(0, -1));
    setHint(null);
    setHintError(null);
    soundEngine.playStep();
  }, [won, history]);

  const hintLimit = activeLevel?.hint_limit ?? 0;
  const hintsRemaining = Math.max(0, hintLimit - hintsUsed);

  const requestHint = useCallback(async () => {
    if (!activeLevel || won || hintLimit === 0 || hintsRemaining <= 0) return;
    setHintLoading(true);
    setHintError(null);
    try {
      const res = await fetch('/api/hint', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          level_id: activeLevel.level_id,
          player,
          boxes,
        }),
      });
      const data: HintResult & { error?: string } = await res.json();
      if (!res.ok || data.error) {
        throw new Error(data.error || 'Failed to compute AI hint');
      }
      setHint(data);
      if (data.has_hint) {
        setHintsUsed((u) => u + 1);
      }
    } catch (err) {
      setHintError(err instanceof Error ? err.message : 'Hint request failed');
    } finally {
      setHintLoading(false);
    }
  }, [activeLevel, won, hintLimit, hintsRemaining, player, boxes]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLSelectElement ||
        e.target instanceof HTMLTextAreaElement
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
        resetStage();
      } else if (key === 'h') {
        e.preventDefault();
        requestHint();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleMove, handleUndo, resetStage, requestHint]);

  const handleStageCardClick = (lvl: LevelInfo) => {
    if (!lvl.unlocked) {
      soundEngine.playBlocked();
      setShakingLevelId(lvl.level_id);
      setLockedNotice(
        `Stage ${lvl.level_id} is locked. Complete Stage ${lvl.level_id - 1} first.`
      );
      window.setTimeout(() => setShakingLevelId(null), 260);
      return;
    }
    setLockedNotice(null);
    onSelectLevel(lvl.level_id);
  };

  if (!activeLevel || !parsedBoard) return null;

  const solvedCount = levels.filter((l) => l.progress?.completed).length;
  const boxesOnTarget = boxes.filter(([r, c]) =>
    parsedBoard.targets.has(keyOf(r, c))
  ).length;
  const hasNextLevel = activeLevel.level_id < levels.length;

  return (
    <div className="space-y-8">
      {/* Main Playable Arena + Integrated Tactical Hint & Controls */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Playable Sokoban Warehouse Board */}
        <div className="lg:col-span-8 rounded-[38px] bg-[#FFFFFF] border border-[#DFDED7] p-5 sm:p-6 flex flex-col items-center justify-center shadow-[0_12px_32px_rgba(17,17,16,0.04)]">
          <div className="w-full flex flex-wrap items-center justify-between gap-2 pb-4">
            <div>
              <div className="text-xs font-medium text-[#64645F] flex items-center gap-2">
                <span>Stage 0{activeLevel.level_id} of 0{levels.length}</span>
                <span aria-hidden="true">·</span>
                <span>{activeLevel.difficulty}</span>
                <span aria-hidden="true">·</span>
                <span>
                  {activeLevel.box_count}{' '}
                  {activeLevel.box_count === 1 ? 'Crate' : 'Crates'}
                </span>
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#111110] mt-0.5">
                {activeLevel.name}
              </h2>
            </div>

            <div className="font-mono-num text-xs font-medium text-[#141413] bg-[#FAF9F6] border border-[#E5E4DE] px-4 py-2 rounded-[20px]">
              Docked: {boxesOnTarget}/{activeLevel.box_count}
            </div>
          </div>

          {transitionBanner && (
            <div className="w-full mb-3 rounded-[20px] bg-[#161615] text-[#FAF9F6] px-4 py-2.5 text-xs font-medium flex items-center justify-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{transitionBanner}</span>
            </div>
          )}

          <div className="w-full rounded-[30px] bg-[#FAF9F6] border border-[#ECEBE5] p-4 sm:p-5 flex flex-col items-center justify-center min-h-65">
            <SokobanBoardView
              board={parsedBoard}
              player={player}
              boxes={boxes}
              facing={facing}
              hintStep={hint?.has_hint ? hint.next_step : null}
              onSwipe={handleMove}
            />
          </div>

          <p className="text-xs text-[#64645F] font-mono-num mt-3.5">
            WASD / Arrow Keys Move · Z Undo · R Restart
            {hintLimit > 0 ? ' · H AI Hint' : ''}
          </p>
        </div>

        {/* Right HUD: Live Stats, Progressive AI Hint & Touch Controls */}
        <div className="lg:col-span-4 space-y-5">
          {/* Live Telemetry Card */}
          <div className="rounded-[36px] bg-[#FFFFFF] border border-[#DFDED7] p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-[#141413]">
                Stage Telemetry
              </h3>
              <span className="text-xs font-mono-num text-[#64645F]">
                Cleared {solvedCount}/{levels.length}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div className="rounded-[22px] bg-[#FAF9F6] border border-[#E6E5DE] p-3.5">
                <div className="text-[11px] text-[#64645F]">Moves</div>
                <div className="font-mono-num text-xl font-bold text-[#141413] mt-0.5">
                  {moves}
                </div>
              </div>
              <div className="rounded-[22px] bg-[#FAF9F6] border border-[#E6E5DE] p-3.5">
                <div className="text-[11px] text-[#64645F]">Pushes</div>
                <div className="font-mono-num text-xl font-bold text-[#141413] mt-0.5">
                  {pushes}
                </div>
              </div>
              <div className="rounded-[22px] bg-[#FAF9F6] border border-[#E6E5DE] p-3.5">
                <div className="text-[11px] text-[#64645F]">Time</div>
                <div className="font-mono-num text-lg font-bold text-[#141413] mt-0.5">
                  {formatDuration(elapsedMs)}
                </div>
              </div>
            </div>

            <p className="text-xs text-[#5C5C57] leading-relaxed">
              {activeLevel.description}
            </p>
          </div>

          {/* Integrated Level-Gated AI Hint Card */}
          <div className="rounded-[36px] bg-[#FFFFFF] border border-[#DFDED7] p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                {hintLimit === 0 ? (
                  <Lock className="w-4 h-4 text-[#64645F]" />
                ) : (
                  <Lightbulb className="w-4 h-4 text-[#141413]" />
                )}
                <h3 className="font-display text-base font-semibold text-[#141413]">
                  AI Hint
                </h3>
              </div>
              <span className="text-xs font-mono-num text-[#64645F]">
                {hintLimit === 0
                  ? 'Locked (L1–L2)'
                  : `${hintsRemaining}/${hintLimit} Left`}
              </span>
            </div>

            {hintLimit === 0 ? (
              <div className="rounded-3xl bg-[#ECEBE5] border border-[#DFDED7] p-4 flex items-center gap-3 text-xs text-[#5C5C57]">
                <div className="w-9 h-9 rounded-full bg-[#181817] text-[#FAF9F6] flex items-center justify-center shrink-0">
                  <Lock className="w-4 h-4" />
                </div>
                <div>
                  <div className="font-semibold text-[#141413]">
                    Unlocks at Level 3
                  </div>
                  <p className="mt-0.5">
                    Solve Levels 1 and 2 manually to unlock tactical Python A*
                    hints.
                  </p>
                </div>
              </div>
            ) : (
              <>
                <button
                  type="button"
                  onClick={requestHint}
                  disabled={hintLoading || won || hintsRemaining <= 0}
                  className="w-full min-h-11.5 px-5 py-2.5 rounded-3xl bg-[#161615] text-[#FAF9F6] text-sm font-medium flex items-center justify-center gap-2 hover:bg-[#2C2C2A] disabled:opacity-40 disabled:pointer-events-none cursor-pointer transition-colors"
                >
                  <Lightbulb className="w-4 h-4" />
                  <span>
                    {hintLoading
                      ? 'Analyzing in Python...'
                      : hintsRemaining > 0
                      ? `Request AI Hint (${hintsRemaining} left)`
                      : 'No Hints Left (Restart to Reset)'}
                  </span>
                </button>

                {hintError && (
                  <div className="rounded-[20px] bg-[#ECEBE5] p-3.5 text-xs text-[#141413]">
                    {hintError}
                  </div>
                )}

                {hint && (
                  <div className="rounded-3xl bg-[#FAF9F6] border border-[#E5E4DE] p-4 space-y-3">
                    <p className="text-xs text-[#141413] leading-relaxed">
                      {hint.explanation}
                    </p>
                    {hint.has_hint && hint.next_step && (
                      <button
                        type="button"
                        onClick={() => handleMove(hint.next_step!.direction)}
                        className="w-full min-h-10 px-4 py-2 rounded-[20px] bg-[#ECEBE5] text-[#141413] text-xs font-semibold flex items-center justify-center gap-1.5 hover:bg-[#E0DFD8] cursor-pointer"
                      >
                        <span>Apply Suggested Move</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                )}
              </>
            )}
          </div>

          {/* Touch Controls */}
          <div className="rounded-[36px] bg-[#FFFFFF] border border-[#DFDED7] p-6">
            <DPadControls
              onMove={handleMove}
              onUndo={handleUndo}
              onRestart={resetStage}
              canUndo={history.length > 0}
              disabled={won}
            />
          </div>
        </div>
      </section>

      {/* 7-Stage Campaign Progression Strip with Game Padlocks */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-2">
          <div>
            <h3 className="font-display text-xl font-semibold text-[#141413]">
              Campaign Stages · Sequential Progression
            </h3>
            <p className="text-xs text-[#64645F] mt-0.5">
              Complete each stage to unlock the next warehouse. Hints unlock at
              Stage 3 (1 hint on L3–L4, 2 on L5–L6, 3 on L7).
            </p>
          </div>

          <div className="flex items-center gap-2">
            {!confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="min-h-9.5 px-4 py-1.5 rounded-[20px] bg-[#ECEBE5] text-[#5C5C57] hover:text-[#141413] hover:bg-[#E0DFD8] text-xs font-medium cursor-pointer transition-colors"
              >
                Relock All Levels
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    await onResetCampaign();
                    setConfirmReset(false);
                    onSelectLevel(1);
                    setShareStatus('All levels relocked · Level 1 is unlocked');
                    window.setTimeout(() => setShareStatus(null), 2600);
                  }}
                  className="min-h-9.5 px-4 py-1.5 rounded-[20px] bg-[#161615] text-[#FAF9F6] text-xs font-medium cursor-pointer"
                >
                  Confirm Relock
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="min-h-9.5 px-3 py-1.5 rounded-[20px] bg-[#ECEBE5] text-[#181817] text-xs font-medium cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </div>

        {lockedNotice && (
          <div className="rounded-3xl bg-[#ECEBE5] border border-[#D4D3CB] px-5 py-3 text-xs font-medium text-[#141413] flex items-center gap-2.5">
            <Lock className="w-4 h-4 shrink-0" />
            <span>{lockedNotice}</span>
          </div>
        )}
        {shareStatus && (
          <div
            role="status"
            className="rounded-[20px] bg-[#161615] text-[#FAF9F6] px-4 py-2.5 text-xs font-medium"
          >
            {shareStatus}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {levels.map((lvl) => {
            const done = lvl.progress?.completed;
            const unlocked = lvl.unlocked;
            const isSelected = lvl.level_id === activeLevel.level_id;
            const isShaking = shakingLevelId === lvl.level_id;
            const isNewlyUnlocked = newlyUnlockedId === lvl.level_id;
            const miniBoard = parseLayout(lvl.layout);

            return (
              <button
                key={lvl.level_id}
                type="button"
                onClick={() => handleStageCardClick(lvl)}
                aria-disabled={!unlocked}
                className={`text-left rounded-[34px] border p-5 transition-all duration-150 flex flex-col justify-between gap-4 relative cursor-pointer ${
                  isShaking ? 'animate-lock-shake' : ''
                } ${isNewlyUnlocked ? 'animate-unlock-pop' : ''} ${
                  !unlocked
                    ? 'bg-[#EAE9E3] border-[#D7D6CE] text-[#6E6E68]'
                    : isSelected
                    ? 'bg-[#FFFFFF] border-[#161615] shadow-[0_10px_24px_rgba(17,17,16,0.08)]'
                    : 'bg-[#FFFFFF] border-[#DFDED7] hover:bg-[#FAF9F6] hover:border-[#BDBCB4]'
                }`}
              >
                <div className="flex items-center justify-between gap-2 w-full">
                  <div>
                    <div className="text-[11px] font-medium text-[#64645F]">
                      Stage 0{lvl.level_id} · {lvl.difficulty} · {lvl.box_count}{' '}
                      {lvl.box_count === 1 ? 'Box' : 'Boxes'}
                    </div>
                    <h4 className="font-display text-base font-bold text-[#141413] mt-0.5">
                      {lvl.name}
                    </h4>
                  </div>

                  {!unlocked ? (
                    <div
                      className="w-8 h-8 rounded-full bg-[#181817] text-[#FAF9F6] flex items-center justify-center shrink-0"
                      aria-label="Locked"
                    >
                      <Lock className="w-3.5 h-3.5" />
                    </div>
                  ) : done ? (
                    <CheckCircle2
                      className="w-5 h-5 text-[#141413] shrink-0"
                      aria-label="Cleared"
                    />
                  ) : null}
                </div>

                {/* Mini-Board Preview with Game Padlock Overlay When Locked */}
                <div className="relative flex items-center justify-center py-1 w-full">
                  <div className={!unlocked ? 'opacity-35 grayscale' : ''}>
                    <SokobanBoardView
                      board={miniBoard}
                      player={miniBoard.initialPlayer}
                      boxes={miniBoard.initialBoxes}
                      compact
                    />
                  </div>
                  {!unlocked && (
                    <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                      <div className="w-12 h-12 rounded-full bg-[#161615] text-[#FAF9F6] flex items-center justify-center shadow-[0_8px_20px_rgba(17,17,16,0.22)]">
                        <Lock className="w-5 h-5" />
                      </div>
                    </div>
                  )}
                </div>

                <div className="pt-2.5 border-t border-[#E1E0D9] flex items-center justify-between gap-2 w-full text-[11px] font-mono-num">
                  {!unlocked ? (
                    <span className="text-[#64645F]">
                      Complete Stage 0{lvl.level_id - 1} to Unlock
                    </span>
                  ) : done && lvl.progress.best_moves != null ? (
                    <span className="text-[#5C5C57]">
                      Best {lvl.progress.best_moves}m ·{' '}
                      {lvl.progress.best_pushes}p ·{' '}
                      {formatDuration(lvl.progress.best_time_ms || 0)}
                    </span>
                  ) : (
                    <span className="text-[#141413] font-semibold">
                      {isSelected ? 'Currently Playing' : 'Unlocked · Click to Play'}
                    </span>
                  )}

                  <span className="text-[#64645F] shrink-0">
                    {lvl.hint_limit > 0
                      ? `${lvl.hint_limit} ${lvl.hint_limit === 1 ? 'Hint' : 'Hints'}`
                      : 'No Hint'}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Final Campaign Completion Modal (Stages 1-6 auto-advance directly) */}
      {won && !hasNextLevel && (
        <div
          className="fixed inset-0 z-50 bg-[#141413]/40 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="stage-victory-title"
        >
          <div className="w-full max-w-md rounded-[40px] bg-[#FFFFFF] border border-[#DFDED7] p-8 space-y-6 shadow-[0_24px_60px_rgba(17,17,16,0.20)]">
            <div className="space-y-2">
              <p className="text-xs font-medium text-[#64645F]">
                Stage 0{activeLevel.level_id} Cleared · {activeLevel.difficulty}
              </p>
              <h3
                id="stage-victory-title"
                className="font-display text-3xl font-bold text-[#141413]"
              >
                {activeLevel.name} Solved
              </h3>
              <p className="text-sm text-[#5C5C57]">
                {hasNextLevel
                  ? `Stage 0${activeLevel.level_id + 1} is now unlocked in Play Hub and Human vs AI.`
                  : 'All seven campaign warehouse stages have been cleared!'}
              </p>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="rounded-3xl bg-[#FAF9F6] border border-[#E5E4DE] p-4">
                <div className="text-xs text-[#64645F]">Moves</div>
                <div className="font-mono-num text-xl font-bold text-[#141413] mt-1">
                  {moves}
                </div>
              </div>
              <div className="rounded-3xl bg-[#FAF9F6] border border-[#E5E4DE] p-4">
                <div className="text-xs text-[#64645F]">Pushes</div>
                <div className="font-mono-num text-xl font-bold text-[#141413] mt-1">
                  {pushes}
                </div>
              </div>
              <div className="rounded-3xl bg-[#FAF9F6] border border-[#E5E4DE] p-4">
                <div className="text-xs text-[#64645F]">Time</div>
                <div className="font-mono-num text-lg font-bold text-[#141413] mt-1">
                  {formatDuration(elapsedMs)}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={resetStage}
                className="flex-1 min-h-12 px-5 py-3 rounded-[26px] bg-[#ECEBE5] text-[#181817] text-sm font-medium flex items-center justify-center gap-2 hover:bg-[#E0DFD8] cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Replay Stage</span>
              </button>
              {hasNextLevel && (
                <button
                  type="button"
                  onClick={() => onSelectLevel(activeLevel.level_id + 1)}
                  className="flex-1 min-h-12 px-5 py-3 rounded-[26px] bg-[#161615] text-[#FAF9F6] text-sm font-medium flex items-center justify-center gap-2 hover:bg-[#2C2C2A] cursor-pointer whitespace-nowrap"
                >
                  <span>Next Level</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
