import { Coord, Direction, ParsedBoard } from '../types/sokoban';

export function keyOf(r: number, c: number): string {
  return `${r},${c}`;
}

export function parseLayout(layout: string[]): ParsedBoard {
  const height = layout.length;
  const width = Math.max(...layout.map((r) => r.length), 0);
  const walls = new Set<string>();
  const targets = new Set<string>();
  const initialBoxes: Coord[] = [];
  let initialPlayer: Coord = [0, 0];

  for (let r = 0; r < height; r++) {
    const row = layout[r];
    for (let c = 0; c < width; c++) {
      const ch = c < row.length ? row[c] : ' ';
      if (ch === '#') {
        walls.add(keyOf(r, c));
      } else if (ch === '.') {
        targets.add(keyOf(r, c));
      } else if (ch === '$') {
        initialBoxes.push([r, c]);
      } else if (ch === '*') {
        initialBoxes.push([r, c]);
        targets.add(keyOf(r, c));
      } else if (ch === '@') {
        initialPlayer = [r, c];
      } else if (ch === '+') {
        initialPlayer = [r, c];
        targets.add(keyOf(r, c));
      }
    }
  }

  return {
    height,
    width,
    walls,
    targets,
    initialPlayer,
    initialBoxes,
  };
}

const DELTA: Record<Direction, Coord> = {
  U: [-1, 0],
  D: [1, 0],
  L: [0, -1],
  R: [0, 1],
};

export interface MoveOutcome {
  moved: boolean;
  pushed: boolean;
  pushedOntoTarget: boolean;
  player: Coord;
  boxes: Coord[];
}

export function tryMove(
  board: ParsedBoard,
  player: Coord,
  boxes: Coord[],
  direction: Direction
): MoveOutcome {
  const [dr, dc] = DELTA[direction];
  const nr = player[0] + dr;
  const nc = player[1] + dc;

  if (nr < 0 || nr >= board.height || nc < 0 || nc >= board.width) {
    return { moved: false, pushed: false, pushedOntoTarget: false, player, boxes };
  }
  const nextKey = keyOf(nr, nc);
  if (board.walls.has(nextKey)) {
    return { moved: false, pushed: false, pushedOntoTarget: false, player, boxes };
  }

  const boxIndex = boxes.findIndex(([br, bc]) => br === nr && bc === nc);
  if (boxIndex === -1) {
    return {
      moved: true,
      pushed: false,
      pushedOntoTarget: false,
      player: [nr, nc],
      boxes,
    };
  }

  // Attempting to push a box
  const br2 = nr + dr;
  const bc2 = nc + dc;
  if (br2 < 0 || br2 >= board.height || bc2 < 0 || bc2 >= board.width) {
    return { moved: false, pushed: false, pushedOntoTarget: false, player, boxes };
  }
  const behindKey = keyOf(br2, bc2);
  if (board.walls.has(behindKey)) {
    return { moved: false, pushed: false, pushedOntoTarget: false, player, boxes };
  }
  const hasBoxBehind = boxes.some(([br, bc]) => br === br2 && bc === bc2);
  if (hasBoxBehind) {
    return { moved: false, pushed: false, pushedOntoTarget: false, player, boxes };
  }

  const nextBoxes = boxes.map((b, i) => (i === boxIndex ? ([br2, bc2] as Coord) : b));
  return {
    moved: true,
    pushed: true,
    pushedOntoTarget: board.targets.has(behindKey),
    player: [nr, nc],
    boxes: nextBoxes,
  };
}

export function isSolved(board: ParsedBoard, boxes: Coord[]): boolean {
  if (boxes.length !== board.targets.size) return false;
  return boxes.every(([r, c]) => board.targets.has(keyOf(r, c)));
}

export function formatDuration(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)} ms`;
  const totalSec = Math.floor(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  if (mins === 0) return `${(ms / 1000).toFixed(1)} s`;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}
