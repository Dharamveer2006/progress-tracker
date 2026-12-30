import type React from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { CompletionMap, Task } from '../types';
import {
  formatLocalDateKey,
  getMondayOfWeek,
  parseLocalDateKey,
  shiftDateKey,
} from '../lib/date';
import { getDayCompletionSummary } from '../lib/streaks';

const WEEKDAY_MINI = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

interface DatePickerPopoverProps {
  open: boolean;
  selectedDate: string;
  todayKey: string;
  tasks: Task[];
  completions: CompletionMap;
  containerRef?: React.RefObject<HTMLElement | null>;
  onSelectDate: (dateKey: string) => void;
  onClose: () => void;
}

export function DatePickerPopover({
  open,
  selectedDate,
  todayKey,
  tasks,
  completions,
  containerRef,
  onSelectDate,
  onClose,
}: DatePickerPopoverProps) {
  const initialDate = parseLocalDateKey(selectedDate);
  const [viewYear, setViewYear] = useState(initialDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(initialDate.getMonth());
  const popoverRef = useRef<HTMLDivElement>(null);

  // Sync displayed month whenever the popover opens
  useEffect(() => {
    if (!open) return;
    const dt = parseLocalDateKey(selectedDate);
    setViewYear(dt.getFullYear());
    setViewMonth(dt.getMonth());
  }, [open, selectedDate]);

  // Close on Escape or outside click
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (popoverRef.current?.contains(target)) return;
      if (containerRef?.current?.contains(target)) return;
      onClose();
    };
    window.addEventListener('keydown', onKey);
    const id = window.setTimeout(() => {
      window.addEventListener('mousedown', onPointerDown);
    }, 0);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.clearTimeout(id);
      window.removeEventListener('mousedown', onPointerDown);
    };
  }, [open, containerRef, onClose]);

  const monthHeading = useMemo(
    () =>
      new Date(viewYear, viewMonth, 1).toLocaleDateString(undefined, {
        month: 'long',
        year: 'numeric',
      }),
    [viewYear, viewMonth],
  );

  const cells = useMemo(() => {
    const firstKey = formatLocalDateKey(new Date(viewYear, viewMonth, 1));
    const lastKey = formatLocalDateKey(new Date(viewYear, viewMonth + 1, 0));
    const gridStart = getMondayOfWeek(firstKey);
    const gridEnd = shiftDateKey(getMondayOfWeek(lastKey), 6);

    const list: {
      dateKey: string;
      dayNum: number;
      inMonth: boolean;
      isFuture: boolean;
      isToday: boolean;
      completed: number;
      total: number;
      isPerfect: boolean;
    }[] = [];

    let cursor = gridStart;
    while (cursor <= gridEnd) {
      const dt = parseLocalDateKey(cursor);
      const inMonth = dt.getMonth() === viewMonth && dt.getFullYear() === viewYear;
      const isFuture = cursor > todayKey;
      const summary = isFuture
        ? { completed: 0, total: 0, isPerfect: false }
        : getDayCompletionSummary(tasks, completions, cursor);

      list.push({
        dateKey: cursor,
        dayNum: dt.getDate(),
        inMonth,
        isFuture,
        isToday: cursor === todayKey,
        completed: summary.completed,
        total: summary.total,
        isPerfect: summary.isPerfect,
      });
      cursor = shiftDateKey(cursor, 1);
    }
    return list;
  }, [viewYear, viewMonth, tasks, completions, todayKey]);

  const todayObj = parseLocalDateKey(todayKey);
  const canGoNextMonth =
    viewYear < todayObj.getFullYear() ||
    (viewYear === todayObj.getFullYear() && viewMonth < todayObj.getMonth());

  if (!open) return null;

  return (
    <div
      ref={popoverRef}
      role="dialog"
      aria-label="Pick a date"
      className="fixed left-4 right-4 sm:absolute sm:left-0 sm:right-auto top-auto mt-2 z-40 sm:w-[290px] max-w-[calc(100vw-2rem)] bg-[#13181F] border border-[#343D4B] rounded-xl shadow-2xl p-3.5 space-y-3"
    >
      {/* Month navigation */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => {
            const dt = new Date(viewYear, viewMonth - 1, 1);
            setViewYear(dt.getFullYear());
            setViewMonth(dt.getMonth());
          }}
          aria-label="Previous month"
          className="p-1.5 rounded-lg text-[#8B949E] hover:text-[#E6EDF3] hover:bg-[#1A212B] transition-colors cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <span className="font-display text-sm font-semibold text-[#E6EDF3]">
          {monthHeading}
        </span>
        <button
          type="button"
          disabled={!canGoNextMonth}
          onClick={() => {
            const dt = new Date(viewYear, viewMonth + 1, 1);
            setViewYear(dt.getFullYear());
            setViewMonth(dt.getMonth());
          }}
          aria-label="Next month"
          className="p-1.5 rounded-lg text-[#8B949E] hover:text-[#E6EDF3] hover:bg-[#1A212B] transition-colors disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      {/* Weekday headers */}
      <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-mono text-[#6E7681]">
        {WEEKDAY_MINI.map((label, idx) => (
          <div key={idx} className="py-1">
            {label}
          </div>
        ))}
      </div>

      {/* Day cells */}
      <div className="grid grid-cols-7 gap-1">
        {cells.map((cell) => {
          const isSelected = cell.dateKey === selectedDate;
          const hasPartial = !cell.isFuture && cell.completed > 0 && !cell.isPerfect;
          return (
            <button
              key={cell.dateKey}
              type="button"
              disabled={cell.isFuture}
              onClick={() => {
                onSelectDate(cell.dateKey);
                onClose();
              }}
              aria-label={`${cell.dateKey}${cell.isFuture ? ' (upcoming)' : `: ${cell.completed}/${cell.total} done`}`}
              aria-pressed={isSelected}
              className={`relative h-9 rounded-lg flex flex-col items-center justify-center font-mono tabular-nums text-xs transition-colors ${
                cell.isFuture
                  ? 'text-[#343D4B] cursor-not-allowed'
                  : isSelected
                    ? 'bg-[#10B981] text-[#052E16] font-semibold cursor-pointer'
                    : cell.isToday
                      ? 'bg-[#1A212B] text-[#39D353] ring-1 ring-[#10B981]/70 font-semibold cursor-pointer hover:bg-[#262D38]'
                      : cell.inMonth
                        ? 'text-[#E6EDF3] hover:bg-[#1A212B] cursor-pointer'
                        : 'text-[#6E7681] hover:bg-[#1A212B] cursor-pointer'
              }`}
            >
              <span>{cell.dayNum}</span>
              {!cell.isFuture && !isSelected && (cell.isPerfect || hasPartial) && (
                <span
                  aria-hidden="true"
                  className={`w-1 h-1 rounded-full mt-0.5 ${
                    cell.isPerfect ? 'bg-[#39D353]' : 'bg-[#006D32]'
                  }`}
                />
              )}
            </button>
          );
        })}
      </div>

      {/* Footer quick jump */}
      <div className="pt-2 border-t border-[#262D38] flex items-center justify-between text-[11px]">
        <div className="flex items-center gap-2 text-[#6E7681]">
          <span className="inline-flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-[#39D353]" aria-hidden="true" />
            Perfect
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-[#006D32]" aria-hidden="true" />
            Partial
          </span>
        </div>
        <button
          type="button"
          onClick={() => {
            onSelectDate(todayKey);
            onClose();
          }}
          className="font-medium text-[#10B981] hover:text-[#39D353] cursor-pointer"
        >
          Jump to Today
        </button>
      </div>
    </div>
  );
}
