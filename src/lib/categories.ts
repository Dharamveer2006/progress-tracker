import type { CategoryColorId, CategoryTag, Task } from '../types';
import { MAX_CATEGORIES, MAX_CATEGORY_NAME_LEN } from '../types';

export interface CategoryColorSpec {
  id: CategoryColorId;
  label: string;
  swatchHex: string;
  badgeClass: string;
}

export const CATEGORY_COLORS: readonly CategoryColorSpec[] = [
  {
    id: 'emerald',
    label: 'Emerald',
    swatchHex: '#10B981',
    badgeClass: 'text-[#6EE7B7] bg-[#10B981]/14 border-[#10B981]/30',
  },
  {
    id: 'sky',
    label: 'Sky',
    swatchHex: '#38BDF8',
    badgeClass: 'text-[#7DD3FC] bg-[#0EA5E9]/14 border-[#38BDF8]/30',
  },
  {
    id: 'violet',
    label: 'Violet',
    swatchHex: '#A78BFA',
    badgeClass: 'text-[#C4B5FD] bg-[#8B5CF6]/15 border-[#A78BFA]/30',
  },
  {
    id: 'amber',
    label: 'Amber',
    swatchHex: '#F59E0B',
    badgeClass: 'text-[#FCD34D] bg-[#F59E0B]/14 border-[#F59E0B]/30',
  },
  {
    id: 'rose',
    label: 'Rose',
    swatchHex: '#FB7185',
    badgeClass: 'text-[#FDA4AF] bg-[#F43F5E]/14 border-[#FB7185]/30',
  },
  {
    id: 'teal',
    label: 'Teal',
    swatchHex: '#2DD4BF',
    badgeClass: 'text-[#5EEAD4] bg-[#14B8A6]/14 border-[#2DD4BF]/30',
  },
  {
    id: 'orange',
    label: 'Orange',
    swatchHex: '#FB923C',
    badgeClass: 'text-[#FDBA74] bg-[#F97316]/14 border-[#FB923C]/30',
  },
  {
    id: 'slate',
    label: 'Slate',
    swatchHex: '#94A3B8',
    badgeClass: 'text-[#CBD5E1] bg-[#64748B]/18 border-[#94A3B8]/30',
  },
] as const;

export const VALID_CATEGORY_COLOR_IDS: readonly CategoryColorId[] = CATEGORY_COLORS.map((c) => c.id);

export const DEFAULT_CATEGORIES: CategoryTag[] = [
  { id: 'cat-academics', name: 'Academics', color: 'violet', isDefault: true },
  { id: 'cat-coding', name: 'Coding', color: 'sky', isDefault: true },
  { id: 'cat-health', name: 'Health', color: 'emerald', isDefault: true },
  { id: 'cat-personal', name: 'Personal', color: 'rose', isDefault: true },
  { id: 'cat-focus', name: 'Focus', color: 'amber', isDefault: true },
];

export function isValidCategoryColor(value: unknown): value is CategoryColorId {
  return typeof value === 'string' && VALID_CATEGORY_COLOR_IDS.includes(value as CategoryColorId);
}

export function getColorSpec(colorId: CategoryColorId): CategoryColorSpec {
  return CATEGORY_COLORS.find((c) => c.id === colorId) || CATEGORY_COLORS[CATEGORY_COLORS.length - 1];
}

function stableFallbackColor(name: string): CategoryColorId {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return CATEGORY_COLORS[hash % CATEGORY_COLORS.length].id;
}

export function normalizeCategoryName(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ').slice(0, MAX_CATEGORY_NAME_LEN);
}

export function makeCategoryId(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24);
  return `cat-${slug || 'tag'}-${Date.now().toString(36).slice(-4)}`;
}

/** Look up color metadata for any task category name (falls back stably for unknown tags). */
export function resolveCategoryColor(
  categoryName: string,
  categories: CategoryTag[],
  taskColorHint?: CategoryColorId,
): CategoryColorSpec {
  const target = categoryName.trim().toLowerCase();
  const match = categories.find((c) => c.name.toLowerCase() === target);
  if (match) return getColorSpec(match.color);
  if (taskColorHint && isValidCategoryColor(taskColorHint)) return getColorSpec(taskColorHint);
  return getColorSpec(stableFallbackColor(target));
}

/** Merge saved categories with defaults and discover any custom categories present on tasks. */
export function mergeCategoriesWithTasks(
  savedCategories: CategoryTag[] | undefined,
  tasks: Task[],
): CategoryTag[] {
  const result: CategoryTag[] = [];
  const seenLower = new Set<string>();

  const pushTag = (tag: CategoryTag) => {
    const cleanName = normalizeCategoryName(tag.name);
    if (!cleanName) return;
    const key = cleanName.toLowerCase();
    if (seenLower.has(key)) return;
    if (result.length >= MAX_CATEGORIES) return;
    seenLower.add(key);
    result.push({
      id: tag.id || makeCategoryId(cleanName),
      name: cleanName,
      color: isValidCategoryColor(tag.color) ? tag.color : stableFallbackColor(key),
      isDefault: Boolean(tag.isDefault),
    });
  };

  if (Array.isArray(savedCategories) && savedCategories.length > 0) {
    for (const tag of savedCategories) {
      pushTag(tag);
    }
  } else {
    for (const def of DEFAULT_CATEGORIES) {
      pushTag(def);
    }
  }

  // Ensure any category referenced by existing or restored tasks exists in the list
  for (const task of tasks) {
    const cleanName = normalizeCategoryName(task.category);
    if (!cleanName) continue;
    const key = cleanName.toLowerCase();
    if (!seenLower.has(key)) {
      const defMatch = DEFAULT_CATEGORIES.find((d) => d.name.toLowerCase() === key);
      pushTag({
        id: defMatch?.id || makeCategoryId(cleanName),
        name: defMatch?.name || cleanName,
        color:
          task.categoryColor && isValidCategoryColor(task.categoryColor)
            ? task.categoryColor
            : defMatch?.color || stableFallbackColor(key),
        isDefault: Boolean(defMatch),
      });
    }
  }

  return result.length > 0 ? result : [...DEFAULT_CATEGORIES];
}
