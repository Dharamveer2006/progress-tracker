import type { AppSnapshot, BackupSummary, BackupTrigger, CoachMessage } from '../types';
import { authFetch } from './firebase';
import { migrateSnapshot } from './repository';

interface LoadStateResponse {
  snapshot: AppSnapshot | null;
  lastSavedAt: string | null;
  backups: BackupSummary[];
  coachMessages: CoachMessage[];
  accountEmail: string;
  error?: string;
}

async function parseJsonOrThrow<T>(res: Response, fallback: string): Promise<T> {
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
