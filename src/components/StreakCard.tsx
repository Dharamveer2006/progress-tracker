import { useMemo, useState } from 'react';
import { Check, Flame } from 'lucide-react';
import type { CompletionMap, Task } from '../types';
import { DAY_LABELS_MINI } from '../types';
import {
  formatDisplayDate,
  getDayOfWeek,
  parseLocalDateKey,
  shiftDateKey,
} from '../lib/date';
import { getDayCompletionSummary } from '../lib/streaks';

const MILESTONES = [3, 7, 14, 21, 30, 60, 90, 180, 365] as const;

function getNextMilestone(streak: number): { prev: number; target: number; progress: number } {
  let prev = 0;
  for (const m of MILESTONES) {
    if (streak < m) {
      return {
        prev,
        target: m,
        progress: Math.max(0, Math.min(1, (streak - prev) / (m - prev))),
      };
    }
    prev = m;
  }
  const target = Math.ceil((streak + 1) / 100) * 100;
  return {
    prev,
    target,
    progress: Math.max(0, Math.min(1, (streak - prev) / Math.max(1, target - prev))),
  };
}

interface StreakCardProps {
  tasks: Task[];
  completions: CompletionMap;
  streakCount: number;
  bestStreak: number;
  overallRate30d: number;
  selectedDate: string;
  todayKey: string;
  onSelectDate: (dateKey: string) => void;
  celebrating?: boolean;
  expanded?: boolean;
}

export function StreakCard({
  tasks,
  completions,
  streakCount,
  bestStreak,
  overallRate30d,
  selectedDate,
  todayKey,
  onSelectDate,
  celebrating = false,
  expanded = false,
}: StreakCardProps) {
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);

  const todaySummary = useMemo(
    () => getDayCompletionSummary(tasks, completions, todayKey),
    [tasks, completions, todayKey],
  );

  const chainDays = useMemo(() => {
    const days = [];
    for (let offset = -6; offset <= 0; offset += 1) {
      const dateKey = shiftDateKey(todayKey, offset);
      const summary = getDayCompletionSummary(tasks, completions, dateKey);
      const dow = getDayOfWeek(dateKey);
      const dayNum = parseLocalDateKey(dateKey).getDate();
      days.push({
        dateKey,
        dayInitial: DAY_LABELS_MINI[dow],
        dayNum,
        isToday: offset === 0,
        completed: summary.completed,
        total: summary.total,
        isPerfect: summary.isPerfect,
        ratio: summary.total > 0 ? summary.completed / summary.total : 0,
      });
    }
    return days;
  }, [tasks, completions, todayKey]);

  const milestone = useMemo(() => getNextMilestone(streakCount), [streakCount]);

  const isTodayLocked = todaySummary.isPerfect;
  const isStreakActive = streakCount > 0;
  const remainingToday = Math.max(0, todaySummary.total - todaySummary.completed);

  const statusLine = useMemo(() => {
    if (hoveredKey) {
      const hovered = chainDays.find((d) => d.dateKey === hoveredKey);
      if (hovered) {
        if (hovered.total === 0) return `${formatDisplayDate(hovered.dateKey, todayKey)} · Rest day`;
        return `${formatDisplayDate(hovered.dateKey, todayKey)} · ${hovered.completed}/${hovered.total} done`;
      }
    }
    if (todaySummary.total === 0) {
      return isStreakActive ? 'Rest day — your streak stays safe' : 'No tasks scheduled today';
    }
    if (isTodayLocked) {
      return 'All done today — streak locked in';
    }
    if (isStreakActive) {
      return remainingToday === 1
        ? '1 task left today to keep it going'
        : `${remainingToday} tasks left today to keep it going`;
    }
    return remainingToday === 1
      ? 'Finish 1 task to start your streak'
      : `Finish ${remainingToday} tasks to start your streak`;
  }, [
    hoveredKey,
    chainDays,
    todayKey,
    todaySummary.total,
    isStreakActive,
    isTodayLocked,
    remainingToday,
  ]);

  const ringSize = expanded ? 104 : 88;
  const strokeWidth = expanded ? 7 : 6;
  const radius = (ringSize - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const ringFillProgress =
    isTodayLocked || streakCount > 0
      ? Math.max(0.06, milestone.progress)
      : todaySummary.total > 0
        ? todaySummary.completed / todaySummary.total
        : 0;
  const strokeDashoffset = circumference * (1 - Math.min(1, ringFillProgress));

  const ringColor = isTodayLocked ? '#39D353' : isStreakActive ? '#10B981' : '#26A641';
  const flameColor = isTodayLocked
    ? 'text-[#39D353]'
    : isStreakActive
      ? 'text-[#10B981]'
      : 'text-[#6E7681]';

  const daysToGoal = Math.max(0, milestone.target - streakCount);

  return (
    <section
      className={`bg-[#13181F] border rounded-xl transition-colors duration-200 ${
        celebrating ? 'border-[#39D353]/70' : 'border-[#262D38]'
      } ${expanded ? 'p-5 sm:p-6' : 'p-5'} space-y-5`}
      aria-label="Daily streak tracker"
    >
      <div className="flex items-center gap-4 sm:gap-5">
        <div
          className={`relative shrink-0 flex items-center justify-center ${
            celebrating ? 'animate-streak-pop' : ''
          }`}
          style={{ width: ringSize, height: ringSize }}
        >
          <svg
            width={ringSize}
            height={ringSize}
            className="-rotate-90"
            aria-hidden="true"
          >
            <circle
              cx={ringSize / 2}
              cy={ringSize / 2}
              r={radius}
              fill="none"
              stroke="#1E2632"
              strokeWidth={strokeWidth}
            />
            <circle
              cx={ringSize / 2}
              cy={ringSize / 2}
              r={radius}
              fill="none"
              stroke={ringColor}
              strokeWidth={strokeWidth}
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={strokeDashoffset}
              className="transition-[stroke-dashoffset,stroke] duration-300 ease-out"
            />
          </svg>
          <div className="absolute inset-0 flex items-center justify-center">
            <Flame
              className={`${expanded ? 'w-10 h-10' : 'w-8 h-8'} ${flameColor} transition-colors duration-200`}
              fill={isStreakActive || isTodayLocked ? 'currentColor' : 'none'}
              fillOpacity={isTodayLocked ? 0.35 : isStreakActive ? 0.2 : 0}
              strokeWidth={1.9}
            />
          </div>
        </div>

        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-baseline gap-2 flex-wrap">
            <span
              className={`font-display font-semibold tracking-tight tabular-nums text-[#E6EDF3] ${
                expanded ? 'text-3xl sm:text-4xl' : 'text-2xl sm:text-3xl'
              }`}
            >
              {streakCount}
            </span>
            <span className="text-sm font-medium text-[#8B949E]">day streak</span>
          </div>
          <p className="text-xs sm:text-[13px] text-[#8B949E] leading-snug min-h-[1.25rem]">
            {statusLine}
          </p>
        </div>
      </div>

      <div className="space-y-2.5">
        <div className="flex items-center justify-between text-xs text-[#8B949E]">
          <span>Last 7 days</span>
          <span className="font-mono tabular-nums text-[#6E7681]">
            {chainDays.filter((d) => d.isPerfect).length}/7 perfect
          </span>
        </div>

        <div className="grid grid-cols-7 items-center" role="group" aria-label="Last 7 days streak chain">
          {chainDays.map((day, index) => {
            const prevDay = chainDays[index - 1];
            const linkLeftActive = Boolean(prevDay && prevDay.isPerfect && day.isPerfect);
            const nextDay = chainDays[index + 1];
            const linkRightActive = Boolean(nextDay && nextDay.isPerfect && day.isPerfect);
            const isSelected = day.dateKey === selectedDate;
            const miniRadius = 15;
            const miniCirc = 2 * Math.PI * miniRadius;
            const miniOffset = miniCirc * (1 - Math.min(1, day.ratio));

            return (
              <div key={day.dateKey} className="flex flex-col items-center gap-1.5">
                <span
                  className={`text-[11px] font-medium leading-none ${
                    day.isToday ? 'text-[#E6EDF3]' : 'text-[#6E7681]'
                  }`}
                >
                  {day.isToday ? 'Now' : day.dayInitial}
                </span>

                <div className="relative w-full flex items-center justify-center">
                  {index > 0 && (
                    <span
                      aria-hidden="true"
                      className={`absolute left-0 right-1/2 h-[2px] transition-colors ${
                        linkLeftActive ? 'bg-[#10B981]' : 'bg-[#262D38]/80'
                      }`}
                    />
                  )}
                  {index < chainDays.length - 1 && (
                    <span
                      aria-hidden="true"
                      className={`absolute left-1/2 right-0 h-[2px] transition-colors ${
                        linkRightActive ? 'bg-[#10B981]' : 'bg-[#262D38]/80'
                      }`}
                    />
                  )}

                  <button
                    type="button"
                    onClick={() => onSelectDate(day.dateKey)}
                    onMouseEnter={() => setHoveredKey(day.dateKey)}
                    onMouseLeave={() => setHoveredKey(null)}
                    onFocus={() => setHoveredKey(day.dateKey)}
                    onBlur={() => setHoveredKey(null)}
                    aria-label={`${formatDisplayDate(day.dateKey, todayKey)}: ${
                      day.total === 0 ? 'Rest day' : `${day.completed} of ${day.total} completed`
                    }`}
                    aria-pressed={isSelected}
                    className={`relative z-10 w-8 h-8 sm:w-10 sm:h-10 rounded-full flex items-center justify-center transition-transform duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E6EDF3] ${
                      day.isPerfect
                        ? day.isToday
                          ? 'bg-[#39D353] text-[#052E16]'
                          : 'bg-[#10B981] text-[#052E16]'
                        : day.total === 0
                          ? 'bg-[#13181F] border border-dashed border-[#343D4B] text-[#6E7681]'
                          : 'bg-[#1A212B] text-[#8B949E] hover:text-[#E6EDF3]'
                    } ${
                      isSelected
                        ? 'ring-2 ring-[#E6EDF3] ring-offset-2 ring-offset-[#13181F] scale-105'
                        : day.isToday && !day.isPerfect
                          ? 'ring-1 ring-[#10B981]/80'
                          : 'hover:scale-105'
                    }`}
                  >
                    {!day.isPerfect && day.total > 0 && day.completed > 0 && (
                      <svg
                        viewBox="0 0 36 36"
                        className="absolute inset-0 w-full h-full -rotate-90 pointer-events-none"
                        aria-hidden="true"
                      >
                        <circle
                          cx={18}
                          cy={18}
                          r={miniRadius}
                          fill="none"
                          stroke="#10B981"
                          strokeWidth={2.5}
                          strokeLinecap="round"
                          strokeDasharray={miniCirc}
                          strokeDashoffset={miniOffset}
                        />
                      </svg>
                    )}

                    {day.isPerfect ? (
                      <Check className="w-4 h-4 stroke-[2.75]" />
                    ) : day.total === 0 ? (
                      <span className="text-[11px] font-mono">—</span>
                    ) : (
                      <span className="text-[11px] font-mono tabular-nums font-medium">
                        {day.dayNum}
                      </span>
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="border-t border-[#262D38] pt-4 space-y-3">
        <div className="space-y-1.5">
          <div className="flex items-baseline justify-between text-xs gap-2">
            <span className="text-[#8B949E]">
              Next goal · <span className="text-[#E6EDF3] font-medium">{milestone.target} days</span>
            </span>
            <span className="font-mono tabular-nums text-[#6E7681]">
              {daysToGoal === 0 ? 'Reached' : `${daysToGoal} to go`}
            </span>
          </div>
          <div
            className="h-1.5 w-full rounded-full bg-[#1E2632] overflow-hidden"
            role="progressbar"
            aria-valuenow={Math.round(milestone.progress * 100)}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Progress to next streak milestone"
          >
            <div
              className="h-full w-full rounded-full bg-[#10B981] origin-left transition-transform duration-300 ease-out"
              style={{ transform: `scaleX(${milestone.progress})` }}
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 pt-1">
          <div>
            <p className="text-[11px] text-[#6E7681]">Best streak</p>
            <p className="font-mono tabular-nums text-base font-semibold text-[#E6EDF3] mt-0.5">
              {bestStreak} days
            </p>
          </div>
          <div className="text-right">
            <p className="text-[11px] text-[#6E7681]">30-day rate</p>
            <p className="font-mono tabular-nums text-base font-semibold text-[#10B981] mt-0.5">
              {Math.round(overallRate30d * 100)}%
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
