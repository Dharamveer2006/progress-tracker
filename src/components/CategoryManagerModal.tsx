import React, { useEffect, useState } from 'react';
import { Check, Plus, Trash2, X } from 'lucide-react';
import type { CategoryColorId, CategoryTag, Task } from '../types';
import { MAX_CATEGORIES, MAX_CATEGORY_NAME_LEN } from '../types';
import { CATEGORY_COLORS, normalizeCategoryName } from '../lib/categories';

interface CategoryManagerModalProps {
  open: boolean;
  categories: CategoryTag[];
  tasks: Task[];
  onClose: () => void;
  onAddCategory: (name: string, color: CategoryColorId) => { ok: boolean; error?: string };
  onUpdateCategory: (
    id: string,
    updates: { name: string; color: CategoryColorId },
  ) => { ok: boolean; error?: string };
  onDeleteCategory: (id: string) => void;
}

export function CategoryManagerModal({
  open,
  categories,
  tasks,
  onClose,
  onAddCategory,
  onUpdateCategory,
  onDeleteCategory,
}: CategoryManagerModalProps) {
  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState<CategoryColorId>('teal');
  const [error, setError] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editColor, setEditColor] = useState<CategoryColorId>('emerald');
  const [editError, setEditError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setEditError(null);
    setEditingId(null);
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  const taskCountFor = (name: string) =>
    tasks.filter((t) => t.category.toLowerCase() === name.toLowerCase()).length;

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = normalizeCategoryName(newName);
    if (!cleaned) {
      setError('Enter a tag name.');
      return;
    }
    const res = onAddCategory(cleaned, newColor);
    if (!res.ok) {
      setError(res.error || 'Could not add category.');
      return;
    }
    setNewName('');
    setError(null);
  };

  const startEditing = (cat: CategoryTag) => {
    setEditingId(cat.id);
    setEditName(cat.name);
    setEditColor(cat.color);
    setEditError(null);
  };

  const handleSaveEdit = (id: string) => {
    const cleaned = normalizeCategoryName(editName);
    if (!cleaned) {
      setEditError('Name cannot be empty.');
      return;
    }
    const res = onUpdateCategory(id, { name: cleaned, color: editColor });
    if (!res.ok) {
      setEditError(res.error || 'Could not update category.');
      return;
    }
    setEditingId(null);
    setEditError(null);
  };

  const atLimit = categories.length >= MAX_CATEGORIES;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="category-manager-title"
    >
      <div className="w-full max-w-md max-h-[90dvh] flex flex-col bg-[#13181F] border border-[#262D38] rounded-xl shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#262D38] shrink-0">
          <div>
            <h2
              id="category-manager-title"
              className="font-display text-base font-semibold text-[#E6EDF3]"
            >
              Manage category tags
            </h2>
            <p className="text-xs text-[#8B949E] mt-0.5">
              Organize tasks by lifestyle domain and badge color.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-[#8B949E] hover:text-[#E6EDF3] hover:bg-[#1A212B] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleCreate} className="px-5 py-4 border-b border-[#262D38] space-y-3 shrink-0">
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={newName}
              maxLength={MAX_CATEGORY_NAME_LEN}
              disabled={atLimit}
              onChange={(e) => {
                setNewName(e.target.value);
                if (error) setError(null);
              }}
              placeholder="New tag (e.g., Fitness, Finance)"
              aria-label="New category tag name"
              className="flex-1 px-3 py-2 rounded-lg bg-[#0B0E11] border border-[#262D38] focus:border-[#10B981] focus:outline-none text-sm text-[#E6EDF3] placeholder:text-[#6E7681] disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={atLimit}
              className="inline-flex items-center gap-1 px-3.5 py-2 rounded-lg bg-[#10B981] hover:bg-[#059669] disabled:opacity-40 text-[#052E16] text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
              <span>Add</span>
            </button>
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2" role="radiogroup" aria-label="Badge color">
              {CATEGORY_COLORS.map((c) => {
                const selected = newColor === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    aria-label={c.label}
                    onClick={() => setNewColor(c.id)}
                    className={`w-6 h-6 rounded-full flex items-center justify-center transition-transform cursor-pointer ${
                      selected
                        ? 'ring-2 ring-[#E6EDF3] ring-offset-2 ring-offset-[#13181F] scale-105'
                        : 'hover:scale-105 opacity-85 hover:opacity-100'
                    }`}
                    style={{ backgroundColor: c.swatchHex }}
                  >
                    {selected && <Check className="w-3 h-3 text-[#0B0E11] stroke-[3]" />}
                  </button>
                );
              })}
            </div>
            <span className="font-mono tabular-nums text-[11px] text-[#6E7681]">
              {categories.length}/{MAX_CATEGORIES}
            </span>
          </div>

          {error && <p className="text-xs text-[#EF4444]">{error}</p>}
        </form>

        <div className="flex-1 overflow-y-auto scrollbar-thin divide-y divide-[#262D38]">
          {categories.map((cat) => {
            const count = taskCountFor(cat.name);
            const isEditing = editingId === cat.id;
            const colorSpec =
              CATEGORY_COLORS.find((c) => c.id === cat.color) || CATEGORY_COLORS[0];

            if (isEditing) {
              return (
                <div key={cat.id} className="px-5 py-3.5 bg-[#1A212B]/50 space-y-3">
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={editName}
                      maxLength={MAX_CATEGORY_NAME_LEN}
                      onChange={(e) => {
                        setEditName(e.target.value);
                        if (editError) setEditError(null);
                      }}
                      aria-label="Edit category name"
                      className="flex-1 px-3 py-1.5 rounded-lg bg-[#0B0E11] border border-[#262D38] focus:border-[#10B981] focus:outline-none text-sm text-[#E6EDF3]"
                    />
                    <button
                      type="button"
                      onClick={() => handleSaveEdit(cat.id)}
                      className="px-3 py-1.5 rounded-lg bg-[#10B981] hover:bg-[#059669] text-[#052E16] text-xs font-semibold cursor-pointer"
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(null);
                        setEditError(null);
                      }}
                      className="px-2.5 py-1.5 rounded-lg text-xs text-[#8B949E] hover:text-[#E6EDF3] cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                  <div className="flex items-center gap-2" role="radiogroup" aria-label="Edit badge color">
                    {CATEGORY_COLORS.map((c) => {
                      const selected = editColor === c.id;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          aria-label={c.label}
                          onClick={() => setEditColor(c.id)}
                          className={`w-6 h-6 rounded-full flex items-center justify-center transition-transform cursor-pointer ${
                            selected
                              ? 'ring-2 ring-[#E6EDF3] ring-offset-2 ring-offset-[#13181F] scale-105'
                              : 'hover:scale-105 opacity-85 hover:opacity-100'
                          }`}
                          style={{ backgroundColor: c.swatchHex }}
                        >
                          {selected && <Check className="w-3 h-3 text-[#0B0E11] stroke-[3]" />}
                        </button>
                      );
                    })}
                  </div>
                  {editError && <p className="text-xs text-[#EF4444]">{editError}</p>}
                </div>
              );
            }

            return (
              <div
                key={cat.id}
                className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-[#1A212B]/40 transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`inline-flex items-center px-2 py-1 rounded-md border text-xs font-medium leading-none truncate ${colorSpec.badgeClass}`}
                  >
                    {cat.name}
                  </span>
                  <span className="font-mono tabular-nums text-[11px] text-[#6E7681] shrink-0">
                    {count} {count === 1 ? 'task' : 'tasks'}
                  </span>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => startEditing(cat)}
                    className="px-2.5 py-1 rounded-md text-xs text-[#8B949E] hover:text-[#E6EDF3] hover:bg-[#262D38] transition-colors cursor-pointer"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    disabled={categories.length <= 1}
                    onClick={() => onDeleteCategory(cat.id)}
                    aria-label={`Delete category "${cat.name}"`}
                    title={categories.length <= 1 ? 'Keep at least one category' : 'Delete tag'}
                    className="p-1.5 rounded-md text-[#6E7681] hover:text-[#EF4444] hover:bg-[#EF4444]/10 disabled:opacity-30 transition-colors cursor-pointer disabled:cursor-not-allowed"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <div className="px-5 py-3 border-t border-[#262D38] flex justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-[#1A212B] hover:bg-[#262D38] text-xs font-medium text-[#E6EDF3] transition-colors cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
