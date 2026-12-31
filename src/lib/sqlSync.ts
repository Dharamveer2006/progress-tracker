import type { AppSnapshot, BackupSummary, BackupTrigger, CoachMessage } from '../types';
import { auth, authFetch } from './firebase';
import { migrateSnapshot } from './repository';

const ADMIN_EMAIL_LOWER = 'dharamveersharma8809@gmail.com';

interface LoadStateResponse {
  snapshot: AppSnapshot | null;
  lastSavedAt: string | null;
  backups: BackupSummary[];
  coachMessages: CoachMessage[];
  accountEmail: string;
  error?: string;
}

export class SqlUnavailableError extends Error {
  constructor(message = 'PostgreSQL API endpoint is unavailable in this environment.') {
    super(message);
    this.name = 'SqlUnavailableError';
  }
}

async function parseJsonOrThrow<T>(res: Response, fallback: string): Promise<T> {
  if (res.status === 404 || res.status === 405) {
    throw new SqlUnavailableError();
  }
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `${fallback} (HTTP ${res.status})`);
  }
  return data;
}

export async function loadSqlUserState(): Promise<{
  snapshot: AppSnapshot | null;
  lastSavedAt: string | null;
  backups: BackupSummary[];
  coachMessages: CoachMessage[];
  accountEmail: string;
}> {
  const res = await authFetch('/api/data/state', { method: 'GET' });
  const data = await parseJsonOrThrow<LoadStateResponse>(res, 'Unable to load saved cloud data');
  const migrated = data.snapshot ? migrateSnapshot(data.snapshot) : null;
  return {
    snapshot: migrated,
    lastSavedAt: data.lastSavedAt ?? null,
    backups: Array.isArray(data.backups) ? data.backups : [],
    coachMessages: Array.isArray(data.coachMessages) ? data.coachMessages : [],
    accountEmail: data.accountEmail || '',
  };
}

export async function saveSqlSnapshot(
  snapshot: AppSnapshot,
  autoBackup = true,
): Promise<{ savedAt: string; autoBackupCreated: boolean; backups?: BackupSummary[] }> {
  const res = await authFetch('/api/data/state', {
    method: 'PUT',
    body: JSON.stringify({ snapshot, autoBackup }),
  });
  return parseJsonOrThrow(res, 'Unable to save progress to cloud');
}

export async function createSqlBackup(
  snapshot: AppSnapshot,
  options?: { label?: string; trigger?: BackupTrigger },
): Promise<{ backup: BackupSummary; backups: BackupSummary[] }> {
  const res = await authFetch('/api/data/backups', {
    method: 'POST',
    body: JSON.stringify({
      snapshot,
      label: options?.label,
      trigger: options?.trigger ?? 'manual',
    }),
  });
  return parseJsonOrThrow(res, 'Unable to create cloud backup');
}

export async function restoreSqlBackup(backupId: number): Promise<{
  snapshot: AppSnapshot;
  restoredFrom: BackupSummary;
  backups: BackupSummary[];
  safetyBackupCreated: boolean;
}> {
  const res = await authFetch(`/api/data/backups/${backupId}/restore`, {
    method: 'POST',
  });
  const data = await parseJsonOrThrow<{
    snapshot: AppSnapshot;
    restoredFrom: BackupSummary;
    backups: BackupSummary[];
    safetyBackupCreated: boolean;
  }>(res, 'Unable to roll back to that backup');
  const migrated = migrateSnapshot(data.snapshot);
  if (!migrated) {
    throw new Error('Selected backup contains invalid data and could not be restored.');
  }
  return {
    snapshot: migrated,
    restoredFrom: data.restoredFrom,
    backups: Array.isArray(data.backups) ? data.backups : [],
    safetyBackupCreated: Boolean(data.safetyBackupCreated),
  };
}

export async function deleteSqlBackup(
  backupId: number,
): Promise<{ ok: boolean; backups: BackupSummary[] }> {
  const res = await authFetch(`/api/data/backups/${backupId}`, {
    method: 'DELETE',
  });
  return parseJsonOrThrow(res, 'Unable to delete backup version');
}

export async function saveSqlCoachHistory(messages: CoachMessage[]): Promise<void> {
  const res = await authFetch('/api/data/coach', {
    method: 'PUT',
    body: JSON.stringify({ messages }),
  });
  await parseJsonOrThrow(res, 'Unable to save AI chat history');
}

export async function deleteAllSqlUserData(): Promise<void> {
  const res = await authFetch('/api/data/all', { method: 'DELETE' });
  await parseJsonOrThrow(res, 'Unable to delete cloud data');
}

export interface AdminUserSummary {
  id: number;
  uid: string;
  email: string;
  displayName: string;
  photoUrl: string;
  taskCount: number;
  completionDayCount: number;
  backupCount: number;
  chatMessageCount: number;
  lastSavedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminOverviewResponse {
  users: AdminUserSummary[];
  totals: {
    totalUsers: number;
    totalTasks: number;
    totalBackups: number;
    totalChatMessages: number;
  };
}

export interface AdminUserDetail {
  user: AdminUserSummary;
  tasks: {
    id: string;
    title: string;
    category: string;
    frequency: string;
    scheduledDate?: string;
    archived: boolean;
    target?: string;
  }[];
  categories: { id: string; name: string; color: string }[];
  backups: BackupSummary[];
  recentCompletionDays: { date: string; completedCount: number }[];
  coachMessages: CoachMessage[];
}

function isCurrentUserVerifiedAdminEmail(): boolean {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return false;
  return (user.email || '').trim().toLowerCase() === ADMIN_EMAIL_LOWER;
}

export async function checkIsAdmin(): Promise<boolean> {
  try {
    await auth.authStateReady();
    const res = await authFetch('/api/admin/me', { method: 'GET' });
    if (res.status === 404 || res.status === 405) {
      // Serverless host without Express /api/admin/me: firestore.rules still enforces isAdmin() server-side
      return isCurrentUserVerifiedAdminEmail();
    }
    if (!res.ok) {
      return isCurrentUserVerifiedAdminEmail();
    }
    const data = (await res.json().catch(() => ({}))) as { isAdmin?: boolean };
    if (data.isAdmin) return true;

    // Retry once with a force-refreshed ID token in case email_verified just updated
    const user = auth.currentUser;
    if (user && isCurrentUserVerifiedAdminEmail()) {
      const freshToken = await user.getIdToken(true);
      const retryRes = await fetch('/api/admin/me', {
        method: 'GET',
        headers: { Authorization: `Bearer ${freshToken}` },
      });
      if (retryRes.ok) {
        const retryData = (await retryRes.json().catch(() => ({}))) as { isAdmin?: boolean };
        if (retryData.isAdmin) return true;
      }
      if (retryRes.status === 404 || retryRes.status === 405) {
        return true;
      }
    }
    return false;
  } catch {
    return isCurrentUserVerifiedAdminEmail();
  }
}

export async function fetchAdminOverview(): Promise<AdminOverviewResponse> {
  const res = await authFetch('/api/admin/users', { method: 'GET' });
  return parseJsonOrThrow<AdminOverviewResponse>(res, 'Unable to load admin user directory');
}

export async function fetchAdminUserDetail(userId: number): Promise<AdminUserDetail> {
  const res = await authFetch(`/api/admin/users/${userId}`, { method: 'GET' });
  return parseJsonOrThrow<AdminUserDetail>(res, 'Unable to load user details');
}

export interface AdminUpdateUserInput {
  displayName?: string;
  email?: string;
  photoUrl?: string;
}

export interface AdminUpdateTaskInput {
  title?: string;
  category?: string;
  frequency?: string;
  scheduledDate?: string;
  target?: string;
  archived?: boolean;
}

export async function updateAdminUserDetails(
  userId: number,
  input: { displayName: string; email: string; photoUrl: string },
): Promise<AdminUserDetail> {
  const res = await authFetch(`/api/admin/users/${userId}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
  return parseJsonOrThrow<AdminUserDetail>(res, 'Unable to update user details');
}

export async function deleteAdminUser(
  userId: number,
): Promise<{ ok: boolean; deletedUid?: string }> {
  const res = await authFetch(`/api/admin/users/${userId}`, {
    method: 'DELETE',
  });
  return parseJsonOrThrow(res, 'Unable to remove user');
}

export async function createAdminUserTask(
  userId: number,
  input: AdminUpdateTaskInput,
): Promise<AdminUserDetail> {
  const res = await authFetch(`/api/admin/users/${userId}/tasks`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return parseJsonOrThrow<AdminUserDetail>(res, 'Unable to add task');
}

export async function updateAdminUserTask(
  userId: number,
  taskId: string,
  patch: AdminUpdateTaskInput,
): Promise<AdminUserDetail> {
  const res = await authFetch(`/api/admin/users/${userId}/tasks/${encodeURIComponent(taskId)}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
  return parseJsonOrThrow<AdminUserDetail>(res, 'Unable to update task');
}

export async function deleteAdminUserTask(
  userId: number,
  taskId: string,
): Promise<AdminUserDetail> {
  const res = await authFetch(`/api/admin/users/${userId}/tasks/${encodeURIComponent(taskId)}`, {
    method: 'DELETE',
  });
  return parseJsonOrThrow<AdminUserDetail>(res, 'Unable to remove task');
}
