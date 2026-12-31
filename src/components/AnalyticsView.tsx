import { useMemo, useState } from 'react';
import type { CategoryTag, CompletionMap, OverallAnalytics, Task } from '../types';
import { formatDisplayDate, listDateRange, shiftDateKey } from '../lib/date';
import { formatFrequencyLabel, getDayCompletionSummary } from '../lib/streaks';
import { AnalyticsCharts } from './AnalyticsCharts';
import { CategoryBadge } from './CategoryBadge';
import { StreakCard } from './StreakCard';
import { WeeklySummaryView } from './WeeklySummaryView';

interface AnalyticsViewProps {
  tasks: Task[];
  categories: CategoryTag[];
  completions: CompletionMap;
  analytics: OverallAnalytics;
  selectedDate: string;
  todayKey: string;
  onJumpToDate: (dateKey: string) => void;
  onToggleCompletion?: (dateKey: string, taskId: string) => void;
}

export function AnalyticsView({
  tasks,
  categories,
  completions,
  analytics,
  selectedDate,
  todayKey,
  onJumpToDate,
  onToggleCompletion,
}: AnalyticsViewProps) {
  const [tab, setTab] = useState<'charts' | 'weekly'>('charts');
  const [hoveredDate, setHoveredDate] = useState<string | null>(null);

  const orderedTasks = useMemo(
    () =>
      [...tasks].sort((a, b) => {
        if (a.archived !== b.archived) return a.archived ? 1 : -1;
        const rateA = analytics.perTask[a.id]?.completionRate30d ?? 0;
        const rateB = analytics.perTask[b.id]?.completionRate30d ?? 0;
        return rateB - rateA;
      }),
    [tasks, analytics.perTask],
  );

  const last30Days = useMemo(() => {
    const startKey = shiftDateKey(todayKey, -29);
    return listDateRange(startKey, todayKey).map((dateKey) => {
      const summary = getDayCompletionSummary(tasks, completions, dateKey);
      return {
        dateKey,
        completed: summary.completed,
        total: summary.total,
        isPerfect: summary.isPerfect,
        ratio: summary.total > 0 ? summary.completed / summary.total : 0,
        isToday: dateKey === todayKey,
      };
    });
  }, [tasks, completions, todayKey]);

  const perfectLast30 = last30Days.filter((d) => d.isPerfect).length;
  const activeDayInfo = hoveredDate
    ? last30Days.find((d) => d.dateKey === hoveredDate)
    : undefined;

  return (
    <div className="space-y-6">
      {/* Header + Focused View Toggle */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-baseline gap-3 flex-wrap">
          <h1 className="font-display text-xl sm:text-2xl font-semibold tracking-tight text-[#E6EDF3]">
            Analytics
          </h1>
          <span className="text-xs font-mono tabular-nums text-[#8B949E]">
            {Math.round(analytics.overallRate30d * 100)}% 30d rate · {perfectLast30} perfect days ·{' '}
            {analytics.totalLoggedCompletions} check-ins
          </span>
        </div>

        <div
          className="grid grid-cols-2 sm:inline-flex items-center p-1 rounded-lg bg-[#13181F] border border-[#262D38] w-full sm:w-auto shrink-0"
          role="tablist"
          aria-label="Analytics view mode"
        >
          {(
            [
              { id: 'charts', label: 'Charts' },
              { id: 'weekly', label: 'Weekly' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              onClick={() => setTab(item.id)}
              className={`px-4 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                tab === item.id
                  ? 'bg-[#1A212B] text-[#E6EDF3]'
                  : 'text-[#8B949E] hover:text-[#E6EDF3]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Above-the-fold Streak + 30-day Rhythm Hero (Always Visible) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-5 flex flex-col">
          <StreakCard
            tasks={tasks}
            completions={completions}
            streakCount={analytics.perfectDayStreak}
            bestStreak={analytics.bestPerfectDayStreak}
            overallRate30d={analytics.overallRate30d}
            selectedDate={selectedDate}
            todayKey={todayKey}
            onSelectDate={onJumpToDate}
            expanded
          />
        </div>

        <section className="lg:col-span-7 bg-[#13181F] border border-[#262D38] rounded-xl p-5 sm:p-6 flex flex-col justify-between gap-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold text-[#E6EDF3]">
                Last 30 days
              </h2>
              <p className="text-xs text-[#8B949E] mt-0.5 min-h-[1rem] font-mono tabular-nums">
                {activeDayInfo
                  ? `${formatDisplayDate(activeDayInfo.dateKey, todayKey)} · ${
                      activeDayInfo.total === 0
                        ? 'Rest day'
                        : `${activeDayInfo.completed}/${activeDayInfo.total} done`
                    }`
                  : `${perfectLast30} perfect days · Click any bar to inspect`}
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums text-[#6EE7B7]">
              {Math.round(analytics.overallRate30d * 100)}% completion
            </span>
          </div>

          <div
            className="grid gap-0.5 sm:gap-1.5 items-end h-32 sm:h-36 pt-2"
            style={{ gridTemplateColumns: 'repeat(30, minmax(0, 1fr))' }}
            role="group"
            aria-label="Last 30 days completion bars"
          >
            {last30Days.map((day) => {
              const isSelected = day.dateKey === selectedDate;
              const barPct =
                day.total === 0
                  ? 8
                  : day.completed === 0
                    ? 10
                    : Math.max(18, Math.round(day.ratio * 100));

              return (
                <button
                  key={day.dateKey}
                  type="button"
                  onClick={() => onJumpToDate(day.dateKey)}
                  onMouseEnter={() => setHoveredDate(day.dateKey)}
                  onMouseLeave={() => setHoveredDate(null)}
                  onFocus={() => setHoveredDate(day.dateKey)}
                  onBlur={() => setHoveredDate(null)}
                  aria-label={`${formatDisplayDate(day.dateKey, todayKey)}: ${
                    day.total === 0 ? 'Rest day' : `${day.completed} of ${day.total} done`
                  }`}
                  className="h-full flex items-end group cursor-pointer focus-visible:outline-none"
                >
                  <span
                    style={{ height: `${barPct}%` }}
                    className={`w-full rounded-[3px] transition-transform duration-150 group-hover:scale-y-105 origin-bottom ${
                      day.isPerfect
                        ? day.isToday
                          ? 'bg-[#39D353]'
                          : 'bg-[#10B981]'
                        : day.completed > 0
                          ? 'bg-[#006D32]'
                          : day.total === 0
                            ? 'bg-[#1A212B]'
                            : 'bg-[#262D38]'
                    } ${
                      isSelected
                        ? 'ring-1 ring-[#E6EDF3] ring-offset-1 ring-offset-[#13181F]'
                        : day.isToday
                          ? 'ring-1 ring-[#10B981]/80'
                          : ''
                    }`}
                  />
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between text-[11px] font-mono text-[#6E7681]">
            <span>30 days ago</span>
            <span>Today</span>
          </div>
        </section>
      </div>

      {tab === 'charts' ? (
        <>
          <AnalyticsCharts
            tasks={tasks}
            categories={categories}
            completions={completions}
            analytics={analytics}
            todayKey={todayKey}
            onJumpToDate={onJumpToDate}
          />

          <section className="bg-[#13181F] border border-[#262D38] rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#262D38] flex items-baseline justify-between gap-2">
              <h2 className="font-display text-sm sm:text-base font-semibold text-[#E6EDF3]">
                Per-task streaks
              </h2>
              <span className="text-xs text-[#6E7681] font-mono tabular-nums">
                {tasks.filter((t) => !t.archived).length} active ·{' '}
                {tasks.filter((t) => t.archived).length} paused
              </span>
            </div>

            {orderedTasks.length === 0 ? (
              <div className="px-5 py-8 text-center text-sm text-[#8B949E]">
                Add tasks on the Today tab to see per-task streaks and completion rates.
              </div>
            ) : (
              <div className="overflow-x-auto scrollbar-thin">
                <table className="w-full text-left border-collapse min-w-[460px] sm:min-w-[580px]">
                  <thead>
                    <tr className="border-b border-[#262D38] text-xs font-medium text-[#8B949E]">
                      <th className="py-2.5 px-4 sm:px-5 sticky left-0 bg-[#13181F] z-10">Task</th>
                      <th className="py-2.5 px-4">Schedule</th>
                      <th className="py-2.5 px-4 text-right">Streak</th>
                      <th className="py-2.5 px-4 text-right">Best</th>
                      <th className="py-2.5 px-5 text-right">30-day rate</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#262D38]/70 text-sm">
                    {orderedTasks.map((task) => {
                      const stats = analytics.perTask[task.id];
                      const ratePct = Math.round((stats?.completionRate30d ?? 0) * 100);
                      return (
                        <tr
                          key={task.id}
                          className="group hover:bg-[#1A212B]/60 transition-colors"
                        >
                          <td className="py-3 px-4 sm:px-5 sticky left-0 bg-[#13181F] group-hover:bg-[#181F29] z-10 transition-colors">
                            <div className="flex flex-col gap-1 items-start">
                              <span
                                className={`font-medium text-[13px] ${
                                  task.archived ? 'text-[#8B949E]' : 'text-[#E6EDF3]'
                                }`}
                              >
                                {task.title}
                              </span>
                              <div className="flex items-center gap-1.5 text-xs text-[#6E7681]">
                                <CategoryBadge
                                  name={task.category}
                                  categories={categories}
                                  colorHint={task.categoryColor}
                                />
                                {task.archived && <span>Paused</span>}
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-4 text-xs text-[#8B949E]">
                            {formatFrequencyLabel(task)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-[#E6EDF3]">
                            <span
                              className={
                                (stats?.currentStreak ?? 0) >= 3 && !task.archived
                                  ? 'text-[#39D353] font-medium'
                                  : ''
                              }
                            >
                              {stats?.currentStreak ?? 0}d
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-[#8B949E]">
                            {stats?.bestStreak ?? 0}d
                          </td>
                          <td className="py-3 px-5 text-right font-mono tabular-nums text-[#E6EDF3]">
                            <div className="inline-flex items-center gap-2.5">
                              <div className="w-16 h-1.5 rounded-full bg-[#1B222C] overflow-hidden hidden sm:block">
                                <div
                                  className="h-full w-full bg-[#10B981] rounded-full origin-left transition-transform duration-200"
                                  style={{ transform: `scaleX(${ratePct / 100})` }}
                                />
                              </div>
                              <span className="w-9 text-right">{ratePct}%</span>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      ) : (
        <WeeklySummaryView
          tasks={tasks}
          categories={categories}
          completions={completions}
          analytics={analytics}
          todayKey={todayKey}
          onJumpToDate={onJumpToDate}
          onToggleCompletion={onToggleCompletion}
        />
      )}
    </div>
  );
}
