import { collection, deleteDoc, doc, getDoc, getDocs, limit, query, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import type { CoachMessage } from '../types';
import { db, handleFirestoreError, OperationType } from './firebase';
import type {
  AdminOverviewResponse,
  AdminUpdateTaskInput,
  AdminUpdateUserInput,
  AdminUserDetail,
  AdminUserSummary,
} from './sqlSync';

const ADMIN_USER_LIST_LIMIT = 500;
const VALID_FREQUENCIES = new Set(['daily', 'weekdays', 'custom', 'once']);
const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

function toIsoString(val: unknown): string {
  if (typeof val === 'string') return val;
  if (val && typeof val === 'object' && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  return new Date().toISOString();
}

export async function fetchFirestoreAdminOverview(): Promise<AdminOverviewResponse> {
  const path = 'users';
  try {
    const snap = await getDocs(query(collection(db, 'users'), limit(ADMIN_USER_LIST_LIMIT)));
    const summaries: AdminUserSummary[] = await Promise.all(
      snap.docs.map(async (userDoc, idx) => {
        const u = userDoc.data() as Record<string, unknown>;
        const uid = typeof u.uid === 'string' && u.uid ? u.uid : userDoc.id;

        const [backupSnap, coachSnap] = await Promise.all([
          getDoc(doc(db, 'users', uid, 'backups', 'latest')).catch(() => null),
          getDoc(doc(db, 'users', uid, 'coach', 'default')).catch(() => null),
        ]);

        const backupData = backupSnap?.exists() ? (backupSnap.data() as Record<string, unknown>) : null;
        const coachData = coachSnap?.exists() ? (coachSnap.data() as Record<string, unknown>) : null;

        const tasks = backupData && Array.isArray(backupData.tasks) ? backupData.tasks : [];
        const completions =
          backupData && backupData.completions && typeof backupData.completions === 'object'
            ? (backupData.completions as Record<string, unknown>)
            : {};
        const messages = coachData && Array.isArray(coachData.messages) ? coachData.messages : [];

        return {
          id: 0,
          uid,
          email: typeof u.email === 'string' ? u.email : '',
          displayName: typeof u.displayName === 'string' && u.displayName ? u.displayName : 'Progress Tracker User',
          photoUrl: typeof u.photoURL === 'string' ? u.photoURL : '',
          taskCount: typeof backupData?.taskCount === 'number' ? backupData.taskCount : tasks.length,
          completionDayCount: Object.keys(completions).length,
          backupCount: backupData ? 1 : 0,
          chatMessageCount: messages.length,
          lastSavedAt:
            backupData && typeof backupData.clientSavedAt === 'string'
              ? backupData.clientSavedAt
              : backupData?.updatedAt
                ? toIsoString(backupData.updatedAt)
                : null,
          createdAt: toIsoString(u.createdAt),
          updatedAt: toIsoString(u.updatedAt),
        };
      }),
    );

    summaries.sort((a, b) => (b.lastSavedAt || b.updatedAt).localeCompare(a.lastSavedAt || a.updatedAt));

    return {
      users: summaries,
      totals: {
        totalUsers: summaries.length,
        totalTasks: summaries.reduce((acc, u) => acc + u.taskCount, 0),
        totalBackups: summaries.reduce((acc, u) => acc + u.backupCount, 0),
        totalChatMessages: summaries.reduce((acc, u) => acc + u.chatMessageCount, 0),
      },
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchFirestoreAdminUserDetail(uid: string): Promise<AdminUserDetail | null> {
  const path = `users/${uid}`;
  try {
    const [userSnap, backupSnap, coachSnap] = await Promise.all([
      getDoc(doc(db, 'users', uid)),
      getDoc(doc(db, 'users', uid, 'backups', 'latest')).catch(() => null),
      getDoc(doc(db, 'users', uid, 'coach', 'default')).catch(() => null),
    ]);

    if (!userSnap.exists()) return null;
    const u = userSnap.data() as Record<string, unknown>;
    const backupData = backupSnap?.exists() ? (backupSnap.data() as Record<string, unknown>) : null;
    const coachData = coachSnap?.exists() ? (coachSnap.data() as Record<string, unknown>) : null;

    const rawTasks = backupData && Array.isArray(backupData.tasks)
      ? (backupData.tasks as Record<string, unknown>[])
      : [];
    const rawCompletions =
      backupData && backupData.completions && typeof backupData.completions === 'object'
        ? (backupData.completions as Record<string, Record<string, boolean>>)
        : {};
    const rawMessages = coachData && Array.isArray(coachData.messages)
      ? (coachData.messages as CoachMessage[])
      : [];

    const tasks = rawTasks.map((t) => ({
      id: typeof t.id === 'string' ? t.id : '',
      title: typeof t.title === 'string' ? t.title : 'Untitled task',
      category: typeof t.category === 'string' ? t.category : 'General',
      frequency: typeof t.frequency === 'string' ? t.frequency : 'daily',
      ...(typeof t.scheduledDate === 'string' && t.scheduledDate ? { scheduledDate: t.scheduledDate } : {}),
      archived: Boolean(t.archived),
      ...(typeof t.target === 'string' && t.target ? { target: t.target } : {}),
    }));

    const catMap = new Map<string, { id: string; name: string; color: string }>();
    for (const t of rawTasks) {
      const name = typeof t.category === 'string' && t.category ? t.category : 'General';
      const key = name.toLowerCase();
      if (!catMap.has(key)) {
        catMap.set(key, {
          id: key,
          name,
          color: typeof t.categoryColor === 'string' ? t.categoryColor : 'emerald',
        });
      }
    }

    const recentCompletionDays = Object.entries(rawCompletions)
      .sort(([a], [b]) => b.localeCompare(a))
      .slice(0, 14)
      .map(([date, dayMap]) => ({
        date,
        completedCount: dayMap && typeof dayMap === 'object' ? Object.keys(dayMap).length : 0,
      }));

    const savedAt =
      backupData && typeof backupData.clientSavedAt === 'string'
        ? backupData.clientSavedAt
        : backupData?.updatedAt
          ? toIsoString(backupData.updatedAt)
          : null;

    return {
      user: {
        id: 0,
        uid,
        email: typeof u.email === 'string' ? u.email : '',
        displayName: typeof u.displayName === 'string' && u.displayName ? u.displayName : 'Progress Tracker User',
        photoUrl: typeof u.photoURL === 'string' ? u.photoURL : '',
        taskCount: tasks.length,
        completionDayCount: Object.keys(rawCompletions).length,
        backupCount: backupData ? 1 : 0,
        chatMessageCount: rawMessages.length,
        lastSavedAt: savedAt,
        createdAt: toIsoString(u.createdAt),
        updatedAt: toIsoString(u.updatedAt),
      },
      tasks,
      categories: Array.from(catMap.values()),
      backups: backupData
        ? [
            {
              id: 1,
              label: 'Latest cloud backup',
              trigger: 'auto',
              taskCount: tasks.length,
              completionDayCount: Object.keys(rawCompletions).length,
              ownerEmail: typeof u.email === 'string' ? u.email : '',
              createdAt: savedAt || toIsoString(backupData.updatedAt),
            },
          ]
        : [],
      recentCompletionDays,
      coachMessages: rawMessages,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function updateFirestoreUserDetails(
  uid: string,
  input: AdminUpdateUserInput,
): Promise<AdminUserDetail | null> {
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);

  const nextDisplayName = typeof input.displayName === 'string' ? input.displayName.trim().slice(0, 120) : '';
  if (!nextDisplayName) {
    throw new Error('Display name cannot be empty.');
  }

  const nextEmail = typeof input.email === 'string' ? input.email.trim().toLowerCase().slice(0, 254) : '';
  if (!nextEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nextEmail)) {
    throw new Error('Enter a valid email address.');
  }

  const nextPhotoUrl = typeof input.photoUrl === 'string' ? input.photoUrl.trim().slice(0, 500) : '';
  if (nextPhotoUrl && !/^https?:\/\//i.test(nextPhotoUrl)) {
    throw new Error('Photo URL must start with http:// or https:// (or leave blank).');
  }

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) return null;

    await updateDoc(ref, {
      displayName: nextDisplayName,
      email: nextEmail,
      photoURL: nextPhotoUrl,
      updatedAt: serverTimestamp(),
    });

    return fetchFirestoreAdminUserDetail(uid);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateFirestoreUserTask(
  uid: string,
  taskId: string,
  patch: AdminUpdateTaskInput,
): Promise<AdminUserDetail | null> {
  const path = `users/${uid}/backups/latest`;
  const ref = doc(db, 'users', uid, 'backups', 'latest');
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) return null;
    const data = snap.data() as Record<string, unknown>;
    const existingTasks = Array.isArray(data.tasks) ? (data.tasks as Record<string, unknown>[]) : [];

    let found = false;
    const nowIso = new Date().toISOString();
    const updatedTasks = existingTasks.map((t) => {
      if (String(t.id ?? '') !== taskId) return t;
      found = true;

      const nextTitle =
        typeof patch.title === 'string'
          ? patch.title.trim().slice(0, 80)
          : String(t.title ?? '');
      if (!nextTitle) {
        throw new Error('Task title cannot be empty.');
      }

      const nextCategory =
        typeof patch.category === 'string'
          ? (patch.category.trim().slice(0, 24) || 'Personal')
          : String(t.category ?? 'Personal');

      const nextFrequency =
        typeof patch.frequency === 'string' && VALID_FREQUENCIES.has(patch.frequency)
          ? patch.frequency
          : String(t.frequency ?? 'daily');

      const rawScheduled =
        typeof patch.scheduledDate === 'string'
          ? patch.scheduledDate.trim()
          : typeof t.scheduledDate === 'string'
            ? t.scheduledDate
            : '';

      const nextTarget =
        typeof patch.target === 'string'
          ? patch.target.trim().slice(0, 60)
          : typeof t.target === 'string'
            ? t.target
            : '';

      const nextArchived =
        typeof patch.archived === 'boolean' ? patch.archived : Boolean(t.archived);

      const cleaned: Record<string, unknown> = {
        ...t,
        title: nextTitle,
        category: nextCategory,
        frequency: nextFrequency,
        archived: nextArchived,
        updatedAt: nowIso,
      };
      if (nextFrequency === 'once' && DATE_KEY_RE.test(rawScheduled)) {
        cleaned.scheduledDate = rawScheduled;
      } else {
        delete cleaned.scheduledDate;
      }
      if (nextTarget) {
        cleaned.target = nextTarget;
      } else {
        delete cleaned.target;
      }
      return cleaned;
    });

    if (!found) return null;

    await updateDoc(ref, {
      schemaVersion: 1,
      tasks: updatedTasks,
      taskCount: updatedTasks.length,
      clientSavedAt: nowIso,
      updatedAt: serverTimestamp(),
    });

    return fetchFirestoreAdminUserDetail(uid);
  } catch (error) {
    if (error instanceof Error && error.message.includes('Task title')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createFirestoreUserTask(
  uid: string,
  input: AdminUpdateTaskInput,
): Promise<AdminUserDetail | null> {
  const cleanTitle = typeof input.title === 'string' ? input.title.trim().slice(0, 80) : '';
  if (!cleanTitle) {
    throw new Error('Task title cannot be empty.');
  }

  const cleanCategory =
    typeof input.category === 'string' ? input.category.trim().slice(0, 24) || 'Personal' : 'Personal';
  const cleanFrequency =
    typeof input.frequency === 'string' && VALID_FREQUENCIES.has(input.frequency)
      ? input.frequency
      : 'daily';
  const rawScheduled = typeof input.scheduledDate === 'string' ? input.scheduledDate.trim() : '';
  const cleanTarget = typeof input.target === 'string' ? input.target.trim().slice(0, 60) : '';
  const archived = Boolean(input.archived);

  const path = `users/${uid}/backups/latest`;
  const ref = doc(db, 'users', uid, 'backups', 'latest');
  try {
    const snap = await getDoc(ref);
    const data = snap.exists() ? (snap.data() as Record<string, unknown>) : null;
    const existingTasks =
      data && Array.isArray(data.tasks) ? (data.tasks as Record<string, unknown>[]) : [];

    const nowIso = new Date().toISOString();
    const newTask: Record<string, unknown> = {
      id: `task-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      title: cleanTitle,
      category: cleanCategory,
      frequency: cleanFrequency,
      customDays: [],
      archived,
      sortOrder: existingTasks.length,
      createdAt: nowIso,
      updatedAt: nowIso,
      ...(cleanFrequency === 'once' && DATE_KEY_RE.test(rawScheduled)
        ? { scheduledDate: rawScheduled }
        : {}),
      ...(cleanTarget ? { target: cleanTarget } : {}),
    };

    const nextTasks = [...existingTasks, newTask].slice(0, 200);
    if (!snap.exists()) {
      await setDoc(ref, {
        ownerId: uid,
        schemaVersion: 1,
        taskCount: nextTasks.length,
        tasks: nextTasks,
        completions: {},
        seeded: false,
        clientSavedAt: nowIso,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        schemaVersion: 1,
        tasks: nextTasks,
        taskCount: nextTasks.length,
        clientSavedAt: nowIso,
        updatedAt: serverTimestamp(),
      });
    }

    return fetchFirestoreAdminUserDetail(uid);
  } catch (error) {
    if (error instanceof Error && error.message.includes('Task title')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteFirestoreUserTask(
  uid: string,
  taskId: string,
): Promise<AdminUserDetail | null> {
  const path = `users/${uid}/backups/latest`;
  const ref = doc(db, 'users', uid, 'backups', 'latest');
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) return null;
    const data = snap.data() as Record<string, unknown>;
    const existingTasks = Array.isArray(data.tasks) ? (data.tasks as Record<string, unknown>[]) : [];
    const nextTasks = existingTasks.filter((t) => String(t.id ?? '') !== taskId);
    if (nextTasks.length === existingTasks.length) return null;

    const nowIso = new Date().toISOString();
    await updateDoc(ref, {
      schemaVersion: 1,
      tasks: nextTasks,
      taskCount: nextTasks.length,
      clientSavedAt: nowIso,
      updatedAt: serverTimestamp(),
    });

    return fetchFirestoreAdminUserDetail(uid);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteFirestoreUser(uid: string, currentAdminUid?: string): Promise<void> {
  if (currentAdminUid && uid === currentAdminUid) {
    throw new Error('You cannot remove your own currently signed-in admin account.');
  }
  const path = `users/${uid}`;
  try {
    await Promise.all([
      deleteDoc(doc(db, 'users', uid, 'backups', 'latest')).catch(() => {}),
      deleteDoc(doc(db, 'users', uid, 'coach', 'default')).catch(() => {}),
    ]);
    await deleteDoc(doc(db, 'users', uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
