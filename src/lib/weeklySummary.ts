import type { CategoryTag, CompletionMap, OverallAnalytics, Task } from '../types';
import {
  getMondayOfWeek,
  listDateRange,
  parseLocalDateKey,
  shiftDateKey,
} from './date';
import { getDayCompletionSummary, isTaskScheduledOnDate } from './streaks';

export interface WeeklyDayBucket {
  dateKey: string;
  dayShort: string;
  dayNum: number;
  completed: number;
  total: number;
  ratio: number;
  isPerfect: boolean;
  isToday: boolean;
  isFuture: boolean;
}

export interface WeeklyCategoryStat {
  name: string;
  colorHint?: CategoryTag['color'];
  completed: number;
  total: number;
  rate: number;
}

export type WeeklyCellStatus = 'done' | 'missed' | 'pending-today' | 'rest' | 'future';

export interface WeeklyHabitRow {
  task: Task;
  cells: {
    dateKey: string;
    dayShort: string;
    status: WeeklyCellStatus;
  }[];
  completed: number;
  scheduled: number;
  rate: number;
  currentStreak: number;
}

export interface WeeklySummaryData {
  weekStart: string;
  weekEnd: string;
  rangeLabel: string;
  isCurrentWeek: boolean;
  days: WeeklyDayBucket[];
  completedTotal: number;
  scheduledTotal: number;
  completionRate: number;
  prevCompletedTotal: number;
  prevScheduledTotal: number;
  prevCompletionRate: number;
  rateDeltaPct: number | null;
  perfectDaysCount: number;
  activeDaysCount: number;
  bestDay: WeeklyDayBucket | null;
  weakestDay: WeeklyDayBucket | null;
  categories: WeeklyCategoryStat[];
  habits: WeeklyHabitRow[];
}

const MON_SUN_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

export function formatWeekRangeLabel(weekStart: string, weekEnd: string): string {
  const startDt = parseLocalDateKey(weekStart);
  const endDt = parseLocalDateKey(weekEnd);
  const sameMonth =
    startDt.getMonth() === endDt.getMonth() && startDt.getFullYear() === endDt.getFullYear();
  const sameYear = startDt.getFullYear() === endDt.getFullYear();

  const startStr = startDt.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
  const endStr = endDt.toLocaleDateString(undefined, {
    month: sameMonth ? undefined : 'short',
    day: 'numeric',
    year: sameYear ? undefined : 'numeric',
  });
  return `${startStr} – ${endStr}`;
}

export function computeWeeklySummary(
  tasks: Task[],
  completions: CompletionMap,
  analytics: OverallAnalytics,
  todayKey: string,
  weekOffset = 0,
): WeeklySummaryData {
  const currentMonday = getMondayOfWeek(todayKey);
  const weekStart = shiftDateKey(currentMonday, weekOffset * 7);
  const weekEnd = shiftDateKey(weekStart, 6);
  const isCurrentWeek = weekOffset === 0;
  const dateKeys = listDateRange(weekStart, weekEnd);

  const days: WeeklyDayBucket[] = dateKeys.map((dateKey, idx) => {
    const isFuture = dateKey > todayKey;
    const summary = isFuture
      ? { completed: 0, total: 0, isPerfect: false }
      : getDayCompletionSummary(tasks, completions, dateKey);
    const dt = parseLocalDateKey(dateKey);
    return {
      dateKey,
      dayShort: MON_SUN_LABELS[idx],
      dayNum: dt.getDate(),
      completed: summary.completed,
      total: summary.total,
      ratio: summary.total > 0 ? summary.completed / summary.total : 0,
      isPerfect: summary.isPerfect,
      isToday: dateKey === todayKey,
      isFuture,
    };
  });

  const elapsedDays = days.filter((d) => !d.isFuture);
  const completedTotal = elapsedDays.reduce((acc, d) => acc + d.completed, 0);
  const scheduledTotal = elapsedDays.reduce((acc, d) => acc + d.total, 0);
  const completionRate = scheduledTotal > 0 ? completedTotal / scheduledTotal : 0;
  const perfectDaysCount = elapsedDays.filter((d) => d.isPerfect).length;
  const activeDaysCount = elapsedDays.filter((d) => d.completed > 0).length;

  // Fair comparison against the same number of elapsed days in the previous week
  const prevWeekStart = shiftDateKey(weekStart, -7);
  const prevCount = isCurrentWeek ? elapsedDays.length : 7;
  let prevCompletedTotal = 0;
  let prevScheduledTotal = 0;
  for (let i = 0; i < prevCount; i += 1) {
    const prevKey = shiftDateKey(prevWeekStart, i);
    const s = getDayCompletionSummary(tasks, completions, prevKey);
    prevCompletedTotal += s.completed;
    prevScheduledTotal += s.total;
  }
  const prevCompletionRate = prevScheduledTotal > 0 ? prevCompletedTotal / prevScheduledTotal : 0;
  const rateDeltaPct =
    scheduledTotal > 0 && prevScheduledTotal > 0
      ? Math.round((completionRate - prevCompletionRate) * 100)
      : null;

  const scoredDays = elapsedDays.filter((d) => d.total > 0);
  let bestDay: WeeklyDayBucket | null = null;
  let weakestDay: WeeklyDayBucket | null = null;
  for (const day of scoredDays) {
    if (!bestDay || day.ratio > bestDay.ratio || (day.ratio === bestDay.ratio && day.completed > bestDay.completed)) {
      bestDay = day;
    }
    if (!weakestDay || day.ratio < weakestDay.ratio || (day.ratio === weakestDay.ratio && day.completed < weakestDay.completed)) {
      weakestDay = day;
    }
  }
  if (scoredDays.length <= 1 || (bestDay && weakestDay && bestDay.dateKey === weakestDay.dateKey)) {
    weakestDay = null;
  }

  // Active tasks sorted by sortOrder
  const activeTasks = [...tasks]
    .filter((t) => !t.archived)
    .sort((a, b) => a.sortOrder - b.sortOrder);

  // Category breakdown across elapsed days in this week
  const catMap = new Map<string, WeeklyCategoryStat>();
  const habits: WeeklyHabitRow[] = activeTasks.map((task) => {
    let taskCompleted = 0;
    let taskScheduled = 0;

    const cells = dateKeys.map((dateKey, idx) => {
      const isFuture = dateKey > todayKey;
      const scheduled = isTaskScheduledOnDate(task, dateKey);
      const done = Boolean(completions[dateKey]?.[task.id]);

      if (!isFuture && scheduled) {
        taskScheduled += 1;
        if (done) taskCompleted += 1;

        const key = task.category.trim().toLowerCase();
        const existing = catMap.get(key) ?? {
          name: task.category,
          colorHint: task.categoryColor,
          completed: 0,
          total: 0,
          rate: 0,
        };
        existing.total += 1;
        if (done) existing.completed += 1;
        catMap.set(key, existing);
      }

      let status: WeeklyCellStatus;
      if (isFuture) {
        status = 'future';
      } else if (!scheduled) {
        status = 'rest';
      } else if (done) {
        status = 'done';
      } else if (dateKey === todayKey) {
        status = 'pending-today';
      } else {
        status = 'missed';
      }

      return {
        dateKey,
        dayShort: MON_SUN_LABELS[idx],
        status,
      };
    });

    return {
      task,
      cells,
      completed: taskCompleted,
      scheduled: taskScheduled,
      rate: taskScheduled > 0 ? taskCompleted / taskScheduled : 0,
      currentStreak: analytics.perTask[task.id]?.currentStreak ?? 0,
    };
  });

  // Sort habits by weekly completion rate descending, then streak descending
  habits.sort((a, b) => {
    if (b.rate !== a.rate) return b.rate - a.rate;
    if (b.currentStreak !== a.currentStreak) return b.currentStreak - a.currentStreak;
    return a.task.sortOrder - b.task.sortOrder;
  });

  const categories: WeeklyCategoryStat[] = Array.from(catMap.values())
    .map((c) => ({
      ...c,
      rate: c.total > 0 ? c.completed / c.total : 0,
    }))
    .sort((a, b) => {
      if (b.rate !== a.rate) return b.rate - a.rate;
      return b.total - a.total;
    });

  return {
    weekStart,
    weekEnd,
    rangeLabel: formatWeekRangeLabel(weekStart, weekEnd),
    isCurrentWeek,
    days,
    completedTotal,
    scheduledTotal,
    completionRate,
    prevCompletedTotal,
    prevScheduledTotal,
    prevCompletionRate,
    rateDeltaPct,
    perfectDaysCount,
    activeDaysCount,
    bestDay,
    weakestDay,
    categories,
    habits,
  };
}
