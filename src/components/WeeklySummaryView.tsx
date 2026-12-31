import { useMemo, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Flame,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import type { CategoryTag, CompletionMap, OverallAnalytics, Task } from '../types';
import { resolveCategoryColor } from '../lib/categories';
import { computeWeeklySummary } from '../lib/weeklySummary';
import { CategoryBadge } from './CategoryBadge';

interface WeeklySummaryViewProps {
  tasks: Task[];
  categories: CategoryTag[];
  completions: CompletionMap;
  analytics: OverallAnalytics;
  todayKey: string;
  onJumpToDate: (dateKey: string) => void;
  onToggleCompletion?: (dateKey: string, taskId: string) => void;
}

export function WeeklySummaryView({
  tasks,
  categories,
  completions,
  analytics,
  todayKey,
  onJumpToDate,
  onToggleCompletion,
}: WeeklySummaryViewProps) {
  const [weekOffset, setWeekOffset] = useState(0);

  const summary = useMemo(
    () => computeWeeklySummary(tasks, completions, analytics, todayKey, weekOffset),
    [tasks, completions, analytics, todayKey, weekOffset],
  );

  const ratePct = Math.round(summary.completionRate * 100);
  const delta = summary.rateDeltaPct;

  return (
    <div className="space-y-6">
      {/* Week Switcher */}
      <section className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="inline-flex items-center rounded-lg border border-[#262D38] bg-[#13181F] overflow-hidden shrink-0">
            <button
              type="button"
              onClick={() => setWeekOffset((prev) => prev - 1)}
              aria-label="Previous week"
              className="p-2 text-[#8B949E] hover:text-[#E6EDF3] hover:bg-[#1A212B] transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={summary.isCurrentWeek}
              onClick={() => setWeekOffset((prev) => Math.min(0, prev + 1))}
              aria-label="Next week"
              className="p-2 text-[#8B949E] hover:text-[#E6EDF3] hover:bg-[#1A212B] border-l border-[#262D38] transition-colors disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="min-w-0">
            <h2 className="font-display text-lg sm:text-xl font-semibold tracking-tight text-[#E6EDF3] truncate">
              {summary.isCurrentWeek ? 'This week' : summary.rangeLabel}
            </h2>
            {summary.isCurrentWeek && (
              <p className="text-xs font-mono tabular-nums text-[#6E7681]">
                {summary.rangeLabel}
              </p>
            )}
          </div>
        </div>

        {!summary.isCurrentWeek && (
          <button
            type="button"
            onClick={() => setWeekOffset(0)}
            className="px-3 py-1.5 rounded-lg border border-[#262D38] bg-[#13181F] hover:bg-[#1A212B] text-xs font-medium text-[#10B981] transition-colors cursor-pointer"
          >
            Jump to this week
          </button>
        )}
      </section>

      {/* 4 At-a-Glance Metric Cards */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-[#13181F] border border-[#262D38] rounded-xl p-4 space-y-1">
          <p className="text-[11px] uppercase tracking-wider text-[#6E7681] font-medium">
            Completion rate
          </p>
          <p className="font-mono tabular-nums text-2xl sm:text-3xl font-semibold text-[#E6EDF3]">
            {ratePct}%
          </p>
          <p className="text-[11px] font-mono tabular-nums flex items-center gap-1 min-h-[1rem]">
            {delta === null ? (
              <span className="text-[#6E7681]">No prior data</span>
            ) : delta > 0 ? (
              <>
                <TrendingUp className="w-3.5 h-3.5 text-[#39D353] shrink-0" />
                <span className="text-[#39D353]">+{delta}% vs last wk</span>
              </>
            ) : delta < 0 ? (
              <>
                <TrendingDown className="w-3.5 h-3.5 text-[#F59E0B] shrink-0" />
                <span className="text-[#F59E0B]">{delta}% vs last wk</span>
              </>
            ) : (
              <span className="text-[#8B949E]">Same as last wk</span>
            )}
          </p>
        </div>

        <div className="bg-[#13181F] border border-[#262D38] rounded-xl p-4 space-y-1">
          <p className="text-[11px] uppercase tracking-wider text-[#6E7681] font-medium">
            Tasks done
          </p>
          <p className="font-mono tabular-nums text-2xl sm:text-3xl font-semibold text-[#E6EDF3]">
            {summary.completedTotal}
            <span className="text-base font-normal text-[#6E7681]">
              /{summary.scheduledTotal}
            </span>
          </p>
          <p className="text-[11px] font-mono tabular-nums text-[#8B949E]">
            {summary.activeDaysCount} active {summary.activeDaysCount === 1 ? 'day' : 'days'}
          </p>
        </div>

        <div className="bg-[#13181F] border border-[#262D38] rounded-xl p-4 space-y-1">
          <p className="text-[11px] uppercase tracking-wider text-[#6E7681] font-medium">
            Perfect days
          </p>
          <p className="font-mono tabular-nums text-2xl sm:text-3xl font-semibold text-[#39D353]">
            {summary.perfectDaysCount}
            <span className="text-base font-normal text-[#6E7681]">/7</span>
          </p>
          <p className="text-[11px] font-mono tabular-nums text-[#8B949E]">
            Streak: {analytics.perfectDayStreak}d
          </p>
        </div>

        <div className="bg-[#13181F] border border-[#262D38] rounded-xl p-4 space-y-1">
          <p className="text-[11px] uppercase tracking-wider text-[#6E7681] font-medium">
            Strongest day
          </p>
          <p className="font-display text-xl sm:text-2xl font-semibold text-[#E6EDF3] truncate leading-tight pt-0.5">
            {summary.bestDay
              ? `${summary.bestDay.dayShort} · ${Math.round(summary.bestDay.ratio * 100)}%`
              : '—'}
          </p>
          <p className="text-[11px] font-mono tabular-nums text-[#8B949E] truncate">
            {summary.weakestDay
              ? `Low: ${summary.weakestDay.dayShort} ${Math.round(summary.weakestDay.ratio * 100)}%`
              : summary.bestDay
                ? `${summary.bestDay.completed}/${summary.bestDay.total} done`
                : 'No scheduled tasks'}
          </p>
        </div>
      </section>

      {/* Mon-Sun Bars + Category Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <section className="lg:col-span-7 bg-[#13181F] border border-[#262D38] rounded-xl p-5 flex flex-col justify-between gap-4">
          <div className="flex items-baseline justify-between gap-2">
            <div>
              <h3 className="font-display text-sm sm:text-base font-semibold text-[#E6EDF3]">
                Daily pace
              </h3>
              <p className="text-xs text-[#6E7681]">
                Tap any day to open it in Today
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums text-[#8B949E]">
              Mon – Sun
            </span>
          </div>

          <div className="grid grid-cols-7 gap-1 sm:gap-3 items-end h-36 pt-2">
            {summary.days.map((day) => {
              const pct = Math.round(day.ratio * 100);
              const barHeight = day.isFuture
                ? 8
                : day.total === 0
                  ? 10
                  : day.completed === 0
                    ? 12
                    : Math.max(20, pct);

              return (
                <button
                  key={day.dateKey}
                  type="button"
                  disabled={day.isFuture}
                  onClick={() => onJumpToDate(day.dateKey)}
                  aria-label={`${day.dayShort} ${day.dayNum}: ${
                    day.isFuture
                      ? 'Upcoming'
                      : day.total === 0
                        ? 'Rest day'
                        : `${day.completed} of ${day.total} done (${pct}%)`
                  }`}
                  className="h-full flex flex-col items-center justify-end gap-1.5 sm:gap-2 group cursor-pointer disabled:cursor-default focus-visible:outline-none min-w-0"
                >
                  <span className="text-[9px] sm:text-[10px] font-mono tabular-nums text-[#6E7681] group-hover:text-[#E6EDF3] transition-colors truncate max-w-full">
                    {day.isFuture ? '—' : day.total === 0 ? '—' : `${pct}%`}
                  </span>
                  <div className="w-full flex-1 flex items-end">
                    <div
                      style={{ height: `${barHeight}%` }}
                      className={`w-full rounded-md transition-transform duration-150 origin-bottom ${
                        day.isFuture
                          ? 'bg-[#1A212B]/60 border border-dashed border-[#262D38]'
                          : day.isPerfect
                            ? day.isToday
                              ? 'bg-[#39D353]'
                              : 'bg-[#10B981]'
                            : day.completed > 0
                              ? 'bg-[#006D32]'
                              : day.total === 0
                                ? 'bg-[#1A212B]'
                                : 'bg-[#262D38]'
                      } ${
                        day.isToday
                          ? 'ring-1 ring-[#E6EDF3]/80 ring-offset-1 ring-offset-[#13181F]'
                          : 'group-hover:scale-y-105'
                      }`}
                    />
                  </div>
                  <div className="text-center leading-tight">
                    <span
                      className={`block text-[10px] sm:text-[11px] font-medium ${
                        day.isToday ? 'text-[#10B981]' : 'text-[#8B949E]'
                      }`}
                    >
                      {day.dayShort}
                    </span>
                    <span className="block text-[10px] font-mono tabular-nums text-[#6E7681]">
                      {day.dayNum}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        <section className="lg:col-span-5 bg-[#13181F] border border-[#262D38] rounded-xl p-5 flex flex-col gap-4">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="font-display text-sm sm:text-base font-semibold text-[#E6EDF3]">
              By category
            </h3>
            <span className="text-xs font-mono tabular-nums text-[#6E7681]">
              {summary.categories.length} {summary.categories.length === 1 ? 'tag' : 'tags'}
            </span>
          </div>

          {summary.categories.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-xs text-[#6E7681] py-6 text-center">
              No scheduled tasks in this week yet.
            </div>
          ) : (
            <div className="space-y-3.5">
              {summary.categories.map((cat) => {
                const spec = resolveCategoryColor(cat.name, categories, cat.colorHint);
                const pct = Math.round(cat.rate * 100);
                return (
                  <div key={cat.name.toLowerCase()} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <CategoryBadge
                        name={cat.name}
                        categories={categories}
                        colorHint={cat.colorHint}
                      />
                      <span className="text-xs font-mono tabular-nums text-[#E6EDF3]">
                        {cat.completed}/{cat.total}{' '}
                        <span className="text-[#6E7681]">({pct}%)</span>
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-[#1A212B] overflow-hidden">
                      <div
                        className="h-full w-full rounded-full origin-left transition-transform duration-200"
                        style={{
                          transform: `scaleX(${pct / 100})`,
                          backgroundColor: spec.swatchHex,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Per-Habit Weekly Matrix */}
      <section className="bg-[#13181F] border border-[#262D38] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#262D38] flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h3 className="font-display text-sm sm:text-base font-semibold text-[#E6EDF3]">
              Habit breakdown
            </h3>
            <p className="text-xs text-[#6E7681]">
              Click any square to mark or unmark a habit for that day
            </p>
          </div>
          <div className="flex items-center gap-3 text-[10px] text-[#6E7681]">
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-[3px] bg-[#10B981]" /> Done
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-[3px] bg-[#262D38]" /> Missed
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-[#343D4B]" /> Rest
            </span>
          </div>
        </div>

        {summary.habits.length === 0 ? (
          <div className="px-5 py-10 text-center text-sm text-[#8B949E]">
            Add active tasks on the Today tab to track your weekly habit consistency.
          </div>
        ) : (
          <div className="overflow-x-auto scrollbar-thin">
            <table className="w-full text-left border-collapse min-w-[480px] sm:min-w-[600px]">
              <thead>
                <tr className="border-b border-[#262D38] text-[11px] font-medium text-[#8B949E]">
                  <th className="py-2.5 px-4 sm:px-5 sticky left-0 bg-[#13181F] z-10">Habit</th>
                  {summary.days.map((d) => (
                    <th
                      key={d.dateKey}
                      className={`py-2.5 px-2 text-center w-11 ${
                        d.isToday ? 'text-[#10B981]' : ''
                      }`}
                    >
                      <span className="block">{d.dayShort}</span>
                    </th>
                  ))}
                  <th className="py-2.5 px-4 text-right w-20">Week</th>
                  <th className="py-2.5 px-5 text-right w-20">Streak</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#262D38]/70 text-sm">
                {summary.habits.map((row) => {
                  const pct = Math.round(row.rate * 100);
                  return (
                    <tr
                      key={row.task.id}
                      className="group hover:bg-[#1A212B]/45 transition-colors"
                    >
                      <td className="py-3 px-4 sm:px-5 sticky left-0 bg-[#13181F] group-hover:bg-[#181F29] z-10 transition-colors">
                        <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2.5 min-w-0">
                          <span className="font-medium text-[#E6EDF3] text-[13px] truncate max-w-[140px] sm:max-w-[200px]">
                            {row.task.title}
                          </span>
                          <CategoryBadge
                            name={row.task.category}
                            categories={categories}
                            colorHint={row.task.categoryColor}
                          />
                        </div>
                      </td>

                      {row.cells.map((cell) => {
                        const clickable =
                          Boolean(onToggleCompletion) &&
                          cell.status !== 'future' &&
                          cell.status !== 'rest';

                        return (
                          <td key={cell.dateKey} className="py-3 px-2 text-center">
                            {cell.status === 'rest' ? (
                              <span
                                className="inline-block w-1.5 h-1.5 rounded-full bg-[#343D4B]"
                                title="Not scheduled"
                                aria-label={`${row.task.title} on ${cell.dayShort}: Rest day`}
                              />
                            ) : cell.status === 'future' ? (
                              <span
                                className="inline-flex w-6 h-6 rounded-[5px] border border-dashed border-[#262D38]"
                                title="Upcoming"
                                aria-label={`${row.task.title} on ${cell.dayShort}: Upcoming`}
                              />
                            ) : (
                              <button
                                type="button"
                                disabled={!clickable}
                                onClick={() => onToggleCompletion?.(cell.dateKey, row.task.id)}
                                aria-label={`Toggle ${row.task.title} on ${cell.dayShort} (${cell.dateKey})`}
                                aria-pressed={cell.status === 'done'}
                                className={`inline-flex w-6 h-6 rounded-[5px] items-center justify-center transition-all cursor-pointer disabled:cursor-default ${
                                  cell.status === 'done'
                                    ? 'bg-[#10B981] text-[#052E16] hover:bg-[#059669]'
                                    : cell.status === 'pending-today'
                                      ? 'bg-[#1A212B] border border-[#10B981]/50 hover:border-[#10B981]'
                                      : 'bg-[#262D38] border border-transparent hover:border-[#485263]'
                                }`}
                              >
                                {cell.status === 'done' && (
                                  <Check className="w-3.5 h-3.5 stroke-[3]" />
                                )}
                              </button>
                            )}
                          </td>
                        );
                      })}

                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-[#E6EDF3] whitespace-nowrap">
                        {row.scheduled > 0 ? (
                          <span>
                            {row.completed}/{row.scheduled}{' '}
                            <span className="text-[#6E7681]">({pct}%)</span>
                          </span>
                        ) : (
                          <span className="text-[#6E7681]">—</span>
                        )}
                      </td>

                      <td className="py-3 px-5 text-right font-mono tabular-nums text-xs whitespace-nowrap">
                        <span
                          className={`inline-flex items-center justify-end gap-1 ${
                            row.currentStreak >= 3
                              ? 'text-[#39D353] font-medium'
                              : 'text-[#8B949E]'
                          }`}
                        >
                          {row.currentStreak >= 3 && <Flame className="w-3 h-3" />}
                          {row.currentStreak}d
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
