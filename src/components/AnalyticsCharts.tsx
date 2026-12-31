import { useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BarChart3 } from 'lucide-react';
import type { CategoryTag, CompletionMap, OverallAnalytics, Task } from '../types';
import { listDateRange, shiftDateKey } from '../lib/date';
import { getDayCompletionSummary, isTaskScheduledOnDate } from '../lib/streaks';
import { resolveCategoryColor } from '../lib/categories';

interface AnalyticsChartsProps {
  tasks: Task[];
  categories: CategoryTag[];
  completions: CompletionMap;
  analytics: OverallAnalytics;
  todayKey: string;
  onJumpToDate: (dateKey: string) => void;
}

type RangeKey = '7d' | '30d' | '90d' | '16w';

const RANGE_DAYS: Record<RangeKey, number> = {
  '7d': 7,
  '30d': 30,
  '90d': 90,
  '16w': 112,
};

function shortDateLabel(dateKey: string): string {
  const d = new Date(`${dateKey}T12:00:00`);
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

interface TooltipPayloadItem {
  name?: string;
  value?: number | string;
  color?: string;
  payload?: Record<string, unknown>;
}

function DarkTooltip({
  active,
  label,
  payload,
  suffix = '',
  titleKey,
}: {
  active?: boolean;
  label?: string;
  payload?: TooltipPayloadItem[];
  suffix?: string;
  titleKey?: string;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const resolvedLabel =
    (titleKey && typeof payload[0]?.payload?.[titleKey] === 'string'
      ? (payload[0].payload[titleKey] as string)
      : undefined) ?? label;

  return (
    <div className="rounded-lg bg-[#0B0E11] border border-[#262D38] px-3 py-2 text-xs shadow-xl space-y-1">
      {resolvedLabel && <div className="font-mono text-[#E6EDF3] font-medium">{resolvedLabel}</div>}
      {payload.map((entry, idx) => (
        <div key={idx} className="flex items-center justify-between gap-4 tabular-nums">
          <span className="flex items-center gap-1.5 text-[#8B949E]">
            <span
              className="w-2 h-2 rounded-sm shrink-0"
              style={{ backgroundColor: entry.color || '#10B981' }}
            />
            <span>{entry.name}</span>
          </span>
          <span className="font-mono font-semibold text-[#E6EDF3]">
            {entry.value}
            {suffix}
          </span>
        </div>
      ))}
    </div>
  );
}

export function AnalyticsCharts({
  tasks,
  categories,
  completions,
  analytics,
  todayKey,
  onJumpToDate,
}: AnalyticsChartsProps) {
  const [range, setRange] = useState<RangeKey>('30d');
  const [isNarrow, setIsNarrow] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 520 : false,
  );

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(max-width: 519px)');
    const onChange = (e: MediaQueryListEvent) => setIsNarrow(e.matches);
    setIsNarrow(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const activeTasks = useMemo(() => tasks.filter((t) => !t.archived), [tasks]);

  const dateKeys = useMemo(
    () => listDateRange(shiftDateKey(todayKey, -(RANGE_DAYS[range] - 1)), todayKey),
    [range, todayKey],
  );

  // 1. Progress Momentum series
  const trendData = useMemo(() => {
    return dateKeys.map((dateKey) => {
      const s = getDayCompletionSummary(activeTasks, completions, dateKey);
      const rate = s.total > 0 ? Math.round((s.completed / s.total) * 100) : 0;
      return {
        dateKey,
        label: shortDateLabel(dateKey),
        rate,
        completed: s.completed,
        scheduled: s.total,
      };
    });
  }, [dateKeys, activeTasks, completions]);

  // 2. Skills & Categories breakdown
  const categoryStats = useMemo(() => {
    const map = new Map<
      string,
      { name: string; color: string; tasks: number; completed: number; scheduled: number }
    >();

    for (const task of activeTasks) {
      const key = task.category.toLowerCase();
      const spec = resolveCategoryColor(task.category, categories, task.categoryColor);
      const entry = map.get(key) ?? {
        name: task.category,
        color: spec.swatchHex,
        tasks: 0,
        completed: 0,
        scheduled: 0,
      };
      entry.tasks += 1;
      for (const dateKey of dateKeys) {
        if (completions[dateKey]?.[task.id]) entry.completed += 1;
        if (isTaskScheduledOnDate(task, dateKey)) entry.scheduled += 1;
      }
      map.set(key, entry);
    }

    return Array.from(map.values())
      .map((c) => ({
        ...c,
        rate: c.scheduled > 0 ? Math.min(100, Math.round((c.completed / c.scheduled) * 100)) : 0,
      }))
      .sort((a, b) => b.rate - a.rate || b.completed - a.completed);
  }, [activeTasks, categories, dateKeys, completions]);

  const pieData = useMemo(
    () => categoryStats.filter((c) => c.completed > 0),
    [categoryStats],
  );

  // 3. Task streak comparison (vertical grouped bars: Current vs Best)
  const taskStreakData = useMemo(() => {
    const maxCount = isNarrow ? 4 : 5;
    return [...activeTasks]
      .map((task) => {
        const stats = analytics.perTask[task.id];
        return {
          name: task.title.length > 10 ? `${task.title.slice(0, 9)}…` : task.title,
          fullTitle: task.title,
          current: stats?.currentStreak ?? 0,
          best: stats?.bestStreak ?? 0,
        };
      })
      .sort((a, b) => b.best - a.best || b.current - a.current)
      .slice(0, maxCount);
  }, [activeTasks, analytics.perTask, isNarrow]);

  const avgRate = useMemo(() => {
    let completed = 0;
    let scheduled = 0;
    for (const d of trendData) {
      completed += d.completed;
      scheduled += d.scheduled;
    }
    return scheduled > 0 ? Math.round((completed / scheduled) * 100) : 0;
  }, [trendData]);

  // 4. Day-of-week rhythm (emerald for peak days, sky for mid days, violet for dips)
  const weekdayData = useMemo(() => {
    const labels = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const buckets = labels.map((day) => ({
      day,
      completed: 0,
      scheduled: 0,
    }));
    for (const d of trendData) {
      const idx = new Date(`${d.dateKey}T12:00:00`).getDay();
      buckets[idx].completed += d.completed;
      buckets[idx].scheduled += d.scheduled;
    }
    return buckets.map((b) => {
      const rate = b.scheduled > 0 ? Math.min(100, Math.round((b.completed / b.scheduled) * 100)) : 0;
      const color = rate >= 70 ? '#10B981' : rate >= 40 ? '#38BDF8' : '#A78BFA';
      return {
        day: b.day,
        color,
        rate,
        completed: b.completed,
      };
    });
  }, [trendData]);

  if (tasks.length === 0) {
    return (
      <div className="bg-[#13181F] border border-[#262D38] rounded-xl px-6 py-12 text-center space-y-2">
        <BarChart3 className="w-7 h-7 text-[#10B981] mx-auto opacity-80" />
        <h2 className="font-display text-base font-semibold text-[#E6EDF3]">
          No chart data yet
        </h2>
        <p className="text-xs text-[#8B949E] max-w-sm mx-auto leading-relaxed">
          Add your tasks on Today and check off completions to populate your skill graphs.
        </p>
      </div>
    );
  }

  return (
    <section
      className="bg-[#0E1319] border border-[#262D38] rounded-2xl p-4 sm:p-5 space-y-4"
      aria-label="Analytics charts overview"
    >
      {/* Container Header + Range Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-base sm:text-lg font-semibold text-[#E6EDF3] tracking-tight">
            Charts Overview
          </h2>
          <p className="text-xs text-[#8B949E] font-mono tabular-nums">
            {dateKeys[0]} to {dateKeys[dateKeys.length - 1]} · {activeTasks.length} active
          </p>
        </div>

        <div
          className="inline-flex items-center p-1 rounded-lg bg-[#13181F] border border-[#262D38]"
          role="group"
          aria-label="Chart date range"
        >
          {(
            [
              { id: '7d', label: '7D' },
              { id: '30d', label: '30D' },
              { id: '90d', label: '90D' },
              { id: '16w', label: '16W' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setRange(item.id)}
              className={`px-3 py-1 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                range === item.id
                  ? 'bg-[#10B981] text-[#052E16] font-semibold'
                  : 'text-[#8B949E] hover:text-[#E6EDF3]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Row 1: 1. Progress Momentum (6) · 2. By Skill & Category (3) · 3. Effort Share (3) */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-4 items-stretch">
        {/* Card 1: Progress Momentum */}
        <article className="md:col-span-2 lg:col-span-6 bg-[#13181F] border border-[#262D38] rounded-xl p-4 sm:p-5 flex flex-col justify-between gap-3">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="font-display text-sm font-semibold text-[#E6EDF3]">
              1. Progress Momentum
            </h3>
            <span className="text-xs font-mono text-[#6EE7B7] tabular-nums whitespace-nowrap">
              Daily % trend · {avgRate}%
            </span>
          </div>

          <div className="h-44 sm:h-48 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={trendData}
                margin={{ top: 8, right: 8, left: -22, bottom: 0 }}
                onClick={(state) => {
                  const idx =
                    typeof state?.activeTooltipIndex === 'number' ? state.activeTooltipIndex : -1;
                  const picked = trendData[idx];
                  if (picked?.dateKey) onJumpToDate(picked.dateKey);
                }}
              >
                <defs>
                  <linearGradient id="momentumGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#10B981" stopOpacity={0.45} />
                    <stop offset="100%" stopColor="#10B981" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#262D38" vertical={false} />
                <XAxis
                  dataKey="label"
                  stroke="#6E7681"
                  tick={{ fill: '#6E7681', fontSize: 10 }}
                  tickLine={false}
                  axisLine={false}
                  minTickGap={26}
                />
                <YAxis
                  domain={[0, 100]}
                  stroke="#6E7681"
                  tick={{ fill: '#6E7681', fontSize: 10 }}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(v) => `${v}%`}
                />
                <Tooltip content={<DarkTooltip suffix="%" />} />
                <Area
                  type="monotone"
                  dataKey="rate"
                  name="Completion"
                  stroke="#10B981"
                  strokeWidth={2.5}
                  fillOpacity={1}
                  fill="url(#momentumGrad)"
                  activeDot={{ r: 5, fill: '#6EE7B7', stroke: '#0B0E11', strokeWidth: 2 }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </article>

        {/* Card 2: By Skill & Category (Horizontal Capsule Tracks) */}
        <article className="lg:col-span-3 bg-[#13181F] border border-[#262D38] rounded-xl p-4 sm:p-5 flex flex-col justify-between gap-3">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="font-display text-sm font-semibold text-[#E6EDF3]">
              2. By Skill &amp; Category
            </h3>
          </div>

          {categoryStats.length === 0 ? (
            <p className="py-10 text-center text-xs text-[#6E7681]">
              Add tasks to see skill progress.
            </p>
          ) : (
            <div className="space-y-3 my-auto max-h-48 overflow-y-auto scrollbar-thin pr-1">
              {categoryStats.map((cat) => (
                <div
                  key={cat.name}
                  className="grid grid-cols-[minmax(0,72px)_1fr_auto] items-center gap-2.5"
                  title={`${cat.name}: ${cat.completed}/${cat.scheduled} (${cat.rate}%)`}
                >
                  <span className="text-xs text-[#8B949E] truncate">{cat.name}</span>
                  <div className="h-2.5 w-full rounded-full bg-[#0B0E11] overflow-hidden">
                    <div
                      className="h-full rounded-full transition-[width] duration-300"
                      style={{
                        width: `${Math.max(cat.rate, cat.completed > 0 ? 8 : 0)}%`,
                        backgroundColor: cat.color,
                      }}
                    />
                  </div>
                  <span className="text-[11px] font-mono tabular-nums text-[#8B949E] w-8 text-right">
                    {cat.rate}%
                  </span>
                </div>
              ))}
            </div>
          )}
        </article>

        {/* Card 3: Effort Share (Donut with Center "Skills" Label) */}
        <article className="lg:col-span-3 bg-[#13181F] border border-[#262D38] rounded-xl p-4 sm:p-5 flex flex-col justify-between gap-2">
          <h3 className="font-display text-sm font-semibold text-[#E6EDF3]">
            3. Effort Share
          </h3>

          {pieData.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-6 text-center">
              <div className="w-24 h-24 rounded-full border-[12px] border-[#1A212B] flex items-center justify-center">
                <span className="text-xs font-semibold text-[#6E7681]">Skills</span>
              </div>
              <p className="text-[11px] text-[#6E7681] mt-3">Check off tasks to fill</p>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2 my-auto">
              <div className="relative h-36 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={pieData}
                      dataKey="completed"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={38}
                      outerRadius={58}
                      paddingAngle={2}
                      stroke="#13181F"
                      strokeWidth={2}
                    >
                      {pieData.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip content={<DarkTooltip suffix=" check-ins" />} />
                  </PieChart>
                </ResponsiveContainer>
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <span className="text-xs font-semibold text-[#E6EDF3]">Skills</span>
                </div>
              </div>

              <div className="w-full flex flex-wrap justify-center gap-x-3 gap-y-1 text-[11px]">
                {pieData.slice(0, 5).map((entry) => (
                  <span key={entry.name} className="inline-flex items-center gap-1 text-[#8B949E]">
                    <span
                      className="w-2 h-2 rounded-sm shrink-0"
                      style={{ backgroundColor: entry.color }}
                    />
                    <span className="text-[#E6EDF3] truncate max-w-[70px]">{entry.name}</span>
                  </span>
                ))}
              </div>
            </div>
          )}
        </article>
      </div>

      {/* Row 2: 4. Skill Balance Radar (4) · 5. Day-of-Week Rhythm (4) · 6. Current vs. Best Streak (4) */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-4 items-stretch">
        {/* Card 4: Skill Balance Radar */}
        <article className="lg:col-span-4 bg-[#13181F] border border-[#262D38] rounded-xl p-4 sm:p-5 flex flex-col justify-between gap-3">
          <h3 className="font-display text-sm font-semibold text-[#E6EDF3]">
            4. Skill Balance Radar
          </h3>

          {categoryStats.length < 3 ? (
            <div className="space-y-3 py-4 my-auto">
              {categoryStats.map((c) => (
                <div key={c.name} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#E6EDF3] font-medium">{c.name}</span>
                    <span className="font-mono tabular-nums text-[#8B949E]">{c.rate}%</span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-[#0B0E11] overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${c.rate}%`, backgroundColor: c.color }}
                    />
                  </div>
                </div>
              ))}
              <p className="text-[11px] text-[#6E7681]">
                Add tasks in at least 3 categories to render the radar.
              </p>
            </div>
          ) : (
            <div className="h-48 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <RadarChart cx="50%" cy="50%" outerRadius="68%" data={categoryStats}>
                  <PolarGrid stroke="#262D38" />
                  <PolarAngleAxis dataKey="name" tick={{ fill: '#8B949E', fontSize: 10 }} />
                  <PolarRadiusAxis
                    angle={30}
                    domain={[0, 100]}
                    tick={false}
                    axisLine={false}
                  />
                  <Radar
                    name="Consistency"
                    dataKey="rate"
                    stroke="#10B981"
                    strokeWidth={2.2}
                    fill="#10B981"
                    fillOpacity={0.28}
                    dot={{ r: 3.5, fill: '#6EE7B7', strokeWidth: 0 }}
                  />
                  <Tooltip content={<DarkTooltip suffix="%" />} />
                </RadarChart>
              </ResponsiveContainer>
            </div>
          )}
        </article>

        {/* Card 5: Day-of-Week Rhythm */}
        <article className="lg:col-span-4 bg-[#13181F] border border-[#262D38] rounded-xl p-4 sm:p-5 flex flex-col justify-between gap-3">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="font-display text-sm font-semibold text-[#E6EDF3]">
              5. Day-of-Week Rhythm
            </h3>
            <span className="text-[11px] text-[#8B949E] whitespace-nowrap">Best &amp; dip days</span>
          </div>

          <div className="h-48 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={weekdayData}
                margin={{ top: 8, right: 4, left: -24, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#262D38" vertical={false} />
                <XAxis
                  dataKey="day"
                  stroke="#6E7681"
                  tick={{ fill: '#8B949E', fontSize: 10 }}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  domain={[0, 100]}
                  stroke="#6E7681"
                  tick={{ fill: '#6E7681', fontSize: 10 }}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(v) => `${v}%`}
                />
                <Tooltip content={<DarkTooltip suffix="%" />} cursor={{ fill: 'rgba(255,255,255,0.03)' }} />
                <Bar dataKey="rate" name="Completion" radius={[6, 6, 3, 3]} maxBarSize={28}>
                  {weekdayData.map((entry) => (
                    <Cell key={entry.day} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </article>

        {/* Card 6: Current vs. Best Streak (Vertical Paired Bars) */}
        <article className="md:col-span-2 lg:col-span-4 bg-[#13181F] border border-[#262D38] rounded-xl p-4 sm:p-5 flex flex-col justify-between gap-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="font-display text-sm font-semibold text-[#E6EDF3]">
              6. Current vs. Best Streak
            </h3>
            <div className="flex items-center gap-3 text-[11px] text-[#8B949E]">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-[2px] bg-[#10B981]" />
                <span>Current</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-[2px] bg-[#38BDF8]" />
                <span>Best</span>
              </span>
            </div>
          </div>

          <div className="h-48 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={taskStreakData}
                margin={{ top: 8, right: 4, left: -24, bottom: 0 }}
                barGap={4}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#262D38" vertical={false} />
                <XAxis
                  dataKey="name"
                  stroke="#6E7681"
                  tick={{ fill: '#8B949E', fontSize: 10 }}
                  tickLine={false}
                  axisLine={false}
                  interval={0}
                />
                <YAxis
                  stroke="#6E7681"
                  tick={{ fill: '#6E7681', fontSize: 10 }}
                  tickLine={false}
                  axisLine={false}
                  allowDecimals={false}
                />
                <Tooltip
                  content={<DarkTooltip suffix=" days" titleKey="fullTitle" />}
                  cursor={{ fill: 'rgba(255,255,255,0.03)' }}
                />
                <Bar dataKey="current" name="Current" fill="#10B981" radius={[4, 4, 2, 2]} maxBarSize={18} />
                <Bar dataKey="best" name="Best" fill="#38BDF8" fillOpacity={0.85} radius={[4, 4, 2, 2]} maxBarSize={18} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </article>
      </div>
    </section>
  );
}
