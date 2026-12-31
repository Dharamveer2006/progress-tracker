import { collection, doc, getDoc, getDocs, limit, query } from 'firebase/firestore';
import type { CoachMessage } from '../types';
import { db, handleFirestoreError, OperationType } from './firebase';
import type { AdminOverviewResponse, AdminUserDetail, AdminUserSummary } from './sqlSync';

const ADMIN_USER_LIST_LIMIT = 100;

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
          id: idx + 1,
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
        id: 1,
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
