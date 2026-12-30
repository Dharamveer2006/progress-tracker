import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import {
  Archive,
  ArchiveRestore,
  ArrowDown,
  ArrowUp,
  BarChart2,
  Calendar,
  CalendarDays,
  Check,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Database,
  LogOut,
  MessageSquare,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  SlidersHorizontal,
  Tag,
  Trash2,
  Trophy,
} from 'lucide-react';
import type {
  ActiveView,
  AppSnapshot,
  CategoryColorId,
  CategoryTag,
  CoachAction,
  CoachActionResult,
  CoachMessage,
  CoachTaskTweak,
  Competition,
  CompetitionSharedTask,
  ScheduleFilter,
  StatusFilter,
  Task,
  TaskCategory,
  ToastItem,
} from './types';
import {
  DAY_LABELS_SHORT,
  MAX_CATEGORIES,
  MAX_COACH_MESSAGES,
  MAX_NOTES_LEN,
  MAX_TARGET_LEN,
  MAX_TITLE_LEN,
} from './types';
import {
  DEFAULT_CATEGORIES,
  isValidCategoryColor,
  makeCategoryId,
  mergeCategoriesWithTasks,
  normalizeCategoryName,
} from './lib/categories';
import {
  formatDisplayDate,
  getDayOfWeek,
  getTodayKey,
  isValidDateKey,
  shiftDateKey,
} from './lib/date';
import {
  computeOverallAnalytics,
  formatFrequencyLabel,
  getDayCompletionSummary,
  isTaskScheduledOnDate,
} from './lib/streaks';
import { createSeedSnapshot } from './lib/seed';
import { localStorageRepository } from './lib/repository';
import { auth } from './lib/firebase';
import {
  backupSnapshotToCloud,
  deleteAllUserCloudData,
  ensureUserProfile,
  fetchCloudBackupMeta,
  loadCoachHistory,
  restoreSnapshotFromCloud,
  saveCoachHistory,
} from './lib/cloudSync';
import {
  buildStatsSnapshot,
  createCompetition,
  deleteCompetition,
  endCompetition,
  extractCompetitionCode,
  fetchCompetitionById,
  inviteEmailToCompetition,
  joinCompetition,
  leaveCompetition,
  normalizeInviteEmail,
  subscribeMyCompetitions,
  syncMyStatsToCompetitions,
  toggleCompetitionLinkJoin,
} from './lib/competitions';
import { AppLogo } from './components/AppLogo';
import { AuthGate } from './components/AuthGate';
import { CategoryBadge } from './components/CategoryBadge';
import { CategoryManagerModal } from './components/CategoryManagerModal';
import { CompeteView } from './components/CompeteView';
import { DatePickerPopover } from './components/DatePickerPopover';
import { StreakCard } from './components/StreakCard';
import { TaskModal } from './components/TaskModal';
import type { TaskDraft } from './components/TaskModal';
import { CoachDrawer } from './components/CoachDrawer';
import { AnalyticsView } from './components/AnalyticsView';
import { CalendarView } from './components/CalendarView';
import { DataView } from './components/DataView';
import { ConfirmDialog } from './components/ConfirmDialog';
import { ToastStack } from './components/ToastStack';
import backdropImg from './assets/images/progress_dark_backdrop_1798658321453.jpg';

const PENDING_COMPETE_STORAGE_KEY = 'progress_tracker_pending_compete';
const SHARE_TASKS_STORAGE_KEY = 'progress_tracker_share_tasks';

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName.toLowerCase();
  return tag === 'input' || tag === 'textarea' || tag === 'select' || target.isContentEditable;
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);

  const [todayKey, setTodayKey] = useState<string>(() => getTodayKey());
  const [selectedDate, setSelectedDate] = useState<string>(() => getTodayKey());
  const [activeView, setActiveView] = useState<ActiveView>('today');

  const [snapshot, setSnapshot] = useState<AppSnapshot>({
    schemaVersion: 1,
    tasks: [],
    completions: {},
    seeded: false,
  });

  // Filters
  const [scheduleFilter, setScheduleFilter] = useState<ScheduleFilter>('scheduled');
  const [categoryFilter, setCategoryFilter] = useState<TaskCategory | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showFilters, setShowFilters] = useState(false);

  // Modals / Popovers / Drawer / Row Menu
  const [datePickerOpen, setDatePickerOpen] = useState(false);
  const [openMenuTaskId, setOpenMenuTaskId] = useState<string | null>(null);
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [categoryManagerOpen, setCategoryManagerOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [coachOpen, setCoachOpen] = useState(false);
  const [confirmState, setConfirmState] = useState<
    | { kind: 'reset-demo' }
    | { kind: 'restore-cloud' }
    | { kind: 'delete-all' }
    | { kind: 'end-competition'; competition: Competition }
    | { kind: 'leave-competition'; competition: Competition }
    | { kind: 'delete-competition'; competition: Competition }
    | null
  >(null);

  // Cloud & AI Coach
  const [cloudBusy, setCloudBusy] = useState<'backup' | 'restore' | 'delete-all' | null>(null);
  const [lastCloudBackupAt, setLastCloudBackupAt] = useState<string | undefined>(undefined);
  const [coachMessages, setCoachMessages] = useState<CoachMessage[]>([]);
  const [coachHistoryLoading, setCoachHistoryLoading] = useState(false);

  // Competitions (Gmail invites + shareable link)
  const [joinedCompetitions, setJoinedCompetitions] = useState<Competition[]>([]);
  const [pendingInvites, setPendingInvites] = useState<Competition[]>([]);
  const [competitionListenerError, setCompetitionListenerError] = useState<string | null>(null);
  const [focusCompetitionId, setFocusCompetitionId] = useState<string | null>(null);
  const [shareTasksInCompetitions, setShareTasksInCompetitions] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    try {
      const saved = window.localStorage.getItem(SHARE_TASKS_STORAGE_KEY);
      return saved === 'false' ? false : true;
    } catch {
      return true;
    }
  });
  const [incomingLinkCode, setIncomingLinkCode] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    try {
      const fromUrl = new URLSearchParams(window.location.search).get('compete');
      const valid = fromUrl ? extractCompetitionCode(fromUrl) : null;
      if (valid) {
        window.sessionStorage.setItem(PENDING_COMPETE_STORAGE_KEY, valid);
        return valid;
      }
      const saved = window.sessionStorage.getItem(PENDING_COMPETE_STORAGE_KEY);
      return saved ? extractCompetitionCode(saved) : null;
    } catch {
      return null;
    }
  });
  const lastSyncedStatsSigRef = useRef<string>('');
  const snapshotRef = useRef<AppSnapshot>(snapshot);
  useEffect(() => {
    snapshotRef.current = snapshot;
  }, [snapshot]);

  // Toasts & streak celebration
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [celebratingStreak, setCelebratingStreak] = useState(false);
  const celebrateTimerRef = useRef<number | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const datePickerAnchorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    return () => {
      if (celebrateTimerRef.current) {
        window.clearTimeout(celebrateTimerRef.current);
      }
    };
  }, []);

  const pushToast = useCallback(
    (
      message: string,
      tone: ToastItem['tone'] = 'info',
      action?: { label: string; onAction: () => void },
    ) => {
      const id = makeId('toast');
      setToasts((prev) => [
        ...prev.slice(-3),
        { id, message, tone, actionLabel: action?.label, onAction: action?.onAction },
      ]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, action ? 6000 : 3800);
    },
    [],
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Close open task action menu when clicking elsewhere or pressing Escape
  useEffect(() => {
    if (!openMenuTaskId) return;
    const handleClick = () => setOpenMenuTaskId(null);
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenuTaskId(null);
    };
    window.addEventListener('click', handleClick);
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('click', handleClick);
      window.removeEventListener('keydown', handleKey);
    };
  }, [openMenuTaskId]);

  // Keep todayKey fresh if app remains open past local midnight
  useEffect(() => {
    const checkDate = () => {
      const current = getTodayKey();
      setTodayKey((prev) => {
        if (prev !== current) {
          setSelectedDate((sel) => (sel === prev ? current : sel));
          return current;
        }
        return prev;
      });
    };
    const interval = window.setInterval(checkDate, 60_000);
    window.addEventListener('focus', checkDate);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', checkDate);
    };
  }, []);

  // Firebase Auth listener & local hydration
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);

      if (!nextUser) {
        setSnapshot({
          schemaVersion: 1,
          tasks: [],
          completions: {},
          seeded: false,
        });
        setCoachMessages([]);
        setLastCloudBackupAt(undefined);
        setJoinedCompetitions([]);
        setPendingInvites([]);
        setCompetitionListenerError(null);
        setFocusCompetitionId(null);
        lastSyncedStatsSigRef.current = '';
        return;
      }

      const loaded = localStorageRepository.load(nextUser.uid);
      if (loaded) {
        setSnapshot(loaded);
        setLastCloudBackupAt(loaded.lastCloudBackupAt);
      } else {
        const seed = createSeedSnapshot();
        localStorageRepository.save(nextUser.uid, seed);
        setSnapshot(seed);
        setLastCloudBackupAt(undefined);
      }

      setCoachHistoryLoading(true);
      void (async () => {
        try {
          await ensureUserProfile(nextUser);
          const [meta, history] = await Promise.all([
            fetchCloudBackupMeta(nextUser),
            loadCoachHistory(nextUser),
          ]);
          if (meta?.savedAt) {
            setLastCloudBackupAt(meta.savedAt);
          }
          setCoachMessages(history);
        } catch (err) {
          console.error('Initial cloud sync check failed:', err);
        } finally {
          setCoachHistoryLoading(false);
        }
      })();
    });

    return unsubscribe;
  }, []);

  const commitSnapshot = useCallback(
    (updater: (prev: AppSnapshot) => AppSnapshot) => {
      setSnapshot((prev) => {
        const next = updater(prev);
        if (user) {
          localStorageRepository.save(user.uid, next);
        }
        return next;
      });
    },
    [user],
  );

  // Derived lifestyle categories
  const categories = useMemo(
    () => mergeCategoriesWithTasks(snapshot.categories, snapshot.tasks),
    [snapshot.categories, snapshot.tasks],
  );

  // Derived analytics
  const analytics = useMemo(
    () => computeOverallAnalytics(snapshot.tasks, snapshot.completions, todayKey, 16),
    [snapshot.tasks, snapshot.completions, todayKey],
  );

  const selectedDaySummary = useMemo(
    () => getDayCompletionSummary(snapshot.tasks, snapshot.completions, selectedDate),
    [snapshot.tasks, snapshot.completions, selectedDate],
  );

  const todaySummary = useMemo(
    () => getDayCompletionSummary(snapshot.tasks, snapshot.completions, todayKey),
    [snapshot.tasks, snapshot.completions, todayKey],
  );

  const myCompetitionStats = useMemo(
    () =>
      buildStatsSnapshot(
        analytics,
        todaySummary,
        todayKey,
        snapshot.tasks,
        snapshot.completions,
        shareTasksInCompetitions,
      ),
    [analytics, todaySummary, todayKey, snapshot.tasks, snapshot.completions, shareTasksInCompetitions],
  );

  const handleToggleShareTasks = useCallback(
    (enabled: boolean) => {
      setShareTasksInCompetitions(enabled);
      try {
        window.localStorage.setItem(SHARE_TASKS_STORAGE_KEY, String(enabled));
      } catch {
        // ignore storage errors
      }
      pushToast(
        enabled
          ? 'Your active tasks & progress will be shared in competitions.'
          : 'Your task titles are now hidden from competitors.',
        'info',
      );
    },
    [pushToast],
  );

  const handleCopyTaskFromFriend = useCallback(
    (sharedTask: CompetitionSharedTask, fromPlayerName: string) => {
      const cleanTitle = sharedTask.title.trim().slice(0, MAX_TITLE_LEN);
      if (!cleanTitle) return;
      const alreadyExists = snapshotRef.current.tasks.some(
        (t) => !t.archived && t.title.trim().toLowerCase() === cleanTitle.toLowerCase(),
      );
      if (alreadyExists) {
        pushToast(`"${cleanTitle}" is already in your tasks.`, 'info');
        return;
      }
      const nowIso = new Date().toISOString();
      commitSnapshot((prev) => {
        const list = mergeCategoriesWithTasks(prev.categories, prev.tasks);
        const catClean = normalizeCategoryName(sharedTask.category || '');
        const existingCat = list.find((c) => c.name.toLowerCase() === catClean.toLowerCase());
        let nextCategories = list;
        let chosenCat = existingCat || list[0] || DEFAULT_CATEGORIES[0];
        if (!existingCat && catClean && list.length < MAX_CATEGORIES) {
          chosenCat = {
            id: makeCategoryId(catClean),
            name: catClean,
            color: 'emerald',
            isDefault: false,
          };
          nextCategories = [...list, chosenCat];
        }
        const newTask: Task = {
          id: makeId('task'),
          title: cleanTitle,
          category: chosenCat.name,
          categoryColor: chosenCat.color,
          frequency: 'daily',
          customDays: [0, 1, 2, 3, 4, 5, 6],
          archived: false,
          sortOrder: prev.tasks.length,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        return {
          ...prev,
          categories: nextCategories,
          tasks: [...prev.tasks, newTask],
        };
      });
      pushToast(`Added "${cleanTitle}" from ${fromPlayerName}!`, 'success');
    },
    [commitSnapshot, pushToast],
  );

  // Subscribe to user's competitions & Gmail invites once authenticated
  useEffect(() => {
    if (!user) return;
    setCompetitionListenerError(null);
    const unsub = subscribeMyCompetitions(
      user,
      ({ joined, invites }) => {
        setJoinedCompetitions(joined);
        setPendingInvites(invites);
        setCompetitionListenerError(null);
      },
      (err) => {
        const msg = err instanceof Error ? err.message : 'Unable to sync competitions right now.';
        setCompetitionListenerError(msg);
      },
    );
    return unsub;
  }, [user]);

  // If user opened a shareable ?compete=<code> link, switch straight to Compete after sign-in
  useEffect(() => {
    if (user && incomingLinkCode) {
      setActiveView('compete');
    }
  }, [user, incomingLinkCode]);

  const handleConsumeIncomingLinkCode = useCallback(() => {
    setIncomingLinkCode(null);
    try {
      window.sessionStorage.removeItem(PENDING_COMPETE_STORAGE_KEY);
      const url = new URL(window.location.href);
      if (url.searchParams.has('compete')) {
        url.searchParams.delete('compete');
        window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
      }
    } catch {
      // ignore history API issues
    }
  }, []);

  const handleSyncMyStats = useCallback(
    async (explicitIds?: string[]) => {
      if (!user) return;
      const ids =
        explicitIds ??
        joinedCompetitions.filter((c) => c.status === 'active').map((c) => c.id);
      if (ids.length === 0) return;
      await syncMyStatsToCompetitions(user, ids, myCompetitionStats);
      lastSyncedStatsSigRef.current = `${ids.slice().sort().join(',')}|${JSON.stringify(myCompetitionStats)}`;
    },
    [user, joinedCompetitions, myCompetitionStats],
  );

  // Debounced auto-sync to live leaderboards when tasks/completions change (skips no-op writes)
  useEffect(() => {
    if (!user) return;
    const activeIds = joinedCompetitions
      .filter((c) => c.status === 'active')
      .map((c) => c.id)
      .sort();
    if (activeIds.length === 0) return;

    const sig = `${activeIds.join(',')}|${JSON.stringify(myCompetitionStats)}`;
    if (sig === lastSyncedStatsSigRef.current) return;

    const timer = window.setTimeout(() => {
      lastSyncedStatsSigRef.current = sig;
      void syncMyStatsToCompetitions(user, activeIds, myCompetitionStats);
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [user, joinedCompetitions, myCompetitionStats]);

  const progressPct =
    selectedDaySummary.total > 0
      ? Math.round((selectedDaySummary.completed / selectedDaySummary.total) * 100)
      : 0;

  // Filtered & sorted task list
  const visibleTasks = useMemo(() => {
    const sorted = [...snapshot.tasks].sort((a, b) => a.sortOrder - b.sortOrder);
    const q = searchQuery.trim().toLowerCase();

    return sorted.filter((task) => {
      if (scheduleFilter === 'archived') {
        if (!task.archived) return false;
      } else {
        if (task.archived) return false;
        if (scheduleFilter === 'scheduled' && !isTaskScheduledOnDate(task, selectedDate)) {
          return false;
        }
      }

      if (categoryFilter !== 'all' && task.category !== categoryFilter) {
        return false;
      }

      const isDone = Boolean(snapshot.completions[selectedDate]?.[task.id]);
      if (statusFilter === 'completed' && !isDone) return false;
      if (statusFilter === 'pending' && isDone) return false;

      if (q) {
        const haystack = `${task.title} ${task.category} ${task.target || ''} ${task.notes || ''}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }

      return true;
    });
  }, [snapshot.tasks, snapshot.completions, scheduleFilter, selectedDate, categoryFilter, statusFilter, searchQuery]);

  // Global keyboard shortcuts (N, /, ArrowLeft, ArrowRight)
  useEffect(() => {
    if (!user) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (taskModalOpen || categoryManagerOpen || confirmState !== null) return;
      if (isTypingTarget(e.target)) return;

      if (e.key === 'n' || e.key === 'N') {
        e.preventDefault();
        setEditingTask(null);
        setTaskModalOpen(true);
      } else if (e.key === '/') {
        e.preventDefault();
        setActiveView('today');
        window.setTimeout(() => searchInputRef.current?.focus(), 20);
      } else if (
        e.key === 'ArrowLeft' &&
        !coachOpen &&
        !datePickerOpen &&
        (activeView === 'today' || activeView === 'calendar')
      ) {
        setSelectedDate((prev) => shiftDateKey(prev, -1));
      } else if (
        e.key === 'ArrowRight' &&
        !coachOpen &&
        !datePickerOpen &&
        (activeView === 'today' || activeView === 'calendar')
      ) {
        setSelectedDate((prev) => (prev < todayKey ? shiftDateKey(prev, 1) : prev));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [user, activeView, taskModalOpen, categoryManagerOpen, confirmState, coachOpen, datePickerOpen, todayKey]);

  // Handlers
  const handleToggleCompletionForDate = useCallback(
    (dateKey: string, taskId: string) => {
      if (dateKey > todayKey) return;
      const wasPerfectToday =
        dateKey === todayKey &&
        getDayCompletionSummary(snapshot.tasks, snapshot.completions, todayKey).isPerfect;

      const dayEntry = { ...(snapshot.completions[dateKey] || {}) };
      if (dayEntry[taskId]) {
        delete dayEntry[taskId];
      } else {
        dayEntry[taskId] = true;
      }
      const nextCompletions = { ...snapshot.completions };
      if (Object.keys(dayEntry).length > 0) {
        nextCompletions[dateKey] = dayEntry;
      } else {
        delete nextCompletions[dateKey];
      }

      commitSnapshot((prev) => {
        const entry = { ...(prev.completions[dateKey] || {}) };
        if (entry[taskId]) {
          delete entry[taskId];
        } else {
          entry[taskId] = true;
        }
        const updated = { ...prev.completions };
        if (Object.keys(entry).length > 0) {
          updated[dateKey] = entry;
        } else {
          delete updated[dateKey];
        }
        return { ...prev, completions: updated };
      });

      if (dateKey === todayKey && !wasPerfectToday) {
        const nextSummary = getDayCompletionSummary(snapshot.tasks, nextCompletions, todayKey);
        if (nextSummary.isPerfect) {
          const nextAnalytics = computeOverallAnalytics(snapshot.tasks, nextCompletions, todayKey, 16);
          setCelebratingStreak(true);
          if (celebrateTimerRef.current) {
            window.clearTimeout(celebrateTimerRef.current);
          }
          celebrateTimerRef.current = window.setTimeout(() => {
            setCelebratingStreak(false);
          }, 900);
          const count = nextAnalytics.perfectDayStreak;
          pushToast(`Perfect day! Streak at ${count} ${count === 1 ? 'day' : 'days'}.`, 'success');
        }
      }
    },
    [commitSnapshot, pushToast, snapshot.completions, snapshot.tasks, todayKey],
  );

  const handleToggleCompletion = useCallback(
    (taskId: string) => {
      handleToggleCompletionForDate(selectedDate, taskId);
    },
    [handleToggleCompletionForDate, selectedDate],
  );

  const handleSwitchView = useCallback(
    (nextView: ActiveView) => {
      if (nextView === 'today' && selectedDate > todayKey) {
        setSelectedDate(todayKey);
      }
      setDatePickerOpen(false);
      setActiveView(nextView);
    },
    [selectedDate, todayKey],
  );

  const handleAddCategory = useCallback(
    (rawName: string, color: CategoryColorId): { ok: boolean; error?: string; tag?: CategoryTag } => {
      const name = normalizeCategoryName(rawName);
      if (!name) return { ok: false, error: 'Category name is required.' };
      if (categories.length >= MAX_CATEGORIES) {
        return { ok: false, error: `Maximum of ${MAX_CATEGORIES} categories reached.` };
      }
      if (categories.some((c) => c.name.toLowerCase() === name.toLowerCase())) {
        return { ok: false, error: `"${name}" already exists.` };
      }
      const newTag: CategoryTag = {
        id: makeCategoryId(name),
        name,
        color,
        isDefault: false,
      };
      commitSnapshot((prev) => ({
        ...prev,
        categories: [...mergeCategoriesWithTasks(prev.categories, prev.tasks), newTag],
      }));
      pushToast(`Created "${name}" tag.`, 'success');
      return { ok: true, tag: newTag };
    },
    [categories, commitSnapshot, pushToast],
  );

  const handleUpdateCategory = useCallback(
    (id: string, updates: { name: string; color: CategoryColorId }): { ok: boolean; error?: string } => {
      const target = categories.find((c) => c.id === id);
      if (!target) return { ok: false, error: 'Category not found.' };
      const cleaned = normalizeCategoryName(updates.name);
      if (!cleaned) return { ok: false, error: 'Category name cannot be empty.' };
      const duplicate = categories.some(
        (c) => c.id !== id && c.name.toLowerCase() === cleaned.toLowerCase(),
      );
      if (duplicate) return { ok: false, error: `"${cleaned}" already exists.` };

      const oldLower = target.name.toLowerCase();
      commitSnapshot((prev) => {
        const base = mergeCategoriesWithTasks(prev.categories, prev.tasks);
        const nextCategories = base.map((c) =>
          c.id === id ? { ...c, name: cleaned, color: updates.color } : c,
        );
        const nextTasks = prev.tasks.map((t) =>
          t.category.toLowerCase() === oldLower
            ? { ...t, category: cleaned, categoryColor: updates.color, updatedAt: new Date().toISOString() }
            : t,
        );
        return { ...prev, categories: nextCategories, tasks: nextTasks };
      });
      if (categoryFilter.toLowerCase() === oldLower) {
        setCategoryFilter(cleaned);
      }
      pushToast(`Updated "${cleaned}" tag.`, 'success');
      return { ok: true };
    },
    [categories, categoryFilter, commitSnapshot, pushToast],
  );

  const handleDeleteCategory = useCallback(
    (id: string) => {
      const target = categories.find((c) => c.id === id);
      if (!target || categories.length <= 1) return;
      const remaining = categories.filter((c) => c.id !== id);
      const fallback = remaining[0] || DEFAULT_CATEGORIES[0];
      const targetLower = target.name.toLowerCase();
      const prevCategories = categories;
      const prevTasks = snapshot.tasks;

      commitSnapshot((prev) => ({
        ...prev,
        categories: remaining,
        tasks: prev.tasks.map((t) =>
          t.category.toLowerCase() === targetLower
            ? { ...t, category: fallback.name, categoryColor: fallback.color, updatedAt: new Date().toISOString() }
            : t,
        ),
      }));

      if (categoryFilter.toLowerCase() === targetLower) {
        setCategoryFilter('all');
      }

      pushToast(`Deleted "${target.name}" tag.`, 'info', {
        label: 'Undo',
        onAction: () => {
          commitSnapshot((prev) => ({
            ...prev,
            categories: prevCategories,
            tasks: prevTasks,
          }));
        },
      });
    },
    [categories, categoryFilter, commitSnapshot, pushToast, snapshot.tasks],
  );

  const handleSaveTask = useCallback(
    (draft: TaskDraft) => {
      const nowIso = new Date().toISOString();
      if (editingTask) {
        commitSnapshot((prev) => ({
          ...prev,
          tasks: prev.tasks.map((t) =>
            t.id === editingTask.id
              ? {
                  ...t,
                  title: draft.title,
                  category: draft.category,
                  categoryColor: draft.categoryColor,
                  frequency: draft.frequency,
                  customDays: draft.customDays,
                  target: draft.target || undefined,
                  notes: draft.notes || undefined,
                  updatedAt: nowIso,
                }
              : t,
          ),
        }));
        pushToast(`Updated "${draft.title}".`, 'success');
      } else {
        const newTask: Task = {
          id: makeId('task'),
          title: draft.title,
          category: draft.category,
          categoryColor: draft.categoryColor,
          frequency: draft.frequency,
          customDays: draft.customDays,
          target: draft.target || undefined,
          notes: draft.notes || undefined,
          archived: false,
          sortOrder: snapshot.tasks.length,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        commitSnapshot((prev) => ({
          ...prev,
          tasks: [...prev.tasks, newTask],
        }));
        pushToast(`Added "${draft.title}".`, 'success');
      }
      setTaskModalOpen(false);
      setEditingTask(null);
    },
    [editingTask, commitSnapshot, snapshot.tasks.length, pushToast],
  );

  const handleToggleArchive = useCallback(
    (task: Task) => {
      const nextArchived = !task.archived;
      commitSnapshot((prev) => ({
        ...prev,
        tasks: prev.tasks.map((t) =>
          t.id === task.id
            ? { ...t, archived: nextArchived, updatedAt: new Date().toISOString() }
            : t,
        ),
      }));
      pushToast(
        nextArchived
          ? `Paused "${task.title}". Historical logs preserved.`
          : `Resumed "${task.title}".`,
        'info',
        {
          label: 'Undo',
          onAction: () => {
            commitSnapshot((prev) => ({
              ...prev,
              tasks: prev.tasks.map((t) =>
                t.id === task.id
                  ? { ...t, archived: task.archived, updatedAt: new Date().toISOString() }
                  : t,
              ),
            }));
          },
        },
      );
    },
    [commitSnapshot, pushToast],
  );

  const handleDeleteTask = useCallback(
    (task: Task) => {
      const previousTasks = snapshot.tasks;
      const previousCompletions = snapshot.completions;
      commitSnapshot((prev) => {
        const nextCompletions: AppSnapshot['completions'] = {};
        for (const [dateKey, dayMap] of Object.entries(prev.completions)) {
          if (!dayMap[task.id]) {
            nextCompletions[dateKey] = dayMap;
            continue;
          }
          const copy = { ...dayMap };
          delete copy[task.id];
          if (Object.keys(copy).length > 0) {
            nextCompletions[dateKey] = copy;
          }
        }
        return {
          ...prev,
          tasks: prev.tasks
            .filter((t) => t.id !== task.id)
            .map((t, idx) => ({ ...t, sortOrder: idx })),
          completions: nextCompletions,
        };
      });
      pushToast(`Deleted "${task.title}".`, 'info', {
        label: 'Undo',
        onAction: () => {
          commitSnapshot((prev) => ({
            ...prev,
            tasks: previousTasks,
            completions: previousCompletions,
          }));
        },
      });
    },
    [snapshot.tasks, snapshot.completions, commitSnapshot, pushToast],
  );

  const handleReorderTask = useCallback(
    (taskId: string, direction: -1 | 1) => {
      const visibleIndex = visibleTasks.findIndex((t) => t.id === taskId);
      if (visibleIndex < 0) return;
      const neighbor = visibleTasks[visibleIndex + direction];
      if (!neighbor) return;

      commitSnapshot((prev) => {
        const sorted = [...prev.tasks].sort((a, b) => a.sortOrder - b.sortOrder);
        const indexA = sorted.findIndex((t) => t.id === taskId);
        const indexB = sorted.findIndex((t) => t.id === neighbor.id);
        if (indexA < 0 || indexB < 0) return prev;
        const next = [...sorted];
        const temp = next[indexA];
        next[indexA] = next[indexB];
        next[indexB] = temp;
        return {
          ...prev,
          tasks: next.map((t, idx) => ({ ...t, sortOrder: idx })),
        };
      });
    },
    [visibleTasks, commitSnapshot],
  );

  const handleApplyCoachTweak = useCallback(
    (tweak: CoachTaskTweak) => {
      commitSnapshot((prev) => ({
        ...prev,
        tasks: prev.tasks.map((t) => {
          if (t.id !== tweak.taskId) return t;
          const nextFreq = tweak.proposedFrequency || t.frequency;
          const nextCustomDays =
            nextFreq === 'weekdays'
              ? [1, 2, 3, 4, 5]
              : nextFreq === 'daily'
                ? [0, 1, 2, 3, 4, 5, 6]
                : t.customDays;
          return {
            ...t,
            frequency: nextFreq,
            customDays: nextCustomDays,
            target: tweak.proposedTarget ? tweak.proposedTarget.slice(0, 60) : t.target,
            updatedAt: new Date().toISOString(),
          };
        }),
      }));
      pushToast(`Applied coach tweak to "${tweak.taskTitle}".`, 'success');
    },
    [commitSnapshot, pushToast],
  );

  // Cloud Backup / Restore
  const handleCloudBackup = useCallback(async () => {
    if (!user) return;
    setCloudBusy('backup');
    try {
      const { savedAt } = await backupSnapshotToCloud(user, snapshot);
      setLastCloudBackupAt(savedAt);
      commitSnapshot((prev) => ({ ...prev, lastCloudBackupAt: savedAt }));
      pushToast('Snapshot backed up to Cloud Firestore.', 'success');
    } catch (err) {
      const raw = err instanceof Error ? err.message : 'Cloud backup failed.';
      let readable = raw;
      try {
        const parsed = JSON.parse(raw) as { error?: string };
        if (parsed.error) readable = parsed.error;
      } catch {
        // plain string
      }
      pushToast(`Backup failed: ${readable}`, 'error');
    } finally {
      setCloudBusy(null);
    }
  }, [user, snapshot, commitSnapshot, pushToast]);

  const handlePerformCloudRestore = useCallback(async () => {
    if (!user) return;
    setConfirmState(null);
    setCloudBusy('restore');
    try {
      const result = await restoreSnapshotFromCloud(user);
      if (!result) {
        pushToast('No cloud backup found for this account yet.', 'info');
        return;
      }
      const prevSnapshot = snapshot;
      commitSnapshot(() => result.snapshot);
      setLastCloudBackupAt(result.savedAt);
      pushToast('Restored latest snapshot from Cloud Firestore.', 'success', {
        label: 'Undo',
        onAction: () => {
          commitSnapshot(() => prevSnapshot);
        },
      });
    } catch (err) {
      const raw = err instanceof Error ? err.message : 'Cloud restore failed.';
      let readable = raw;
      try {
        const parsed = JSON.parse(raw) as { error?: string };
        if (parsed.error) readable = parsed.error;
      } catch {
        // plain string
      }
      pushToast(`Restore failed: ${readable}`, 'error');
    } finally {
      setCloudBusy(null);
    }
  }, [user, snapshot, commitSnapshot, pushToast]);

  // JSON Export / Import
  const handleExportJson = useCallback(() => {
    const content = localStorageRepository.exportJson(snapshot);
    const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `progress-tracker-backup-${todayKey}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    pushToast(`Exported progress-tracker-backup-${todayKey}.json.`, 'success');
  }, [snapshot, todayKey, pushToast]);

  const handleImportJson = useCallback(
    (raw: string): { ok: boolean; error?: string } => {
      const validated = localStorageRepository.parseAndValidateImport(raw);
      if (!validated.ok) {
        pushToast(validated.error, 'error');
        return { ok: false, error: validated.error };
      }
      const prevSnapshot = snapshot;
      commitSnapshot(() => ({
        ...validated.snapshot,
        lastCloudBackupAt: prevSnapshot.lastCloudBackupAt,
      }));
      pushToast(
        `Imported ${validated.snapshot.tasks.length} tasks and ${Object.keys(validated.snapshot.completions).length} days.`,
        'success',
        {
          label: 'Undo',
          onAction: () => {
            commitSnapshot(() => prevSnapshot);
          },
        },
      );
      return { ok: true };
    },
    [snapshot, commitSnapshot, pushToast],
  );

  const handleResetDemo = useCallback(() => {
    setConfirmState(null);
    const prevSnapshot = snapshot;
    const seed = createSeedSnapshot();
    commitSnapshot(() => ({
      ...seed,
      lastCloudBackupAt: prevSnapshot.lastCloudBackupAt,
    }));
    setSelectedDate(todayKey);
    pushToast('Demo data restored with 6 sample tasks and 16 weeks of logs.', 'success', {
      label: 'Undo',
      onAction: () => {
        commitSnapshot(() => prevSnapshot);
      },
    });
  }, [snapshot, commitSnapshot, todayKey, pushToast]);

  const handlePerformDeleteAll = useCallback(async () => {
    if (!user) return;
    setConfirmState(null);
    setCloudBusy('delete-all');

    const emptySnapshot: AppSnapshot = {
      schemaVersion: 1,
      tasks: [],
      completions: {},
      categories: DEFAULT_CATEGORIES.map((c) => ({ ...c })),
      seeded: true,
    };

    try {
      localStorageRepository.clear(user.uid);
      localStorageRepository.save(user.uid, emptySnapshot);
      setSnapshot(emptySnapshot);
      setSelectedDate(todayKey);
      setScheduleFilter('scheduled');
      setCategoryFilter('all');
      setStatusFilter('all');
      setSearchQuery('');
      setOpenMenuTaskId(null);
      setDatePickerOpen(false);
      setLastCloudBackupAt(undefined);
      setCoachMessages([]);

      await deleteAllUserCloudData(user);
      pushToast('All local and cloud data deleted.', 'success');
    } catch (err) {
      const raw = err instanceof Error ? err.message : 'Cloud cleanup failed.';
      let readable = raw;
      try {
        const parsed = JSON.parse(raw) as { error?: string };
        if (parsed.error) readable = parsed.error;
      } catch {
        // plain string
      }
      pushToast(`Local data cleared, but cloud deletion failed: ${readable}`, 'error');
    } finally {
      setCloudBusy(null);
    }
  }, [user, todayKey, pushToast]);

  // AI Assistant with full website permissions
  const handleSendCoachMessage = useCallback(
    async (text: string) => {
      const userMessage: CoachMessage = {
        id: makeId('msg'),
        role: 'user',
        text,
        timestamp: new Date().toISOString(),
      };
      const optimisticThread = [...coachMessages, userMessage].slice(-MAX_COACH_MESSAGES);
      setCoachMessages(optimisticThread);

      const context = {
        today: todayKey,
        todayDayOfWeek: DAY_LABELS_SHORT[getDayOfWeek(todayKey)],
        selectedDate,
        activeView,
        todayCompleted: todaySummary.completed,
        todayTotal: todaySummary.total,
        perfectDayStreak: analytics.perfectDayStreak,
        bestPerfectDayStreak: analytics.bestPerfectDayStreak,
        overallRate30d: analytics.overallRate30d,
        overallRate16w: analytics.overallRate16w,
        categories: categories.map((c) => ({
          id: c.id,
          name: c.name,
          color: c.color,
        })),
        tasks: snapshot.tasks.map((t) => {
          const stats = analytics.perTask[t.id];
          return {
            id: t.id,
            title: t.title,
            category: t.category,
            frequency: t.frequency,
            customDays: t.customDays,
            target: t.target,
            notes: t.notes,
            archived: t.archived,
            doneToday: Boolean(snapshot.completions[todayKey]?.[t.id]),
            doneOnSelectedDate: Boolean(snapshot.completions[selectedDate]?.[t.id]),
            currentStreak: stats?.currentStreak ?? 0,
            bestStreak: stats?.bestStreak ?? 0,
            completionRate30d: stats?.completionRate30d ?? 0,
          };
        }),
        competitions: joinedCompetitions.map((c) => ({
          id: c.id,
          title: c.title,
          status: c.status,
          isCreator: user ? c.creatorId === user.uid : false,
          memberCount: c.participantIds.length,
          allowLinkJoin: c.allowLinkJoin,
          endDate: c.endDate,
          invitedEmails: c.invitedEmails,
        })),
        pendingInvites: pendingInvites.map((i) => ({
          id: i.id,
          title: i.title,
          creatorName: i.creatorName,
        })),
        recentDays: analytics.recentDays,
      };

      let data: { reply?: string; actions?: CoachAction[]; error?: string } = {};
      try {
        const res = await fetch('/api/coach/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            messages: optimisticThread.map((m) => ({ role: m.role, text: m.text })),
            context,
          }),
        });
        data = (await res.json().catch(() => ({}))) as {
          reply?: string;
          actions?: CoachAction[];
          error?: string;
        };
        if (!res.ok || !data.reply) {
          const fallbackMsg =
            res.status === 404
              ? 'AI endpoint (/api/coach/chat) was not found. Redeploy on Vercel with the api/ folder and GEMINI_API_KEY set.'
              : `Unable to get response from AI Assistant (HTTP ${res.status}).`;
          throw new Error(data.error || fallbackMsg);
        }
      } catch (err) {
        setCoachMessages(coachMessages);
        throw err instanceof Error ? err : new Error('Unable to reach AI Assistant right now.');
      }

      const actionsToRun = Array.isArray(data.actions) ? data.actions : [];
      const actionResults: CoachActionResult[] = [];

      // Keep a mutable working snapshot so multiple task/category edits in one reply compose cleanly
      let workingSnapshot: AppSnapshot = {
        ...snapshotRef.current,
        tasks: [...snapshotRef.current.tasks],
        completions: { ...snapshotRef.current.completions },
        categories: mergeCategoriesWithTasks(snapshotRef.current.categories, snapshotRef.current.tasks),
      };
      let snapshotDirty = false;
      let shouldClearChat = false;
      const undoBaseline = snapshotRef.current;
      let deletedTaskCount = 0;

      const findTask = (taskId?: string, taskTitle?: string): Task | undefined => {
        if (taskId) {
          const byId = workingSnapshot.tasks.find((t) => t.id === taskId);
          if (byId) return byId;
        }
        if (taskTitle) {
          const needle = taskTitle.trim().toLowerCase();
          return (
            workingSnapshot.tasks.find((t) => t.title.trim().toLowerCase() === needle) ||
            workingSnapshot.tasks.find((t) => t.title.toLowerCase().includes(needle))
          );
        }
        return undefined;
      };

      const findCategory = (categoryId?: string, categoryName?: string): CategoryTag | undefined => {
        const list = workingSnapshot.categories || [];
        if (categoryId) {
          const byId = list.find((c) => c.id === categoryId);
          if (byId) return byId;
        }
        if (categoryName) {
          const needle = categoryName.trim().toLowerCase();
          return list.find((c) => c.name.toLowerCase() === needle);
        }
        return undefined;
      };

      const findCompetition = (compId?: string, compTitle?: string): Competition | undefined => {
        const pool = [...joinedCompetitions, ...pendingInvites];
        if (compId) {
          const byId = pool.find((c) => c.id === compId);
          if (byId) return byId;
        }
        if (compTitle) {
          const needle = compTitle.trim().toLowerCase();
          return (
            pool.find((c) => c.title.trim().toLowerCase() === needle) ||
            pool.find((c) => c.title.toLowerCase().includes(needle))
          );
        }
        return joinedCompetitions[0];
      };

      const ensureCategory = (rawName: string | undefined, colorHint?: CategoryColorId): CategoryTag => {
        const list = workingSnapshot.categories || [...DEFAULT_CATEGORIES];
        const cleaned = normalizeCategoryName(rawName || '');
        if (!cleaned) return list[0] || DEFAULT_CATEGORIES[0];
        const existing = list.find((c) => c.name.toLowerCase() === cleaned.toLowerCase());
        if (existing) return existing;
        if (list.length >= MAX_CATEGORIES) return list[0] || DEFAULT_CATEGORIES[0];
        const newTag: CategoryTag = {
          id: makeCategoryId(cleaned),
          name: cleaned,
          color: colorHint && isValidCategoryColor(colorHint) ? colorHint : 'emerald',
          isDefault: false,
        };
        workingSnapshot = { ...workingSnapshot, categories: [...list, newTag] };
        snapshotDirty = true;
        return newTag;
      };

      const readableErr = (err: unknown, fallback: string): string => {
        const raw = err instanceof Error ? err.message : fallback;
        try {
          const parsed = JSON.parse(raw) as { error?: string };
          if (parsed.error) return parsed.error;
        } catch {
          // plain string
        }
        return raw || fallback;
      };

      const setCompletionOnWorking = (dateKey: string, taskId: string, done: boolean) => {
        const existingDay = { ...(workingSnapshot.completions[dateKey] || {}) };
        if (done) {
          existingDay[taskId] = true;
        } else {
          delete existingDay[taskId];
        }
        const nextCompletions = { ...workingSnapshot.completions };
        if (Object.keys(existingDay).length > 0) {
          nextCompletions[dateKey] = existingDay;
        } else {
          delete nextCompletions[dateKey];
        }
        workingSnapshot = { ...workingSnapshot, completions: nextCompletions };
        snapshotDirty = true;
      };

      for (const action of actionsToRun) {
        const nowIso = new Date().toISOString();
        try {
          switch (action.type) {
            case 'add_task': {
              const title = (action.title || action.taskTitle || '').trim().slice(0, MAX_TITLE_LEN);
              if (!title) {
                actionResults.push({ type: action.type, label: 'Skipped task (missing title)', status: 'error' });
                break;
              }
              const tag = ensureCategory(action.category, action.color);
              const freq =
                action.frequency === 'weekdays' || action.frequency === 'custom'
                  ? action.frequency
                  : 'daily';
              const customDays =
                freq === 'weekdays'
                  ? [1, 2, 3, 4, 5]
                  : freq === 'custom' && Array.isArray(action.customDays) && action.customDays.length > 0
                    ? action.customDays
                    : [0, 1, 2, 3, 4, 5, 6];
              const newTask: Task = {
                id: makeId('task'),
                title,
                category: tag.name,
                categoryColor: tag.color,
                frequency: freq,
                customDays,
                target: action.target?.slice(0, MAX_TARGET_LEN) || undefined,
                notes: action.notes?.slice(0, MAX_NOTES_LEN) || undefined,
                archived: false,
                sortOrder: workingSnapshot.tasks.length,
                createdAt: nowIso,
                updatedAt: nowIso,
              };
              workingSnapshot = {
                ...workingSnapshot,
                tasks: [...workingSnapshot.tasks, newTask],
              };
              snapshotDirty = true;
              if (action.completeOnDate) {
                const targetDate =
                  action.date && isValidDateKey(action.date) && action.date <= todayKey
                    ? action.date
                    : todayKey;
                setCompletionOnWorking(targetDate, newTask.id, true);
              }
              actionResults.push({
                type: action.type,
                label: `Added "${title}"`,
                status: 'done',
                detail: `${tag.name} · ${formatFrequencyLabel(newTask)}`,
              });
              break;
            }
            case 'update_task': {
              const target = findTask(action.taskId, action.taskTitle);
              if (!target) {
                actionResults.push({
                  type: action.type,
                  label: `Task not found: ${action.taskTitle || action.taskId || 'unknown'}`,
                  status: 'error',
                });
                break;
              }
              const tag = action.category
                ? ensureCategory(action.category, action.color)
                : undefined;
              const nextFreq = action.frequency || target.frequency;
              const nextCustomDays =
                nextFreq === 'weekdays'
                  ? [1, 2, 3, 4, 5]
                  : nextFreq === 'daily'
                    ? [0, 1, 2, 3, 4, 5, 6]
                    : Array.isArray(action.customDays) && action.customDays.length > 0
                      ? action.customDays
                      : target.customDays;
              const nextTitle = action.title?.trim().slice(0, MAX_TITLE_LEN) || target.title;
              workingSnapshot = {
                ...workingSnapshot,
                tasks: workingSnapshot.tasks.map((t) =>
                  t.id === target.id
                    ? {
                        ...t,
                        title: nextTitle,
                        category: tag ? tag.name : t.category,
                        categoryColor: tag ? tag.color : t.categoryColor,
                        frequency: nextFreq,
                        customDays: nextCustomDays,
                        target: action.target !== undefined ? action.target.slice(0, MAX_TARGET_LEN) || undefined : t.target,
                        notes: action.notes !== undefined ? action.notes.slice(0, MAX_NOTES_LEN) || undefined : t.notes,
                        updatedAt: nowIso,
                      }
                    : t,
                ),
              };
              snapshotDirty = true;
              actionResults.push({
                type: action.type,
                label: `Updated "${nextTitle}"`,
                status: 'done',
              });
              break;
            }
            case 'delete_task': {
              const target = findTask(action.taskId, action.taskTitle);
              if (!target) {
                actionResults.push({
                  type: action.type,
                  label: `Task not found: ${action.taskTitle || action.taskId || 'unknown'}`,
                  status: 'error',
                });
                break;
              }
              const nextCompletions: AppSnapshot['completions'] = {};
              for (const [dateKey, dayMap] of Object.entries(workingSnapshot.completions)) {
                if (!dayMap[target.id]) {
                  nextCompletions[dateKey] = dayMap;
                  continue;
                }
                const copy = { ...dayMap };
                delete copy[target.id];
                if (Object.keys(copy).length > 0) nextCompletions[dateKey] = copy;
              }
              workingSnapshot = {
                ...workingSnapshot,
                tasks: workingSnapshot.tasks
                  .filter((t) => t.id !== target.id)
                  .map((t, idx) => ({ ...t, sortOrder: idx })),
                completions: nextCompletions,
              };
              snapshotDirty = true;
              deletedTaskCount += 1;
              actionResults.push({
                type: action.type,
                label: `Deleted "${target.title}"`,
                status: 'done',
              });
              break;
            }
            case 'pause_task':
            case 'resume_task': {
              const target = findTask(action.taskId, action.taskTitle);
              if (!target) {
                actionResults.push({
                  type: action.type,
                  label: `Task not found: ${action.taskTitle || action.taskId || 'unknown'}`,
                  status: 'error',
                });
                break;
              }
              const archived = action.type === 'pause_task';
              workingSnapshot = {
                ...workingSnapshot,
                tasks: workingSnapshot.tasks.map((t) =>
                  t.id === target.id ? { ...t, archived, updatedAt: nowIso } : t,
                ),
              };
              snapshotDirty = true;
              actionResults.push({
                type: action.type,
                label: `${archived ? 'Paused' : 'Resumed'} "${target.title}"`,
                status: 'done',
              });
              break;
            }
            case 'set_task_completion': {
              const target = findTask(action.taskId, action.taskTitle);
              if (!target) {
                actionResults.push({
                  type: action.type,
                  label: `Task not found: ${action.taskTitle || action.taskId || 'unknown'}`,
                  status: 'error',
                });
                break;
              }
              const dateKey =
                action.date && isValidDateKey(action.date) ? action.date : selectedDate;
              if (dateKey > todayKey) {
                actionResults.push({
                  type: action.type,
                  label: `Cannot log future date (${dateKey})`,
                  status: 'error',
                });
                break;
              }
              const done = action.completed !== false;
              setCompletionOnWorking(dateKey, target.id, done);
              actionResults.push({
                type: action.type,
                label: `${done ? 'Completed' : 'Unchecked'} "${target.title}"`,
                status: 'done',
                detail: dateKey,
              });
              break;
            }
            case 'complete_all_today': {
              const dateKey =
                action.date && isValidDateKey(action.date) && action.date <= todayKey
                  ? action.date
                  : todayKey;
              const scheduled = workingSnapshot.tasks.filter(
                (t) => !t.archived && isTaskScheduledOnDate(t, dateKey),
              );
              let marked = 0;
              for (const t of scheduled) {
                if (!workingSnapshot.completions[dateKey]?.[t.id]) {
                  setCompletionOnWorking(dateKey, t.id, true);
                  marked += 1;
                }
              }
              actionResults.push({
                type: action.type,
                label:
                  marked > 0
                    ? `Marked ${marked} scheduled ${marked === 1 ? 'task' : 'tasks'} done`
                    : 'All scheduled tasks already done',
                status: 'done',
                detail: dateKey,
              });
              break;
            }
            case 'add_category': {
              const name = normalizeCategoryName(action.categoryName || action.title || '');
              if (!name) {
                actionResults.push({ type: action.type, label: 'Skipped tag (missing name)', status: 'error' });
                break;
              }
              const tag = ensureCategory(name, action.color);
              actionResults.push({ type: action.type, label: `Tag ready: ${tag.name}`, status: 'done' });
              break;
            }
            case 'update_category': {
              const target = findCategory(action.categoryId, action.categoryName || action.category);
              if (!target) {
                actionResults.push({
                  type: action.type,
                  label: `Tag not found: ${action.categoryName || action.categoryId || 'unknown'}`,
                  status: 'error',
                });
                break;
              }
              const nextName = normalizeCategoryName(action.newName || target.name) || target.name;
              const nextColor =
                action.color && isValidCategoryColor(action.color) ? action.color : target.color;
              const oldLower = target.name.toLowerCase();
              workingSnapshot = {
                ...workingSnapshot,
                categories: (workingSnapshot.categories || []).map((c) =>
                  c.id === target.id ? { ...c, name: nextName, color: nextColor } : c,
                ),
                tasks: workingSnapshot.tasks.map((t) =>
                  t.category.toLowerCase() === oldLower
                    ? { ...t, category: nextName, categoryColor: nextColor, updatedAt: nowIso }
                    : t,
                ),
              };
              snapshotDirty = true;
              actionResults.push({ type: action.type, label: `Updated tag "${nextName}"`, status: 'done' });
              break;
            }
            case 'delete_category': {
              const target = findCategory(action.categoryId, action.categoryName || action.category);
              const list = workingSnapshot.categories || [];
              if (!target || list.length <= 1) {
                actionResults.push({
                  type: action.type,
                  label: 'Cannot delete the last or unknown tag',
                  status: 'error',
                });
                break;
              }
              const remaining = list.filter((c) => c.id !== target.id);
              const fallback = remaining[0] || DEFAULT_CATEGORIES[0];
              const oldLower = target.name.toLowerCase();
              workingSnapshot = {
                ...workingSnapshot,
                categories: remaining,
                tasks: workingSnapshot.tasks.map((t) =>
                  t.category.toLowerCase() === oldLower
                    ? { ...t, category: fallback.name, categoryColor: fallback.color, updatedAt: nowIso }
                    : t,
                ),
              };
              snapshotDirty = true;
              if (categoryFilter.toLowerCase() === oldLower) setCategoryFilter('all');
              actionResults.push({ type: action.type, label: `Deleted tag "${target.name}"`, status: 'done' });
              break;
            }
            case 'navigate': {
              if (action.date && isValidDateKey(action.date) && action.date <= todayKey) {
                setSelectedDate(action.date);
              }
              if (action.view) {
                handleSwitchView(action.view);
                actionResults.push({
                  type: action.type,
                  label: `Opened ${action.view[0].toUpperCase()}${action.view.slice(1)}`,
                  status: 'done',
                  detail: action.date,
                });
              } else if (action.date && isValidDateKey(action.date)) {
                actionResults.push({
                  type: action.type,
                  label: `Jumped to ${action.date}`,
                  status: 'done',
                });
              }
              break;
            }
            case 'set_filters': {
              if (action.scheduleFilter) setScheduleFilter(action.scheduleFilter);
              if (action.categoryFilter) setCategoryFilter(action.categoryFilter);
              if (action.statusFilter) setStatusFilter(action.statusFilter);
              if (action.searchQuery !== undefined) setSearchQuery(action.searchQuery);
              setShowFilters(true);
              actionResults.push({ type: action.type, label: 'Updated task filters', status: 'done' });
              break;
            }
            case 'create_competition': {
              if (!user) break;
              const title = (action.title || action.competitionTitle || '').trim();
              if (!title) {
                actionResults.push({ type: action.type, label: 'Missing competition name', status: 'error' });
                break;
              }
              const initialEmails: string[] = [];
              if (action.email) {
                const validEmail = normalizeInviteEmail(action.email);
                if (validEmail) initialEmails.push(validEmail);
              }
              const statsNow = buildStatsSnapshot(
                computeOverallAnalytics(workingSnapshot.tasks, workingSnapshot.completions, todayKey, 16),
                getDayCompletionSummary(workingSnapshot.tasks, workingSnapshot.completions, todayKey),
                todayKey,
                workingSnapshot.tasks,
                workingSnapshot.completions,
                shareTasksInCompetitions,
              );
              const created = await createCompetition(
                user,
                {
                  title,
                  goalDescription: action.goalDescription || '',
                  endDate: action.endDate && action.endDate >= todayKey ? action.endDate : '',
                  allowLinkJoin: action.allowLinkJoin !== false,
                  initialInviteEmails: initialEmails,
                },
                statsNow,
              );
              setFocusCompetitionId(created.id);
              setActiveView('compete');
              actionResults.push({
                type: action.type,
                label: `Created "${created.title}"`,
                status: 'done',
                detail: `Code ${created.id}`,
              });
              break;
            }
            case 'invite_to_competition': {
              if (!user) break;
              const comp = findCompetition(action.competitionId, action.competitionTitle);
              if (!comp) {
                actionResults.push({ type: action.type, label: 'No competition found to invite to', status: 'error' });
                break;
              }
              if (!action.email) {
                actionResults.push({ type: action.type, label: 'Missing email address for invite', status: 'error' });
                break;
              }
              const added = await inviteEmailToCompetition(comp, action.email, user.email);
              setFocusCompetitionId(comp.id);
              actionResults.push({
                type: action.type,
                label: `Invited ${added}`,
                status: 'done',
                detail: comp.title,
              });
              break;
            }
            case 'join_competition': {
              if (!user) break;
              const code = action.codeOrLink
                ? extractCompetitionCode(action.codeOrLink)
                : action.competitionId || null;
              if (!code) {
                actionResults.push({ type: action.type, label: 'Invalid competition link or code', status: 'error' });
                break;
              }
              const comp = pendingInvites.find((c) => c.id === code) || (await fetchCompetitionById(code));
              if (!comp) {
                actionResults.push({
                  type: action.type,
                  label: 'Competition not found or link-joining disabled',
                  status: 'error',
                });
                break;
              }
              const statsNow = buildStatsSnapshot(
                computeOverallAnalytics(workingSnapshot.tasks, workingSnapshot.completions, todayKey, 16),
                getDayCompletionSummary(workingSnapshot.tasks, workingSnapshot.completions, todayKey),
                todayKey,
                workingSnapshot.tasks,
                workingSnapshot.completions,
                shareTasksInCompetitions,
              );
              await joinCompetition(user, comp, statsNow);
              setFocusCompetitionId(comp.id);
              setActiveView('compete');
              actionResults.push({ type: action.type, label: `Joined "${comp.title}"`, status: 'done' });
              break;
            }
            case 'toggle_competition_link_join': {
              const comp = findCompetition(action.competitionId, action.competitionTitle);
              if (!comp || action.allowLinkJoin === undefined) {
                actionResults.push({ type: action.type, label: 'Competition not found', status: 'error' });
                break;
              }
              await toggleCompetitionLinkJoin(comp, action.allowLinkJoin);
              actionResults.push({
                type: action.type,
                label: `Link-join ${action.allowLinkJoin ? 'enabled' : 'disabled'}`,
                status: 'done',
                detail: comp.title,
              });
              break;
            }
            case 'sync_competitions': {
              await handleSyncMyStats();
              actionResults.push({ type: action.type, label: 'Synced leaderboard stats', status: 'done' });
              break;
            }
            case 'end_competition': {
              const comp = findCompetition(action.competitionId, action.competitionTitle);
              if (!comp) {
                actionResults.push({ type: action.type, label: 'Competition not found', status: 'error' });
                break;
              }
              setConfirmState({ kind: 'end-competition', competition: comp });
              actionResults.push({
                type: action.type,
                label: `Confirm ending "${comp.title}"`,
                status: 'confirm',
              });
              break;
            }
            case 'leave_competition': {
              const comp = findCompetition(action.competitionId, action.competitionTitle);
              if (!comp) {
                actionResults.push({ type: action.type, label: 'Competition not found', status: 'error' });
                break;
              }
              setConfirmState({ kind: 'leave-competition', competition: comp });
              actionResults.push({
                type: action.type,
                label: `Confirm leaving "${comp.title}"`,
                status: 'confirm',
              });
              break;
            }
            case 'delete_competition': {
              const comp = findCompetition(action.competitionId, action.competitionTitle);
              if (!comp) {
                actionResults.push({ type: action.type, label: 'Competition not found', status: 'error' });
                break;
              }
              setConfirmState({ kind: 'delete-competition', competition: comp });
              actionResults.push({
                type: action.type,
                label: `Confirm deleting "${comp.title}"`,
                status: 'confirm',
              });
              break;
            }
            case 'export_json': {
              const content = localStorageRepository.exportJson(workingSnapshot);
              const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
              const url = URL.createObjectURL(blob);
              const anchor = document.createElement('a');
              anchor.href = url;
              anchor.download = `progress-tracker-backup-${todayKey}.json`;
              document.body.appendChild(anchor);
              anchor.click();
              anchor.remove();
              URL.revokeObjectURL(url);
              actionResults.push({ type: action.type, label: 'Exported JSON backup', status: 'done' });
              break;
            }
            case 'backup_cloud': {
              if (!user) break;
              setCloudBusy('backup');
              try {
                const { savedAt } = await backupSnapshotToCloud(user, workingSnapshot);
                setLastCloudBackupAt(savedAt);
                workingSnapshot = { ...workingSnapshot, lastCloudBackupAt: savedAt };
                snapshotDirty = true;
                actionResults.push({ type: action.type, label: 'Backed up to Cloud Firestore', status: 'done' });
              } finally {
                setCloudBusy(null);
              }
              break;
            }
            case 'restore_cloud': {
              setConfirmState({ kind: 'restore-cloud' });
              actionResults.push({ type: action.type, label: 'Confirm cloud restore', status: 'confirm' });
              break;
            }
            case 'reset_demo_data': {
              setConfirmState({ kind: 'reset-demo' });
              actionResults.push({ type: action.type, label: 'Confirm demo reset', status: 'confirm' });
              break;
            }
            case 'delete_all_data': {
              setConfirmState({ kind: 'delete-all' });
              actionResults.push({ type: action.type, label: 'Confirm delete all data', status: 'confirm' });
              break;
            }
            case 'clear_chat': {
              shouldClearChat = true;
              actionResults.push({ type: action.type, label: 'Cleared chat history', status: 'done' });
              break;
            }
          }
        } catch (err) {
          actionResults.push({
            type: action.type,
            label: readableErr(err, `Failed: ${action.type}`),
            status: 'error',
          });
        }
      }

      if (snapshotDirty) {
        snapshotRef.current = workingSnapshot;
        commitSnapshot(() => workingSnapshot);
        if (deletedTaskCount > 0) {
          pushToast(
            `Deleted ${deletedTaskCount} ${deletedTaskCount === 1 ? 'task' : 'tasks'}.`,
            'info',
            {
              label: 'Undo',
              onAction: () => {
                commitSnapshot(() => undoBaseline);
              },
            },
          );
        }
      }

      if (shouldClearChat) {
        setCoachMessages([]);
        if (user) {
          try {
            await saveCoachHistory(user, []);
          } catch (err) {
            console.error('Could not clear coach history:', err);
          }
        }
        pushToast('Coach conversation cleared.', 'info');
        return;
      }

      const assistantMessage: CoachMessage = {
        id: makeId('msg'),
        role: 'assistant',
        text: data.reply,
        timestamp: new Date().toISOString(),
        ...(actionResults.length > 0 ? { actions: actionResults } : {}),
      };
      const finalThread = [...optimisticThread, assistantMessage].slice(-MAX_COACH_MESSAGES);
      setCoachMessages(finalThread);

      if (user) {
        try {
          await saveCoachHistory(user, finalThread);
        } catch (err) {
          console.error('Could not persist coach chat history:', err);
        }
      }
    },
    [
      activeView,
      analytics,
      categories,
      categoryFilter,
      coachMessages,
      commitSnapshot,
      handleSyncMyStats,
      handleSwitchView,
      joinedCompetitions,
      pendingInvites,
      pushToast,
      selectedDate,
      shareTasksInCompetitions,
      snapshot.completions,
      snapshot.tasks,
      todayKey,
      todaySummary,
      user,
    ],
  );

  const handleClearCoachHistory = useCallback(async () => {
    setCoachMessages([]);
    if (user) {
      try {
        await saveCoachHistory(user, []);
        pushToast('Coach conversation cleared.', 'info');
      } catch (err) {
        console.error('Could not clear coach history:', err);
      }
    }
  }, [user, pushToast]);

  const handleSignOut = useCallback(async () => {
    try {
      await signOut(auth);
      setCoachOpen(false);
    } catch {
      pushToast('Unable to sign out right now.', 'error');
    }
  }, [pushToast]);

  const handleJumpToDateFromCalendar = useCallback((dateKey: string) => {
    setSelectedDate(dateKey);
    setActiveView('today');
    setScheduleFilter('scheduled');
  }, []);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#0B0E11] flex items-center justify-center p-6">
        <div className="w-full max-w-md space-y-3 animate-pulse">
          <div className="h-5 w-24 bg-[#1A212B] rounded" />
          <div className="h-24 bg-[#13181F] border border-[#262D38] rounded-xl" />
          <div className="h-12 bg-[#13181F] border border-[#262D38] rounded-xl" />
        </div>
      </div>
    );
  }

  if (!user) {
    return <AuthGate pendingInviteCode={incomingLinkCode} />;
  }

  const isViewingToday = selectedDate === todayKey;

  return (
    <div className="relative min-h-[100dvh] bg-[#0B0E11] text-[#E6EDF3] flex flex-col overflow-x-clip">
      {/* Subtle atmospheric dark backdrop */}
      <div className="pointer-events-none fixed inset-0 z-0" aria-hidden="true">
        <img
          src={backdropImg}
          alt=""
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover opacity-55"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#0B0E11]/60 via-[#0B0E11]/80 to-[#0B0E11]/95" />
      </div>

      {/* Top Bar: Logo + Progress Tracker | Today / Calendar / Compete / Analytics / Data | AI Chat */}
      <header className="sticky top-0 z-30 bg-[#0B0E11]/90 backdrop-blur border-b border-[#262D38] pt-[env(safe-area-inset-top)]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3 md:gap-8">
          <button
            type="button"
            onClick={() => handleSwitchView('today')}
            className="inline-flex items-center gap-2 sm:gap-2.5 min-w-0 font-display text-sm sm:text-base lg:text-lg font-semibold tracking-tight text-[#E6EDF3] whitespace-nowrap cursor-pointer"
          >
            <AppLogo size={26} />
            <span className="truncate">Progress Tracker</span>
          </button>

          <nav className="hidden md:flex items-center gap-5 lg:gap-6 text-sm" aria-label="Primary navigation">
            {(
              [
                { id: 'today', label: 'Today' },
                { id: 'calendar', label: 'Calendar' },
                {
                  id: 'compete',
                  label:
                    pendingInvites.length > 0
                      ? `Compete (${pendingInvites.length})`
                      : 'Compete',
                },
                { id: 'analytics', label: 'Analytics' },
                { id: 'data', label: 'Data' },
              ] as const
            ).map((navItem) => {
              const active = activeView === navItem.id;
              return (
                <button
                  key={navItem.id}
                  type="button"
                  onClick={() => handleSwitchView(navItem.id)}
                  className={`py-4 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'border-[#10B981] text-[#E6EDF3] font-medium'
                      : 'border-transparent text-[#8B949E] hover:text-[#E6EDF3]'
                  }`}
                >
                  {navItem.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => setCoachOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2 md:py-1.5 rounded-lg bg-[#10B981] hover:bg-[#059669] text-[#052E16] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981]"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">AI Chat</span>
              <span className="inline sm:hidden">Chat</span>
            </button>
          </div>
        </div>
      </header>

      <main className="relative z-10 flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-5 sm:py-8 space-y-6">
        {activeView === 'today' && (
          <>
            {/* Date Navigation with Inline Calendar Picker Popover & Completion Bar */}
            <section className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div ref={datePickerAnchorRef} className="relative flex items-center gap-2.5 min-w-0">
                  <div className="inline-flex items-center rounded-lg border border-[#262D38] bg-[#13181F] overflow-hidden shrink-0">
                    <button
                      type="button"
                      onClick={() => setSelectedDate((prev) => shiftDateKey(prev, -1))}
                      aria-label="Previous day"
                      className="p-2 text-[#8B949E] hover:text-[#E6EDF3] hover:bg-[#1A212B] transition-colors cursor-pointer"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedDate((prev) => (prev < todayKey ? shiftDateKey(prev, 1) : prev))
                      }
                      disabled={isViewingToday}
                      aria-label="Next day"
                      className="p-2 text-[#8B949E] hover:text-[#E6EDF3] hover:bg-[#1A212B] border-l border-[#262D38] transition-colors disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDatePickerOpen((prev) => !prev)}
                      aria-label="Open calendar date picker"
                      aria-expanded={datePickerOpen}
                      title="Open calendar picker"
                      className={`p-2 border-l border-[#262D38] transition-colors cursor-pointer ${
                        datePickerOpen
                          ? 'bg-[#1A212B] text-[#10B981]'
                          : 'text-[#8B949E] hover:text-[#E6EDF3] hover:bg-[#1A212B]'
                      }`}
                    >
                      <Calendar className="w-4 h-4" />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setDatePickerOpen((prev) => !prev)}
                    aria-label={`Change date (currently ${formatDisplayDate(selectedDate, todayKey)})`}
                    className="font-display text-base sm:text-2xl font-semibold tracking-tight text-[#E6EDF3] hover:text-white truncate transition-colors cursor-pointer text-left min-w-0"
                  >
                    {formatDisplayDate(selectedDate, todayKey)}
                  </button>

                  {!isViewingToday && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedDate(todayKey);
                        setDatePickerOpen(false);
                      }}
                      className="px-2.5 py-1 rounded-md border border-[#262D38] bg-[#13181F] hover:bg-[#1A212B] text-xs font-medium text-[#10B981] whitespace-nowrap transition-colors cursor-pointer shrink-0"
                    >
                      Today
                    </button>
                  )}

                  <DatePickerPopover
                    open={datePickerOpen}
                    selectedDate={selectedDate}
                    todayKey={todayKey}
                    tasks={snapshot.tasks}
                    completions={snapshot.completions}
                    containerRef={datePickerAnchorRef}
                    onSelectDate={(dateKey) => setSelectedDate(dateKey)}
                    onClose={() => setDatePickerOpen(false)}
                  />
                </div>

                <div className="font-mono tabular-nums text-sm sm:text-base font-medium text-[#E6EDF3] shrink-0">
                  {selectedDaySummary.completed}/{selectedDaySummary.total}
                  <span className="text-xs font-normal text-[#8B949E] ml-1.5 hidden sm:inline">done</span>
                </div>
              </div>

              <div
                className="h-1.5 w-full rounded-full bg-[#1A212B] overflow-hidden"
                role="progressbar"
                aria-valuenow={progressPct}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="Daily completion progress"
              >
                <div
                  className="h-full rounded-full transition-transform duration-200 origin-left"
                  style={{
                    transform: `scaleX(${progressPct / 100})`,
                    backgroundColor: selectedDaySummary.isPerfect ? '#39D353' : '#10B981',
                  }}
                />
              </div>
            </section>

            {/* Clean 2-column Workspace */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
              {/* Tasks Column */}
              <section className="lg:col-span-7 space-y-3.5">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
                  <div className="grid grid-cols-3 sm:inline-flex items-center p-1 rounded-lg bg-[#13181F] border border-[#262D38] w-full sm:w-auto">
                    {(
                      [
                        { id: 'scheduled', label: 'Scheduled' },
                        { id: 'all', label: 'All' },
                        { id: 'archived', label: 'Paused' },
                      ] as const
                    ).map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setScheduleFilter(item.id)}
                        className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                          scheduleFilter === item.id
                            ? 'bg-[#1A212B] text-[#E6EDF3]'
                            : 'text-[#8B949E] hover:text-[#E6EDF3]'
                        }`}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setEditingTask(null);
                      setTaskModalOpen(true);
                    }}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#10B981] hover:bg-[#059669] text-[#052E16] text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer w-full sm:w-auto"
                  >
                    <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                    <span>New task</span>
                  </button>
                </div>

                <div className="space-y-2.5">
                  <div className="flex items-center gap-2">
                    <div className="relative flex-1">
                      <Search className="w-3.5 h-3.5 text-[#6E7681] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        ref={searchInputRef}
                        type="search"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search tasks…"
                        aria-label="Search tasks"
                        className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#13181F] border border-[#262D38] focus:border-[#10B981] focus:outline-none text-xs text-[#E6EDF3] placeholder:text-[#6E7681]"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowFilters((prev) => !prev)}
                      aria-expanded={showFilters}
                      className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                        showFilters || categoryFilter !== 'all' || statusFilter !== 'all'
                          ? 'bg-[#1A212B] border-[#10B981]/50 text-[#E6EDF3]'
                          : 'bg-[#13181F] border-[#262D38] text-[#8B949E] hover:text-[#E6EDF3]'
                      }`}
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" />
                      <span>Filter</span>
                    </button>
                  </div>

                  {showFilters && (
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={categoryFilter}
                        onChange={(e) => setCategoryFilter(e.target.value as TaskCategory | 'all')}
                        aria-label="Filter by category"
                        className="flex-1 min-w-[140px] px-3 py-2 rounded-lg bg-[#13181F] border border-[#262D38] focus:border-[#10B981] focus:outline-none text-xs text-[#E6EDF3]"
                      >
                        <option value="all" className="bg-[#13181F]">All categories</option>
                        {categories.map((cat) => (
                          <option key={cat.id} value={cat.name} className="bg-[#13181F]">
                            {cat.name}
                          </option>
                        ))}
                      </select>

                      <select
                        value={statusFilter}
                        onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
                        aria-label="Filter by completion status"
                        className="flex-1 min-w-[120px] px-3 py-2 rounded-lg bg-[#13181F] border border-[#262D38] focus:border-[#10B981] focus:outline-none text-xs text-[#E6EDF3]"
                      >
                        <option value="all" className="bg-[#13181F]">Any status</option>
                        <option value="pending" className="bg-[#13181F]">Pending</option>
                        <option value="completed" className="bg-[#13181F]">Completed</option>
                      </select>

                      <button
                        type="button"
                        onClick={() => setCategoryManagerOpen(true)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#13181F] hover:bg-[#1A212B] border border-[#262D38] text-xs font-medium text-[#8B949E] hover:text-[#E6EDF3] whitespace-nowrap transition-colors cursor-pointer"
                      >
                        <Tag className="w-3.5 h-3.5" />
                        <span>Manage tags</span>
                      </button>
                    </div>
                  )}
                </div>

                <div className="bg-[#13181F] border border-[#262D38] rounded-xl divide-y divide-[#262D38]">
                  {visibleTasks.length === 0 ? (
                    <div className="px-6 py-12 text-center space-y-3">
                      <p className="text-sm font-medium text-[#E6EDF3]">
                        {snapshot.tasks.length === 0
                          ? 'No tasks yet'
                          : scheduleFilter === 'archived'
                            ? 'No paused tasks'
                            : 'No matching tasks'}
                      </p>
                      <p className="text-xs text-[#8B949E] max-w-xs mx-auto leading-relaxed">
                        {snapshot.tasks.length === 0
                          ? 'Add your first task to start tracking daily streaks.'
                          : 'Try adjusting your search or switching to All.'}
                      </p>
                      {(searchQuery || categoryFilter !== 'all' || statusFilter !== 'all') && (
                        <button
                          type="button"
                          onClick={() => {
                            setSearchQuery('');
                            setCategoryFilter('all');
                            setStatusFilter('all');
                          }}
                          className="px-3.5 py-2 rounded-lg bg-[#1A212B] hover:bg-[#262D38] text-xs font-medium text-[#E6EDF3] transition-colors cursor-pointer"
                        >
                          Clear filters
                        </button>
                      )}
                    </div>
                  ) : (
                    visibleTasks.map((task, idx) => {
                      const isDone = Boolean(snapshot.completions[selectedDate]?.[task.id]);
                      const stats = analytics.perTask[task.id];
                      const currentStreak = stats?.currentStreak ?? 0;
                      const menuOpen = openMenuTaskId === task.id;

                      return (
                        <div
                          key={task.id}
                          className="relative flex items-center gap-3 px-4 sm:px-5 py-3.5 hover:bg-[#1A212B]/45 transition-colors first:rounded-t-xl last:rounded-b-xl"
                        >
                          <button
                            type="button"
                            onClick={() => handleToggleCompletion(task.id)}
                            aria-pressed={isDone}
                            aria-label={`Mark "${task.title}" ${isDone ? 'incomplete' : 'complete'} for ${selectedDate}`}
                            className="p-1.5 -m-1.5 shrink-0 flex items-center justify-center cursor-pointer focus-visible:outline-none"
                          >
                            <span
                              className={`w-5 h-5 rounded-[5px] border flex items-center justify-center transition-colors ${
                                isDone
                                  ? 'bg-[#10B981] border-[#10B981] text-[#052E16]'
                                  : 'bg-transparent border-[#343D4B] hover:border-[#10B981]'
                              }`}
                            >
                              {isDone && <Check className="w-3.5 h-3.5 stroke-[2.75]" />}
                            </span>
                          </button>

                          <div
                            onClick={() => handleToggleCompletion(task.id)}
                            className="flex-1 min-w-0 cursor-pointer select-none"
                          >
                            <p
                              className={`text-sm font-medium leading-snug truncate ${
                                isDone
                                  ? 'text-[#8B949E] line-through decoration-[#6E7681]'
                                  : task.archived
                                    ? 'text-[#8B949E]'
                                    : 'text-[#E6EDF3]'
                              }`}
                            >
                              {task.title}
                            </p>
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#6E7681] mt-1">
                              <CategoryBadge
                                name={task.category}
                                categories={categories}
                                colorHint={task.categoryColor}
                              />
                              <span>
                                {formatFrequencyLabel(task)}
                                <span aria-hidden="true"> · </span>
                                <span
                                  className={`font-mono tabular-nums ${
                                    currentStreak >= 3 && !task.archived ? 'text-[#39D353]' : ''
                                  }`}
                                >
                                  {currentStreak}d streak
                                </span>
                              </span>
                            </div>
                          </div>

                          <div className="relative shrink-0">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setOpenMenuTaskId(menuOpen ? null : task.id);
                              }}
                              aria-label={`Actions for "${task.title}"`}
                              aria-expanded={menuOpen}
                              className="p-2 rounded-md text-[#6E7681] hover:text-[#E6EDF3] hover:bg-[#262D38] transition-colors cursor-pointer"
                            >
                              <MoreHorizontal className="w-4 h-4" />
                            </button>

                            {menuOpen && (
                              <div
                                onClick={(e) => e.stopPropagation()}
                                className="absolute right-0 top-full mt-1 z-20 w-40 bg-[#1A212B] border border-[#343D4B] rounded-lg shadow-xl py-1 text-xs"
                                role="menu"
                              >
                                <button
                                  type="button"
                                  role="menuitem"
                                  disabled={idx === 0}
                                  onClick={() => {
                                    handleReorderTask(task.id, -1);
                                    setOpenMenuTaskId(null);
                                  }}
                                  className="w-full flex items-center gap-2 px-3 py-2 text-[#E6EDF3] hover:bg-[#262D38] disabled:opacity-35 cursor-pointer disabled:cursor-default"
                                >
                                  <ArrowUp className="w-3.5 h-3.5 text-[#8B949E]" />
                                  <span>Move up</span>
                                </button>
                                <button
                                  type="button"
                                  role="menuitem"
                                  disabled={idx === visibleTasks.length - 1}
                                  onClick={() => {
                                    handleReorderTask(task.id, 1);
                                    setOpenMenuTaskId(null);
                                  }}
                                  className="w-full flex items-center gap-2 px-3 py-2 text-[#E6EDF3] hover:bg-[#262D38] disabled:opacity-35 cursor-pointer disabled:cursor-default"
                                >
                                  <ArrowDown className="w-3.5 h-3.5 text-[#8B949E]" />
                                  <span>Move down</span>
                                </button>
                                <button
                                  type="button"
                                  role="menuitem"
                                  onClick={() => {
                                    setEditingTask(task);
                                    setTaskModalOpen(true);
                                    setOpenMenuTaskId(null);
                                  }}
                                  className="w-full flex items-center gap-2 px-3 py-2 text-[#E6EDF3] hover:bg-[#262D38] cursor-pointer"
                                >
                                  <Pencil className="w-3.5 h-3.5 text-[#8B949E]" />
                                  <span>Edit</span>
                                </button>
                                <button
                                  type="button"
                                  role="menuitem"
                                  onClick={() => {
                                    handleToggleArchive(task);
                                    setOpenMenuTaskId(null);
                                  }}
                                  className="w-full flex items-center gap-2 px-3 py-2 text-[#E6EDF3] hover:bg-[#262D38] cursor-pointer"
                                >
                                  {task.archived ? (
                                    <ArchiveRestore className="w-3.5 h-3.5 text-[#F59E0B]" />
                                  ) : (
                                    <Archive className="w-3.5 h-3.5 text-[#F59E0B]" />
                                  )}
                                  <span>{task.archived ? 'Resume' : 'Pause'}</span>
                                </button>
                                <div className="my-1 border-t border-[#262D38]" />
                                <button
                                  type="button"
                                  role="menuitem"
                                  onClick={() => {
                                    handleDeleteTask(task);
                                    setOpenMenuTaskId(null);
                                  }}
                                  className="w-full flex items-center gap-2 px-3 py-2 text-[#EF4444] hover:bg-[#EF4444]/10 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>Delete</span>
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </section>

              {/* Simple & Engaging Streak Column */}
              <aside className="lg:col-span-5">
                <StreakCard
                  tasks={snapshot.tasks}
                  completions={snapshot.completions}
                  streakCount={analytics.perfectDayStreak}
                  bestStreak={analytics.bestPerfectDayStreak}
                  overallRate30d={analytics.overallRate30d}
                  selectedDate={selectedDate}
                  todayKey={todayKey}
                  onSelectDate={(dateKey) => setSelectedDate(dateKey)}
                  celebrating={celebratingStreak}
                />
              </aside>
            </div>
          </>
        )}

        {activeView === 'calendar' && (
          <CalendarView
            tasks={snapshot.tasks}
            categories={categories}
            completions={snapshot.completions}
            selectedDate={selectedDate}
            todayKey={todayKey}
            onSelectDate={setSelectedDate}
            onToggleCompletion={handleToggleCompletionForDate}
            onOpenInToday={handleJumpToDateFromCalendar}
          />
        )}

        {activeView === 'compete' && (
          <CompeteView
            user={user}
            joinedCompetitions={joinedCompetitions}
            pendingInvites={pendingInvites}
            myStats={myCompetitionStats}
            todayKey={todayKey}
            incomingLinkCode={incomingLinkCode}
            focusCompetitionId={focusCompetitionId}
            listenerError={competitionListenerError}
            shareTasksEnabled={shareTasksInCompetitions}
            onToggleShareTasks={handleToggleShareTasks}
            onCopyTaskFromFriend={handleCopyTaskFromFriend}
            onConsumeIncomingLinkCode={handleConsumeIncomingLinkCode}
            onConsumeFocusCompetitionId={() => setFocusCompetitionId(null)}
            onNotify={pushToast}
            onSyncMyStats={handleSyncMyStats}
          />
        )}

        {activeView === 'analytics' && (
          <AnalyticsView
            tasks={snapshot.tasks}
            categories={categories}
            completions={snapshot.completions}
            analytics={analytics}
            selectedDate={selectedDate}
            todayKey={todayKey}
            onJumpToDate={handleJumpToDateFromCalendar}
            onToggleCompletion={handleToggleCompletionForDate}
          />
        )}

        {activeView === 'data' && (
          <DataView
            snapshot={snapshot}
            userEmail={user.email}
            lastCloudBackupAt={lastCloudBackupAt}
            cloudBusy={cloudBusy}
            onCloudBackup={handleCloudBackup}
            onCloudRestore={() => {
              setConfirmState({ kind: 'restore-cloud' });
              return Promise.resolve();
            }}
            onExportJson={handleExportJson}
            onImportJson={handleImportJson}
            onRequestResetDemo={() => setConfirmState({ kind: 'reset-demo' })}
            onRequestDeleteAll={() => setConfirmState({ kind: 'delete-all' })}
          />
        )}
      </main>

      <footer className="relative z-10 max-w-6xl w-full mx-auto px-4 sm:px-6 pt-5 pb-24 md:pb-6 border-t border-[#262D38] flex flex-wrap items-center justify-between gap-3 text-xs text-[#6E7681]">
        <div className="flex items-center gap-2 min-w-0">
          {user.photoURL && (
            <img
              src={user.photoURL}
              alt={user.displayName || 'Account avatar'}
              referrerPolicy="no-referrer"
              className="w-5 h-5 rounded-full object-cover shrink-0"
            />
          )}
          <span className="truncate">{user.displayName || user.email}</span>
        </div>

        <button
          type="button"
          onClick={() => void handleSignOut()}
          className="inline-flex items-center gap-1.5 text-[#8B949E] hover:text-[#E6EDF3] transition-colors cursor-pointer py-1"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Sign out</span>
        </button>
      </footer>

      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-[#0B0E11]/95 backdrop-blur border-t border-[#262D38] pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid grid-cols-5 h-14">
          {(
            [
              { id: 'today', label: 'Today', Icon: CheckSquare },
              { id: 'calendar', label: 'Calendar', Icon: CalendarDays },
              { id: 'compete', label: 'Compete', Icon: Trophy },
              { id: 'analytics', label: 'Stats', Icon: BarChart2 },
              { id: 'data', label: 'Data', Icon: Database },
            ] as const
          ).map(({ id, label, Icon }) => {
            const active = activeView === id;
            const showInviteBadge = id === 'compete' && pendingInvites.length > 0;
            return (
              <button
                key={id}
                type="button"
                onClick={() => handleSwitchView(id)}
                className={`relative flex flex-col items-center justify-center gap-0.5 text-[10px] sm:text-[11px] font-medium transition-colors cursor-pointer ${
                  active ? 'text-[#10B981]' : 'text-[#8B949E]'
                }`}
              >
                <span className="relative inline-flex items-center justify-center">
                  <Icon className="w-4 h-4 shrink-0" />
                  {showInviteBadge && (
                    <span className="absolute -top-1.5 -right-2.5 min-w-[15px] h-[15px] px-1 rounded-full bg-[#10B981] text-[#052E16] text-[9px] font-bold flex items-center justify-center leading-none">
                      {pendingInvites.length}
                    </span>
                  )}
                </span>
                <span className="whitespace-nowrap truncate max-w-full px-0.5">
                  {label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      <TaskModal
        open={taskModalOpen}
        editingTask={editingTask}
        categories={categories}
        onAddCategory={handleAddCategory}
        onClose={() => {
          setTaskModalOpen(false);
          setEditingTask(null);
        }}
        onSave={handleSaveTask}
      />

      <CategoryManagerModal
        open={categoryManagerOpen}
        categories={categories}
        tasks={snapshot.tasks}
        onClose={() => setCategoryManagerOpen(false)}
        onAddCategory={handleAddCategory}
        onUpdateCategory={handleUpdateCategory}
        onDeleteCategory={handleDeleteCategory}
      />

      <CoachDrawer
        open={coachOpen}
        onClose={() => setCoachOpen(false)}
        todayKey={todayKey}
        selectedDate={selectedDate}
        todayCompleted={todaySummary.completed}
        todayTotal={todaySummary.total}
        tasks={snapshot.tasks}
        analytics={analytics}
        messages={coachMessages}
        historyLoading={coachHistoryLoading}
        onSendMessage={handleSendCoachMessage}
        onClearHistory={handleClearCoachHistory}
        onApplyTweak={handleApplyCoachTweak}
      />

      <ConfirmDialog
        open={confirmState?.kind === 'reset-demo'}
        title="Reset demo data?"
        description="This replaces your current local tasks and completion logs with the 6 sample tasks and 16 weeks of demonstration history. You can undo right after via the toast notification."
        confirmLabel="Reset data"
        destructive
        onConfirm={handleResetDemo}
        onCancel={() => setConfirmState(null)}
      />

      <ConfirmDialog
        open={confirmState?.kind === 'restore-cloud'}
        title="Restore from Cloud Firestore?"
        description="This replaces your current local tasks and completion history with your most recently backed up cloud snapshot."
        confirmLabel="Restore backup"
        onConfirm={() => void handlePerformCloudRestore()}
        onCancel={() => setConfirmState(null)}
      />

      <ConfirmDialog
        open={confirmState?.kind === 'delete-all'}
        title="Delete all data?"
        description="This permanently deletes all of your tasks, completion history, custom tags, AI chat history, and your Cloud Firestore backup. This action cannot be undone."
        confirmLabel="Delete all data"
        destructive
        onConfirm={() => void handlePerformDeleteAll()}
        onCancel={() => setConfirmState(null)}
      />

      <ConfirmDialog
        open={confirmState?.kind === 'end-competition'}
        title="End this competition?"
        description="Final leaderboard standings will be locked and no new players can join."
        confirmLabel="End competition"
        onConfirm={() => {
          if (confirmState?.kind !== 'end-competition') return;
          const comp = confirmState.competition;
          setConfirmState(null);
          void endCompetition(comp)
            .then(() => pushToast(`Ended "${comp.title}".`, 'info'))
            .catch((err: unknown) => {
              const raw = err instanceof Error ? err.message : 'Could not end competition.';
              let msg = raw;
              try {
                const parsed = JSON.parse(raw) as { error?: string };
                if (parsed.error) msg = parsed.error;
              } catch {
                // plain text
              }
              pushToast(msg, 'error');
            });
        }}
        onCancel={() => setConfirmState(null)}
      />

      <ConfirmDialog
        open={confirmState?.kind === 'leave-competition'}
        title="Leave this competition?"
        description="Your progress will be removed from the leaderboard. You can rejoin later if link-joining is enabled."
        confirmLabel="Leave"
        destructive
        onConfirm={() => {
          if (confirmState?.kind !== 'leave-competition' || !user) return;
          const comp = confirmState.competition;
          setConfirmState(null);
          void leaveCompetition(user, comp)
            .then(() => pushToast(`Left "${comp.title}".`, 'info'))
            .catch((err: unknown) => {
              const raw = err instanceof Error ? err.message : 'Could not leave competition.';
              let msg = raw;
              try {
                const parsed = JSON.parse(raw) as { error?: string };
                if (parsed.error) msg = parsed.error;
              } catch {
                // plain text
              }
              pushToast(msg, 'error');
            });
        }}
        onCancel={() => setConfirmState(null)}
      />

      <ConfirmDialog
        open={confirmState?.kind === 'delete-competition'}
        title="Delete this competition?"
        description="This permanently removes the competition and leaderboard for all participants."
        confirmLabel="Delete competition"
        destructive
        onConfirm={() => {
          if (confirmState?.kind !== 'delete-competition') return;
          const comp = confirmState.competition;
          setConfirmState(null);
          void deleteCompetition(comp)
            .then(() => pushToast(`Deleted "${comp.title}".`, 'info'))
            .catch((err: unknown) => {
              const raw = err instanceof Error ? err.message : 'Could not delete competition.';
              let msg = raw;
              try {
                const parsed = JSON.parse(raw) as { error?: string };
                if (parsed.error) msg = parsed.error;
              } catch {
                // plain text
              }
              pushToast(msg, 'error');
            });
        }}
        onCancel={() => setConfirmState(null)}
      />

      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
