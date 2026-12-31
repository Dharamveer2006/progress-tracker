import type { User } from 'firebase/auth';
import {
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import type { AppSnapshot, CoachMessage, Task } from '../types';
import { MAX_COACH_MESSAGES, MAX_COMPLETION_DAYS, MAX_TASKS } from '../types';
import { db, handleFirestoreError, OperationType } from './firebase';
import { migrateSnapshot } from './repository';

const BACKUP_DOC_ID = 'latest';
const COACH_DOC_ID = 'default';

function stripTaskUndefined(task: Task): Record<string, unknown> {
  const cleaned: Record<string, unknown> = {
    id: task.id,
    title: task.title,
    category: task.category,
    frequency: task.frequency,
    customDays: task.customDays,
    archived: task.archived,
    sortOrder: task.sortOrder,
    createdAt: task.createdAt,
    updatedAt: task.updatedAt,
  };
  if (task.categoryColor) {
    cleaned.categoryColor = task.categoryColor;
  }
  if (task.scheduledDate) {
    cleaned.scheduledDate = task.scheduledDate;
  }
  if (task.target !== undefined && task.target !== '') {
    cleaned.target = task.target;
  }
  if (task.notes !== undefined && task.notes !== '') {
    cleaned.notes = task.notes;
  }
  return cleaned;
}

function compactCompletions(completions: AppSnapshot['completions']): AppSnapshot['completions'] {
  const keys = Object.keys(completions).sort().slice(-MAX_COMPLETION_DAYS);
  const result: AppSnapshot['completions'] = {};
  for (const key of keys) {
    const entry = completions[key];
    if (entry && Object.keys(entry).length > 0) {
      result[key] = entry;
    }
  }
  return result;
}

/** Ensure parent /users/{uid} profile doc exists before any subcollection write (Master Gate). */
export async function ensureUserProfile(user: User): Promise<void> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  const payloadBase = {
    displayName: (user.displayName || 'Progress Tracker User').slice(0, 120),
    email: (user.email || '').slice(0, 254),
    photoURL: (user.photoURL || '').slice(0, 500),
    updatedAt: serverTimestamp(),
  };

  try {
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        ...payloadBase,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, payloadBase);
    }
  } catch (error) {
    handleFirestoreError(error, existingOperationGuess(error), path);
  }
}

function existingOperationGuess(error: unknown): OperationType {
  const msg = error instanceof Error ? error.message.toLowerCase() : '';
  if (msg.includes('get')) return OperationType.GET;
  return OperationType.WRITE;
}

/** Explicitly upload the user's current localStorage snapshot to Cloud Firestore. */
export async function backupSnapshotToCloud(
  user: User,
  snapshot: AppSnapshot,
): Promise<{ savedAt: string }> {
  await ensureUserProfile(user);

  const path = `users/${user.uid}/backups/${BACKUP_DOC_ID}`;
  const ref = doc(db, 'users', user.uid, 'backups', BACKUP_DOC_ID);
  const safeTasks = snapshot.tasks.slice(0, MAX_TASKS).map(stripTaskUndefined);
  const safeCompletions = compactCompletions(snapshot.completions);
  const clientSavedAt = new Date().toISOString();

  try {
    const existing = await getDoc(ref);
    const mutableFields = {
      schemaVersion: 1,
      taskCount: safeTasks.length,
      tasks: safeTasks,
      completions: safeCompletions,
      seeded: Boolean(snapshot.seeded),
      clientSavedAt,
      updatedAt: serverTimestamp(),
    };

    if (!existing.exists()) {
      await setDoc(ref, {
        ownerId: user.uid,
        ...mutableFields,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, mutableFields);
    }

    return { savedAt: clientSavedAt };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/** Fetch the latest cloud backup snapshot metadata & payload for restoring into local storage. */
export async function restoreSnapshotFromCloud(
  user: User,
): Promise<{ snapshot: AppSnapshot; savedAt: string } | null> {
  const path = `users/${user.uid}/backups/${BACKUP_DOC_ID}`;
  const ref = doc(db, 'users', user.uid, 'backups', BACKUP_DOC_ID);

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      return null;
    }
    const data = snap.data() as Record<string, unknown>;
    const savedAt = typeof data.clientSavedAt === 'string' ? data.clientSavedAt : new Date().toISOString();
    const migrated = migrateSnapshot({
      schemaVersion: data.schemaVersion,
      tasks: data.tasks,
      completions: data.completions,
      seeded: data.seeded,
      lastCloudBackupAt: savedAt,
    });
    if (!migrated) {
      return null;
    }
    return { snapshot: migrated, savedAt };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

/** Read only the last cloud backup timestamp if present. */
export async function fetchCloudBackupMeta(user: User): Promise<{ savedAt: string; taskCount: number } | null> {
  const path = `users/${user.uid}/backups/${BACKUP_DOC_ID}`;
  const ref = doc(db, 'users', user.uid, 'backups', BACKUP_DOC_ID);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) return null;
    const data = snap.data() as Record<string, unknown>;
    if (typeof data.clientSavedAt !== 'string') return null;
    return {
      savedAt: data.clientSavedAt,
      taskCount: typeof data.taskCount === 'number' ? data.taskCount : 0,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

/** Load persisted Gemini coach messages for the user. */
export async function loadCoachHistory(user: User): Promise<CoachMessage[]> {
  const path = `users/${user.uid}/coach/${COACH_DOC_ID}`;
  const ref = doc(db, 'users', user.uid, 'coach', COACH_DOC_ID);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) return [];
    const data = snap.data() as Record<string, unknown>;
    if (!Array.isArray(data.messages)) return [];
    return data.messages
      .filter((m): m is CoachMessage =>
        Boolean(m) &&
        typeof m === 'object' &&
        typeof (m as CoachMessage).text === 'string' &&
        ((m as CoachMessage).role === 'user' || (m as CoachMessage).role === 'assistant'),
      )
      .slice(-MAX_COACH_MESSAGES)
      .map((m, idx) => ({
        id: typeof m.id === 'string' ? m.id : `msg-${idx}`,
        role: m.role,
        text: m.text.slice(0, 4000),
        timestamp: typeof m.timestamp === 'string' ? m.timestamp : new Date().toISOString(),
        ...(Array.isArray(m.actions)
          ? {
              actions: m.actions
                .filter(
                  (a): a is NonNullable<CoachMessage['actions']>[number] =>
                    Boolean(a) &&
                    typeof a === 'object' &&
                    typeof a.label === 'string' &&
                    (a.status === 'done' || a.status === 'confirm' || a.status === 'error'),
                )
                .slice(0, 12)
                .map((a) => ({
                  type: a.type,
                  label: a.label.slice(0, 120),
                  status: a.status,
                  ...(typeof a.detail === 'string' ? { detail: a.detail.slice(0, 160) } : {}),
                })),
            }
          : {}),
        ...(Array.isArray(m.sources)
          ? {
              sources: m.sources
                .filter(
                  (s): s is NonNullable<CoachMessage['sources']>[number] =>
                    Boolean(s) &&
                    typeof s === 'object' &&
                    typeof s.url === 'string' &&
                    /^https?:\/\//i.test(s.url),
                )
                .slice(0, 8)
                .map((s) => ({
                  title: (typeof s.title === 'string' && s.title.trim() ? s.title : s.url).slice(0, 120),
                  url: s.url.slice(0, 500),
                })),
            }
          : {}),
        ...(m.usedWebSearch ? { usedWebSearch: true } : {}),
      }));
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

/** Persist Gemini coach thread messages to Firestore. */
export async function saveCoachHistory(user: User, messages: CoachMessage[]): Promise<void> {
  await ensureUserProfile(user);
  const path = `users/${user.uid}/coach/${COACH_DOC_ID}`;
  const ref = doc(db, 'users', user.uid, 'coach', COACH_DOC_ID);

  const boundedMessages = messages.slice(-MAX_COACH_MESSAGES).map((m) => ({
    id: m.id.slice(0, 64),
    role: m.role,
    text: m.text.slice(0, 4000),
    timestamp: m.timestamp.slice(0, 40),
    ...(Array.isArray(m.actions) && m.actions.length > 0
      ? {
          actions: m.actions.slice(0, 12).map((a) => ({
            type: a.type,
            label: a.label.slice(0, 120),
            status: a.status,
            ...(a.detail ? { detail: a.detail.slice(0, 160) } : {}),
          })),
        }
      : {}),
    ...(Array.isArray(m.sources) && m.sources.length > 0
      ? {
          sources: m.sources
            .filter((s) => s && typeof s.url === 'string' && /^https?:\/\//i.test(s.url))
            .slice(0, 8)
            .map((s) => ({
              title: (s.title || s.url).slice(0, 120),
              url: s.url.slice(0, 500),
            })),
        }
      : {}),
    ...(m.usedWebSearch ? { usedWebSearch: true } : {}),
  }));

  try {
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        ownerId: user.uid,
        messages: boundedMessages,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        messages: boundedMessages,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/** Delete all user-owned backup and AI chat documents from Cloud Firestore. */
export async function deleteAllUserCloudData(user: User): Promise<void> {
  const backupPath = `users/${user.uid}/backups/${BACKUP_DOC_ID}`;
  const coachPath = `users/${user.uid}/coach/${COACH_DOC_ID}`;
  const backupRef = doc(db, 'users', user.uid, 'backups', BACKUP_DOC_ID);
  const coachRef = doc(db, 'users', user.uid, 'coach', COACH_DOC_ID);

  try {
    await Promise.all([deleteDoc(backupRef), deleteDoc(coachRef)]);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${backupPath} & ${coachPath}`);
  }
}
