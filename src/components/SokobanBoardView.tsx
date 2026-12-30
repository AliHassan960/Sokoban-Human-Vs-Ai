import React from 'react';
import { Coord, Direction, ParsedBoard, SearchStep } from '../types/sokoban';
import { keyOf } from '../utils/sokobanEngine';

interface SokobanBoardViewProps {
  board: ParsedBoard;
  player: Coord;
  boxes: Coord[];
  facing?: Direction;
  hintStep?: SearchStep | null;
  compact?: boolean;
  onCellClick?: (r: number, c: number) => void;
  onSwipe?: (direction: Direction) => void;
}

export const SokobanBoardView: React.FC<SokobanBoardViewProps> = ({
  board,
  player,
  boxes,
  facing = 'D',
  hintStep = null,
  compact = false,
  onCellClick,
  onSwipe,
}) => {
  const touchStartRef = React.useRef<{ x: number; y: number } | null>(null);

  const cellSize = compact
    ? Math.max(13, Math.min(19, Math.floor(165 / Math.max(board.width, board.height))))
    : Math.max(20, Math.min(38, Math.floor(420 / Math.max(board.width, board.height))));

  const boxMap = new Map<string, number>();
  boxes.forEach(([r, c], idx) => boxMap.set(keyOf(r, c), idx));

  const playerKey = keyOf(player[0], player[1]);
  const hintFromKey = hintStep ? keyOf(hintStep.player_from[0], hintStep.player_from[1]) : null;
  const hintToKey = hintStep ? keyOf(hintStep.player_to[0], hintStep.player_to[1]) : null;
  const hintBoxToKey =
    hintStep && hintStep.box_to ? keyOf(hintStep.box_to[0], hintStep.box_to[1]) : null;

  // Compute exterior vs interior floor so outside void looks clean ivory
  const gridCells: React.ReactNode[] = [];

  for (let r = 0; r < board.height; r++) {
    for (let c = 0; c < board.width; c++) {
      const k = keyOf(r, c);
      const isWall = board.walls.has(k);
      const isTarget = board.targets.has(k);
      const hasBox = boxMap.has(k);
      const hasPlayer = playerKey === k;
      const isHintPlayerTarget = hintToKey === k;
      const isHintBoxTarget = hintBoxToKey === k;

      gridCells.push(
        <div
          key={k}
          onClick={onCellClick ? () => onCellClick(r, c) : undefined}
          style={{
            width: compact ? cellSize : '100%',
            height: compact ? cellSize : '100%',
          }}
          className={`relative flex items-center justify-center select-none ${
            onCellClick ? 'cursor-pointer' : ''
          }`}
        >
          {isWall ? (
            /* Matte Charcoal Architectural Wall Block */
            <div
              className="w-full h-full p-[1.5px]"
              role="img"
              aria-label="Wall"
            >
              <div
                className="w-full h-full bg-[#242422] border border-[#181816] flex items-center justify-center"
                style={{
                  borderRadius: compact ? 4 : 10,
                  boxShadow: 'inset 0 2px 0 rgba(255,255,255,0.08)',
                }}
              >
                {!compact && (
                  <div className="w-[46%] h-[46%] rounded-sm border border-[#383834]" />
                )}
              </div>
            </div>
          ) : (
            /* Warm Ivory Floor Tile */
            <div
              className="w-full h-full bg-[#F5F4EE] border-[0.5px] border-[#E7E6DF] flex items-center justify-center relative"
              style={{ borderRadius: compact ? 2 : 6 }}
            >
              {/* Target Marker */}
              {isTarget && (
                <div
                  className="absolute inset-0 flex items-center justify-center pointer-events-none"
                  role="img"
                  aria-label="Target location"
                >
                  <div
                    className="border-2 border-dashed border-[#6D6D67] flex items-center justify-center"
                    style={{
                      width: cellSize * 0.56,
                      height: cellSize * 0.56,
                      borderRadius: compact ? 4 : 9,
                    }}
                  >
                    <div
                      className="bg-[#5A5A55]"
                      style={{
                        width: Math.max(4, cellSize * 0.16),
                        height: Math.max(4, cellSize * 0.16),
                        borderRadius: '9999px',
                      }}
                    />
                  </div>
                </div>
              )}

              {/* Hint Overlay Ring */}
              {(isHintPlayerTarget || isHintBoxTarget) && !compact && (
                <div
                  className={`absolute inset-0.5 pointer-events-none border-2 ${
                    isHintBoxTarget
                      ? 'border-[#141413] bg-[#141413]/10'
                      : 'border-dashed border-[#141413] bg-[#141413]/5'
                  }`}
                  style={{ borderRadius: 8 }}
                />
              )}

              {/* Box Entity */}
              {hasBox && (
                <div
                  className={`relative z-10 flex items-center justify-center transition-transform duration-150 ${
                    isTarget
                      ? 'bg-[#181817] border-2 border-[#111110] text-[#FAF9F6]'
                      : 'bg-[#DFDDD5] border-2 border-[#9B9990] text-[#353532]'
                  }`}
                  style={{
                    width: cellSize * 0.8,
                    height: cellSize * 0.8,
                    borderRadius: compact ? 4 : 11,
                    boxShadow: isTarget
                      ? '0 4px 10px rgba(17,17,16,0.22)'
                      : '0 3px 6px rgba(17,17,16,0.10)',
                  }}
                  role="img"
                  aria-label={isTarget ? 'Crate on target' : 'Crate'}
                >
                  {!compact ? (
                    isTarget ? (
                      /* Locked checkmark badge */
                      <svg
                        viewBox="0 0 24 24"
                        className="w-[54%] h-[54%]"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth={2.5}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="M5 13l4 4L19 7" />
                      </svg>
                    ) : (
                      /* Crate cross brace */
                      <svg
                        viewBox="0 0 24 24"
                        className="w-[62%] h-[62%]"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth={1.75}
                        strokeLinecap="round"
                      >
                        <rect x="4" y="4" width="16" height="16" rx="3" />
                        <path d="M5 5l14 14M19 5L5 19" />
                      </svg>
                    )
                  ) : null}
                </div>
              )}

              {/* Worker (Player) Entity */}
              {hasPlayer && (
                <div
                  className="relative z-20 flex items-center justify-center bg-[#141413] text-[#FAF9F6] transition-transform duration-150"
                  style={{
                    width: cellSize * 0.72,
                    height: cellSize * 0.72,
                    borderRadius: '9999px',
                    boxShadow: '0 4px 12px rgba(17,17,16,0.25)',
                  }}
                  role="img"
                  aria-label="Player"
                >
                  {!compact ? (
                    <svg
                      viewBox="0 0 24 24"
                      className="w-[56%] h-[56%]"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={2.2}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      style={{
                        transform:
                          facing === 'U'
                            ? 'rotate(180deg)'
                            : facing === 'L'
                            ? 'rotate(90deg)'
                            : facing === 'R'
                            ? 'rotate(-90deg)'
                            : 'rotate(0deg)',
                        transition: 'transform 140ms cubic-bezier(0.16, 1, 0.3, 1)',
                      }}
                    >
                      <circle cx="12" cy="8.5" r="3" />
                      <path d="M6.5 18.5c1.3-2.8 3.4-4 5.5-4s4.2 1.2 5.5 4" />
                    </svg>
                  ) : (
                    <div className="w-[38%] h-[38%] rounded-full bg-[#FAF9F6]" />
                  )}
                </div>
              )}

              {/* Hint Arrow Marker on origin square */}
              {hintFromKey === k && hintStep && !compact && (
                <div className="absolute -bottom-0.5 right-0 z-30 w-4 h-4 rounded-full bg-[#141413] text-[#FAF9F6] flex items-center justify-center text-[9px] font-bold shadow">
                  {hintStep.direction === 'U'
                    ? '↑'
                    : hintStep.direction === 'D'
                    ? '↓'
                    : hintStep.direction === 'L'
                    ? '←'
                    : '→'}
                </div>
              )}
            </div>
          )}
        </div>
      );
    }
  }

  return (
    <div
      className={`inline-flex flex-col items-center justify-center bg-[#FFFFFF] border border-[#DFDED7] ${
        compact ? 'p-2 rounded-[18px]' : 'w-full max-w-114 p-2.5 sm:p-4 rounded-[22px] sm:rounded-[28px]'
      }`}
      style={{
        boxShadow: compact ? 'none' : '0 8px 24px rgba(17, 17, 16, 0.05)',
      }}
      onTouchStart={
        onSwipe
          ? (event) => {
              const touch = event.changedTouches[0];
              touchStartRef.current = { x: touch.clientX, y: touch.clientY };
            }
          : undefined
      }
      onTouchEnd={
        onSwipe
          ? (event) => {
              if (!touchStartRef.current) return;
              const touch = event.changedTouches[0];
              const dx = touch.clientX - touchStartRef.current.x;
              const dy = touch.clientY - touchStartRef.current.y;
              touchStartRef.current = null;
              if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
              if (Math.abs(dx) > Math.abs(dy)) {
                onSwipe(dx > 0 ? 'R' : 'L');
              } else {
                onSwipe(dy > 0 ? 'D' : 'U');
              }
            }
          : undefined
      }
    >
      <div
        className={`grid overflow-hidden ${
          onSwipe ? 'touch-none select-none' : ''
        }`}
        style={{
          width: compact
            ? `${board.width * cellSize}px`
            : `min(100%, ${board.width * cellSize}px)`,
          aspectRatio: `${board.width} / ${board.height}`,
          gridTemplateColumns: `repeat(${board.width}, minmax(0, 1fr))`,
          gridTemplateRows: `repeat(${board.height}, minmax(0, 1fr))`,
          borderRadius: compact ? 6 : 12,
        }}
      >
        {gridCells}
      </div>
    </div>
  );
};
