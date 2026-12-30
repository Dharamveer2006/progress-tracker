const DATE_KEY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

/** Format a local Date object as YYYY-MM-DD without UTC conversion bugs. */
export function formatLocalDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Today's local calendar date key (YYYY-MM-DD). */
export function getTodayKey(): string {
  return formatLocalDateKey(new Date());
}

/** Validate a YYYY-MM-DD calendar key strictly. */
export function isValidDateKey(value: string): boolean {
  if (!DATE_KEY_REGEX.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

/** Parse a YYYY-MM-DD key into a local-midnight Date object. */
export function parseLocalDateKey(dateKey: string): Date {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, m - 1, d, 0, 0, 0, 0);
}

/** Shift a local calendar date key by deltaDays without DST or UTC drift. */
export function shiftDateKey(dateKey: string, deltaDays: number): string {
  const dt = parseLocalDateKey(dateKey);
  dt.setDate(dt.getDate() + deltaDays);
  return formatLocalDateKey(dt);
}

/** Local day of week (0 = Sunday .. 6 = Saturday) for a YYYY-MM-DD key. */
export function getDayOfWeek(dateKey: string): number {
  return parseLocalDateKey(dateKey).getDay();
}

/** Difference in whole local calendar days (b - a). */
export function diffDays(aKey: string, bKey: string): number {
  const a = parseLocalDateKey(aKey);
  const b = parseLocalDateKey(bKey);
  const utcA = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const utcB = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((utcB - utcA) / 86_400_000);
}

/** Human-friendly display label, e.g. "Wed, Dec 30" or "Today · Wed, Dec 30". */
export function formatDisplayDate(dateKey: string, todayKey = getTodayKey()): string {
  const dt = parseLocalDateKey(dateKey);
  const formatted = dt.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
  if (dateKey === todayKey) {
    return `Today · ${formatted}`;
  }
  if (dateKey === shiftDateKey(todayKey, -1)) {
    return `Yesterday · ${formatted}`;
  }
  return formatted;
}

/** Short month label for heatmap column headers, e.g. "Sep", "Oct". */
export function formatShortMonth(dateKey: string): string {
  return parseLocalDateKey(dateKey).toLocaleDateString(undefined, { month: 'short' });
}

/** Short human relative format for timestamps like cloud backup time. */
export function formatTimestampLabel(iso?: string): string {
  if (!iso) return 'Never';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return 'Unknown';
  return dt.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

/** Generate an array of consecutive local date keys inclusive of start and end. */
export function listDateRange(startKey: string, endKey: string): string[] {
  const keys: string[] = [];
  let cursor = startKey;
  while (cursor <= endKey) {
    keys.push(cursor);
    cursor = shiftDateKey(cursor, 1);
  }
  return keys;
}

/** Return the Monday on or before the provided dateKey (for Monday-Sunday heatmap grid). */
export function getMondayOfWeek(dateKey: string): string {
  const dow = getDayOfWeek(dateKey);
  const offsetToMonday = dow === 0 ? -6 : 1 - dow;
  return shiftDateKey(dateKey, offsetToMonday);
}
