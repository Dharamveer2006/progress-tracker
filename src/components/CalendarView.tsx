import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Plus,
} from 'lucide-react';
import type { CategoryTag, CompletionMap, Task } from '../types';
import {
  formatDisplayDate,
  formatLocalDateKey,
  getMondayOfWeek,
  parseLocalDateKey,
  shiftDateKey,
} from '../lib/date';
import {
  formatFrequencyLabel,
  getDayCompletionSummary,
  isTaskScheduledOnDate,
} from '../lib/streaks';
import { CategoryBadge } from './CategoryBadge';

const WEEKDAY_HEADERS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const WEEKDAY_HEADERS_MINI = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

const LEVEL_BAR_COLORS: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: 'bg-[#1B222C]',
  1: 'bg-[#0E4429]',
  2: 'bg-[#006D32]',
  3: 'bg-[#26A641]',
  4: 'bg-[#39D353]',
};

function getCellLevel(completed: number, total: number): 0 | 1 | 2 | 3 | 4 {
  if (total === 0 || completed <= 0) return 0;
  const ratio = completed / total;
  if (ratio >= 0.76) return 4;
  if (ratio >= 0.51) return 3;
  if (ratio >= 0.26) return 2;
  return 1;
}

interface CalendarViewProps {
  tasks: Task[];
  categories: CategoryTag[];
  completions: CompletionMap;
  selectedDate: string;
  todayKey: string;
  onSelectDate: (dateKey: string) => void;
  onToggleCompletion: (dateKey: string, taskId: string) => void;
  onOpenInToday: (dateKey: string) => void;
  onAddTaskForDate?: (dateKey: string) => void;
}

export function CalendarView({
  tasks,
  categories,
  completions,
  selectedDate,
  todayKey,
  onSelectDate,
  onToggleCompletion,
  onOpenInToday,
  onAddTaskForDate,
}: CalendarViewProps) {
  const initialDate = parseLocalDateKey(selectedDate);
  const [viewYear, setViewYear] = useState(initialDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(initialDate.getMonth());
  const [dayScope, setDayScope] = useState<'scheduled' | 'all'>('scheduled');

  const todayObj = parseLocalDateKey(todayKey);
  const isCurrentMonth =
    viewYear === todayObj.getFullYear() && viewMonth === todayObj.getMonth();

  const monthHeading = useMemo(() => {
    const dt = new Date(viewYear, viewMonth, 1);
    return dt.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  }, [viewYear, viewMonth]);

  const handleShiftMonth = (delta: number) => {
    const dt = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(dt.getFullYear());
    setViewMonth(dt.getMonth());
  };

  const handleJumpToday = () => {
    setViewYear(todayObj.getFullYear());
    setViewMonth(todayObj.getMonth());
    onSelectDate(todayKey);
  };

  const { cells, monthSummary } = useMemo(() => {
    const firstOfMonth = new Date(viewYear, viewMonth, 1);
    const lastOfMonth = new Date(viewYear, viewMonth + 1, 0);
    const firstKey = formatLocalDateKey(firstOfMonth);
    const lastKey = formatLocalDateKey(lastOfMonth);

    const gridStart = getMondayOfWeek(firstKey);
    const gridEndMonday = getMondayOfWeek(lastKey);
    const gridEnd = shiftDateKey(gridEndMonday, 6);

    const list: {
      dateKey: string;
      dayNum: number;
      inMonth: boolean;
      isFuture: boolean;
      isToday: boolean;
      completed: number;
      total: number;
      isPerfect: boolean;
      level: 0 | 1 | 2 | 3 | 4;
    }[] = [];

    let totalCompleted = 0;
    let totalScheduled = 0;
    let perfectDays = 0;

    let cursor = gridStart;
    while (cursor <= gridEnd) {
      const dt = parseLocalDateKey(cursor);
      const inMonth = dt.getMonth() === viewMonth && dt.getFullYear() === viewYear;
      const isFuture = cursor > todayKey;
      const summary = isFuture
        ? { completed: 0, total: 0, isPerfect: false }
        : getDayCompletionSummary(tasks, completions, cursor);

      if (inMonth && !isFuture) {
        totalCompleted += summary.completed;
        totalScheduled += summary.total;
        if (summary.isPerfect) perfectDays += 1;
      }

      list.push({
        dateKey: cursor,
        dayNum: dt.getDate(),
        inMonth,
        isFuture,
        isToday: cursor === todayKey,
        completed: summary.completed,
        total: summary.total,
        isPerfect: summary.isPerfect,
        level: isFuture ? 0 : getCellLevel(summary.completed, summary.total),
      });
      cursor = shiftDateKey(cursor, 1);
    }

    return {
      cells: list,
      monthSummary: {
        totalCompleted,
        totalScheduled,
        perfectDays,
        rate: totalScheduled > 0 ? Math.round((totalCompleted / totalScheduled) * 100) : 0,
      },
    };
  }, [viewYear, viewMonth, tasks, completions, todayKey]);

  const selectedIsFuture = selectedDate > todayKey;
  const selectedDaySummary = useMemo(
    () => getDayCompletionSummary(tasks, completions, selectedDate),
    [tasks, completions, selectedDate],
  );
  const selectedPct =
    selectedDaySummary.total > 0
      ? Math.round((selectedDaySummary.completed / selectedDaySummary.total) * 100)
      : 0;

  const dayTasks = useMemo(() => {
    const sorted = [...tasks].sort((a, b) => a.sortOrder - b.sortOrder);
    const dayMap = completions[selectedDate] || {};

    return sorted.filter((task) => {
      if (task.archived) {
        return Boolean(dayMap[task.id]);
      }
      if (dayScope === 'all') return true;
      return isTaskScheduledOnDate(task, selectedDate) || Boolean(dayMap[task.id]);
    });
  }, [tasks, completions, selectedDate, dayScope]);

  return (
    <div className="space-y-6">
      <section className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="inline-flex items-center rounded-lg border border-[#262D38] bg-[#13181F] overflow-hidden shrink-0">
            <button
              type="button"
              onClick={() => handleShiftMonth(-1)}
              aria-label="Previous month"
              className="p-2.5 sm:p-2 text-[#8B949E] hover:text-[#E6EDF3] hover:bg-[#1A212B] transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => handleShiftMonth(1)}
              aria-label="Next month"
              className="p-2.5 sm:p-2 text-[#8B949E] hover:text-[#E6EDF3] hover:bg-[#1A212B] border-l border-[#262D38] transition-colors cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <h1 className="font-display text-xl sm:text-2xl font-semibold tracking-tight text-[#E6EDF3]">
            {monthHeading}
          </h1>

          {(!isCurrentMonth || selectedDate !== todayKey) && (
            <button
              type="button"
              onClick={handleJumpToday}
              className="px-3 py-1.5 rounded-lg border border-[#262D38] bg-[#13181F] hover:bg-[#1A212B] text-xs font-medium text-[#10B981] whitespace-nowrap transition-colors cursor-pointer"
            >
              Today
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-mono tabular-nums text-[#8B949E]">
          <span className="text-[#E6EDF3]">
            {monthSummary.totalCompleted}/{monthSummary.totalScheduled} tasks
          </span>
          <span aria-hidden="true" className="text-[#484F58]">·</span>
          <span>{monthSummary.rate}% rate</span>
          <span aria-hidden="true" className="text-[#484F58]">·</span>
          <span className={monthSummary.perfectDays > 0 ? 'text-[#39D353]' : 'text-[#8B949E]'}>
            {monthSummary.perfectDays} perfect
          </span>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-8 bg-[#13181F] border border-[#262D38] rounded-xl overflow-hidden">
          <div className="grid grid-cols-7 border-b border-[#262D38] text-[11px] font-mono text-[#6E7681]">
            {WEEKDAY_HEADERS.map((label, idx) => (
              <div key={label} className="py-2.5 text-center">
                <span className="hidden sm:inline">{label}</span>
                <span className="sm:hidden">{WEEKDAY_HEADERS_MINI[idx]}</span>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-px bg-[#262D38]">
            {cells.map((cell) => {
              const isSelected = cell.dateKey === selectedDate;
              return (
                <button
                  key={cell.dateKey}
                  type="button"
                  onClick={() => onSelectDate(cell.dateKey)}
                  aria-label={`${cell.dateKey}: ${cell.completed} of ${cell.total} completed`}
                  aria-pressed={isSelected}
                  className={`relative min-h-[48px] sm:min-h-[76px] lg:min-h-[88px] p-1 sm:p-2.5 flex flex-col justify-between text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#10B981] ${
                    isSelected
                      ? 'bg-[#1A212B] ring-1 ring-inset ring-[#10B981]'
                      : cell.inMonth
                        ? 'bg-[#13181F] hover:bg-[#1A212B]/70'
                        : 'bg-[#0E1217] hover:bg-[#13181F]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 w-full">
                    <span
                      className={`font-mono tabular-nums text-xs leading-none ${
                        cell.isToday
                          ? 'text-[#052E16] bg-[#10B981] font-semibold px-1.5 py-0.5 rounded'
                          : cell.inMonth
                            ? cell.isFuture
                              ? 'text-[#6E7681]'
                              : 'text-[#E6EDF3]'
                            : 'text-[#484F58]'
                      }`}
                    >
                      {cell.dayNum}
                    </span>

                    {cell.isPerfect && cell.inMonth && !cell.isFuture && (
                      <Check
                        className="w-3 h-3 text-[#39D353] shrink-0 hidden sm:block"
                        aria-hidden="true"
                      />
                    )}
                  </div>

                  {!cell.isFuture && cell.total > 0 ? (
                    <div className="space-y-1 w-full mt-2">
                      <span className="hidden sm:block font-mono tabular-nums text-[11px] text-[#8B949E]">
                        {cell.completed}/{cell.total}
                      </span>
                      <div className="h-1.5 w-full rounded-full bg-[#1B222C] overflow-hidden">
                        <div
                          className={`h-full rounded-full ${LEVEL_BAR_COLORS[cell.level]}`}
                          style={{
                            width: `${Math.round((cell.completed / cell.total) * 100)}%`,
                          }}
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="h-1.5 w-full" aria-hidden="true" />
                  )}
                </button>
              );
            })}
          </div>
        </section>

        <aside className="lg:col-span-4 bg-[#13181F] border border-[#262D38] rounded-xl overflow-hidden flex flex-col">
          <div className="px-4 sm:px-5 py-4 border-b border-[#262D38] space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h2 className="font-display text-base font-semibold text-[#E6EDF3] truncate">
                  {formatDisplayDate(selectedDate, todayKey)}
                </h2>
                <p className="font-mono tabular-nums text-xs text-[#6E7681]">
                  {selectedIsFuture ? (
                    'Upcoming day'
                  ) : (
                    <span
                      className={
                        selectedDaySummary.isPerfect && selectedDaySummary.total > 0
                          ? 'text-[#39D353]'
                          : 'text-[#8B949E]'
                      }
                    >
                      {selectedDaySummary.completed}/{selectedDaySummary.total} done ({selectedPct}%)
                    </span>
                  )}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {onAddTaskForDate && (
                  <button
                    type="button"
                    onClick={() => onAddTaskForDate(selectedDate)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#10B981] hover:bg-[#059669] text-[#052E16] text-[11px] font-semibold whitespace-nowrap transition-colors cursor-pointer"
                  >
                    <Plus className="w-3 h-3 stroke-[2.5]" />
                    <span>Add</span>
                  </button>
                )}
                {!selectedIsFuture && (
                  <button
                    type="button"
                    onClick={() => onOpenInToday(selectedDate)}
                    title="Open in Today view"
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#10B981] hover:text-[#39D353] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <span>Full view</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {!selectedIsFuture && (
              <>
                <div className="h-1.5 w-full rounded-full bg-[#1A212B] overflow-hidden">
                  <div
                    className="h-full rounded-full transition-transform duration-200 origin-left"
                    style={{
                      transform: `scaleX(${selectedPct / 100})`,
                      backgroundColor: selectedDaySummary.isPerfect ? '#39D353' : '#10B981',
                    }}
                  />
                </div>

                <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#0B0E11] border border-[#262D38]">
                  <button
                    type="button"
                    onClick={() => setDayScope('scheduled')}
                    className={`py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                      dayScope === 'scheduled'
                        ? 'bg-[#1A212B] text-[#E6EDF3]'
                        : 'text-[#8B949E] hover:text-[#E6EDF3]'
                    }`}
                  >
                    Scheduled
                  </button>
                  <button
                    type="button"
                    onClick={() => setDayScope('all')}
                    className={`py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                      dayScope === 'all'
                        ? 'bg-[#1A212B] text-[#E6EDF3]'
                        : 'text-[#8B949E] hover:text-[#E6EDF3]'
                    }`}
                  >
                    All active
                  </button>
                </div>
              </>
            )}
          </div>

          <div className="divide-y divide-[#262D38] max-h-[460px] overflow-y-auto scrollbar-thin">
            {dayTasks.length === 0 ? (
              <div className="px-5 py-10 text-center space-y-1.5">
                <p className="text-sm font-medium text-[#E6EDF3]">
                  {selectedIsFuture ? 'Upcoming day' : 'No tasks scheduled'}
                </p>
                <p className="text-xs text-[#8B949E]">
                  {selectedIsFuture
                    ? 'Preview of planned habits. You can log them once the day arrives.'
                    : 'Switch to All active above to check off any task.'}
                </p>
              </div>
            ) : (
              dayTasks.map((task) => {
                const isDone = Boolean(completions[selectedDate]?.[task.id]);
                const scheduled = isTaskScheduledOnDate(task, selectedDate);

                return (
                  <button
                    key={task.id}
                    type="button"
                    disabled={selectedIsFuture}
                    onClick={() => onToggleCompletion(selectedDate, task.id)}
                    aria-pressed={isDone}
                    className={`w-full flex items-start gap-3 px-4 sm:px-5 py-3 text-left transition-colors ${
                      selectedIsFuture
                        ? 'opacity-65 cursor-default'
                        : 'hover:bg-[#1A212B]/60 cursor-pointer'
                    }`}
                  >
                    <span
                      className={`mt-0.5 w-5 h-5 rounded-[5px] border flex items-center justify-center shrink-0 transition-colors ${
                        isDone
                          ? 'bg-[#10B981] border-[#10B981] text-[#052E16]'
                          : 'bg-transparent border-[#343D4B]'
                      }`}
                    >
                      {isDone && <Check className="w-3.5 h-3.5 stroke-[2.75]" />}
                    </span>

                    <span className="flex-1 min-w-0 space-y-1">
                      <span
                        className={`block text-sm font-medium leading-snug ${
                          isDone ? 'text-[#8B949E] line-through decoration-[#6E7681]' : 'text-[#E6EDF3]'
                        }`}
                      >
                        {task.title}
                      </span>
                      <span className="flex flex-wrap items-center gap-1.5 text-xs text-[#6E7681]">
                        <CategoryBadge
                          name={task.category}
                          categories={categories}
                          colorHint={task.categoryColor}
                        />
                        <span>
                          {task.archived
                            ? 'Paused'
                            : scheduled
                              ? formatFrequencyLabel(task)
                              : 'Rest day'}
                          {task.target ? ` · ${task.target}` : ''}
                        </span>
                      </span>
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
