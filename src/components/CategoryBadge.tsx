import type { CategoryColorId, CategoryTag } from '../types';
import { resolveCategoryColor } from '../lib/categories';

interface CategoryBadgeProps {
  name: string;
  categories: CategoryTag[];
  colorHint?: CategoryColorId;
  className?: string;
}

export function CategoryBadge({
  name,
  categories,
  colorHint,
  className = '',
}: CategoryBadgeProps) {
  const spec = resolveCategoryColor(name, categories, colorHint);

  return (
    <span
      className={`inline-flex items-center px-1.5 py-[3px] rounded-md border text-[11px] font-medium leading-none whitespace-nowrap shrink-0 ${spec.badgeClass} ${className}`}
    >
      {name}
    </span>
  );
}
