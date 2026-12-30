export type Direction = 'U' | 'D' | 'L' | 'R';

export type Coord = [number, number];

export type ScreenId = 'playhub' | 'solver' | 'challenge' | 'evaluation';

export type AlgorithmName = 'A*' | 'IDA*';

export interface LevelProgress {
  level_id: number;
  completed: boolean;
  best_moves: number | null;
  best_pushes: number | null;
  best_time_ms: number | null;
  updated_at?: string;
}

export interface LevelInfo {
  level_id: number;
  name: string;
  difficulty: string;
  description: string;
  hint_limit: number;
  unlocked: boolean;
  layout: string[];
  box_count: number;
  target_count: number;
  height: number;
  width: number;
  progress: LevelProgress;
}

export interface ParsedBoard {
  height: number;
  width: number;
  walls: Set<string>;
  targets: Set<string>;
  initialPlayer: Coord;
  initialBoxes: Coord[];
}

export interface HistoryFrame {
  player: Coord;
  boxes: Coord[];
  moves: number;
  pushes: number;
}

export interface SearchStep {
  direction: Direction;
  is_push: boolean;
  player_from: Coord;
  player_to: Coord;
  box_from: Coord | null;
  box_to: Coord | null;
}

export interface SearchResult {
  algorithm: string;
  solved: boolean;
  execution_time_ms: number;
  nodes_expanded: number;
  nodes_generated: number;
  deadlocks_detected: number;
  memory_peak_kb: number;
  memory_current_kb: number;
  solution_pushes: number;
  solution_length: number;
  steps: SearchStep[];
  timed_out: boolean;
  error: string | null;
}

export interface HintResult {
  solved: boolean;
  deadlocked: boolean;
  has_hint: boolean;
  next_step?: SearchStep;
  remaining_pushes?: number;
  remaining_moves?: number;
  explanation: string;
}

export interface BenchmarkRecord {
  level_id: number;
  level_name: string;
  difficulty: string;
  box_count: number;
  algorithm: string;
  solved: boolean;
  timed_out: boolean;
  execution_time_ms: number;
  nodes_expanded: number;
  nodes_generated: number;
  deadlocks_detected: number;
  memory_peak_kb: number;
  memory_current_kb: number;
  solution_pushes: number;
  solution_length: number;
  error: string | null;
}

export interface AlgorithmAggregate {
  levels_tested: number;
  levels_solved: number;
  avg_time_ms: number;
  total_expanded: number;
  total_generated: number;
  avg_peak_memory_kb: number;
  total_deadlocks: number;
}

export interface BenchmarkChart {
  title: string;
  y_label: string;
  svg: string;
  png_data_uri: string | null;
  labels: string[];
  astar: number[];
  ida_star: number[];
}

export interface BenchmarkReport {
  batch_id?: string;
  records: BenchmarkRecord[];
  summary: {
    astar: AlgorithmAggregate;
    ida_star: AlgorithmAggregate;
  };
  graphs: {
    renderer?: string;
    charts?: Record<string, BenchmarkChart>;
  };
}

export interface ChallengeLog {
  id: number;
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
  created_at: string;
}
