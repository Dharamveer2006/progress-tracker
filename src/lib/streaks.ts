import type {
  CompletionMap,
  HeatmapDayCell,
  OverallAnalytics,
  Task,
  TaskStreakStats,
} from '../types';
import {
  getDayOfWeek,
  getMondayOfWeek,
  isValidDateKey,
  listDateRange,
  parseLocalDateKey,
  shiftDateKey,
} from './date';

/** Check whether a task is scheduled on a specific local calendar date. */
export function isTaskScheduledOnDate(task: Task, dateKey: string): boolean {
  if (task.frequency === 'once') {
    return Boolean(task.scheduledDate) && task.scheduledDate === dateKey;
  }
  const dow = getDayOfWeek(dateKey);
  if (task.frequency === 'daily') return true;
  if (task.frequency === 'weekdays') return dow >= 1 && dow <= 5;
  if (task.frequency === 'custom') {
    return Array.isArray(task.customDays) && task.customDays.includes(dow);
  }
  return true;
}

/** Human-readable schedule summary for unboxed metadata lines. */
export function formatFrequencyLabel(task: Task): string {
  if (task.frequency === 'once') {
    if (!task.scheduledDate || !isValidDateKey(task.scheduledDate)) return 'One date';
    const dt = parseLocalDateKey(task.scheduledDate);
    const sameYear = dt.getFullYear() === new Date().getFullYear();
    return dt.toLocaleDateString(
      undefined,
      sameYear
        ? { month: 'short', day: 'numeric' }
        : { month: 'short', day: 'numeric', year: 'numeric' },
    );
  }
  if (task.frequency === 'daily') return 'Daily';
  if (task.frequency === 'weekdays') return 'Weekdays';
  const labels = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const sorted = [...new Set(task.customDays)].filter((d) => d >= 0 && d <= 6).sort((a, b) => a - b);
  if (sorted.length === 0) return 'Unscheduled';
  if (sorted.length === 7) return 'Daily';
  if (sorted.length === 5 && sorted.every((d, i) => d === i + 1)) return 'Weekdays';
  return sorted.map((d) => labels[d]).join(', ');
}

function getHeatmapLevel(completed: number, total: number): 0 | 1 | 2 | 3 | 4 {
  if (total === 0 || completed <= 0) return 0;
  const ratio = completed / total;
  if (ratio >= 0.76) return 4;
  if (ratio >= 0.51) return 3;
  if (ratio >= 0.26) return 2;
  return 1;
}

function isTaskCompleted(completions: CompletionMap, dateKey: string, taskId: string): boolean {
  return Boolean(completions[dateKey]?.[taskId]);
}

function computeTaskStreaks(
  task: Task,
  completions: CompletionMap,
  todayKey: string,
  historyStartKey: string,
): TaskStreakStats {
  const earliestCompletedKey = Object.keys(completions)
    .filter((k) => Boolean(completions[k]?.[task.id]))
    .sort()[0];

  const createdLocalKey = task.createdAt && /^\d{4}-\d{2}-\d{2}/.test(task.createdAt)
    ? task.createdAt.slice(0, 10)
    : historyStartKey;

  const effectiveStart = [historyStartKey, earliestCompletedKey, createdLocalKey]
    .filter((k): k is string => Boolean(k))
    .sort()[0];

  // Current streak: walk backwards from today, skipping non-scheduled days.
  // If today is scheduled but not yet checked off, keep counting from yesterday so active streaks don't drop prematurely.
  let currentStreak = 0;
  let cursor = todayKey;
  let safetyCounter = 0;
  const maxLookback = 400;

  while (cursor >= effectiveStart && safetyCounter < maxLookback) {
    const scheduled = isTaskScheduledOnDate(task, cursor);
    if (scheduled) {
      if (isTaskCompleted(completions, cursor, task.id)) {
        currentStreak += 1;
      } else if (cursor !== todayKey) {
        break;
      }
    }
    cursor = shiftDateKey(cursor, -1);
    safetyCounter += 1;
  }

  // Best streak across history up to today
  const rangeKeys = listDateRange(effectiveStart, todayKey);
  let bestStreak = 0;
  let running = 0;
  let totalCompletions = 0;

  for (const key of rangeKeys) {
    const done = isTaskCompleted(completions, key, task.id);
    if (done) totalCompletions += 1;

    if (isTaskScheduledOnDate(task, key)) {
      if (done) {
        running += 1;
        if (running > bestStreak) bestStreak = running;
      } else if (key !== todayKey) {
        running = 0;
      }
    }
  }

  // Last 30 days completion rate (only counting scheduled days)
  const start30 = shiftDateKey(todayKey, -29);
  const days30 = listDateRange(start30, todayKey);
  let scheduledCount30d = 0;
  let completedCount30d = 0;

  for (const key of days30) {
    if (isTaskScheduledOnDate(task, key)) {
      scheduledCount30d += 1;
      if (isTaskCompleted(completions, key, task.id)) {
        completedCount30d += 1;
      }
    }
  }

  return {
    taskId: task.id,
    currentStreak,
    bestStreak: Math.max(bestStreak, currentStreak),
    completedCount30d,
    scheduledCount30d,
    completionRate30d: scheduledCount30d > 0 ? completedCount30d / scheduledCount30d : 0,
    totalCompletions,
  };
}

/**
 * Count completed and scheduled active tasks on a given day.
 * Preserves historical task logs cleanly even if an archived task has a completion mark for that date.
 */
export function getDayCompletionSummary(
  tasks: Task[],
  completions: CompletionMap,
  dateKey: string,
): { completed: number; total: number; isPerfect: boolean } {
  const activeScheduled = tasks.filter((t) => !t.archived && isTaskScheduledOnDate(t, dateKey));
  const completedIds = completions[dateKey] || {};

  let completed = 0;
  for (const task of activeScheduled) {
    if (completedIds[task.id]) {
      completed += 1;
    }
  }

  const total = activeScheduled.length;
  return {
    completed,
    total,
    isPerfect: total > 0 && completed === total,
  };
}

/** Compute full dashboard analytics including per-task streaks, Perfect Days, and a 16-week heatmap. */
export function computeOverallAnalytics(
  tasks: Task[],
  completions: CompletionMap,
  todayKey: string,
  weeksCount = 16,
): OverallAnalytics {
  const endMonday = getMondayOfWeek(todayKey);
  const startKey = shiftDateKey(endMonday, -(weeksCount - 1) * 7);
  const totalHeatmapDays = weeksCount * 7;
  const heatmapEndKey = shiftDateKey(startKey, totalHeatmapDays - 1);

  const historyStartKey = shiftDateKey(todayKey, -365);
  const perTask: Record<string, TaskStreakStats> = {};
  for (const task of tasks) {
    perTask[task.id] = computeTaskStreaks(task, completions, todayKey, historyStartKey);
  }

  // Build 16-week Monday–Sunday matrix
  const heatmapWeeks: HeatmapDayCell[][] = [];
  let completed16w = 0;
  let scheduled16w = 0;
  let perfectDaysIn16w = 0;
  let activeDaysIn16w = 0;

  let cursor = startKey;
  for (let w = 0; w < weeksCount; w += 1) {
    const column: HeatmapDayCell[] = [];
    for (let d = 0; d < 7; d += 1) {
      const isFuture = cursor > todayKey;
      const summary = isFuture
        ? { completed: 0, total: 0, isPerfect: false }
        : getDayCompletionSummary(tasks, completions, cursor);

      if (!isFuture) {
        completed16w += summary.completed;
        scheduled16w += summary.total;
        if (summary.isPerfect) perfectDaysIn16w += 1;
        if (summary.completed > 0) activeDaysIn16w += 1;
      }

      column.push({
        dateKey: cursor,
        completed: summary.completed,
        total: summary.total,
        ratio: summary.total > 0 ? summary.completed / summary.total : 0,
        level: isFuture ? 0 : getHeatmapLevel(summary.completed, summary.total),
        isFuture,
        isToday: cursor === todayKey,
        isPerfect: summary.isPerfect,
      });
      cursor = shiftDateKey(cursor, 1);
    }
    heatmapWeeks.push(column);
  }

  // 30-day overall completion rate
  const start30 = shiftDateKey(todayKey, -29);
  const days30 = listDateRange(start30, todayKey);
  let completed30 = 0;
  let scheduled30 = 0;
  for (const key of days30) {
    const summary = getDayCompletionSummary(tasks, completions, key);
    completed30 += summary.completed;
    scheduled30 += summary.total;
  }

  // Perfect Days streak (only days with >= 1 active scheduled task and 100% completion)
  let perfectDayStreak = 0;
  let perfectCursor = todayKey;
  const maxCheck = 365;
  for (let i = 0; i < maxCheck; i += 1) {
    const summary = getDayCompletionSummary(tasks, completions, perfectCursor);
    if (summary.total === 0) {
      // No scheduled tasks on this day: skip neutrally
      perfectCursor = shiftDateKey(perfectCursor, -1);
      continue;
    }
    if (summary.isPerfect) {
      perfectDayStreak += 1;
      perfectCursor = shiftDateKey(perfectCursor, -1);
    } else if (perfectCursor === todayKey) {
      // Give user until end of today to complete today's scheduled tasks
      perfectCursor = shiftDateKey(perfectCursor, -1);
    } else {
      break;
    }
  }

  // Best Perfect Day streak across 16 weeks (or available history up to heatmapEndKey capped at today)
  const effectiveRangeEnd = heatmapEndKey > todayKey ? todayKey : heatmapEndKey;
  const bestRangeKeys = listDateRange(startKey, effectiveRangeEnd);
  let bestPerfectDayStreak = 0;
  let runningPerfect = 0;
  for (const key of bestRangeKeys) {
    const summary = getDayCompletionSummary(tasks, completions, key);
    if (summary.total === 0) continue;
    if (summary.isPerfect) {
      runningPerfect += 1;
      if (runningPerfect > bestPerfectDayStreak) bestPerfectDayStreak = runningPerfect;
    } else if (key !== todayKey) {
      runningPerfect = 0;
    }
  }

  let totalLoggedCompletions = 0;
  for (const dayRecord of Object.values(completions)) {
    for (const val of Object.values(dayRecord)) {
      if (val) totalLoggedCompletions += 1;
    }
  }

  const recentDays = listDateRange(shiftDateKey(todayKey, -13), todayKey).map((key) => {
    const s = getDayCompletionSummary(tasks, completions, key);
    return { date: key, completed: s.completed, total: s.total };
  });

  return {
    perfectDayStreak,
    bestPerfectDayStreak: Math.max(bestPerfectDayStreak, perfectDayStreak),
    overallRate30d: scheduled30 > 0 ? completed30 / scheduled30 : 0,
    overallRate16w: scheduled16w > 0 ? completed16w / scheduled16w : 0,
    totalLoggedCompletions,
    perfectDaysIn16w,
    activeDaysIn16w,
    perTask,
    heatmapWeeks,
    recentDays,
  };
}
