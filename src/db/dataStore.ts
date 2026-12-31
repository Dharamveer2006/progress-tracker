import { and, asc, desc, eq, or, sql } from 'drizzle-orm';
import { db } from './index.ts';
import { coachMessages, snapshotBackups, userSnapshots, users } from './schema.ts';

export type BackupTrigger = 'manual' | 'auto' | 'pre-rollback' | 'pre-reset' | 'pre-import';

export interface DbUserIdentity {
  uid: string;
  email: string;
  displayName: string;
  photoUrl: string;
  emailVerified: boolean;
}

export interface SnapshotPayload {
  schemaVersion: 1;
  tasks: Record<string, unknown>[];
  completions: Record<string, Record<string, boolean>>;
  categories: Record<string, unknown>[];
  seeded: boolean;
  lastCloudBackupAt?: string;
}

export interface BackupSummaryRow {
  id: number;
  label: string;
  trigger: BackupTrigger;
  taskCount: number;
  completionDayCount: number;
  ownerEmail: string;
  createdAt: string;
}

export interface CoachMessagePayload {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  actions?: {
    type: string;
    label: string;
    status: 'done' | 'confirm' | 'error';
    detail?: string;
  }[];
  sources?: {
    title: string;
    url: string;
  }[];
  usedWebSearch?: boolean;
}

const MAX_TASKS = 200;
const MAX_CATEGORIES = 24;
const MAX_COMPLETION_DAYS = 730;
const MAX_COACH_MESSAGES = 80;
const MAX_BACKUPS_PER_USER = 40;
const AUTO_BACKUP_INTERVAL_MS = 10 * 60 * 1000;

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase().slice(0, 254);
}

function sanitizeBackupTrigger(raw: unknown): BackupTrigger {
  if (
    raw === 'manual' ||
    raw === 'auto' ||
    raw === 'pre-rollback' ||
    raw === 'pre-reset' ||
    raw === 'pre-import'
  ) {
    return raw;
  }
  return 'manual';
}

export function sanitizeSnapshotPayload(raw: unknown): SnapshotPayload {
  const input = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const tasks = Array.isArray(input.tasks)
    ? input.tasks
        .filter((t): t is Record<string, unknown> => Boolean(t) && typeof t === 'object')
        .slice(0, MAX_TASKS)
    : [];
  const categories = Array.isArray(input.categories)
    ? input.categories
        .filter((c): c is Record<string, unknown> => Boolean(c) && typeof c === 'object')
        .slice(0, MAX_CATEGORIES)
    : [];

  const rawCompletions =
    input.completions && typeof input.completions === 'object' && !Array.isArray(input.completions)
      ? (input.completions as Record<string, unknown>)
      : {};
  const validKeys = Object.keys(rawCompletions)
    .filter((k) => /^\d{4}-\d{2}-\d{2}$/.test(k))
    .sort()
    .slice(-MAX_COMPLETION_DAYS);
  const completions: Record<string, Record<string, boolean>> = {};
  for (const key of validKeys) {
    const dayObj = rawCompletions[key];
    if (!dayObj || typeof dayObj !== 'object' || Array.isArray(dayObj)) continue;
    const cleaned: Record<string, boolean> = {};
    for (const [taskId, val] of Object.entries(dayObj as Record<string, unknown>)) {
      if (val === true && taskId.length <= 120) {
        cleaned[taskId] = true;
      }
    }
    if (Object.keys(cleaned).length > 0) {
      completions[key] = cleaned;
    }
  }

  return {
    schemaVersion: 1,
    tasks,
    completions,
    categories,
    seeded: Boolean(input.seeded),
  };
}

export function sanitizeCoachMessages(raw: unknown): CoachMessagePayload[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (m): m is Record<string, unknown> =>
        Boolean(m) &&
        typeof m === 'object' &&
        typeof (m as Record<string, unknown>).text === 'string' &&
        ((m as Record<string, unknown>).role === 'user' ||
          (m as Record<string, unknown>).role === 'assistant'),
    )
    .slice(-MAX_COACH_MESSAGES)
    .map((m, idx) => {
      const actions = Array.isArray(m.actions)
        ? m.actions
            .filter(
              (a): a is Record<string, unknown> =>
                Boolean(a) &&
                typeof a === 'object' &&
                typeof (a as Record<string, unknown>).label === 'string' &&
                ((a as Record<string, unknown>).status === 'done' ||
                  (a as Record<string, unknown>).status === 'confirm' ||
                  (a as Record<string, unknown>).status === 'error'),
            )
            .slice(0, 12)
            .map((a) => ({
              type: typeof a.type === 'string' ? a.type.slice(0, 64) : 'action',
              label: String(a.label).slice(0, 120),
              status: a.status as 'done' | 'confirm' | 'error',
              ...(typeof a.detail === 'string' ? { detail: a.detail.slice(0, 160) } : {}),
            }))
        : undefined;

      const sources = Array.isArray(m.sources)
        ? m.sources
            .filter(
              (s): s is Record<string, unknown> =>
                Boolean(s) &&
                typeof s === 'object' &&
                typeof (s as Record<string, unknown>).url === 'string' &&
                /^https?:\/\//i.test(String((s as Record<string, unknown>).url)),
            )
            .slice(0, 8)
            .map((s) => ({
              title: (
                typeof s.title === 'string' && s.title.trim() ? s.title : String(s.url)
              ).slice(0, 120),
              url: String(s.url).slice(0, 500),
            }))
        : undefined;

      return {
        id: typeof m.id === 'string' && m.id.trim() ? m.id.slice(0, 64) : `msg-${idx}`,
        role: m.role as 'user' | 'assistant',
        text: String(m.text).slice(0, 4000),
        timestamp:
          typeof m.timestamp === 'string' && m.timestamp.trim()
            ? m.timestamp.slice(0, 40)
            : new Date().toISOString(),
        ...(actions && actions.length > 0 ? { actions } : {}),
        ...(sources && sources.length > 0 ? { sources } : {}),
        usedWebSearch: Boolean(m.usedWebSearch),
      };
    });
}

function toBackupSummary(row: {
  id: number;
  label: string;
  trigger: string;
  taskCount: number;
  completionDayCount: number;
  ownerEmail: string;
  createdAt: Date;
}): BackupSummaryRow {
  return {
    id: row.id,
    label: row.label,
    trigger: sanitizeBackupTrigger(row.trigger),
    taskCount: row.taskCount,
    completionDayCount: row.completionDayCount,
    ownerEmail: row.ownerEmail,
    createdAt: row.createdAt.toISOString(),
  };
}

function ownershipCondition(
  userIdCol: typeof snapshotBackups.userId | typeof userSnapshots.userId | typeof coachMessages.userId,
  emailCol:
    | typeof snapshotBackups.ownerEmail
    | typeof userSnapshots.ownerEmail
    | typeof coachMessages.ownerEmail,
  userId: number,
  email: string,
  emailVerified: boolean,
) {
  if (emailVerified && email) {
    return or(eq(userIdCol, userId), eq(emailCol, email));
  }
  return eq(userIdCol, userId);
}

export async function getOrCreateUser(identity: DbUserIdentity) {
  const email = normalizeEmail(identity.email);
  const displayName = (identity.displayName || email.split('@')[0] || 'Progress Tracker User').slice(
    0,
    120,
  );
  const photoUrl = (identity.photoUrl || '').slice(0, 500);

  try {
    const result = await db
      .insert(users)
      .values({
        uid: identity.uid,
        email,
        displayName,
        photoUrl,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email,
          displayName,
          photoUrl,
          updatedAt: new Date(),
        },
      })
      .returning();
    return result[0];
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Unable to sync user account right now.', { cause: error });
  }
}

export async function listBackupsForUser(
  userId: number,
  email: string,
  emailVerified: boolean,
): Promise<BackupSummaryRow[]> {
  try {
    const rows = await db
      .select({
        id: snapshotBackups.id,
        label: snapshotBackups.label,
        trigger: snapshotBackups.trigger,
        taskCount: snapshotBackups.taskCount,
        completionDayCount: snapshotBackups.completionDayCount,
        ownerEmail: snapshotBackups.ownerEmail,
        createdAt: snapshotBackups.createdAt,
      })
      .from(snapshotBackups)
      .where(
        ownershipCondition(
          snapshotBackups.userId,
          snapshotBackups.ownerEmail,
          userId,
          normalizeEmail(email),
          emailVerified,
        ),
      )
      .orderBy(desc(snapshotBackups.createdAt), desc(snapshotBackups.id))
      .limit(MAX_BACKUPS_PER_USER);

    return rows.map(toBackupSummary);
  } catch (error) {
    console.error('Failed to list backups:', error);
    throw new Error('Unable to load backup history right now.', { cause: error });
  }
}

export async function loadFullUserData(
  userId: number,
  email: string,
  emailVerified: boolean,
): Promise<{
  snapshot: SnapshotPayload | null;
  lastSavedAt: string | null;
  backups: BackupSummaryRow[];
  coachMessages: CoachMessagePayload[];
}> {
  const cleanEmail = normalizeEmail(email);
  try {
    const [latestSnapRows, backups, msgRows] = await Promise.all([
      db
        .select()
        .from(userSnapshots)
        .where(
          ownershipCondition(
            userSnapshots.userId,
            userSnapshots.ownerEmail,
            userId,
            cleanEmail,
            emailVerified,
          ),
        )
        .orderBy(desc(userSnapshots.updatedAt))
        .limit(1),
      listBackupsForUser(userId, cleanEmail, emailVerified),
      db
        .select()
        .from(coachMessages)
        .where(
          ownershipCondition(
            coachMessages.userId,
            coachMessages.ownerEmail,
            userId,
            cleanEmail,
            emailVerified,
          ),
        )
        .orderBy(asc(coachMessages.id))
        .limit(MAX_COACH_MESSAGES),
    ]);

    const latestSnap = latestSnapRows[0];
    const lastBackupAt = backups[0]?.createdAt ?? null;
    const snapshot: SnapshotPayload | null = latestSnap
      ? {
          schemaVersion: 1,
          tasks: Array.isArray(latestSnap.tasks)
            ? (latestSnap.tasks as Record<string, unknown>[])
            : [],
          completions:
            latestSnap.completions && typeof latestSnap.completions === 'object'
              ? (latestSnap.completions as Record<string, Record<string, boolean>>)
              : {},
          categories: Array.isArray(latestSnap.categories)
            ? (latestSnap.categories as Record<string, unknown>[])
            : [],
          seeded: Boolean(latestSnap.seeded),
          ...(lastBackupAt ? { lastCloudBackupAt: lastBackupAt } : {}),
        }
      : null;

    const mappedMessages: CoachMessagePayload[] = msgRows.map((m) => ({
      id: m.messageId,
      role: m.role === 'assistant' ? 'assistant' : 'user',
      text: m.text,
      timestamp: m.timestamp,
      ...(Array.isArray(m.actions) && m.actions.length > 0
        ? { actions: m.actions as CoachMessagePayload['actions'] }
        : {}),
      ...(Array.isArray(m.sources) && m.sources.length > 0
        ? { sources: m.sources as CoachMessagePayload['sources'] }
        : {}),
      ...(m.usedWebSearch ? { usedWebSearch: true } : {}),
    }));

    return {
      snapshot,
      lastSavedAt: latestSnap ? latestSnap.updatedAt.toISOString() : null,
      backups,
      coachMessages: mappedMessages,
    };
  } catch (error) {
    console.error('Failed to load full user data:', error);
    throw new Error('Unable to load your saved cloud data right now.', { cause: error });
  }
}

async function pruneOldBackupsTx(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  userId: number,
  cleanEmail: string,
  emailVerified: boolean,
) {
  const existing = await tx
    .select({ id: snapshotBackups.id })
    .from(snapshotBackups)
    .where(
      ownershipCondition(
        snapshotBackups.userId,
        snapshotBackups.ownerEmail,
        userId,
        cleanEmail,
        emailVerified,
      ),
    )
    .orderBy(desc(snapshotBackups.createdAt), desc(snapshotBackups.id));

  if (existing.length > MAX_BACKUPS_PER_USER) {
    const staleIds = existing.slice(MAX_BACKUPS_PER_USER).map((r) => r.id);
    for (const staleId of staleIds) {
      await tx.delete(snapshotBackups).where(eq(snapshotBackups.id, staleId));
    }
  }
}

export async function saveUserSnapshotState(
  userRow: { id: number; uid: string; email: string },
  rawSnapshot: unknown,
  options: { autoBackup?: boolean; emailVerified: boolean },
): Promise<{ savedAt: string; autoBackupCreated: boolean; backups?: BackupSummaryRow[] }> {
  const safe = sanitizeSnapshotPayload(rawSnapshot);
  const cleanEmail = normalizeEmail(userRow.email);
  const nowIso = new Date().toISOString();
  const completionDayCount = Object.keys(safe.completions).length;

  try {
    let autoBackupCreated = false;

    await db.transaction(async (tx) => {
      await tx
        .insert(userSnapshots)
        .values({
          userId: userRow.id,
          ownerUid: userRow.uid,
          ownerEmail: cleanEmail,
          schemaVersion: 1,
          tasks: safe.tasks,
          completions: safe.completions,
          categories: safe.categories,
          seeded: safe.seeded,
          taskCount: safe.tasks.length,
          completionDayCount,
          clientUpdatedAt: nowIso,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: userSnapshots.userId,
          set: {
            ownerUid: userRow.uid,
            ownerEmail: cleanEmail,
            schemaVersion: 1,
            tasks: safe.tasks,
            completions: safe.completions,
            categories: safe.categories,
            seeded: safe.seeded,
            taskCount: safe.tasks.length,
            completionDayCount,
            clientUpdatedAt: nowIso,
            updatedAt: new Date(),
          },
        });

      if (options.autoBackup && (safe.tasks.length > 0 || completionDayCount > 0)) {
        const latestRows = await tx
          .select({ createdAt: snapshotBackups.createdAt })
          .from(snapshotBackups)
          .where(
            ownershipCondition(
              snapshotBackups.userId,
              snapshotBackups.ownerEmail,
              userRow.id,
              cleanEmail,
              options.emailVerified,
            ),
          )
          .orderBy(desc(snapshotBackups.createdAt), desc(snapshotBackups.id))
          .limit(1);

        const latestAt = latestRows[0]?.createdAt?.getTime() ?? 0;
        if (Date.now() - latestAt >= AUTO_BACKUP_INTERVAL_MS) {
          await tx.insert(snapshotBackups).values({
            userId: userRow.id,
            ownerUid: userRow.uid,
            ownerEmail: cleanEmail,
            label: 'Auto-backup checkpoint',
            trigger: 'auto',
            schemaVersion: 1,
            tasks: safe.tasks,
            completions: safe.completions,
            categories: safe.categories,
            seeded: safe.seeded,
            taskCount: safe.tasks.length,
            completionDayCount,
          });
          await pruneOldBackupsTx(tx, userRow.id, cleanEmail, options.emailVerified);
          autoBackupCreated = true;
        }
      }
    });

    const backups = autoBackupCreated
      ? await listBackupsForUser(userRow.id, cleanEmail, options.emailVerified)
      : undefined;

    return { savedAt: nowIso, autoBackupCreated, backups };
  } catch (error) {
    console.error('Failed to save user snapshot:', error);
    throw new Error('Unable to save your progress right now.', { cause: error });
  }
}

export async function createNamedBackup(
  userRow: { id: number; uid: string; email: string },
  rawSnapshot: unknown,
  opts: { label?: string; trigger?: BackupTrigger; emailVerified: boolean },
): Promise<{ backup: BackupSummaryRow; backups: BackupSummaryRow[] }> {
  const safe = sanitizeSnapshotPayload(rawSnapshot);
  const cleanEmail = normalizeEmail(userRow.email);
  const trigger = sanitizeBackupTrigger(opts.trigger ?? 'manual');
  const defaultLabel =
    trigger === 'pre-reset'
      ? 'Before demo reset'
      : trigger === 'pre-import'
        ? 'Before JSON import'
        : trigger === 'pre-rollback'
          ? 'Before rollback'
          : trigger === 'auto'
            ? 'Auto-backup checkpoint'
            : 'Manual backup';
  const label = (opts.label?.trim() || defaultLabel).slice(0, 80);
  const completionDayCount = Object.keys(safe.completions).length;

  try {
    const inserted = await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(snapshotBackups)
        .values({
          userId: userRow.id,
          ownerUid: userRow.uid,
          ownerEmail: cleanEmail,
          label,
          trigger,
          schemaVersion: 1,
          tasks: safe.tasks,
          completions: safe.completions,
          categories: safe.categories,
          seeded: safe.seeded,
          taskCount: safe.tasks.length,
          completionDayCount,
        })
        .returning({
          id: snapshotBackups.id,
          label: snapshotBackups.label,
          trigger: snapshotBackups.trigger,
          taskCount: snapshotBackups.taskCount,
          completionDayCount: snapshotBackups.completionDayCount,
          ownerEmail: snapshotBackups.ownerEmail,
          createdAt: snapshotBackups.createdAt,
        });

      await tx
        .insert(userSnapshots)
        .values({
          userId: userRow.id,
          ownerUid: userRow.uid,
          ownerEmail: cleanEmail,
          schemaVersion: 1,
          tasks: safe.tasks,
          completions: safe.completions,
          categories: safe.categories,
          seeded: safe.seeded,
          taskCount: safe.tasks.length,
          completionDayCount,
          clientUpdatedAt: row.createdAt.toISOString(),
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: userSnapshots.userId,
          set: {
            ownerUid: userRow.uid,
            ownerEmail: cleanEmail,
            schemaVersion: 1,
            tasks: safe.tasks,
            completions: safe.completions,
            categories: safe.categories,
            seeded: safe.seeded,
            taskCount: safe.tasks.length,
            completionDayCount,
            clientUpdatedAt: row.createdAt.toISOString(),
            updatedAt: new Date(),
          },
        });

      await pruneOldBackupsTx(tx, userRow.id, cleanEmail, opts.emailVerified);
      return row;
    });

    const backups = await listBackupsForUser(userRow.id, cleanEmail, opts.emailVerified);
    return { backup: toBackupSummary(inserted), backups };
  } catch (error) {
    console.error('Failed to create backup snapshot:', error);
    throw new Error('Unable to create a cloud backup right now.', { cause: error });
  }
}

export async function rollbackSnapshotToBackup(
  userRow: { id: number; uid: string; email: string },
  backupId: number,
  emailVerified: boolean,
): Promise<
  | {
      found: false;
    }
  | {
      found: true;
      snapshot: SnapshotPayload;
      restoredFrom: BackupSummaryRow;
      backups: BackupSummaryRow[];
      safetyBackupCreated: boolean;
    }
> {
  const cleanEmail = normalizeEmail(userRow.email);
  try {
    const result = await db.transaction(async (tx) => {
      const targetRows = await tx
        .select()
        .from(snapshotBackups)
        .where(
          and(
            eq(snapshotBackups.id, backupId),
            ownershipCondition(
              snapshotBackups.userId,
              snapshotBackups.ownerEmail,
              userRow.id,
              cleanEmail,
              emailVerified,
            ),
          ),
        )
        .limit(1);

      const target = targetRows[0];
      if (!target) {
        return null;
      }

      const currentRows = await tx
        .select()
        .from(userSnapshots)
        .where(
          ownershipCondition(
            userSnapshots.userId,
            userSnapshots.ownerEmail,
            userRow.id,
            cleanEmail,
            emailVerified,
          ),
        )
        .orderBy(desc(userSnapshots.updatedAt))
        .limit(1);
      const current = currentRows[0];

      let safetyBackupCreated = false;
      if (current && (current.taskCount > 0 || current.completionDayCount > 0)) {
        const currentSig = JSON.stringify({
          tasks: current.tasks,
          completions: current.completions,
          categories: current.categories,
        });
        const targetSig = JSON.stringify({
          tasks: target.tasks,
          completions: target.completions,
          categories: target.categories,
        });
        if (currentSig !== targetSig) {
          await tx.insert(snapshotBackups).values({
            userId: userRow.id,
            ownerUid: userRow.uid,
            ownerEmail: cleanEmail,
            label: `Safety copy before rollback to "${target.label.slice(0, 40)}"`,
            trigger: 'pre-rollback',
            schemaVersion: 1,
            tasks: current.tasks,
            completions: current.completions,
            categories: current.categories,
            seeded: current.seeded,
            taskCount: current.taskCount,
            completionDayCount: current.completionDayCount,
          });
          safetyBackupCreated = true;
        }
      }

      const nowIso = new Date().toISOString();
      await tx
        .insert(userSnapshots)
        .values({
          userId: userRow.id,
          ownerUid: userRow.uid,
          ownerEmail: cleanEmail,
          schemaVersion: 1,
          tasks: target.tasks,
          completions: target.completions,
          categories: target.categories,
          seeded: target.seeded,
          taskCount: target.taskCount,
          completionDayCount: target.completionDayCount,
          clientUpdatedAt: nowIso,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: userSnapshots.userId,
          set: {
            ownerUid: userRow.uid,
            ownerEmail: cleanEmail,
            schemaVersion: 1,
            tasks: target.tasks,
            completions: target.completions,
            categories: target.categories,
            seeded: target.seeded,
            taskCount: target.taskCount,
            completionDayCount: target.completionDayCount,
            clientUpdatedAt: nowIso,
            updatedAt: new Date(),
          },
        });

      await pruneOldBackupsTx(tx, userRow.id, cleanEmail, emailVerified);
      return { target, safetyBackupCreated, nowIso };
    });

    if (!result) {
      return { found: false };
    }

    const backups = await listBackupsForUser(userRow.id, cleanEmail, emailVerified);
    const snapshot: SnapshotPayload = {
      schemaVersion: 1,
      tasks: Array.isArray(result.target.tasks)
        ? (result.target.tasks as Record<string, unknown>[])
        : [],
      completions:
        result.target.completions && typeof result.target.completions === 'object'
          ? (result.target.completions as Record<string, Record<string, boolean>>)
          : {},
      categories: Array.isArray(result.target.categories)
        ? (result.target.categories as Record<string, unknown>[])
        : [],
      seeded: Boolean(result.target.seeded),
      lastCloudBackupAt: result.target.createdAt.toISOString(),
    };

    return {
      found: true,
      snapshot,
      restoredFrom: toBackupSummary(result.target),
      backups,
      safetyBackupCreated: result.safetyBackupCreated,
    };
  } catch (error) {
    console.error('Failed to rollback snapshot:', error);
    throw new Error('Unable to roll back to that backup right now.', { cause: error });
  }
}

export async function deleteBackupById(
  userRow: { id: number; email: string },
  backupId: number,
  emailVerified: boolean,
): Promise<boolean> {
  const cleanEmail = normalizeEmail(userRow.email);
  try {
    const deleted = await db
      .delete(snapshotBackups)
      .where(
        and(
          eq(snapshotBackups.id, backupId),
          ownershipCondition(
            snapshotBackups.userId,
            snapshotBackups.ownerEmail,
            userRow.id,
            cleanEmail,
            emailVerified,
          ),
        ),
      )
      .returning({ id: snapshotBackups.id });
    return deleted.length > 0;
  } catch (error) {
    console.error('Failed to delete backup:', error);
    throw new Error('Unable to delete that backup right now.', { cause: error });
  }
}

export async function replaceCoachMessages(
  userRow: { id: number; uid: string; email: string },
  rawMessages: unknown,
  emailVerified: boolean,
): Promise<void> {
  const safe = sanitizeCoachMessages(rawMessages);
  const cleanEmail = normalizeEmail(userRow.email);

  try {
    await db.transaction(async (tx) => {
      await tx
        .delete(coachMessages)
        .where(
          ownershipCondition(
            coachMessages.userId,
            coachMessages.ownerEmail,
            userRow.id,
            cleanEmail,
            emailVerified,
          ),
        );
      if (safe.length > 0) {
        await tx.insert(coachMessages).values(
          safe.map((m) => ({
            userId: userRow.id,
            ownerUid: userRow.uid,
            ownerEmail: cleanEmail,
            messageId: m.id,
            role: m.role,
            text: m.text,
            actions: m.actions ?? null,
            sources: m.sources ?? null,
            usedWebSearch: Boolean(m.usedWebSearch),
            timestamp: m.timestamp,
          })),
        );
      }
    });
  } catch (error) {
    console.error('Failed to save coach messages:', error);
    throw new Error('Unable to save AI chat history right now.', { cause: error });
  }
}

export async function deleteAllAccountData(
  userRow: { id: number; email: string },
  emailVerified: boolean,
): Promise<void> {
  const cleanEmail = normalizeEmail(userRow.email);
  try {
    await db.transaction(async (tx) => {
      await tx
        .delete(coachMessages)
        .where(
          ownershipCondition(
            coachMessages.userId,
            coachMessages.ownerEmail,
            userRow.id,
            cleanEmail,
            emailVerified,
          ),
        );
      await tx
        .delete(snapshotBackups)
        .where(
          ownershipCondition(
            snapshotBackups.userId,
            snapshotBackups.ownerEmail,
            userRow.id,
            cleanEmail,
            emailVerified,
          ),
        );
      await tx
        .delete(userSnapshots)
        .where(
          ownershipCondition(
            userSnapshots.userId,
            userSnapshots.ownerEmail,
            userRow.id,
            cleanEmail,
            emailVerified,
          ),
        );
    });
  } catch (error) {
    console.error('Failed to delete all user SQL data:', error);
    throw new Error('Unable to delete cloud data right now.', { cause: error });
  }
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
  backups: BackupSummaryRow[];
  recentCompletionDays: { date: string; completedCount: number }[];
  coachMessages: CoachMessagePayload[];
}

export async function listAllUsersForAdmin(): Promise<{
  users: AdminUserSummary[];
  totals: {
    totalUsers: number;
    totalTasks: number;
    totalBackups: number;
    totalChatMessages: number;
  };
}> {
  try {
    const [userRows, snapRows, backupRows, msgRows] = await Promise.all([
      db.select().from(users).orderBy(desc(users.updatedAt)),
      db
        .select({
          userId: userSnapshots.userId,
          tasks: userSnapshots.tasks,
          completions: userSnapshots.completions,
          updatedAt: userSnapshots.updatedAt,
        })
        .from(userSnapshots),
      db
        .select({
          userId: snapshotBackups.userId,
          count: sql<number>`count(*)::int`,
        })
        .from(snapshotBackups)
        .groupBy(snapshotBackups.userId),
      db
        .select({
          userId: coachMessages.userId,
          count: sql<number>`count(*)::int`,
        })
        .from(coachMessages)
        .groupBy(coachMessages.userId),
    ]);

    const snapByUser = new Map<
      number,
      { taskCount: number; completionDayCount: number; updatedAt: Date }
    >();
    for (const s of snapRows) {
      const taskCount = Array.isArray(s.tasks) ? s.tasks.length : 0;
      const completionDayCount =
        s.completions && typeof s.completions === 'object' ? Object.keys(s.completions).length : 0;
      snapByUser.set(s.userId, { taskCount, completionDayCount, updatedAt: s.updatedAt });
    }

    const backupsByUser = new Map<number, number>();
    for (const b of backupRows) {
      backupsByUser.set(b.userId, Number(b.count) || 0);
    }

    const chatsByUser = new Map<number, number>();
    for (const m of msgRows) {
      chatsByUser.set(m.userId, Number(m.count) || 0);
    }

    let totalTasks = 0;
    let totalBackups = 0;
    let totalChatMessages = 0;

    const mapped: AdminUserSummary[] = userRows.map((u) => {
      const snap = snapByUser.get(u.id);
      const taskCount = snap?.taskCount ?? 0;
      const completionDayCount = snap?.completionDayCount ?? 0;
      const backupCount = backupsByUser.get(u.id) ?? 0;
      const chatMessageCount = chatsByUser.get(u.id) ?? 0;
      totalTasks += taskCount;
      totalBackups += backupCount;
      totalChatMessages += chatMessageCount;
      return {
        id: u.id,
        uid: u.uid,
        email: u.email,
        displayName: u.displayName,
        photoUrl: u.photoUrl,
        taskCount,
        completionDayCount,
        backupCount,
        chatMessageCount,
        lastSavedAt: snap?.updatedAt ? snap.updatedAt.toISOString() : null,
        createdAt: u.createdAt.toISOString(),
        updatedAt: u.updatedAt.toISOString(),
      };
    });

    return {
      users: mapped,
      totals: {
        totalUsers: mapped.length,
        totalTasks,
        totalBackups,
        totalChatMessages,
      },
    };
  } catch (error) {
    console.error('Failed to list users for admin:', error);
    throw new Error('Unable to load user directory right now.', { cause: error });
  }
}

export async function getUserDetailForAdmin(targetUserId: number): Promise<AdminUserDetail | null> {
  try {
    const userRows = await db.select().from(users).where(eq(users.id, targetUserId)).limit(1);
    const u = userRows[0];
    if (!u) return null;

    const [snapRows, backupRows, msgRows] = await Promise.all([
      db.select().from(userSnapshots).where(eq(userSnapshots.userId, u.id)).limit(1),
      db
        .select({
          id: snapshotBackups.id,
          label: snapshotBackups.label,
          trigger: snapshotBackups.trigger,
          taskCount: snapshotBackups.taskCount,
          completionDayCount: snapshotBackups.completionDayCount,
          ownerEmail: snapshotBackups.ownerEmail,
          createdAt: snapshotBackups.createdAt,
        })
        .from(snapshotBackups)
        .where(eq(snapshotBackups.userId, u.id))
        .orderBy(desc(snapshotBackups.createdAt), desc(snapshotBackups.id)),
      db
        .select()
        .from(coachMessages)
        .where(eq(coachMessages.userId, u.id))
        .orderBy(asc(coachMessages.id)),
    ]);

    const snap = snapRows[0];
    const rawTasks = snap && Array.isArray(snap.tasks) ? (snap.tasks as Record<string, unknown>[]) : [];
    const rawCategories =
      snap && Array.isArray(snap.categories) ? (snap.categories as Record<string, unknown>[]) : [];
    const rawCompletions =
      snap && snap.completions && typeof snap.completions === 'object'
        ? (snap.completions as Record<string, Record<string, boolean>>)
        : {};

    const tasks = rawTasks.map((t) => ({
      id: typeof t.id === 'string' ? t.id : '',
      title: typeof t.title === 'string' ? t.title : 'Untitled task',
      category: typeof t.category === 'string' ? t.category : 'General',
      frequency: typeof t.frequency === 'string' ? t.frequency : 'daily',
      ...(typeof t.scheduledDate === 'string' && t.scheduledDate ? { scheduledDate: t.scheduledDate } : {}),
      archived: Boolean(t.archived),
      ...(typeof t.target === 'string' && t.target ? { target: t.target } : {}),
    }));

    const categories = rawCategories.map((c) => ({
      id: typeof c.id === 'string' ? c.id : '',
      name: typeof c.name === 'string' ? c.name : '',
      color: typeof c.color === 'string' ? c.color : 'emerald',
    }));

    const recentCompletionDays = Object.entries(rawCompletions)
      .sort(([a], [b]) => b.localeCompare(a))
      .slice(0, 14)
      .map(([date, dayMap]) => ({
        date,
        completedCount: dayMap && typeof dayMap === 'object' ? Object.keys(dayMap).length : 0,
      }));

    const mappedMessages: CoachMessagePayload[] = msgRows.map((m) => ({
      id: m.messageId,
      role: m.role === 'assistant' ? 'assistant' : 'user',
      text: m.text,
      timestamp: m.timestamp,
      ...(Array.isArray(m.actions) && m.actions.length > 0
        ? { actions: m.actions as CoachMessagePayload['actions'] }
        : {}),
      ...(Array.isArray(m.sources) && m.sources.length > 0
        ? { sources: m.sources as CoachMessagePayload['sources'] }
        : {}),
      ...(m.usedWebSearch ? { usedWebSearch: true } : {}),
    }));

    return {
      user: {
        id: u.id,
        uid: u.uid,
        email: u.email,
        displayName: u.displayName,
        photoUrl: u.photoUrl,
        taskCount: tasks.length,
        completionDayCount: Object.keys(rawCompletions).length,
        backupCount: backupRows.length,
        chatMessageCount: mappedMessages.length,
        lastSavedAt: snap?.updatedAt ? snap.updatedAt.toISOString() : null,
        createdAt: u.createdAt.toISOString(),
        updatedAt: u.updatedAt.toISOString(),
      },
      tasks,
      categories,
      backups: backupRows.map(toBackupSummary),
      recentCompletionDays,
      coachMessages: mappedMessages,
    };
  } catch (error) {
    console.error('Failed to load user detail for admin:', error);
    throw new Error('Unable to load user details right now.', { cause: error });
  }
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

const VALID_FREQUENCIES = new Set(['daily', 'weekdays', 'custom', 'once']);
const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

export async function updateUserDetailsForAdmin(
  targetUserId: number,
  input: AdminUpdateUserInput,
): Promise<AdminUserDetail | null> {
  try {
    const existingRows = await db.select().from(users).where(eq(users.id, targetUserId)).limit(1);
    const existing = existingRows[0];
    if (!existing) return null;

    const nextDisplayName =
      typeof input.displayName === 'string'
        ? input.displayName.trim().slice(0, 120)
        : existing.displayName;
    if (!nextDisplayName) {
      throw new Error('Display name cannot be empty.');
    }

    const nextEmail =
      typeof input.email === 'string'
        ? normalizeEmail(input.email).slice(0, 254)
        : existing.email;
    if (!nextEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nextEmail)) {
      throw new Error('Enter a valid email address.');
    }

    const nextPhotoUrl =
      typeof input.photoUrl === 'string'
        ? input.photoUrl.trim().slice(0, 500)
        : existing.photoUrl;
    if (nextPhotoUrl && !/^https?:\/\//i.test(nextPhotoUrl)) {
      throw new Error('Photo URL must start with http:// or https:// (or leave blank).');
    }

    const now = new Date();
    await db.transaction(async (tx) => {
      await tx
        .update(users)
        .set({
          displayName: nextDisplayName,
          email: nextEmail,
          photoUrl: nextPhotoUrl,
          updatedAt: now,
        })
        .where(eq(users.id, targetUserId));

      if (nextEmail !== existing.email) {
        await Promise.all([
          tx
            .update(userSnapshots)
            .set({ ownerEmail: nextEmail })
            .where(eq(userSnapshots.userId, targetUserId)),
          tx
            .update(snapshotBackups)
            .set({ ownerEmail: nextEmail })
            .where(eq(snapshotBackups.userId, targetUserId)),
          tx
            .update(coachMessages)
            .set({ ownerEmail: nextEmail })
            .where(eq(coachMessages.userId, targetUserId)),
        ]);
      }
    });

    return getUserDetailForAdmin(targetUserId);
  } catch (error) {
    if (error instanceof Error && (error.message.includes('Display name') || error.message.includes('email') || error.message.includes('Photo URL'))) {
      throw error;
    }
    console.error('Failed to update user details for admin:', error);
    throw new Error('Unable to update user details right now.', { cause: error });
  }
}

export async function updateUserTaskForAdmin(
  targetUserId: number,
  taskId: string,
  patch: AdminUpdateTaskInput,
): Promise<AdminUserDetail | null> {
  const cleanTaskId = taskId.trim();
  if (!cleanTaskId) throw new Error('Invalid task identifier.');

  try {
    const snapRows = await db
      .select()
      .from(userSnapshots)
      .where(eq(userSnapshots.userId, targetUserId))
      .limit(1);
    const snap = snapRows[0];
    if (!snap || !Array.isArray(snap.tasks)) {
      return null;
    }

    const existingTasks = snap.tasks as Record<string, unknown>[];
    let found = false;
    const nowIso = new Date().toISOString();

    const updatedTasks = existingTasks.map((t) => {
      if (String(t.id ?? '') !== cleanTaskId) return t;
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
      const nextScheduledDate =
        nextFrequency === 'once' && DATE_KEY_RE.test(rawScheduled) ? rawScheduled : undefined;

      const nextTarget =
        typeof patch.target === 'string'
          ? patch.target.trim().slice(0, 60)
          : typeof t.target === 'string'
            ? t.target
            : '';

      const nextArchived =
        typeof patch.archived === 'boolean' ? patch.archived : Boolean(t.archived);

      return {
        ...t,
        title: nextTitle,
        category: nextCategory,
        frequency: nextFrequency,
        scheduledDate: nextScheduledDate,
        target: nextTarget || undefined,
        archived: nextArchived,
        updatedAt: nowIso,
      };
    });

    if (!found) {
      return null;
    }

    await db
      .update(userSnapshots)
      .set({
        tasks: updatedTasks,
        taskCount: updatedTasks.length,
        clientUpdatedAt: nowIso,
        updatedAt: new Date(),
      })
      .where(eq(userSnapshots.userId, targetUserId));

    return getUserDetailForAdmin(targetUserId);
  } catch (error) {
    if (error instanceof Error && (error.message.includes('Task title') || error.message.includes('Invalid task'))) {
      throw error;
    }
    console.error('Failed to update user task for admin:', error);
    throw new Error('Unable to update task right now.', { cause: error });
  }
}

export async function createUserTaskForAdmin(
  targetUserId: number,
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
  const cleanScheduledDate =
    cleanFrequency === 'once' && DATE_KEY_RE.test(rawScheduled) ? rawScheduled : undefined;
  const cleanTarget = typeof input.target === 'string' ? input.target.trim().slice(0, 60) : '';
  const archived = Boolean(input.archived);

  try {
    const userRows = await db.select().from(users).where(eq(users.id, targetUserId)).limit(1);
    const targetUser = userRows[0];
    if (!targetUser) return null;

    const snapRows = await db
      .select()
      .from(userSnapshots)
      .where(eq(userSnapshots.userId, targetUserId))
      .limit(1);
    const snap = snapRows[0];
    const existingTasks =
      snap && Array.isArray(snap.tasks) ? (snap.tasks as Record<string, unknown>[]) : [];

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
      ...(cleanScheduledDate ? { scheduledDate: cleanScheduledDate } : {}),
      ...(cleanTarget ? { target: cleanTarget } : {}),
    };

    const nextTasks = [...existingTasks, newTask].slice(0, 200);

    await db
      .insert(userSnapshots)
      .values({
        userId: targetUser.id,
        ownerUid: targetUser.uid,
        ownerEmail: normalizeEmail(targetUser.email),
        schemaVersion: 1,
        tasks: nextTasks,
        completions: snap?.completions && typeof snap.completions === 'object' ? snap.completions : {},
        categories: snap?.categories && Array.isArray(snap.categories) ? snap.categories : [],
        seeded: Boolean(snap?.seeded),
        taskCount: nextTasks.length,
        completionDayCount: snap?.completionDayCount ?? 0,
        clientUpdatedAt: nowIso,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: userSnapshots.userId,
        set: {
          tasks: nextTasks,
          taskCount: nextTasks.length,
          clientUpdatedAt: nowIso,
          updatedAt: new Date(),
        },
      });

    return getUserDetailForAdmin(targetUserId);
  } catch (error) {
    if (error instanceof Error && error.message.includes('Task title')) {
      throw error;
    }
    console.error('Failed to create user task for admin:', error);
    throw new Error('Unable to create task right now.', { cause: error });
  }
}

export async function deleteUserTaskForAdmin(
  targetUserId: number,
  taskId: string,
): Promise<AdminUserDetail | null> {
  const cleanTaskId = taskId.trim();
  if (!cleanTaskId) throw new Error('Invalid task identifier.');

  try {
    const snapRows = await db
      .select()
      .from(userSnapshots)
      .where(eq(userSnapshots.userId, targetUserId))
      .limit(1);
    const snap = snapRows[0];
    if (!snap || !Array.isArray(snap.tasks)) {
      return null;
    }

    const existingTasks = snap.tasks as Record<string, unknown>[];
    const nextTasks = existingTasks.filter((t) => String(t.id ?? '') !== cleanTaskId);
    if (nextTasks.length === existingTasks.length) {
      return null;
    }

    const nowIso = new Date().toISOString();
    await db
      .update(userSnapshots)
      .set({
        tasks: nextTasks,
        taskCount: nextTasks.length,
        clientUpdatedAt: nowIso,
        updatedAt: new Date(),
      })
      .where(eq(userSnapshots.userId, targetUserId));

    return getUserDetailForAdmin(targetUserId);
  } catch (error) {
    console.error('Failed to delete user task for admin:', error);
    throw new Error('Unable to remove task right now.', { cause: error });
  }
}

export async function deleteUserForAdmin(
  targetUserId: number,
  actingAdminUid: string,
): Promise<{ ok: boolean; deletedUid?: string; error?: string }> {
  try {
    const existingRows = await db.select().from(users).where(eq(users.id, targetUserId)).limit(1);
    const target = existingRows[0];
    if (!target) {
      return { ok: false, error: 'User not found.' };
    }
    if (target.uid === actingAdminUid) {
      return {
        ok: false,
        error: 'You cannot remove your own currently signed-in admin account.',
      };
    }

    await db.delete(users).where(eq(users.id, targetUserId));
    return { ok: true, deletedUid: target.uid };
  } catch (error) {
    console.error('Failed to remove user for admin:', error);
    throw new Error('Unable to remove user right now.', { cause: error });
  }
}

export async function checkDatabaseHealth(): Promise<boolean> {
  try {
    await db.execute(sql`SELECT 1`);
    return true;
  } catch {
    return false;
  }
}
