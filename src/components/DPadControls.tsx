import React from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, RotateCcw, Undo2 } from 'lucide-react';
import { Direction } from '../types/sokoban';

interface DPadControlsProps {
  onMove: (dir: Direction) => void;
  onUndo: () => void;
  onRestart: () => void;
  canUndo: boolean;
  disabled?: boolean;
}

export const DPadControls: React.FC<DPadControlsProps> = ({
  onMove,
  onUndo,
  onRestart,
  canUndo,
  disabled = false,
}) => {
  const btnBase =
    'w-12 h-12 sm:w-14 sm:h-14 rounded-[20px] sm:rounded-[24px] flex items-center justify-center bg-[#FFFFFF] border border-[#DFDED7] text-[#141413] hover:bg-[#ECEBE5] active:scale-95 transition-all duration-150 disabled:opacity-40 disabled:pointer-events-none cursor-pointer select-none touch-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#141413]';

  return (
    <div className="flex flex-col items-center gap-3 sm:gap-4 touch-manipulation">
      <div className="grid grid-cols-3 gap-2 sm:gap-2.5 items-center justify-items-center">
        <div />
        <button
          type="button"
          onClick={() => onMove('U')}
          disabled={disabled}
          aria-label="Move Up"
          className={btnBase}
        >
          <ArrowUp className="w-5 h-5" />
        </button>
        <div />
        <button
          type="button"
          onClick={() => onMove('L')}
          disabled={disabled}
          aria-label="Move Left"
          className={btnBase}
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div />
        <button
          type="button"
          onClick={() => onMove('R')}
          disabled={disabled}
          aria-label="Move Right"
          className={btnBase}
        >
          <ArrowRight className="w-5 h-5" />
        </button>
        <div />
        <button
          type="button"
          onClick={() => onMove('D')}
          disabled={disabled}
          aria-label="Move Down"
          className={btnBase}
        >
          <ArrowDown className="w-5 h-5" />
        </button>
        <div />
      </div>

      <div className="flex items-center gap-2.5 w-full">
        <button
          type="button"
          onClick={onUndo}
          disabled={disabled || !canUndo}
          className="flex-1 min-h-11.5 px-5 py-2.5 rounded-[26px] bg-[#ECEBE5] text-[#181817] text-sm font-medium flex items-center justify-center gap-2 hover:bg-[#E0DFD8] active:scale-[0.98] transition-all duration-150 disabled:opacity-40 disabled:pointer-events-none cursor-pointer whitespace-nowrap"
        >
          <Undo2 className="w-4 h-4" />
          <span>Undo</span>
        </button>
        <button
          type="button"
          onClick={onRestart}
          disabled={disabled}
          className="flex-1 min-h-11.5 px-5 py-2.5 rounded-[26px] bg-[#ECEBE5] text-[#181817] text-sm font-medium flex items-center justify-center gap-2 hover:bg-[#E0DFD8] active:scale-[0.98] transition-all duration-150 disabled:opacity-40 disabled:pointer-events-none cursor-pointer whitespace-nowrap"
        >
          <RotateCcw className="w-4 h-4" />
          <span>Restart</span>
        </button>
      </div>
    </div>
  );
};
