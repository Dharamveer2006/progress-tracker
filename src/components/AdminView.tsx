import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckSquare,
  Database,
  Loader2,
  MessageSquare,
  RefreshCw,
  Search,
  ShieldCheck,
  Users,
} from 'lucide-react';
import type { AdminOverviewResponse, AdminUserDetail, AdminUserSummary } from '../lib/sqlSync';
import {
  fetchAdminOverview,
  fetchAdminUserDetail,
  SqlUnavailableError,
} from '../lib/sqlSync';
import {
  fetchFirestoreAdminOverview,
  fetchFirestoreAdminUserDetail,
} from '../lib/cloudAdmin';

function formatRelativeDate(iso: string | null): string {
  if (!iso) return 'Never';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Unknown';
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function AdminView() {
  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');

  const [selectedDetail, setSelectedDetail] = useState<AdminUserDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [usingFirestore, setUsingFirestore] = useState(false);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchAdminOverview();
      setUsingFirestore(false);
      setOverview(data);
    } catch (err) {
      if (err instanceof SqlUnavailableError) {
        try {
          const fsData = await fetchFirestoreAdminOverview();
          setUsingFirestore(true);
          setOverview(fsData);
          return;
        } catch (fsErr) {
          setError(fsErr instanceof Error ? fsErr.message : 'Unable to load user directory.');
          return;
        }
      }
      setError(err instanceof Error ? err.message : 'Unable to load user directory.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const handleOpenUser = async (target: Pick<AdminUserSummary, 'id' | 'uid'>) => {
    setDetailLoading(true);
    setDetailError(null);
    try {
      if (usingFirestore) {
        const detail = await fetchFirestoreAdminUserDetail(target.uid);
        if (!detail) {
          setDetailError('User profile not found.');
          return;
        }
        setSelectedDetail(detail);
        return;
      }
      const detail = await fetchAdminUserDetail(target.id);
      setSelectedDetail(detail);
    } catch (err) {
      if (err instanceof SqlUnavailableError) {
        try {
          const detail = await fetchFirestoreAdminUserDetail(target.uid);
          if (!detail) {
            setDetailError('User profile not found.');
            return;
          }
          setUsingFirestore(true);
          setSelectedDetail(detail);
          return;
        } catch (fsErr) {
          setDetailError(fsErr instanceof Error ? fsErr.message : 'Unable to load user data.');
          return;
        }
      }
      setDetailError(err instanceof Error ? err.message : 'Unable to load user data.');
    } finally {
      setDetailLoading(false);
    }
  };

  const filteredUsers = useMemo(() => {
    if (!overview) return [];
    const q = query.trim().toLowerCase();
    if (!q) return overview.users;
    return overview.users.filter(
      (u) =>
        u.email.toLowerCase().includes(q) ||
        u.displayName.toLowerCase().includes(q),
    );
  }, [overview, query]);

  if (selectedDetail) {
    const { user: u, tasks, backups, recentCompletionDays, coachMessages } = selectedDetail;
    return (
      <section className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setSelectedDetail(null)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#13181F] hover:bg-[#1A212B] border border-[#262D38] text-xs font-medium text-[#E6EDF3] transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to all users</span>
          </button>

          <button
            type="button"
            onClick={() => void handleOpenUser(u)}
            disabled={detailLoading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#13181F] hover:bg-[#1A212B] border border-[#262D38] text-xs font-medium text-[#8B949E] hover:text-[#E6EDF3] transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${detailLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>

        <div className="bg-[#13181F] border border-[#262D38] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            {u.photoUrl ? (
              <img
                src={u.photoUrl}
                alt={u.displayName}
                referrerPolicy="no-referrer"
                className="w-10 h-10 rounded-full object-cover shrink-0 border border-[#262D38]"
              />
            ) : (
              <div className="w-10 h-10 rounded-full bg-[#10B981]/15 border border-[#10B981]/30 flex items-center justify-center text-sm font-semibold text-[#6EE7B7] shrink-0">
                {(u.displayName || u.email || 'U')[0].toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <h2 className="font-display text-base font-semibold text-[#E6EDF3] truncate">
                {u.displayName}
              </h2>
              <p className="text-xs text-[#8B949E] truncate">{u.email}</p>
            </div>
          </div>

          <div className="flex flex-wrap gap-4 text-xs text-[#8B949E]">
            <div>
              <span className="text-[#E6EDF3] font-semibold tabular-nums">{u.taskCount}</span> tasks
            </div>
            <div>
              <span className="text-[#E6EDF3] font-semibold tabular-nums">{u.completionDayCount}</span> active days
            </div>
            <div>
              <span className="text-[#E6EDF3] font-semibold tabular-nums">{u.backupCount}</span> backups
            </div>
            <div>
              <span className="text-[#E6EDF3] font-semibold tabular-nums">{u.chatMessageCount}</span> messages
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-[#13181F] border border-[#262D38] rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#262D38] flex items-center justify-between">
              <h3 className="font-display text-sm font-semibold text-[#E6EDF3]">Saved Tasks</h3>
              <span className="text-xs text-[#6E7681] tabular-nums">{tasks.length}</span>
            </div>
            {tasks.length === 0 ? (
              <p className="px-5 py-8 text-xs text-[#8B949E] text-center">No tasks saved yet.</p>
            ) : (
              <div className="divide-y divide-[#262D38] max-h-80 overflow-y-auto scrollbar-thin">
                {tasks.map((task) => (
                  <div key={task.id || task.title} className="px-5 py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm text-[#E6EDF3] truncate">{task.title}</p>
                      <p className="text-[11px] text-[#8B949E]">
                        {task.category} · {task.frequency}
                        {task.target ? ` · ${task.target}` : ''}
                      </p>
                    </div>
                    {task.archived && (
                      <span className="text-[11px] text-[#F59E0B] shrink-0">Paused</span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-[#13181F] border border-[#262D38] rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#262D38] flex items-center justify-between">
              <h3 className="font-display text-sm font-semibold text-[#E6EDF3]">Backup History</h3>
              <span className="text-xs text-[#6E7681] tabular-nums">{backups.length}</span>
            </div>
            {backups.length === 0 ? (
              <p className="px-5 py-8 text-xs text-[#8B949E] text-center">No backups created yet.</p>
            ) : (
              <div className="divide-y divide-[#262D38] max-h-80 overflow-y-auto scrollbar-thin">
                {backups.map((b) => (
                  <div key={b.id} className="px-5 py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm text-[#E6EDF3] truncate">{b.label}</p>
                      <p className="text-[11px] text-[#8B949E]">
                        {b.taskCount} tasks · {b.completionDayCount} days · {b.trigger}
                      </p>
                    </div>
                    <span className="text-[11px] text-[#6E7681] shrink-0">
                      {formatRelativeDate(b.createdAt)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-[#13181F] border border-[#262D38] rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#262D38]">
              <h3 className="font-display text-sm font-semibold text-[#E6EDF3]">Recent Activity</h3>
            </div>
            {recentCompletionDays.length === 0 ? (
              <p className="px-5 py-8 text-xs text-[#8B949E] text-center">No completions recorded yet.</p>
            ) : (
              <div className="divide-y divide-[#262D38] max-h-64 overflow-y-auto scrollbar-thin">
                {recentCompletionDays.map((day) => (
                  <div key={day.date} className="px-5 py-2.5 flex items-center justify-between text-xs">
                    <span className="font-mono text-[#E6EDF3]">{day.date}</span>
                    <span className="text-[#6EE7B7] tabular-nums">{day.completedCount} completed</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-[#13181F] border border-[#262D38] rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#262D38] flex items-center justify-between">
              <h3 className="font-display text-sm font-semibold text-[#E6EDF3]">Stride History</h3>
              <span className="text-xs text-[#6E7681] tabular-nums">{coachMessages.length}</span>
            </div>
            {coachMessages.length === 0 ? (
              <p className="px-5 py-8 text-xs text-[#8B949E] text-center">No chat messages saved yet.</p>
            ) : (
              <div className="divide-y divide-[#262D38] max-h-64 overflow-y-auto scrollbar-thin">
                {coachMessages.slice(-12).map((m) => (
                  <div key={m.id} className="px-5 py-2.5 space-y-1">
                    <div className="flex items-center justify-between text-[11px] text-[#6E7681]">
                      <span className="font-medium uppercase text-[#8B949E]">{m.role}</span>
                      <span>{formatRelativeDate(m.timestamp)}</span>
                    </div>
                    <p className="text-xs text-[#E6EDF3] line-clamp-2">{m.text}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="w-5 h-5 text-[#10B981] shrink-0" />
          <div>
            <h1 className="font-display text-xl font-semibold tracking-tight text-[#E6EDF3]">
              Admin Console
            </h1>
            <p className="text-xs text-[#8B949E]">
              Private overview across all registered accounts. Regular users only ever see their own data.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void loadOverview()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#13181F] hover:bg-[#1A212B] border border-[#262D38] text-xs font-medium text-[#E6EDF3] transition-colors cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {error && (
        <div className="rounded-lg bg-[#EF4444]/10 border border-[#EF4444]/30 px-4 py-3 text-xs text-[#FCA5A5]">
          {error}
        </div>
      )}

      {detailError && (
        <div className="rounded-lg bg-[#EF4444]/10 border border-[#EF4444]/30 px-4 py-3 text-xs text-[#FCA5A5]">
          {detailError}
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-[#13181F] border border-[#262D38] rounded-xl p-4 space-y-1">
          <div className="flex items-center gap-1.5 text-xs text-[#8B949E]">
            <Users className="w-3.5 h-3.5 text-[#10B981]" />
            <span>Users</span>
          </div>
          <p className="font-display text-2xl font-semibold text-[#E6EDF3] tabular-nums">
            {overview?.totals.totalUsers ?? '—'}
          </p>
        </div>

        <div className="bg-[#13181F] border border-[#262D38] rounded-xl p-4 space-y-1">
          <div className="flex items-center gap-1.5 text-xs text-[#8B949E]">
            <CheckSquare className="w-3.5 h-3.5 text-[#10B981]" />
            <span>Saved Tasks</span>
          </div>
          <p className="font-display text-2xl font-semibold text-[#E6EDF3] tabular-nums">
            {overview?.totals.totalTasks ?? '—'}
          </p>
        </div>

        <div className="bg-[#13181F] border border-[#262D38] rounded-xl p-4 space-y-1">
          <div className="flex items-center gap-1.5 text-xs text-[#8B949E]">
            <Database className="w-3.5 h-3.5 text-[#10B981]" />
            <span>Backups</span>
          </div>
          <p className="font-display text-2xl font-semibold text-[#E6EDF3] tabular-nums">
            {overview?.totals.totalBackups ?? '—'}
          </p>
        </div>

        <div className="bg-[#13181F] border border-[#262D38] rounded-xl p-4 space-y-1">
          <div className="flex items-center gap-1.5 text-xs text-[#8B949E]">
            <MessageSquare className="w-3.5 h-3.5 text-[#10B981]" />
            <span>Stride Chats</span>
          </div>
          <p className="font-display text-2xl font-semibold text-[#E6EDF3] tabular-nums">
            {overview?.totals.totalChatMessages ?? '—'}
          </p>
        </div>
      </div>

      <div className="space-y-3">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[#6E7681] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter users by name or email…"
            aria-label="Filter users"
            className="w-full sm:max-w-sm pl-9 pr-3 py-2 rounded-lg bg-[#13181F] border border-[#262D38] focus:border-[#10B981] focus:outline-none text-xs text-[#E6EDF3] placeholder:text-[#6E7681]"
          />
        </div>

        <div className="bg-[#13181F] border border-[#262D38] rounded-xl overflow-hidden">
          {loading ? (
            <div className="px-6 py-12 flex items-center justify-center gap-2 text-xs text-[#8B949E]">
              <Loader2 className="w-4 h-4 animate-spin text-[#10B981]" />
              <span>Loading users…</span>
            </div>
          ) : filteredUsers.length === 0 ? (
            <p className="px-6 py-12 text-center text-xs text-[#8B949E]">
              {overview && overview.users.length > 0 ? 'No matching users found.' : 'No registered users yet.'}
            </p>
          ) : (
            <div className="divide-y divide-[#262D38]">
              {filteredUsers.map((u) => (
                <button
                  key={u.uid || u.id}
                  type="button"
                  onClick={() => void handleOpenUser(u)}
                  disabled={detailLoading}
                  className="w-full text-left px-4 sm:px-5 py-3.5 hover:bg-[#1A212B]/60 transition-colors flex flex-wrap items-center justify-between gap-3 cursor-pointer disabled:opacity-60"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {u.photoUrl ? (
                      <img
                        src={u.photoUrl}
                        alt={u.displayName}
                        referrerPolicy="no-referrer"
                        className="w-8 h-8 rounded-full object-cover shrink-0 border border-[#262D38]"
                      />
                    ) : (
                      <div className="w-8 h-8 rounded-full bg-[#10B981]/15 border border-[#10B981]/30 flex items-center justify-center text-xs font-semibold text-[#6EE7B7] shrink-0">
                        {(u.displayName || u.email || 'U')[0].toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#E6EDF3] truncate">{u.displayName}</p>
                      <p className="text-xs text-[#8B949E] truncate">{u.email}</p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-4 text-xs text-[#8B949E]">
                    <span>
                      <strong className="text-[#E6EDF3] tabular-nums">{u.taskCount}</strong> tasks
                    </span>
                    <span>
                      <strong className="text-[#E6EDF3] tabular-nums">{u.completionDayCount}</strong> days
                    </span>
                    <span>
                      <strong className="text-[#E6EDF3] tabular-nums">{u.backupCount}</strong> backups
                    </span>
                    <span className="text-[11px] text-[#6E7681]">
                      {formatRelativeDate(u.lastSavedAt || u.updatedAt)}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
