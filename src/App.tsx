import React, { useCallback, useEffect, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import {
  BenchmarkReport,
  ChallengeLog,
  LevelInfo,
  ScreenId,
} from './types/sokoban';
import { soundEngine } from './utils/audio';
import { PlayHubScreen } from './components/PlayHubScreen';
import { AISolverScreen } from './components/AISolverScreen';
import { HumanVsAIScreen } from './components/HumanVsAIScreen';
import { EvaluationScreen } from './components/EvaluationScreen';

const NAV_ITEMS: { id: ScreenId; label: string }[] = [
  { id: 'playhub', label: 'Play Hub' },
  { id: 'solver', label: 'AI Solver' },
  { id: 'challenge', label: 'Human vs AI' },
  { id: 'evaluation', label: 'Evaluation' },
];

function getFrontierLevelId(levels: LevelInfo[]): number {
  const unlocked = levels.filter((l) => l.unlocked);
  if (unlocked.length === 0) return 1;
  // Prefer the first unlocked incomplete level, otherwise the highest unlocked
  const nextUnsolved = unlocked.find((l) => !l.progress?.completed);
  return nextUnsolved
    ? nextUnsolved.level_id
    : unlocked[unlocked.length - 1].level_id;
}

export default function App() {
  const [screen, setScreen] = useState<ScreenId>('playhub');
  const [campaignLevelId, setCampaignLevelId] = useState<number>(1);
  const [solverLevelId, setSolverLevelId] = useState<number>(1);
  const [levels, setLevels] = useState<LevelInfo[]>([]);
  const [challenges, setChallenges] = useState<ChallengeLog[]>([]);
  const [benchmarkReport, setBenchmarkReport] = useState<BenchmarkReport | null>(
    null
  );
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [muted, setMuted] = useState<boolean>(false);

  const fetchInitialData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    const url = new URL(window.location.href);
    const startingNewCampaign = url.searchParams.get('new') === '1';
    try {
      if (startingNewCampaign) {
        const resetRes = await fetch('/api/progress/reset', { method: 'POST' });
        if (!resetRes.ok) {
          throw new Error(`Failed to start a new campaign (${resetRes.status})`);
        }
      }

      const [levelsRes, benchRes] = await Promise.all([
        fetch('/api/levels'),
        fetch('/api/benchmarks'),
      ]);

      if (!levelsRes.ok) {
        throw new Error('Failed to load Sokoban levels from Python backend');
      }
      const levelsJson = await levelsRes.json();
      const fetchedLevels: LevelInfo[] = levelsJson.levels || [];
      setLevels(fetchedLevels);
      setChallenges(levelsJson.challenges || []);
      setCampaignLevelId(getFrontierLevelId(fetchedLevels));
      if (startingNewCampaign) {
        url.searchParams.delete('new');
        window.history.replaceState({}, '', url.pathname + url.search + url.hash);
      }

      if (benchRes.ok) {
        const benchJson = await benchRes.json();
        setBenchmarkReport(benchJson);
      }
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Unable to reach Python API'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchInitialData();
  }, [fetchInitialData]);

  const handleNavigate = useCallback((nextScreen: ScreenId) => {
    setScreen(nextScreen);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleProgressSaved = useCallback(
    async (levelId: number, moves: number, pushes: number, timeMs: number) => {
      const res = await fetch('/api/progress', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          level_id: levelId,
          moves,
          pushes,
          time_ms: Math.round(timeMs),
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.levels)) {
          setLevels(data.levels);
        }
      }
    },
    []
  );

  const handleResetCampaign = useCallback(async () => {
    const res = await fetch('/api/progress/reset', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    });
    if (res.ok) {
      const data = await res.json();
      setLevels(data.levels || []);
      setChallenges(data.challenges || []);
      setCampaignLevelId(1);
    }
  }, []);

  const handleChallengeRecorded = useCallback(
    async (entry: {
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
    }) => {
      const res = await fetch('/api/challenge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(entry),
      });
      if (res.ok) {
        const data = await res.json();
        setChallenges(data.challenges || []);
      }
    },
    []
  );

  const toggleMute = () => {
    const next = !muted;
    soundEngine.muted = next;
    setMuted(next);
  };

  return (
    <div className="min-h-screen bg-[#F5F4F0] text-[#141413]">
      {/* Streamlined 4-Screen One UI Navigation Shell */}
      <header className="sticky top-0 z-40 bg-[#F5F4F0]/90 backdrop-blur-md border-b border-[#E5E4DE]">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-16 sm:h-18 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-3 shrink-0">
            <svg
              viewBox="0 0 36 36"
              className="w-8 h-8 shrink-0"
              fill="none"
              aria-hidden="true"
            >
              <rect width="36" height="36" rx="11" fill="#181817" />
              <rect
                x="9"
                y="9"
                width="18"
                height="18"
                rx="4"
                stroke="#FAF9F6"
                strokeWidth="2"
              />
              <path
                d="M10.5 10.5L25.5 25.5M25.5 10.5L10.5 25.5"
                stroke="#FAF9F6"
                strokeWidth="1.6"
                strokeLinecap="round"
              />
            </svg>
            <span className="hidden md:inline font-display text-lg font-bold tracking-tight text-[#141413] whitespace-nowrap">
              Sokoban Human vs AI
            </span>
          </div>

          <nav
            aria-label="Primary sections"
            className="flex min-w-0 flex-1 items-center justify-center sm:justify-start gap-1 overflow-x-auto py-1"
          >
            {NAV_ITEMS.map((item) => {
              const active = screen === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavigate(item.id)}
                  className={`px-2 sm:px-4 py-2 rounded-full text-[11px] sm:text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#161615] text-[#FAF9F6]'
                      : 'text-[#5C5C57] hover:text-[#141413] hover:bg-[#ECEBE5]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={toggleMute}
            aria-label={muted ? 'Unmute game audio' : 'Mute game audio'}
            className="w-10 h-10 rounded-full bg-[#ECEBE5] text-[#181817] flex items-center justify-center hover:bg-[#E0DFD8] shrink-0 cursor-pointer transition-colors"
          >
            {muted ? (
              <VolumeX className="w-4 h-4" />
            ) : (
              <Volume2 className="w-4 h-4" />
            )}
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-7 lg:py-9">
        {loading ? (
          <div className="rounded-[38px] bg-[#FFFFFF] border border-[#DFDED7] p-12 text-center text-sm text-[#64645F]">
            Initializing Python Sokoban Engine...
          </div>
        ) : loadError ? (
          <div className="rounded-[38px] bg-[#FFFFFF] border border-[#DFDED7] p-10 text-center space-y-4">
            <p className="text-base font-medium text-[#141413]">{loadError}</p>
            <button
              type="button"
              onClick={fetchInitialData}
              className="px-6 py-2.5 rounded-3xl bg-[#161615] text-[#FAF9F6] text-sm font-medium cursor-pointer"
            >
              Retry Connection
            </button>
          </div>
        ) : (
          <>
            {screen === 'playhub' && (
              <PlayHubScreen
                levels={levels}
                selectedLevelId={campaignLevelId}
                onSelectLevel={setCampaignLevelId}
                onProgressSaved={handleProgressSaved}
                onResetCampaign={handleResetCampaign}
              />
            )}
            {screen === 'solver' && (
              <AISolverScreen
                levels={levels}
                selectedLevelId={solverLevelId}
                onSelectLevel={setSolverLevelId}
              />
            )}
            {screen === 'challenge' && (
              <HumanVsAIScreen
                levels={levels}
                selectedLevelId={campaignLevelId}
                onSelectLevel={setCampaignLevelId}
                challenges={challenges}
                onProgressSaved={handleProgressSaved}
                onChallengeRecorded={handleChallengeRecorded}
              />
            )}
            {screen === 'evaluation' && (
              <EvaluationScreen
                levels={levels}
                report={benchmarkReport}
                onReportUpdated={setBenchmarkReport}
              />
            )}
          </>
        )}
      </main>
    </div>
  );
}
