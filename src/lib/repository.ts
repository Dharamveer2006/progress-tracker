import type {
  AppSnapshot,
  CategoryTag,
  CompletionMap,
  HabitRepository,
  Task,
  TaskFrequency,
} from '../types';
import {
  MAX_CATEGORIES,
  MAX_COMPLETION_DAYS,
  MAX_NOTES_LEN,
  MAX_TARGET_LEN,
  MAX_TASKS,
  MAX_TITLE_LEN,
} from '../types';
import {
  isValidCategoryColor,
  makeCategoryId,
  mergeCategoriesWithTasks,
  normalizeCategoryName,
} from './categories';
import { isValidDateKey } from './date';

const STORAGE_PREFIX = 'cadence:data:v1:';
const VALID_FREQUENCIES: TaskFrequency[] = ['daily', 'weekdays', 'custom', 'once'];

function storageKey(scopeKey: string): string {
  return `${STORAGE_PREFIX}${scopeKey}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function sanitizeTask(raw: unknown, index: number): Task | null {
  if (!isRecord(raw)) return null;
  const id = typeof raw.id === 'string' && raw.id.trim().length > 0
    ? raw.id.trim().slice(0, 64)
    : `task-imp-${index}-${Date.now()}`;
  const title = typeof raw.title === 'string' ? raw.title.trim().slice(0, MAX_TITLE_LEN) : '';
  if (!title) return null;

  const rawCategory = typeof raw.category === 'string' ? normalizeCategoryName(raw.category) : '';
  const category = rawCategory || 'Personal';
  const categoryColor = isValidCategoryColor(raw.categoryColor) ? raw.categoryColor : undefined;

  const rawFreq = typeof raw.frequency === 'string' ? raw.frequency : 'daily';
  const frequency: TaskFrequency = VALID_FREQUENCIES.includes(rawFreq as TaskFrequency)
    ? (rawFreq as TaskFrequency)
    : 'daily';

  const rawCustomDays = Array.isArray(raw.customDays) ? raw.customDays : [];
  const customDays = [...new Set(rawCustomDays.filter((d): d is number => typeof d === 'number' && Number.isInteger(d) && d >= 0 && d <= 6))].sort((a, b) => a - b);

  const normalizedCustomDays =
    frequency === 'once'
      ? []
      : frequency === 'weekdays'
        ? [1, 2, 3, 4, 5]
        : frequency === 'daily'
          ? [0, 1, 2, 3, 4, 5, 6]
          : customDays.length > 0
            ? customDays
            : [1, 2, 3, 4, 5];

  const scheduledDate =
    frequency === 'once' && typeof raw.scheduledDate === 'string' && isValidDateKey(raw.scheduledDate.trim())
      ? raw.scheduledDate.trim()
      : undefined;

  const nowIso = new Date().toISOString();

  return {
    id,
    title,
    category,
    categoryColor,
    frequency,
    customDays: normalizedCustomDays,
    ...(scheduledDate ? { scheduledDate } : {}),
    target: typeof raw.target === 'string' && raw.target.trim()
      ? raw.target.trim().slice(0, MAX_TARGET_LEN)
      : undefined,
    notes: typeof raw.notes === 'string' && raw.notes.trim()
      ? raw.notes.trim().slice(0, MAX_NOTES_LEN)
      : undefined,
    archived: Boolean(raw.archived),
    sortOrder: typeof raw.sortOrder === 'number' && Number.isFinite(raw.sortOrder)
      ? raw.sortOrder
      : index,
    createdAt: typeof raw.createdAt === 'string' && raw.createdAt.length <= 40
      ? raw.createdAt
      : nowIso,
    updatedAt: typeof raw.updatedAt === 'string' && raw.updatedAt.length <= 40
      ? raw.updatedAt
      : nowIso,
  };
}

function sanitizeCompletions(raw: unknown): CompletionMap {
  if (!isRecord(raw)) return {};
  const result: CompletionMap = {};
  const dateKeys = Object.keys(raw).filter(isValidDateKey).sort().slice(-MAX_COMPLETION_DAYS);

  for (const dateKey of dateKeys) {
    const entry = raw[dateKey];
    if (!isRecord(entry)) continue;
    const cleanedEntry: Record<string, boolean> = {};
    for (const [taskId, value] of Object.entries(entry)) {
      if (value === true && taskId.length > 0 && taskId.length <= 64) {
        cleanedEntry[taskId] = true;
      }
    }
    if (Object.keys(cleanedEntry).length > 0) {
      result[dateKey] = cleanedEntry;
    }
  }
  return result;
}

function sanitizeCategories(raw: unknown): CategoryTag[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const cleaned: CategoryTag[] = [];
  for (const item of raw.slice(0, MAX_CATEGORIES)) {
    if (!isRecord(item)) continue;
    const name = typeof item.name === 'string' ? normalizeCategoryName(item.name) : '';
    if (!name) continue;
    if (!isValidCategoryColor(item.color)) continue;
    cleaned.push({
      id:
        typeof item.id === 'string' && item.id.trim().length > 0
          ? item.id.trim().slice(0, 64)
          : makeCategoryId(name),
      name,
      color: item.color,
      isDefault: Boolean(item.isDefault),
    });
  }
  return cleaned.length > 0 ? cleaned : undefined;
}

/** Migrate future or legacy snapshot schemas cleanly to v1. */
export function migrateSnapshot(raw: unknown): AppSnapshot | null {
  if (!isRecord(raw)) return null;

  const tasksRaw = Array.isArray(raw.tasks) ? raw.tasks : [];
  const tasks = tasksRaw
    .slice(0, MAX_TASKS)
    .map((item, idx) => sanitizeTask(item, idx))
    .filter((t): t is Task => t !== null)
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((t, idx) => ({ ...t, sortOrder: idx }));

  const completions = sanitizeCompletions(raw.completions);
  const categories = mergeCategoriesWithTasks(sanitizeCategories(raw.categories), tasks);
  const seeded = typeof raw.seeded === 'boolean' ? raw.seeded : true;
  const lastCloudBackupAt =
    typeof raw.lastCloudBackupAt === 'string' && raw.lastCloudBackupAt.length <= 40
      ? raw.lastCloudBackupAt
      : undefined;

  return {
    schemaVersion: 1,
    tasks,
    completions,
    categories,
    seeded,
    lastCloudBackupAt,
  };
}

/** Clean LocalStorage-backed implementation of HabitRepository. */
export const localStorageRepository: HabitRepository = {
  load(scopeKey: string): AppSnapshot | null {
    try {
      const raw = window.localStorage.getItem(storageKey(scopeKey));
      if (!raw) return null;
      const parsed: unknown = JSON.parse(raw);
      return migrateSnapshot(parsed);
    } catch {
      return null;
    }
  },

  save(scopeKey: string, snapshot: AppSnapshot): void {
    try {
      const normalized: AppSnapshot = {
        ...snapshot,
        schemaVersion: 1,
        tasks: snapshot.tasks.slice(0, MAX_TASKS),
      };
      window.localStorage.setItem(storageKey(scopeKey), JSON.stringify(normalized));
    } catch (err) {
      console.error('Failed to persist snapshot to localStorage:', err);
    }
  },

  clear(scopeKey: string): void {
    try {
      window.localStorage.removeItem(storageKey(scopeKey));
    } catch {
      // ignore storage errors
    }
  },

  exportJson(snapshot: AppSnapshot): string {
    return JSON.stringify(
      {
        schemaVersion: 1,
        exportedAt: new Date().toISOString(),
        categories: mergeCategoriesWithTasks(snapshot.categories, snapshot.tasks),
        tasks: snapshot.tasks,
        completions: snapshot.completions,
        seeded: snapshot.seeded,
      },
      null,
      2,
    );
  },

  parseAndValidateImport(raw: string): { ok: true; snapshot: AppSnapshot } | { ok: false; error: string } {
    if (!raw.trim()) {
      return { ok: false, error: 'The imported JSON file is empty.' };
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return { ok: false, error: 'Invalid JSON syntax. Please select a valid Progress Tracker backup file.' };
    }

    if (!isRecord(parsed)) {
      return { ok: false, error: 'Expected a JSON object with tasks and completions fields.' };
    }

    if (parsed.schemaVersion !== undefined && parsed.schemaVersion !== 1) {
      return { ok: false, error: `Unsupported schema version "${String(parsed.schemaVersion)}". Expected version 1.` };
    }

    if (!Array.isArray(parsed.tasks)) {
      return { ok: false, error: 'Missing required "tasks" array in backup file.' };
    }

    if (!isRecord(parsed.completions)) {
      return { ok: false, error: 'Missing required "completions" object in backup file.' };
    }

    const badDateKeys = Object.keys(parsed.completions).filter((k) => !isValidDateKey(k));
    if (badDateKeys.length > 0) {
      return {
        ok: false,
        error: `Found invalid date key "${badDateKeys[0]}". Expected YYYY-MM-DD format.`,
      };
    }

    const migrated = migrateSnapshot({
      ...parsed,
      seeded: true,
    });

    if (!migrated) {
      return { ok: false, error: 'Could not migrate the imported backup payload.' };
    }

    if (parsed.tasks.length > 0 && migrated.tasks.length === 0) {
      return { ok: false, error: 'No valid tasks were found inside the "tasks" array.' };
    }

    return { ok: true, snapshot: migrated };
  },
};
