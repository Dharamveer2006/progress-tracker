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
import { Activity, Award, BarChart3, Flame, Target } from 'lucide-react';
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
}: {
  active?: boolean;
  label?: string;
  payload?: TooltipPayloadItem[];
  suffix?: string;
}) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="rounded-lg bg-[#0B0E11] border border-[#262D38] px-3 py-2 text-xs shadow-xl space-y-1">
      {label && <div className="font-mono text-[#E6EDF3] font-medium">{label}</div>}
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

  // 1. Daily completion momentum series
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

  // 2. Skills & Categories breakdown (rate %, check-ins, vibrant colors)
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

  // 3. Task streak comparison (current vs best)
  const taskStreakData = useMemo(() => {
    return [...activeTasks]
      .map((task) => {
        const stats = analytics.perTask[task.id];
        const spec = resolveCategoryColor(task.category, categories, task.categoryColor);
        return {
          name: task.title.length > 20 ? `${task.title.slice(0, 19)}…` : task.title,
          fullTitle: task.title,
          category: task.category,
          color: spec.swatchHex,
          current: stats?.currentStreak ?? 0,
          best: stats?.bestStreak ?? 0,
          rate30d: Math.round((stats?.completionRate30d ?? 0) * 100),
        };
      })
      .sort((a, b) => b.best - a.best || b.current - a.current)
      .slice(0, 8);
  }, [activeTasks, analytics.perTask, categories]);

  // 4. Period KPIs
  const summary = useMemo(() => {
    let completed = 0;
    let scheduled = 0;
    let perfect = 0;
    for (const d of trendData) {
      completed += d.completed;
      scheduled += d.scheduled;
      if (d.scheduled > 0 && d.completed >= d.scheduled) perfect += 1;
    }
    const rate = scheduled > 0 ? Math.round((completed / scheduled) * 100) : 0;
    const topSkill = categoryStats[0]?.name ?? '—';
    return { completed, scheduled, perfect, rate, topSkill };
  }, [trendData, categoryStats]);

  // 5. Day-of-week rhythm
  const weekdayData = useMemo(() => {
    const labels = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const palette = ['#A78BFA', '#38BDF8', '#2DD4BF', '#10B981', '#F59E0B', '#FB923C', '#FB7185'];
    const buckets = labels.map((day, idx) => ({
      day,
      color: palette[idx],
      completed: 0,
      scheduled: 0,
    }));
    for (const d of trendData) {
      const idx = new Date(`${d.dateKey}T12:00:00`).getDay();
      buckets[idx].completed += d.completed;
      buckets[idx].scheduled += d.scheduled;
    }
    return buckets.map((b) => ({
      day: b.day,
      color: b.color,
      rate: b.scheduled > 0 ? Math.min(100, Math.round((b.completed / b.scheduled) * 100)) : 0,
      completed: b.completed,
    }));
  }, [trendData]);

  if (tasks.length === 0) {
    return (
      <div className="bg-[#13181F] border border-[#262D38] rounded-xl px-6 py-16 text-center space-y-2">
        <BarChart3 className="w-8 h-8 text-[#10B981] mx-auto opacity-80" />
        <h2 className="font-display text-base font-semibold text-[#E6EDF3]">
          No analytics data yet
        </h2>
        <p className="text-xs text-[#8B949E] max-w-sm mx-auto leading-relaxed">
          Add your tasks on the Today tab and check off completions to unlock interactive trend
          charts, skill radar diagrams, and streak comparisons.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Range switcher row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-[#8B949E] font-mono tabular-nums">
          {dateKeys[0]} to {dateKeys[dateKeys.length - 1]} · {activeTasks.length} active tasks
        </p>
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

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-[#13181F] border border-[#262D38] rounded-xl p-4 space-y-1">
          <div className="flex items-center gap-1.5 text-xs text-[#8B949E]">
            <Target className="w-3.5 h-3.5 text-[#10B981]" />
            <span>Completion rate</span>
          </div>
          <p className="font-display text-2xl font-semibold text-[#6EE7B7] tabular-nums">
            {summary.rate}%
          </p>
          <p className="text-[11px] font-mono text-[#6E7681] tabular-nums">
            {summary.completed}/{summary.scheduled} done
          </p>
        </div>

        <div className="bg-[#13181F] border border-[#262D38] rounded-xl p-4 space-y-1">
          <div className="flex items-center gap-1.5 text-xs text-[#8B949E]">
            <Flame className="w-3.5 h-3.5 text-[#FB923C]" />
            <span>Current streak</span>
          </div>
          <p className="font-display text-2xl font-semibold text-[#FDBA74] tabular-nums">
            {analytics.perfectDayStreak}d
          </p>
          <p className="text-[11px] font-mono text-[#6E7681] tabular-nums">
            Best {analytics.bestPerfectDayStreak}d
          </p>
        </div>

        <div className="bg-[#13181F] border border-[#262D38] rounded-xl p-4 space-y-1">
          <div className="flex items-center gap-1.5 text-xs text-[#8B949E]">
            <Activity className="w-3.5 h-3.5 text-[#38BDF8]" />
            <span>Perfect days</span>
          </div>
          <p className="font-display text-2xl font-semibold text-[#7DD3FC] tabular-nums">
            {summary.perfect}
          </p>
          <p className="text-[11px] font-mono text-[#6E7681] tabular-nums">
            of {dateKeys.length} days
          </p>
        </div>

        <div className="bg-[#13181F] border border-[#262D38] rounded-xl p-4 space-y-1">
          <div className="flex items-center gap-1.5 text-xs text-[#8B949E]">
            <Award className="w-3.5 h-3.5 text-[#A78BFA]" />
            <span>Top skill</span>
          </div>
          <p className="font-display text-xl sm:text-2xl font-semibold text-[#C4B5FD] truncate">
            {summary.topSkill}
          </p>
          <p className="text-[11px] font-mono text-[#6E7681] tabular-nums">
            {categoryStats[0] ? `${categoryStats[0].rate}% consistency` : 'Log habits to rank'}
          </p>
        </div>
      </div>

      {/* Main Momentum Area Chart */}
      <section className="bg-[#13181F] border border-[#262D38] rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-semibold text-[#E6EDF3]">
              Progress momentum
            </h2>
            <p className="text-xs text-[#8B949E] mt-0.5">
              Daily completion rate across the selected window. Click any point to inspect that day.
            </p>
          </div>
          <span className="text-xs font-mono text-[#6EE7B7] tabular-nums">
            Avg {summary.rate}%
          </span>
        </div>

        <div className="h-56 sm:h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart
              data={trendData}
              margin={{ top: 8, right: 8, left: -18, bottom: 0 }}
              onClick={(state) => {
                const idx = typeof state?.activeTooltipIndex === 'number' ? state.activeTooltipIndex : -1;
                const picked = trendData[idx];
                if (picked?.dateKey) onJumpToDate(picked.dateKey);
              }}
            >
              <defs>
                <linearGradient id="momentumGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#10B981" stopOpacity={0.55} />
                  <stop offset="55%" stopColor="#38BDF8" stopOpacity={0.18} />
                  <stop offset="95%" stopColor="#0B0E11" stopOpacity={0.02} />
                </linearGradient>
                <linearGradient id="momentumStroke" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="#A78BFA" />
                  <stop offset="50%" stopColor="#38BDF8" />
                  <stop offset="100%" stopColor="#10B981" />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#262D38" vertical={false} />
              <XAxis
                dataKey="label"
                stroke="#6E7681"
                tick={{ fill: '#8B949E', fontSize: 11 }}
                tickLine={false}
                axisLine={{ stroke: '#262D38' }}
                minTickGap={22}
              />
              <YAxis
                domain={[0, 100]}
                stroke="#6E7681"
                tick={{ fill: '#8B949E', fontSize: 11 }}
                tickLine={false}
                axisLine={false}
                tickFormatter={(v) => `${v}%`}
              />
              <Tooltip content={<DarkTooltip suffix="%" />} />
              <Area
                type="monotone"
                dataKey="rate"
                name="Completion"
                stroke="url(#momentumStroke)"
                strokeWidth={2.5}
                fillOpacity={1}
                fill="url(#momentumGrad)"
                activeDot={{ r: 5, fill: '#39D353', stroke: '#0B0E11', strokeWidth: 2 }}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* Skills Progress Row: Colored Bars + Donut Share */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 bg-[#13181F] border border-[#262D38] rounded-xl p-5 sm:p-6 space-y-4">
          <div>
            <h2 className="font-display text-base font-semibold text-[#E6EDF3]">
              Progress by skill &amp; category
            </h2>
            <p className="text-xs text-[#8B949E] mt-0.5">
              Consistency percentage for every active category, colored to match your tags.
            </p>
          </div>

          {categoryStats.length === 0 ? (
            <p className="py-12 text-center text-xs text-[#6E7681]">
              Add active tasks to see category progress.
            </p>
          ) : (
            <div className="h-56 sm:h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={categoryStats}
                  margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#262D38" vertical={false} />
                  <XAxis
                    dataKey="name"
                    stroke="#6E7681"
                    tick={{ fill: '#E6EDF3', fontSize: 11 }}
                    tickLine={false}
                    axisLine={{ stroke: '#262D38' }}
                  />
                  <YAxis
                    domain={[0, 100]}
                    stroke="#6E7681"
                    tick={{ fill: '#8B949E', fontSize: 11 }}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(v) => `${v}%`}
                  />
                  <Tooltip content={<DarkTooltip suffix="%" />} cursor={{ fill: 'rgba(255,255,255,0.03)' }} />
                  <Bar dataKey="rate" name="Completion" radius={[6, 6, 0, 0]} maxBarSize={52}>
                    {categoryStats.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        <section className="lg:col-span-5 bg-[#13181F] border border-[#262D38] rounded-xl p-5 sm:p-6 flex flex-col justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-[#E6EDF3]">
              Effort distribution
            </h2>
            <p className="text-xs text-[#8B949E] mt-0.5">
              Share of total check-ins logged across your skills.
            </p>
          </div>

          {pieData.length === 0 ? (
            <p className="py-12 text-center text-xs text-[#6E7681]">
              Check off a task to see your effort split.
            </p>
          ) : (
            <div className="flex flex-col items-center gap-4">
              <div className="h-48 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={pieData}
                      dataKey="completed"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={48}
                      outerRadius={76}
                      paddingAngle={3}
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
              </div>

              <div className="w-full flex flex-wrap justify-center gap-x-4 gap-y-1.5 text-xs">
                {pieData.map((entry) => (
                  <span key={entry.name} className="inline-flex items-center gap-1.5 text-[#8B949E]">
                    <span
                      className="w-2.5 h-2.5 rounded-sm shrink-0"
                      style={{ backgroundColor: entry.color }}
                    />
                    <span className="text-[#E6EDF3]">{entry.name}</span>
                    <span className="font-mono tabular-nums text-[#6E7681]">
                      {entry.completed}
                    </span>
                  </span>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Radar Balance & Weekday Rhythm */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-5 bg-[#13181F] border border-[#262D38] rounded-xl p-5 sm:p-6 space-y-4">
          <div>
            <h2 className="font-display text-base font-semibold text-[#E6EDF3]">
              Skill balance radar
            </h2>
            <p className="text-xs text-[#8B949E] mt-0.5">
              Compare how evenly your habits perform across categories.
            </p>
          </div>

          {categoryStats.length < 3 ? (
            <div className="space-y-3 py-6">
              {categoryStats.map((c) => (
                <div key={c.name} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#E6EDF3] font-medium">{c.name}</span>
                    <span className="font-mono tabular-nums text-[#8B949E]">{c.rate}%</span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-[#1A212B] overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${c.rate}%`, backgroundColor: c.color }}
                    />
                  </div>
                </div>
              ))}
              <p className="text-[11px] text-[#6E7681] pt-2">
                Add tasks in at least 3 categories to render the radar web.
              </p>
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <RadarChart cx="50%" cy="50%" outerRadius="72%" data={categoryStats}>
                  <PolarGrid stroke="#262D38" />
                  <PolarAngleAxis dataKey="name" tick={{ fill: '#E6EDF3', fontSize: 11 }} />
                  <PolarRadiusAxis
                    angle={30}
                    domain={[0, 100]}
                    tick={{ fill: '#6E7681', fontSize: 10 }}
                    tickFormatter={(v) => `${v}%`}
                  />
                  <Radar
                    name="Consistency"
                    dataKey="rate"
                    stroke="#38BDF8"
                    strokeWidth={2}
                    fill="#10B981"
                    fillOpacity={0.32}
                  />
                  <Tooltip content={<DarkTooltip suffix="%" />} />
                </RadarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        <section className="lg:col-span-7 bg-[#13181F] border border-[#262D38] rounded-xl p-5 sm:p-6 space-y-4">
          <div>
            <h2 className="font-display text-base font-semibold text-[#E6EDF3]">
              Day-of-week rhythm
            </h2>
            <p className="text-xs text-[#8B949E] mt-0.5">
              Spot your strongest days and weekly dip points at a glance.
            </p>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={weekdayData}
                margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#262D38" vertical={false} />
                <XAxis
                  dataKey="day"
                  stroke="#6E7681"
                  tick={{ fill: '#E6EDF3', fontSize: 11 }}
                  tickLine={false}
                  axisLine={{ stroke: '#262D38' }}
                />
                <YAxis
                  domain={[0, 100]}
                  stroke="#6E7681"
                  tick={{ fill: '#8B949E', fontSize: 11 }}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(v) => `${v}%`}
                />
                <Tooltip content={<DarkTooltip suffix="%" />} cursor={{ fill: 'rgba(255,255,255,0.03)' }} />
                <Bar dataKey="rate" name="Completion" radius={[6, 6, 0, 0]} maxBarSize={44}>
                  {weekdayData.map((entry) => (
                    <Cell key={entry.day} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Task Streak Comparison */}
      <section className="bg-[#13181F] border border-[#262D38] rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-semibold text-[#E6EDF3]">
              Task streak comparison
            </h2>
            <p className="text-xs text-[#8B949E] mt-0.5">
              Current streak vs. all-time best streak across your top active tasks.
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs text-[#8B949E]">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#10B981]" />
              <span>Current</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#A78BFA]" />
              <span>Best</span>
            </span>
          </div>
        </div>

        <div className="h-64 sm:h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={taskStreakData}
              layout="vertical"
              margin={{ top: 4, right: 12, left: 0, bottom: 0 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#262D38" horizontal={false} />
              <XAxis
                type="number"
                stroke="#6E7681"
                tick={{ fill: '#8B949E', fontSize: 11 }}
                tickLine={false}
                axisLine={{ stroke: '#262D38' }}
                allowDecimals={false}
              />
              <YAxis
                type="category"
                dataKey="name"
                width={isNarrow ? 88 : 128}
                stroke="#6E7681"
                tick={{ fill: '#E6EDF3', fontSize: isNarrow ? 10 : 11 }}
                tickLine={false}
                axisLine={false}
              />
              <Tooltip content={<DarkTooltip suffix=" days" />} cursor={{ fill: 'rgba(255,255,255,0.03)' }} />
              <Bar dataKey="current" name="Current streak" fill="#10B981" radius={[0, 4, 4, 0]} barSize={12} />
              <Bar dataKey="best" name="Best streak" fill="#A78BFA" radius={[0, 4, 4, 0]} barSize={12} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>
    </div>
  );
}
