import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckSquare,
  Database,
  Loader2,
  MessageSquare,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type { AdminOverviewResponse, AdminUserDetail, AdminUserSummary } from '../lib/sqlSync';
import {
  createAdminUserTask,
  deleteAdminUser,
  deleteAdminUserTask,
  fetchAdminOverview,
  fetchAdminUserDetail,
  SqlUnavailableError,
  updateAdminUserDetails,
  updateAdminUserTask,
} from '../lib/sqlSync';
import {
  createFirestoreUserTask,
  deleteFirestoreUser,
  deleteFirestoreUserTask,
  fetchFirestoreAdminOverview,
  fetchFirestoreAdminUserDetail,
  updateFirestoreUserDetails,
  updateFirestoreUserTask,
} from '../lib/cloudAdmin';
import { ConfirmDialog } from './ConfirmDialog';

interface AdminViewProps {
  currentUserUid?: string;
  onNotify?: (message: string, tone: 'success' | 'error' | 'info') => void;
}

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

function mergeOverviewUsers(
  sqlUsers: AdminUserSummary[],
  fsUsers: AdminUserSummary[],
): AdminOverviewResponse {
  const byUid = new Map<string, AdminUserSummary>();

  for (const u of sqlUsers) {
    byUid.set(u.uid, { ...u });
  }

  for (const fsUser of fsUsers) {
    const existing = byUid.get(fsUser.uid);
    if (!existing) {
      byUid.set(fsUser.uid, { ...fsUser, id: 0 });
      continue;
    }

    const useFsMeta = fsUser.updatedAt.localeCompare(existing.updatedAt) > 0;
    const latestSaved =
      fsUser.lastSavedAt && (!existing.lastSavedAt || fsUser.lastSavedAt > existing.lastSavedAt)
        ? fsUser.lastSavedAt
        : existing.lastSavedAt;

    byUid.set(fsUser.uid, {
      id: existing.id, // preserve positive SQL id
      uid: existing.uid,
      email: (useFsMeta ? fsUser.email : existing.email) || existing.email || fsUser.email,
      displayName:
        (useFsMeta ? fsUser.displayName : existing.displayName) ||
        existing.displayName ||
        fsUser.displayName,
      photoUrl: (useFsMeta ? fsUser.photoUrl : existing.photoUrl) || existing.photoUrl || fsUser.photoUrl,
      taskCount: Math.max(existing.taskCount, fsUser.taskCount),
      completionDayCount: Math.max(existing.completionDayCount, fsUser.completionDayCount),
      backupCount: Math.max(existing.backupCount, fsUser.backupCount),
      chatMessageCount: Math.max(existing.chatMessageCount, fsUser.chatMessageCount),
      lastSavedAt: latestSaved,
      createdAt:
        existing.createdAt.localeCompare(fsUser.createdAt) <= 0
          ? existing.createdAt
          : fsUser.createdAt,
      updatedAt: useFsMeta ? fsUser.updatedAt : existing.updatedAt,
    });
  }

  const users = Array.from(byUid.values()).sort((a, b) =>
    (b.lastSavedAt || b.updatedAt).localeCompare(a.lastSavedAt || a.updatedAt),
  );

  return {
    users,
    totals: {
      totalUsers: users.length,
      totalTasks: users.reduce((acc, u) => acc + u.taskCount, 0),
      totalBackups: users.reduce((acc, u) => acc + u.backupCount, 0),
      totalChatMessages: users.reduce((acc, u) => acc + u.chatMessageCount, 0),
    },
  };
}

export function AdminView({ currentUserUid, onNotify }: AdminViewProps) {
  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');

  const [selectedDetail, setSelectedDetail] = useState<AdminUserDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [usingFirestore, setUsingFirestore] = useState(false);

  // Edit user profile details state
  const [editingProfile, setEditingProfile] = useState(false);
  const [profileName, setProfileName] = useState('');
  const [profileEmail, setProfileEmail] = useState('');
  const [profilePhotoUrl, setProfilePhotoUrl] = useState('');
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  // Edit user task state inside details
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskCategory, setTaskCategory] = useState('');
  const [taskFrequency, setTaskFrequency] = useState('daily');
  const [taskScheduledDate, setTaskScheduledDate] = useState('');
  const [taskTarget, setTaskTarget] = useState('');
  const [taskArchived, setTaskArchived] = useState(false);
  const [taskBusyId, setTaskBusyId] = useState<string | null>(null);

  // Add new task for user state
  const [addingTask, setAddingTask] = useState(false);
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskCategory, setNewTaskCategory] = useState('Personal');
  const [newTaskFrequency, setNewTaskFrequency] = useState('daily');
  const [newTaskScheduledDate, setNewTaskScheduledDate] = useState('');
  const [newTaskTarget, setNewTaskTarget] = useState('');
  const [newTaskBusy, setNewTaskBusy] = useState(false);

  // Confirmation dialogs for removing users or tasks
  const [confirmRemoveUser, setConfirmRemoveUser] = useState<AdminUserSummary | null>(null);
  const [confirmRemoveTask, setConfirmRemoveTask] = useState<{
    id: string;
    title: string;
  } | null>(null);
  const [removingUid, setRemovingUid] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [sqlData, fsData] = await Promise.all([
        fetchAdminOverview(),
        fetchFirestoreAdminOverview().catch(() => null),
      ]);
      setUsingFirestore(false);
      setOverview(fsData ? mergeOverviewUsers(sqlData.users, fsData.users) : sqlData);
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

  const syncSummaryFromDetail = useCallback((detail: AdminUserDetail) => {
    setSelectedDetail(detail);
    setOverview((prev) => {
      if (!prev) return prev;
      const updatedUsers = prev.users.map((item) =>
        item.uid === detail.user.uid
          ? {
              ...item,
              displayName: detail.user.displayName,
              email: detail.user.email,
              photoUrl: detail.user.photoUrl,
              taskCount: detail.user.taskCount,
              completionDayCount: detail.user.completionDayCount,
              backupCount: detail.user.backupCount,
              chatMessageCount: detail.user.chatMessageCount,
              updatedAt: detail.user.updatedAt,
            }
          : item,
      );
      return {
        users: updatedUsers,
        totals: {
          totalUsers: updatedUsers.length,
          totalTasks: updatedUsers.reduce((acc, u) => acc + u.taskCount, 0),
          totalBackups: updatedUsers.reduce((acc, u) => acc + u.backupCount, 0),
          totalChatMessages: updatedUsers.reduce((acc, u) => acc + u.chatMessageCount, 0),
        },
      };
    });
  }, []);

  const handleOpenUser = async (target: Pick<AdminUserSummary, 'id' | 'uid'>) => {
    setDetailLoading(true);
    setDetailError(null);
    setEditingProfile(false);
    setEditingTaskId(null);
    setAddingTask(false);
    try {
      if (usingFirestore || target.id <= 0) {
        const detail = await fetchFirestoreAdminUserDetail(target.uid);
        if (!detail) {
          setDetailError('User profile not found.');
          return;
        }
        setSelectedDetail(detail);
        return;
      }

      const [sqlDetail, fsDetail] = await Promise.all([
        fetchAdminUserDetail(target.id),
        fetchFirestoreAdminUserDetail(target.uid).catch(() => null),
      ]);

      // If SQL record has no saved snapshot yet while Firestore holds their tasks, merge the Firestore tasks cleanly
      if (sqlDetail.tasks.length === 0 && fsDetail && fsDetail.tasks.length > 0) {
        setSelectedDetail({
          ...sqlDetail,
          tasks: fsDetail.tasks,
          categories: fsDetail.categories.length > 0 ? fsDetail.categories : sqlDetail.categories,
          recentCompletionDays:
            sqlDetail.recentCompletionDays.length > 0
              ? sqlDetail.recentCompletionDays
              : fsDetail.recentCompletionDays,
          user: {
            ...sqlDetail.user,
            taskCount: fsDetail.tasks.length,
            completionDayCount: Math.max(
              sqlDetail.user.completionDayCount,
              fsDetail.user.completionDayCount,
            ),
          },
        });
      } else {
        setSelectedDetail(sqlDetail);
      }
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

  const handleStartEditProfile = () => {
    if (!selectedDetail) return;
    setProfileName(selectedDetail.user.displayName);
    setProfileEmail(selectedDetail.user.email);
    setProfilePhotoUrl(selectedDetail.user.photoUrl || '');
    setProfileError(null);
    setEditingProfile(true);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDetail) return;
    setProfileError(null);

    const trimmedName = profileName.trim();
    const trimmedEmail = profileEmail.trim().toLowerCase();
    const trimmedPhoto = profilePhotoUrl.trim();
    if (!trimmedName) {
      setProfileError('Display name cannot be empty.');
      return;
    }
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setProfileError('Enter a valid email address.');
      return;
    }
    if (trimmedPhoto && !/^https?:\/\//i.test(trimmedPhoto)) {
      setProfileError('Photo URL must start with http:// or https:// (or leave blank).');
      return;
    }

    setProfileBusy(true);
    try {
      let updated: AdminUserDetail | null = null;
      if (usingFirestore || selectedDetail.user.id <= 0) {
        updated = await updateFirestoreUserDetails(selectedDetail.user.uid, {
          displayName: trimmedName,
          email: trimmedEmail,
          photoUrl: trimmedPhoto,
        });
      } else {
        try {
          updated = await updateAdminUserDetails(selectedDetail.user.id, {
            displayName: trimmedName,
            email: trimmedEmail,
            photoUrl: trimmedPhoto,
          });
          void updateFirestoreUserDetails(selectedDetail.user.uid, {
            displayName: trimmedName,
            email: trimmedEmail,
            photoUrl: trimmedPhoto,
          }).catch(() => {});
        } catch (err) {
          if (err instanceof SqlUnavailableError) {
            setUsingFirestore(true);
            updated = await updateFirestoreUserDetails(selectedDetail.user.uid, {
              displayName: trimmedName,
              email: trimmedEmail,
              photoUrl: trimmedPhoto,
            });
          } else {
            throw err;
          }
        }
      }

      if (updated) {
        syncSummaryFromDetail(updated);
        setEditingProfile(false);
        onNotify?.(`Updated details for ${updated.user.displayName}.`, 'success');
      } else {
        setProfileError('User profile could not be found.');
      }
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'Unable to save user details.');
    } finally {
      setProfileBusy(false);
    }
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDetail) return;
    setDetailError(null);

    const cleanTitle = newTaskTitle.trim();
    if (!cleanTitle) {
      setDetailError('Task title cannot be empty.');
      return;
    }

    const input = {
      title: cleanTitle,
      category: newTaskCategory.trim() || 'Personal',
      frequency: newTaskFrequency,
      ...(newTaskFrequency === 'once' && newTaskScheduledDate
        ? { scheduledDate: newTaskScheduledDate }
        : {}),
      ...(newTaskTarget.trim() ? { target: newTaskTarget.trim() } : {}),
    };

    setNewTaskBusy(true);
    try {
      let updated: AdminUserDetail | null = null;
      if (usingFirestore || selectedDetail.user.id <= 0) {
        updated = await createFirestoreUserTask(selectedDetail.user.uid, input);
      } else {
        try {
          updated = await createAdminUserTask(selectedDetail.user.id, input);
          void createFirestoreUserTask(selectedDetail.user.uid, input).catch(() => {});
        } catch (err) {
          if (err instanceof SqlUnavailableError) {
            setUsingFirestore(true);
            updated = await createFirestoreUserTask(selectedDetail.user.uid, input);
          } else {
            throw err;
          }
        }
      }

      if (updated) {
        syncSummaryFromDetail(updated);
        setAddingTask(false);
        setNewTaskTitle('');
        setNewTaskCategory('Personal');
        setNewTaskFrequency('daily');
        setNewTaskScheduledDate('');
        setNewTaskTarget('');
        onNotify?.(`Added "${cleanTitle}" to ${updated.user.displayName}'s tasks.`, 'success');
      }
    } catch (err) {
      setDetailError(err instanceof Error ? err.message : 'Unable to add task.');
    } finally {
      setNewTaskBusy(false);
    }
  };

  const handleStartEditTask = (task: AdminUserDetail['tasks'][number]) => {
    setEditingTaskId(task.id);
    setTaskTitle(task.title);
    setTaskCategory(task.category);
    setTaskFrequency(task.frequency || 'daily');
    setTaskScheduledDate(task.scheduledDate || '');
    setTaskTarget(task.target || '');
    setTaskArchived(task.archived);
    setDetailError(null);
  };

  const handleSaveTask = async (taskId: string, overrideArchived?: boolean) => {
    if (!selectedDetail) return;
    setTaskBusyId(taskId);
    setDetailError(null);

    const isInlineEdit = editingTaskId === taskId && overrideArchived === undefined;
    const patch = isInlineEdit
      ? {
          title: taskTitle.trim(),
          category: taskCategory.trim() || 'Personal',
          frequency: taskFrequency,
          scheduledDate: taskFrequency === 'once' ? taskScheduledDate : '',
          target: taskTarget.trim(),
          archived: taskArchived,
        }
      : { archived: overrideArchived };

    if (isInlineEdit && !patch.title) {
      setDetailError('Task title cannot be empty.');
      setTaskBusyId(null);
      return;
    }

    try {
      let updated: AdminUserDetail | null = null;
      if (usingFirestore || selectedDetail.user.id <= 0) {
        updated = await updateFirestoreUserTask(selectedDetail.user.uid, taskId, patch);
      } else {
        try {
          updated = await updateAdminUserTask(selectedDetail.user.id, taskId, patch);
          void updateFirestoreUserTask(selectedDetail.user.uid, taskId, patch).catch(() => {});
        } catch (err) {
          if (err instanceof SqlUnavailableError) {
            setUsingFirestore(true);
            updated = await updateFirestoreUserTask(selectedDetail.user.uid, taskId, patch);
          } else {
            throw err;
          }
        }
      }

      if (updated) {
        syncSummaryFromDetail(updated);
        if (isInlineEdit) setEditingTaskId(null);
        onNotify?.('User task updated.', 'success');
      }
    } catch (err) {
      setDetailError(err instanceof Error ? err.message : 'Unable to update task.');
    } finally {
      setTaskBusyId(null);
    }
  };

  const handleConfirmDeleteTask = async () => {
    if (!selectedDetail || !confirmRemoveTask) return;
    const targetTask = confirmRemoveTask;
    setConfirmRemoveTask(null);
    setTaskBusyId(targetTask.id);
    setDetailError(null);
    try {
      let updated: AdminUserDetail | null = null;
      if (usingFirestore || selectedDetail.user.id <= 0) {
        updated = await deleteFirestoreUserTask(selectedDetail.user.uid, targetTask.id);
      } else {
        try {
          updated = await deleteAdminUserTask(selectedDetail.user.id, targetTask.id);
          void deleteFirestoreUserTask(selectedDetail.user.uid, targetTask.id).catch(() => {});
        } catch (err) {
          if (err instanceof SqlUnavailableError) {
            setUsingFirestore(true);
            updated = await deleteFirestoreUserTask(selectedDetail.user.uid, targetTask.id);
          } else {
            throw err;
          }
        }
      }

      if (updated) {
        syncSummaryFromDetail(updated);
        if (editingTaskId === targetTask.id) setEditingTaskId(null);
        onNotify?.(`Removed task "${targetTask.title}".`, 'success');
      }
    } catch (err) {
      setDetailError(err instanceof Error ? err.message : 'Unable to remove task.');
    } finally {
      setTaskBusyId(null);
    }
  };

  const handleConfirmDeleteUser = async () => {
    if (!confirmRemoveUser) return;
    const target = confirmRemoveUser;
    setConfirmRemoveUser(null);

    if (currentUserUid && target.uid === currentUserUid) {
      onNotify?.('You cannot remove your own currently signed-in admin account.', 'error');
      return;
    }

    setRemovingUid(target.uid);
    setError(null);
    setDetailError(null);
    try {
      if (usingFirestore || target.id <= 0) {
        await deleteFirestoreUser(target.uid, currentUserUid);
      } else {
        try {
          await deleteAdminUser(target.id);
          void deleteFirestoreUser(target.uid, currentUserUid).catch(() => {});
        } catch (err) {
          if (err instanceof SqlUnavailableError) {
            setUsingFirestore(true);
            await deleteFirestoreUser(target.uid, currentUserUid);
          } else {
            throw err;
          }
        }
      }

      if (selectedDetail?.user.uid === target.uid) {
        setSelectedDetail(null);
        setEditingProfile(false);
      }

      setOverview((prev) => {
        if (!prev) return prev;
        const remaining = prev.users.filter((u) => u.uid !== target.uid);
        return {
          users: remaining,
          totals: {
            totalUsers: remaining.length,
            totalTasks: remaining.reduce((acc, u) => acc + u.taskCount, 0),
            totalBackups: remaining.reduce((acc, u) => acc + u.backupCount, 0),
            totalChatMessages: remaining.reduce((acc, u) => acc + u.chatMessageCount, 0),
          },
        };
      });

      onNotify?.(`Removed user ${target.displayName} (${target.email}).`, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to remove user.';
      if (selectedDetail) setDetailError(msg);
      else setError(msg);
      onNotify?.(msg, 'error');
    } finally {
      setRemovingUid(null);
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
    const isSelfAdmin = Boolean(currentUserUid && u.uid === currentUserUid);

    return (
      <section className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              setSelectedDetail(null);
              setEditingProfile(false);
              setEditingTaskId(null);
              setAddingTask(false);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#13181F] hover:bg-[#1A212B] border border-[#262D38] text-xs font-medium text-[#E6EDF3] transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to all users</span>
          </button>

          <div className="flex flex-wrap items-center gap-2">
            {!editingProfile && (
              <button
                type="button"
                onClick={handleStartEditProfile}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#10B981]/15 hover:bg-[#10B981]/25 border border-[#10B981]/40 text-xs font-semibold text-[#6EE7B7] transition-colors cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>Edit details</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setConfirmRemoveUser(u)}
              disabled={isSelfAdmin || removingUid === u.uid}
              title={
                isSelfAdmin
                  ? 'You cannot remove your own currently signed-in admin account'
                  : 'Remove user and all their saved data'
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#EF4444]/10 hover:bg-[#EF4444] border border-[#EF4444]/40 text-xs font-semibold text-[#FCA5A5] hover:text-white transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {removingUid === u.uid ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Trash2 className="w-3.5 h-3.5" />
              )}
              <span>Remove user</span>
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
        </div>

        {detailError && (
          <div className="rounded-lg bg-[#EF4444]/10 border border-[#EF4444]/30 px-4 py-3 text-xs text-[#FCA5A5]">
            {detailError}
          </div>
        )}

        <div className="bg-[#13181F] border border-[#262D38] rounded-xl p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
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
                <div className="flex items-center gap-2">
                  <h2 className="font-display text-base font-semibold text-[#E6EDF3] truncate">
                    {u.displayName}
                  </h2>
                  {isSelfAdmin && (
                    <span className="text-[11px] font-medium text-[#6EE7B7] shrink-0">
                      · You (Admin)
                    </span>
                  )}
                </div>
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

          {editingProfile && (
            <form
              onSubmit={(e) => void handleSaveProfile(e)}
              className="pt-4 border-t border-[#262D38] space-y-4"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <label className="space-y-1">
                  <span className="block text-[11px] font-medium text-[#8B949E]">Display name</span>
                  <input
                    type="text"
                    value={profileName}
                    onChange={(e) => setProfileName(e.target.value)}
                    maxLength={120}
                    required
                    disabled={profileBusy}
                    className="w-full px-3 py-2 rounded-lg bg-[#0B0E11] border border-[#262D38] focus:border-[#10B981] focus:outline-none text-xs text-[#E6EDF3]"
                  />
                </label>

                <label className="space-y-1">
                  <span className="block text-[11px] font-medium text-[#8B949E]">Email address</span>
                  <input
                    type="email"
                    value={profileEmail}
                    onChange={(e) => setProfileEmail(e.target.value)}
                    maxLength={254}
                    required
                    disabled={profileBusy}
                    className="w-full px-3 py-2 rounded-lg bg-[#0B0E11] border border-[#262D38] focus:border-[#10B981] focus:outline-none text-xs text-[#E6EDF3]"
                  />
                </label>

                <label className="space-y-1 sm:col-span-2 lg:col-span-1">
                  <span className="block text-[11px] font-medium text-[#8B949E]">
                    Avatar photo URL (optional)
                  </span>
                  <input
                    type="url"
                    value={profilePhotoUrl}
                    onChange={(e) => setProfilePhotoUrl(e.target.value)}
                    maxLength={500}
                    placeholder="https://..."
                    disabled={profileBusy}
                    className="w-full px-3 py-2 rounded-lg bg-[#0B0E11] border border-[#262D38] focus:border-[#10B981] focus:outline-none text-xs text-[#E6EDF3] placeholder:text-[#6E7681]"
                  />
                </label>
              </div>

              {profileError && (
                <p className="text-xs text-[#FCA5A5]" role="alert">
                  {profileError}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditingProfile(false);
                    setProfileError(null);
                  }}
                  disabled={profileBusy}
                  className="px-3 py-1.5 rounded-lg bg-[#1A212B] hover:bg-[#262D38] text-xs font-medium text-[#8B949E] hover:text-[#E6EDF3] transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={profileBusy}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#10B981] hover:bg-[#059669] text-[#052E16] text-xs font-semibold transition-colors disabled:opacity-60 cursor-pointer"
                >
                  {profileBusy ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Check className="w-3.5 h-3.5" />
                  )}
                  <span>{profileBusy ? 'Saving…' : 'Save details'}</span>
                </button>
              </div>
            </form>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-[#13181F] border border-[#262D38] rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#262D38] flex items-center justify-between gap-2">
              <div className="flex items-baseline gap-2">
                <h3 className="font-display text-sm font-semibold text-[#E6EDF3]">Saved Tasks</h3>
                <span className="text-xs text-[#6E7681] tabular-nums">{tasks.length}</span>
              </div>
              {!addingTask && (
                <button
                  type="button"
                  onClick={() => setAddingTask(true)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#10B981]/15 hover:bg-[#10B981]/25 text-xs font-medium text-[#6EE7B7] transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add task</span>
                </button>
              )}
            </div>

            {addingTask && (
              <form
                onSubmit={(e) => void handleCreateTask(e)}
                className="p-4 border-b border-[#262D38] bg-[#0B0E11]/60 space-y-3"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <label className="space-y-1 sm:col-span-2">
                    <span className="text-[11px] text-[#8B949E]">New task title</span>
                    <input
                      type="text"
                      value={newTaskTitle}
                      onChange={(e) => setNewTaskTitle(e.target.value)}
                      placeholder="e.g., Practice algorithms 45 min"
                      maxLength={80}
                      required
                      disabled={newTaskBusy}
                      className="w-full px-2.5 py-1.5 rounded-md bg-[#13181F] border border-[#262D38] focus:border-[#10B981] focus:outline-none text-xs text-[#E6EDF3]"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] text-[#8B949E]">Category</span>
                    <input
                      type="text"
                      value={newTaskCategory}
                      onChange={(e) => setNewTaskCategory(e.target.value)}
                      maxLength={24}
                      disabled={newTaskBusy}
                      className="w-full px-2.5 py-1.5 rounded-md bg-[#13181F] border border-[#262D38] focus:border-[#10B981] focus:outline-none text-xs text-[#E6EDF3]"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] text-[#8B949E]">Schedule</span>
                    <select
                      value={newTaskFrequency}
                      onChange={(e) => setNewTaskFrequency(e.target.value)}
                      disabled={newTaskBusy}
                      className="w-full px-2.5 py-1.5 rounded-md bg-[#13181F] border border-[#262D38] focus:border-[#10B981] focus:outline-none text-xs text-[#E6EDF3]"
                    >
                      <option value="daily">Daily</option>
                      <option value="once">Specific date</option>
                      <option value="custom">Custom days</option>
                    </select>
                  </label>
                  {newTaskFrequency === 'once' && (
                    <label className="space-y-1 sm:col-span-2">
                      <span className="text-[11px] text-[#8B949E]">Date</span>
                      <input
                        type="date"
                        value={newTaskScheduledDate}
                        onChange={(e) => setNewTaskScheduledDate(e.target.value)}
                        required
                        disabled={newTaskBusy}
                        className="w-full px-2.5 py-1.5 rounded-md bg-[#13181F] border border-[#262D38] focus:border-[#10B981] focus:outline-none text-xs text-[#E6EDF3]"
                      />
                    </label>
                  )}
                  <label className="space-y-1 sm:col-span-2">
                    <span className="text-[11px] text-[#8B949E]">Target (optional)</span>
                    <input
                      type="text"
                      value={newTaskTarget}
                      onChange={(e) => setNewTaskTarget(e.target.value)}
                      placeholder="e.g., 30 min"
                      maxLength={60}
                      disabled={newTaskBusy}
                      className="w-full px-2.5 py-1.5 rounded-md bg-[#13181F] border border-[#262D38] focus:border-[#10B981] focus:outline-none text-xs text-[#E6EDF3]"
                    />
                  </label>
                </div>

                <div className="flex items-center justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => setAddingTask(false)}
                    disabled={newTaskBusy}
                    className="px-2.5 py-1 rounded-md bg-[#1A212B] text-xs text-[#8B949E] hover:text-[#E6EDF3] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={newTaskBusy}
                    className="inline-flex items-center gap-1 px-3 py-1 rounded-md bg-[#10B981] hover:bg-[#059669] text-[#052E16] text-xs font-semibold cursor-pointer disabled:opacity-60"
                  >
                    {newTaskBusy ? <Loader2 className="w-3 h-3 animate-spin" /> : <Plus className="w-3 h-3" />}
                    <span>Add</span>
                  </button>
                </div>
              </form>
            )}

            {tasks.length === 0 ? (
              <p className="px-5 py-8 text-xs text-[#8B949E] text-center">No tasks saved yet.</p>
            ) : (
              <div className="divide-y divide-[#262D38] max-h-96 overflow-y-auto scrollbar-thin">
                {tasks.map((task) => {
                  const isEditingThisTask = editingTaskId === task.id;
                  const isBusy = taskBusyId === task.id;

                  if (isEditingThisTask) {
                    return (
                      <div key={task.id || task.title} className="p-4 space-y-3 bg-[#0B0E11]/60">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <label className="space-y-1 sm:col-span-2">
                            <span className="text-[11px] text-[#8B949E]">Title</span>
                            <input
                              type="text"
                              value={taskTitle}
                              onChange={(e) => setTaskTitle(e.target.value)}
                              maxLength={80}
                              disabled={isBusy}
                              className="w-full px-2.5 py-1.5 rounded-md bg-[#13181F] border border-[#262D38] focus:border-[#10B981] focus:outline-none text-xs text-[#E6EDF3]"
                            />
                          </label>
                          <label className="space-y-1">
                            <span className="text-[11px] text-[#8B949E]">Category</span>
                            <input
                              type="text"
                              value={taskCategory}
                              onChange={(e) => setTaskCategory(e.target.value)}
                              maxLength={24}
                              disabled={isBusy}
                              className="w-full px-2.5 py-1.5 rounded-md bg-[#13181F] border border-[#262D38] focus:border-[#10B981] focus:outline-none text-xs text-[#E6EDF3]"
                            />
                          </label>
                          <label className="space-y-1">
                            <span className="text-[11px] text-[#8B949E]">Schedule</span>
                            <select
                              value={taskFrequency}
                              onChange={(e) => setTaskFrequency(e.target.value)}
                              disabled={isBusy}
                              className="w-full px-2.5 py-1.5 rounded-md bg-[#13181F] border border-[#262D38] focus:border-[#10B981] focus:outline-none text-xs text-[#E6EDF3]"
                            >
                              <option value="daily">Daily</option>
                              <option value="once">Specific date</option>
                              <option value="custom">Custom days</option>
                              <option value="weekdays">Weekdays (legacy)</option>
                            </select>
                          </label>
                          {taskFrequency === 'once' && (
                            <label className="space-y-1 sm:col-span-2">
                              <span className="text-[11px] text-[#8B949E]">Specific date</span>
                              <input
                                type="date"
                                value={taskScheduledDate}
                                onChange={(e) => setTaskScheduledDate(e.target.value)}
                                disabled={isBusy}
                                className="w-full px-2.5 py-1.5 rounded-md bg-[#13181F] border border-[#262D38] focus:border-[#10B981] focus:outline-none text-xs text-[#E6EDF3]"
                              />
                            </label>
                          )}
                          <label className="space-y-1 sm:col-span-2">
                            <span className="text-[11px] text-[#8B949E]">Target (optional)</span>
                            <input
                              type="text"
                              value={taskTarget}
                              onChange={(e) => setTaskTarget(e.target.value)}
                              maxLength={60}
                              disabled={isBusy}
                              className="w-full px-2.5 py-1.5 rounded-md bg-[#13181F] border border-[#262D38] focus:border-[#10B981] focus:outline-none text-xs text-[#E6EDF3]"
                            />
                          </label>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label className="inline-flex items-center gap-2 text-xs text-[#8B949E] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={taskArchived}
                              onChange={(e) => setTaskArchived(e.target.checked)}
                              disabled={isBusy}
                              className="rounded border-[#343D4B] bg-[#0B0E11] text-[#10B981]"
                            />
                            <span>Paused</span>
                          </label>

                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setEditingTaskId(null)}
                              disabled={isBusy}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#1A212B] text-xs text-[#8B949E] hover:text-[#E6EDF3] cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                              <span>Cancel</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleSaveTask(task.id)}
                              disabled={isBusy}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#10B981] hover:bg-[#059669] text-[#052E16] text-xs font-semibold cursor-pointer disabled:opacity-60"
                            >
                              {isBusy ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <Check className="w-3 h-3" />
                              )}
                              <span>Save</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div key={task.id || task.title} className="px-4 sm:px-5 py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="text-sm text-[#E6EDF3] truncate">{task.title}</p>
                          {task.archived && (
                            <span className="text-[11px] text-[#F59E0B] shrink-0">Paused</span>
                          )}
                        </div>
                        <p className="text-[11px] text-[#8B949E] truncate">
                          {task.category} · {task.frequency}
                          {task.scheduledDate ? ` (${task.scheduledDate})` : ''}
                          {task.target ? ` · ${task.target}` : ''}
                        </p>
                      </div>

                      {task.id && (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleStartEditTask(task)}
                            disabled={isBusy}
                            title="Edit task details"
                            aria-label={`Edit task ${task.title}`}
                            className="p-1.5 rounded-md text-[#8B949E] hover:text-[#6EE7B7] hover:bg-[#10B981]/10 transition-colors cursor-pointer disabled:opacity-50"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleSaveTask(task.id, !task.archived)}
                            disabled={isBusy}
                            title={task.archived ? 'Resume task' : 'Pause task'}
                            aria-label={task.archived ? `Resume task ${task.title}` : `Pause task ${task.title}`}
                            className="p-1.5 rounded-md text-[#8B949E] hover:text-[#E6EDF3] hover:bg-[#1A212B] transition-colors cursor-pointer disabled:opacity-50"
                          >
                            {isBusy ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : task.archived ? (
                              <Play className="w-3.5 h-3.5 text-[#10B981]" />
                            ) : (
                              <Pause className="w-3.5 h-3.5 text-[#F59E0B]" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmRemoveTask({ id: task.id, title: task.title })}
                            disabled={isBusy}
                            title="Remove task"
                            aria-label={`Remove task ${task.title}`}
                            className="p-1.5 rounded-md text-[#8B949E] hover:text-[#EF4444] hover:bg-[#EF4444]/10 transition-colors cursor-pointer disabled:opacity-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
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
              <div className="divide-y divide-[#262D38] max-h-96 overflow-y-auto scrollbar-thin">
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

        <ConfirmDialog
          open={confirmRemoveUser !== null}
          title="Remove user account?"
          description={
            confirmRemoveUser
              ? `Permanently delete ${confirmRemoveUser.displayName} (${confirmRemoveUser.email}) and all of their saved tasks, streaks, backups, and AI chat history? This cannot be undone.`
              : ''
          }
          confirmLabel="Remove user"
          destructive
          onConfirm={() => void handleConfirmDeleteUser()}
          onCancel={() => setConfirmRemoveUser(null)}
        />

        <ConfirmDialog
          open={confirmRemoveTask !== null}
          title="Remove user task?"
          description={
            confirmRemoveTask
              ? `Delete "${confirmRemoveTask.title}" from this user's saved tasks?`
              : ''
          }
          confirmLabel="Remove task"
          destructive
          onConfirm={() => void handleConfirmDeleteTask()}
          onCancel={() => setConfirmRemoveTask(null)}
        />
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
              View every registered user, edit profile details or tasks, and manage accounts.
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
              {filteredUsers.map((u) => {
                const isSelfAdmin = Boolean(currentUserUid && u.uid === currentUserUid);
                return (
                  <div
                    key={u.uid || u.id}
                    className="px-4 sm:px-5 py-3.5 hover:bg-[#1A212B]/60 transition-colors flex flex-wrap items-center justify-between gap-3"
                  >
                    <button
                      type="button"
                      onClick={() => void handleOpenUser(u)}
                      disabled={detailLoading || removingUid === u.uid}
                      className="flex-1 min-w-0 text-left flex flex-wrap items-center justify-between gap-3 cursor-pointer disabled:opacity-60"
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
                          <div className="flex items-center gap-2">
                            <p className="text-sm font-medium text-[#E6EDF3] truncate">{u.displayName}</p>
                            {isSelfAdmin && (
                              <span className="text-[11px] font-medium text-[#6EE7B7] shrink-0">
                                · You
                              </span>
                            )}
                          </div>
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

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleOpenUser(u)}
                        disabled={detailLoading || removingUid === u.uid}
                        title={`View and edit ${u.displayName}`}
                        aria-label={`View and edit ${u.displayName}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-[#8B949E] hover:text-[#6EE7B7] hover:bg-[#10B981]/10 transition-colors cursor-pointer disabled:opacity-40"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">Edit</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setConfirmRemoveUser(u)}
                        disabled={isSelfAdmin || removingUid === u.uid}
                        title={
                          isSelfAdmin
                            ? 'Cannot remove your own currently signed-in admin account'
                            : `Remove ${u.displayName}`
                        }
                        aria-label={`Remove user ${u.displayName}`}
                        className="p-2 rounded-lg text-[#6E7681] hover:text-[#EF4444] hover:bg-[#EF4444]/10 transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                      >
                        {removingUid === u.uid ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Trash2 className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={confirmRemoveUser !== null}
        title="Remove user account?"
        description={
          confirmRemoveUser
            ? `Permanently delete ${confirmRemoveUser.displayName} (${confirmRemoveUser.email}) and all of their saved tasks, streaks, backups, and AI chat history? This cannot be undone.`
            : ''
        }
        confirmLabel="Remove user"
        destructive
        onConfirm={() => void handleConfirmDeleteUser()}
        onCancel={() => setConfirmRemoveUser(null)}
      />
    </section>
  );
}
