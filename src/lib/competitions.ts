import type { User } from 'firebase/auth';
import {
  arrayRemove,
  arrayUnion,
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type {
  Competition,
  CompetitionParticipant,
  CompetitionSharedTask,
  CompetitionStatsSnapshot,
  CompletionMap,
  OverallAnalytics,
  Task,
} from '../types';
import {
  MAX_COMPETITION_GOAL_LEN,
  MAX_COMPETITION_INVITES,
  MAX_COMPETITION_MEMBERS,
  MAX_COMPETITION_SHARED_TASKS,
  MAX_COMPETITION_TITLE_LEN,
  MAX_TITLE_LEN,
} from '../types';
import { getTodayKey, isValidDateKey } from './date';
import { db, handleFirestoreError, OperationType } from './firebase';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function generateCompetitionCode(length = 8): string {
  const bytes = new Uint8Array(length);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let code = '';
  for (let i = 0; i < length; i += 1) {
    code += CODE_CHARS[bytes[i] % CODE_CHARS.length];
  }
  return code;
}

export function normalizeInviteEmail(raw: string): string | null {
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned || cleaned.length > 254) return null;
  if (!EMAIL_REGEX.test(cleaned)) return null;
  return cleaned;
}

/** Extract a valid competition code from either a raw code or a full shareable URL. */
export function extractCompetitionCode(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    if (trimmed.includes('://') || trimmed.includes('compete=')) {
      const url = new URL(trimmed.startsWith('http') ? trimmed : `https://example.com/?${trimmed.replace(/^\?/, '')}`);
      const param = url.searchParams.get('compete')?.trim() || '';
      return ID_REGEX.test(param) ? param : null;
    }
  } catch {
    // fall through to direct code match
  }
  return ID_REGEX.test(trimmed) ? trimmed : null;
}

export function buildCompetitionShareUrl(competitionId: string): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  return `${origin}/?compete=${encodeURIComponent(competitionId)}`;
}

export function buildGmailComposeUrl(
  email: string,
  title: string,
  creatorName: string,
  shareUrl: string,
): string {
  const subject = `Join my "${title}" streak competition on Progress Tracker`;
  const body = `Hey!\n\n${creatorName} invited you to compete in "${title}" on Progress Tracker.\n\nSign in with your Google account (${email}) and join using this link:\n${shareUrl}\n\nLet's stay consistent!`;
  return `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(email)}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

function clampInt(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, Math.round(value)));
}

export function buildStatsSnapshot(
  analytics: OverallAnalytics,
  todaySummary: { completed: number; total: number },
  todayKey: string,
  tasks: Task[] = [],
  completions: CompletionMap = {},
  shareTasks = true,
): CompetitionStatsSnapshot {
  const safeTodayKey = isValidDateKey(todayKey) ? todayKey : getTodayKey();
  const sharedTasks: CompetitionSharedTask[] = shareTasks
    ? [...tasks]
        .filter((t) => !t.archived)
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .slice(0, MAX_COMPETITION_SHARED_TASKS)
        .map((t) => {
          const st = analytics.perTask[t.id];
          return {
            id: t.id.slice(0, 64),
            title: t.title.trim().slice(0, MAX_TITLE_LEN) || 'Task',
            category: t.category.trim().slice(0, 24) || 'General',
            doneToday: Boolean(completions[safeTodayKey]?.[t.id]),
            streak: clampInt(st?.currentStreak ?? 0, 0, 5000),
            rate30d: clampInt((st?.completionRate30d ?? 0) * 100, 0, 100),
          };
        })
    : [];

  return {
    currentStreak: clampInt(analytics.perfectDayStreak, 0, 5000),
    bestStreak: clampInt(analytics.bestPerfectDayStreak, 0, 5000),
    completedToday: clampInt(todaySummary.completed, 0, 200),
    totalToday: clampInt(todaySummary.total, 0, 200),
    rate30d: clampInt(analytics.overallRate30d * 100, 0, 100),
    totalCompleted: clampInt(analytics.totalLoggedCompletions, 0, 100000),
    lastDateKey: safeTodayKey,
    shareTasks,
    tasks: sharedTasks,
  };
}

function parseCompetitionDoc(id: string, data: Record<string, unknown>): Competition {
  return {
    id,
    title: typeof data.title === 'string' ? data.title : 'Streak competition',
    goalDescription: typeof data.goalDescription === 'string' ? data.goalDescription : '',
    creatorId: typeof data.creatorId === 'string' ? data.creatorId : '',
    creatorName: typeof data.creatorName === 'string' ? data.creatorName : 'Player',
    startDate: typeof data.startDate === 'string' ? data.startDate : getTodayKey(),
    endDate: typeof data.endDate === 'string' ? data.endDate : '',
    status: data.status === 'ended' ? 'ended' : 'active',
    participantIds: Array.isArray(data.participantIds)
      ? data.participantIds.filter((v): v is string => typeof v === 'string')
      : [],
    invitedEmails: Array.isArray(data.invitedEmails)
      ? data.invitedEmails.filter((v): v is string => typeof v === 'string')
      : [],
    allowLinkJoin: Boolean(data.allowLinkJoin),
  };
}

function parseSharedTasks(raw: unknown): CompetitionSharedTask[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
    .slice(0, MAX_COMPETITION_SHARED_TASKS)
    .map((item, idx) => ({
      id: typeof item.id === 'string' ? item.id.slice(0, 64) : `shared-${idx}`,
      title: typeof item.title === 'string' ? item.title.slice(0, MAX_TITLE_LEN) : 'Task',
      category: typeof item.category === 'string' ? item.category.slice(0, 24) : 'General',
      doneToday: Boolean(item.doneToday),
      streak: typeof item.streak === 'number' ? clampInt(item.streak, 0, 5000) : 0,
      rate30d: typeof item.rate30d === 'number' ? clampInt(item.rate30d, 0, 100) : 0,
    }));
}

function parseParticipantDoc(data: Record<string, unknown>): CompetitionParticipant {
  return {
    uid: typeof data.uid === 'string' ? data.uid : '',
    competitionId: typeof data.competitionId === 'string' ? data.competitionId : '',
    displayName: typeof data.displayName === 'string' ? data.displayName : 'Player',
    photoURL: typeof data.photoURL === 'string' ? data.photoURL : '',
    currentStreak: typeof data.currentStreak === 'number' ? data.currentStreak : 0,
    bestStreak: typeof data.bestStreak === 'number' ? data.bestStreak : 0,
    completedToday: typeof data.completedToday === 'number' ? data.completedToday : 0,
    totalToday: typeof data.totalToday === 'number' ? data.totalToday : 0,
    rate30d: typeof data.rate30d === 'number' ? data.rate30d : 0,
    totalCompleted: typeof data.totalCompleted === 'number' ? data.totalCompleted : 0,
    lastDateKey: typeof data.lastDateKey === 'string' ? data.lastDateKey : getTodayKey(),
    shareTasks: data.shareTasks !== false,
    tasks: parseSharedTasks(data.tasks),
  };
}

export function sortLeaderboard(participants: CompetitionParticipant[]): CompetitionParticipant[] {
  return [...participants].sort((a, b) => {
    if (b.currentStreak !== a.currentStreak) return b.currentStreak - a.currentStreak;
    const ratioA = a.totalToday > 0 ? a.completedToday / a.totalToday : 0;
    const ratioB = b.totalToday > 0 ? b.completedToday / b.totalToday : 0;
    if (ratioB !== ratioA) return ratioB - ratioA;
    if (b.rate30d !== a.rate30d) return b.rate30d - a.rate30d;
    return b.totalCompleted - a.totalCompleted;
  });
}

function safeDisplayName(user: User): string {
  const fromProfile = user.displayName?.trim();
  if (fromProfile) return fromProfile.slice(0, 120);
  const fromEmail = user.email?.split('@')[0]?.trim();
  if (fromEmail) return fromEmail.slice(0, 120);
  return 'Player';
}

function safePhotoUrl(user: User): string {
  return (user.photoURL || '').slice(0, 500);
}

export async function createCompetition(
  user: User,
  input: {
    title: string;
    goalDescription: string;
    endDate: string;
    allowLinkJoin: boolean;
    initialInviteEmails: string[];
  },
  stats: CompetitionStatsSnapshot,
): Promise<Competition> {
  const id = generateCompetitionCode(8);
  const title = input.title.trim().slice(0, MAX_COMPETITION_TITLE_LEN);
  if (!title) {
    throw new Error('Give your competition a short name.');
  }
  const goalDescription = input.goalDescription.trim().slice(0, MAX_COMPETITION_GOAL_LEN);
  const startDate = getTodayKey();
  const endDate = input.endDate && isValidDateKey(input.endDate) ? input.endDate : '';
  const selfEmail = user.email?.trim().toLowerCase();
  const invitedEmails = [...new Set(input.initialInviteEmails)]
    .filter((e) => e !== selfEmail)
    .slice(0, MAX_COMPETITION_INVITES);
  const creatorName = safeDisplayName(user);

  const compRef = doc(db, 'competitions', id);
  const partRef = doc(db, 'competitions', id, 'participants', user.uid);

  const batch = writeBatch(db);
  batch.set(compRef, {
    id,
    title,
    goalDescription,
    creatorId: user.uid,
    creatorName,
    startDate,
    endDate,
    status: 'active',
    participantIds: [user.uid],
    invitedEmails,
    allowLinkJoin: input.allowLinkJoin,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(partRef, {
    uid: user.uid,
    competitionId: id,
    displayName: creatorName,
    photoURL: safePhotoUrl(user),
    currentStreak: stats.currentStreak,
    bestStreak: stats.bestStreak,
    completedToday: stats.completedToday,
    totalToday: stats.totalToday,
    rate30d: stats.rate30d,
    totalCompleted: stats.totalCompleted,
    lastDateKey: stats.lastDateKey,
    shareTasks: stats.shareTasks,
    tasks: stats.shareTasks ? stats.tasks.slice(0, MAX_COMPETITION_SHARED_TASKS) : [],
    joinedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `competitions/${id}`);
  }

  return {
    id,
    title,
    goalDescription,
    creatorId: user.uid,
    creatorName,
    startDate,
    endDate,
    status: 'active',
    participantIds: [user.uid],
    invitedEmails,
    allowLinkJoin: input.allowLinkJoin,
  };
}

export async function fetchCompetitionById(competitionId: string): Promise<Competition | null> {
  if (!ID_REGEX.test(competitionId)) return null;
  const path = `competitions/${competitionId}`;
  try {
    const snap = await getDoc(doc(db, 'competitions', competitionId));
    if (!snap.exists()) return null;
    return parseCompetitionDoc(snap.id, snap.data() as Record<string, unknown>);
  } catch (error) {
    const msg = error instanceof Error ? error.message.toLowerCase() : '';
    if (msg.includes('permission') || msg.includes('denied')) {
      return null;
    }
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function joinCompetition(
  user: User,
  competition: Competition,
  stats: CompetitionStatsSnapshot,
): Promise<void> {
  if (competition.participantIds.includes(user.uid)) return;
  if (competition.status !== 'active') {
    throw new Error('This competition has already ended.');
  }
  if (competition.participantIds.length >= MAX_COMPETITION_MEMBERS) {
    throw new Error(`This competition is full (max ${MAX_COMPETITION_MEMBERS} players).`);
  }

  const compRef = doc(db, 'competitions', competition.id);
  const partRef = doc(db, 'competitions', competition.id, 'participants', user.uid);

  const batch = writeBatch(db);
  batch.update(compRef, {
    participantIds: arrayUnion(user.uid),
    updatedAt: serverTimestamp(),
  });
  batch.set(partRef, {
    uid: user.uid,
    competitionId: competition.id,
    displayName: safeDisplayName(user),
    photoURL: safePhotoUrl(user),
    currentStreak: stats.currentStreak,
    bestStreak: stats.bestStreak,
    completedToday: stats.completedToday,
    totalToday: stats.totalToday,
    rate30d: stats.rate30d,
    totalCompleted: stats.totalCompleted,
    lastDateKey: stats.lastDateKey,
    shareTasks: stats.shareTasks,
    tasks: stats.shareTasks ? stats.tasks.slice(0, MAX_COMPETITION_SHARED_TASKS) : [],
    joinedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `competitions/${competition.id}`);
  }
}

export async function inviteEmailToCompetition(
  competition: Competition,
  rawEmail: string,
  selfEmail?: string | null,
): Promise<string> {
  const email = normalizeInviteEmail(rawEmail);
  if (!email) {
    throw new Error('Enter a valid email address (e.g., friend@gmail.com).');
  }
  if (selfEmail && email === selfEmail.trim().toLowerCase()) {
    throw new Error('That is your own account email.');
  }
  if (competition.invitedEmails.includes(email)) {
    return email;
  }
  if (competition.invitedEmails.length >= MAX_COMPETITION_INVITES) {
    throw new Error(`Maximum of ${MAX_COMPETITION_INVITES} invites per competition reached.`);
  }
  const ref = doc(db, 'competitions', competition.id);
  try {
    await updateDoc(ref, {
      invitedEmails: arrayUnion(email),
      updatedAt: serverTimestamp(),
    });
    return email;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `competitions/${competition.id}`);
  }
}

export async function removeInviteFromCompetition(
  competition: Competition,
  email: string,
): Promise<void> {
  const ref = doc(db, 'competitions', competition.id);
  try {
    await updateDoc(ref, {
      invitedEmails: arrayRemove(email.toLowerCase()),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `competitions/${competition.id}`);
  }
}

export async function toggleCompetitionLinkJoin(
  competition: Competition,
  allowLinkJoin: boolean,
): Promise<void> {
  const ref = doc(db, 'competitions', competition.id);
  try {
    await updateDoc(ref, {
      allowLinkJoin,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `competitions/${competition.id}`);
  }
}

export async function endCompetition(competition: Competition): Promise<void> {
  const ref = doc(db, 'competitions', competition.id);
  try {
    await updateDoc(ref, {
      status: 'ended',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `competitions/${competition.id}`);
  }
}

export async function leaveCompetition(user: User, competition: Competition): Promise<void> {
  const compRef = doc(db, 'competitions', competition.id);
  const partRef = doc(db, 'competitions', competition.id, 'participants', user.uid);
  const batch = writeBatch(db);
  batch.delete(partRef);
  batch.update(compRef, {
    participantIds: arrayRemove(user.uid),
    updatedAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `competitions/${competition.id}`);
  }
}

export async function deleteCompetition(
  competition: Competition,
  participants: CompetitionParticipant[] = [],
): Promise<void> {
  const batch = writeBatch(db);
  const uniqueUids = new Set<string>([
    ...competition.participantIds,
    ...participants.map((p) => p.uid),
  ]);
  for (const uid of uniqueUids) {
    batch.delete(doc(db, 'competitions', competition.id, 'participants', uid));
  }
  batch.delete(doc(db, 'competitions', competition.id));
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `competitions/${competition.id}`);
  }
}

export async function syncMyStatsToCompetitions(
  user: User,
  competitionIds: string[],
  stats: CompetitionStatsSnapshot,
): Promise<void> {
  if (competitionIds.length === 0) return;
  const payload = {
    displayName: safeDisplayName(user),
    photoURL: safePhotoUrl(user),
    currentStreak: stats.currentStreak,
    bestStreak: stats.bestStreak,
    completedToday: stats.completedToday,
    totalToday: stats.totalToday,
    rate30d: stats.rate30d,
    totalCompleted: stats.totalCompleted,
    lastDateKey: stats.lastDateKey,
    shareTasks: stats.shareTasks,
    tasks: stats.shareTasks ? stats.tasks.slice(0, MAX_COMPETITION_SHARED_TASKS) : [],
    updatedAt: serverTimestamp(),
  };

  await Promise.allSettled(
    competitionIds.map((compId) =>
      updateDoc(doc(db, 'competitions', compId, 'participants', user.uid), payload),
    ),
  );
}

export function subscribeMyCompetitions(
  user: User,
  onChange: (data: { joined: Competition[]; invites: Competition[] }) => void,
  onError?: (err: unknown) => void,
): () => void {
  let joinedDocs: Competition[] = [];
  let invitedDocs: Competition[] = [];

  const emit = () => {
    const joinedIds = new Set(joinedDocs.map((c) => c.id));
    const pendingInvites = invitedDocs.filter((c) => !joinedIds.has(c.id) && c.status === 'active');
    onChange({ joined: joinedDocs, invites: pendingInvites });
  };

  const joinedQuery = query(
    collection(db, 'competitions'),
    where('participantIds', 'array-contains', user.uid),
    limit(20),
  );

  const unsubJoined = onSnapshot(
    joinedQuery,
    (snap) => {
      joinedDocs = snap.docs
        .map((d) => parseCompetitionDoc(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => {
          if (a.status !== b.status) return a.status === 'active' ? -1 : 1;
          return b.startDate.localeCompare(a.startDate);
        });
      emit();
    },
    (err) => {
      console.error('Competition membership listener error:', err);
      onError?.(err);
    },
  );

  let unsubInvites: () => void = () => {};
  const emailLower = user.email?.trim().toLowerCase();
  if (emailLower) {
    const invitedQuery = query(
      collection(db, 'competitions'),
      where('invitedEmails', 'array-contains', emailLower),
      limit(20),
    );
    unsubInvites = onSnapshot(
      invitedQuery,
      (snap) => {
        invitedDocs = snap.docs.map((d) =>
          parseCompetitionDoc(d.id, d.data() as Record<string, unknown>),
        );
        emit();
      },
      (err) => {
        console.error('Competition invite listener error:', err);
        onError?.(err);
      },
    );
  }

  return () => {
    unsubJoined();
    unsubInvites();
  };
}

export function subscribeCompetitionParticipants(
  competitionId: string,
  onChange: (participants: CompetitionParticipant[]) => void,
  onError?: (err: unknown) => void,
): () => void {
  const q = query(
    collection(db, 'competitions', competitionId, 'participants'),
    limit(MAX_COMPETITION_MEMBERS),
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => parseParticipantDoc(d.data() as Record<string, unknown>));
      onChange(sortLeaderboard(list));
    },
    (err) => {
      console.error('Competition leaderboard listener error:', err);
      onError?.(err);
    },
  );
}
