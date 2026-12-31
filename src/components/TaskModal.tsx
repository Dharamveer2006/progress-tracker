import React, { useEffect, useRef, useState } from 'react';
import { Check, Plus, X } from 'lucide-react';
import type { CategoryColorId, CategoryTag, Task, TaskCategory, TaskFrequency } from '../types';
import {
  DAY_LABELS_SHORT,
  MAX_CATEGORIES,
  MAX_CATEGORY_NAME_LEN,
  MAX_NOTES_LEN,
  MAX_TARGET_LEN,
  MAX_TITLE_LEN,
} from '../types';
import { CATEGORY_COLORS, getColorSpec, normalizeCategoryName } from '../lib/categories';

import { getTodayKey, isValidDateKey, parseLocalDateKey, shiftDateKey } from '../lib/date';

export interface TaskDraft {
  title: string;
  category: TaskCategory;
  categoryColor?: CategoryColorId;
  frequency: TaskFrequency;
  customDays: number[];
  scheduledDate?: string;
  target: string;
  notes: string;
}

interface TaskModalProps {
  open: boolean;
  editingTask: Task | null;
  defaultDate?: string;
  categories: CategoryTag[];
  onAddCategory: (name: string, color: CategoryColorId) => { ok: boolean; error?: string; tag?: CategoryTag };
  onClose: () => void;
  onSave: (draft: TaskDraft) => void;
}

export function TaskModal({
  open,
  editingTask,
  defaultDate,
  categories,
  onAddCategory,
  onClose,
  onSave,
}: TaskModalProps) {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<TaskCategory>(categories[0]?.name || 'Personal');
  const [frequency, setFrequency] = useState<Exclude<TaskFrequency, 'weekdays'>>('daily');
  const [customDays, setCustomDays] = useState<number[]>([1, 3, 5]);
  const [scheduledDate, setScheduledDate] = useState<string>(defaultDate || getTodayKey());
  const [target, setTarget] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);

  const [addingTag, setAddingTag] = useState(false);
  const [newTagName, setNewTagName] = useState('');
  const [newTagColor, setNewTagColor] = useState<CategoryColorId>('teal');
  const [tagError, setTagError] = useState<string | null>(null);

  const titleInputRef = useRef<HTMLInputElement>(null);
  const todayKey = getTodayKey();
  const initialDate = defaultDate && isValidDateKey(defaultDate) ? defaultDate : todayKey;

  useEffect(() => {
    if (!open) return;
    if (editingTask) {
      setTitle(editingTask.title);
      setCategory(editingTask.category);
      // Map legacy 'weekdays' tasks cleanly to 'custom' Mon-Fri since Weekdays tab is removed
      const nextFreq: Exclude<TaskFrequency, 'weekdays'> =
        editingTask.frequency === 'weekdays' ? 'custom' : editingTask.frequency;
      setFrequency(nextFreq);
      setCustomDays(
        editingTask.frequency === 'custom'
          ? editingTask.customDays
          : editingTask.frequency === 'weekdays'
            ? [1, 2, 3, 4, 5]
            : [1, 3, 5],
      );
      setScheduledDate(
        editingTask.scheduledDate && isValidDateKey(editingTask.scheduledDate)
          ? editingTask.scheduledDate
          : initialDate,
      );
      setTarget(editingTask.target || '');
      setNotes(editingTask.notes || '');
    } else {
      setTitle('');
      setCategory(categories[0]?.name || 'Personal');
      setFrequency('daily');
      setCustomDays([1, 3, 5]);
      setScheduledDate(initialDate);
      setTarget('');
      setNotes('');
    }
    setError(null);
    setAddingTag(false);
    setNewTagName('');
    setTagError(null);

    const timer = window.setTimeout(() => {
      titleInputRef.current?.focus();
    }, 30);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editingTask]);

  useEffect(() => {
    if (!open) return;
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

  const toggleCustomDay = (dayIndex: number) => {
    setCustomDays((prev) =>
      prev.includes(dayIndex)
        ? prev.filter((d) => d !== dayIndex)
        : [...prev, dayIndex].sort((a, b) => a - b),
    );
  };

  const handleCreateTag = () => {
    const cleaned = normalizeCategoryName(newTagName);
    if (!cleaned) {
      setTagError('Enter a name for the tag.');
      return;
    }
    const result = onAddCategory(cleaned, newTagColor);
    if (!result.ok) {
      setTagError(result.error || 'Could not add tag.');
      return;
    }
    setCategory(result.tag?.name || cleaned);
    setNewTagName('');
    setTagError(null);
    setAddingTag(false);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) {
      setError('Task title is required.');
      titleInputRef.current?.focus();
      return;
    }
    if (trimmed.length > MAX_TITLE_LEN) {
      setError(`Task title must be ${MAX_TITLE_LEN} characters or fewer.`);
      return;
    }
    if (frequency === 'custom' && customDays.length === 0) {
      setError('Select at least one day for a custom schedule.');
      return;
    }
    if (frequency === 'once' && !isValidDateKey(scheduledDate)) {
      setError('Pick a valid calendar date for this task.');
      return;
    }

    const resolvedDays =
      frequency === 'once'
        ? []
        : frequency === 'daily'
          ? [0, 1, 2, 3, 4, 5, 6]
          : customDays;

    const matchedTag = categories.find(
      (c) => c.name.toLowerCase() === category.toLowerCase(),
    );

    onSave({
      title: trimmed,
      category: matchedTag?.name || category,
      categoryColor: matchedTag?.color,
      frequency,
      customDays: resolvedDays,
      scheduledDate: frequency === 'once' ? scheduledDate : undefined,
      target: target.trim().slice(0, MAX_TARGET_LEN),
      notes: notes.trim().slice(0, MAX_NOTES_LEN),
    });
  };

  const formattedScheduledDate = isValidDateKey(scheduledDate)
    ? parseLocalDateKey(scheduledDate).toLocaleDateString(undefined, {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      })
    : '';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 p-2 sm:p-4 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="task-modal-title"
    >
      <div className="w-full max-w-lg max-h-[92dvh] overflow-y-auto scrollbar-thin bg-[#13181F] border border-[#262D38] rounded-xl shadow-2xl">
        <div className="flex items-center justify-between px-4 sm:px-5 py-3.5 sm:py-4 border-b border-[#262D38]">
          <h2 id="task-modal-title" className="font-display text-base font-semibold text-[#E6EDF3]">
            {editingTask ? 'Edit task' : 'New task'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-[#8B949E] hover:text-[#E6EDF3] hover:bg-[#1A212B] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 sm:p-5 space-y-4 sm:space-y-5">
          <div className="space-y-1.5">
            <label htmlFor="task-title-input" className="block text-xs font-medium text-[#8B949E]">
              Task title
            </label>
            <input
              ref={titleInputRef}
              id="task-title-input"
              type="text"
              value={title}
              maxLength={MAX_TITLE_LEN}
              onChange={(e) => {
                setTitle(e.target.value);
                if (error) setError(null);
              }}
              placeholder="e.g., Read 20 pages of systems design"
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0E11] border border-[#262D38] focus:border-[#10B981] focus:outline-none text-base sm:text-sm text-[#E6EDF3] placeholder:text-[#6E7681]"
            />
            <div className="flex items-center justify-between text-[11px] text-[#6E7681]">
              <span>{error ? <span className="text-[#EF4444]">{error}</span> : 'Short, action-oriented titles work best.'}</span>
              <span className="font-mono tabular-nums">
                {title.length}/{MAX_TITLE_LEN}
              </span>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#8B949E]">Category tag</span>
              {!addingTag && categories.length < MAX_CATEGORIES && (
                <button
                  type="button"
                  onClick={() => {
                    setAddingTag(true);
                    setTagError(null);
                  }}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#10B981] hover:text-[#39D353] cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>New tag</span>
                </button>
              )}
            </div>

            <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Select category tag">
              {categories.map((cat) => {
                const selected = cat.name.toLowerCase() === category.toLowerCase();
                const spec = getColorSpec(cat.color);
                return (
                  <button
                    key={cat.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => setCategory(cat.name)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border text-xs font-medium transition-all cursor-pointer ${
                      selected
                        ? `${spec.badgeClass} ring-1 ring-current`
                        : 'bg-[#0B0E11] border-[#262D38] text-[#8B949E] hover:text-[#E6EDF3] hover:border-[#343D4B]'
                    }`}
                  >
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: spec.swatchHex }}
                      aria-hidden="true"
                    />
                    <span>{cat.name}</span>
                  </button>
                );
              })}
            </div>

            {addingTag && (
              <div className="p-3 rounded-lg bg-[#0B0E11] border border-[#262D38] space-y-2.5">
                <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                  <input
                    type="text"
                    value={newTagName}
                    maxLength={MAX_CATEGORY_NAME_LEN}
                    onChange={(e) => {
                      setNewTagName(e.target.value);
                      if (tagError) setTagError(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleCreateTag();
                      }
                    }}
                    placeholder="Tag name (e.g., Fitness, Finance)"
                    aria-label="New custom tag name"
                    className="flex-1 min-w-[140px] px-2.5 py-1.5 rounded-md bg-[#13181F] border border-[#262D38] focus:border-[#10B981] focus:outline-none text-xs text-[#E6EDF3] placeholder:text-[#6E7681]"
                  />
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={handleCreateTag}
                      className="px-3 py-1.5 rounded-md bg-[#10B981] hover:bg-[#059669] text-[#052E16] text-xs font-semibold cursor-pointer"
                    >
                      Add
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAddingTag(false);
                        setNewTagName('');
                        setTagError(null);
                      }}
                      aria-label="Cancel new tag"
                      className="p-1.5 rounded-md text-[#8B949E] hover:text-[#E6EDF3] cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-2" role="radiogroup" aria-label="Choose badge color">
                  {CATEGORY_COLORS.map((c) => {
                    const selected = newTagColor === c.id;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        aria-label={c.label}
                        onClick={() => setNewTagColor(c.id)}
                        className={`w-5 h-5 rounded-full flex items-center justify-center transition-transform cursor-pointer ${
                          selected
                            ? 'ring-2 ring-[#E6EDF3] ring-offset-2 ring-offset-[#0B0E11] scale-105'
                            : 'opacity-80 hover:opacity-100'
                        }`}
                        style={{ backgroundColor: c.swatchHex }}
                      >
                        {selected && <Check className="w-2.5 h-2.5 text-[#0B0E11] stroke-[3]" />}
                      </button>
                    );
                  })}
                </div>
                {tagError && <p className="text-[11px] text-[#EF4444]">{tagError}</p>}
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-[#8B949E]">Schedule</span>
            <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[#0B0E11] border border-[#262D38]">
              {(
                [
                  { value: 'daily', label: 'Daily' },
                  { value: 'custom', label: 'Custom' },
                  { value: 'once', label: 'Pick date' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    setFrequency(opt.value);
                    if (error) setError(null);
                  }}
                  className={`py-1.5 px-1 rounded-md text-[11px] sm:text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    frequency === opt.value
                      ? 'bg-[#1A212B] text-[#E6EDF3]'
                      : 'text-[#8B949E] hover:text-[#E6EDF3]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {frequency === 'custom' && (
            <div className="space-y-1.5">
              <span className="block text-xs font-medium text-[#8B949E]">Active days</span>
              <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
                {DAY_LABELS_SHORT.map((label, idx) => {
                  const selected = customDays.includes(idx);
                  return (
                    <button
                      key={label}
                      type="button"
                      onClick={() => toggleCustomDay(idx)}
                      aria-pressed={selected}
                      className={`py-2 rounded-lg text-[10px] sm:text-xs font-medium border transition-colors cursor-pointer ${
                        selected
                          ? 'bg-[#0E4429] border-[#10B981] text-[#E6EDF3]'
                          : 'bg-[#0B0E11] border-[#262D38] text-[#8B949E] hover:text-[#E6EDF3] hover:border-[#343D4B]'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-[#6E7681]">
                Non-selected days are skipped neutrally and never break your streak.
              </p>
            </div>
          )}

          {frequency === 'once' && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label htmlFor="task-date-input" className="text-xs font-medium text-[#8B949E]">
                  Task date
                </label>
                <div className="inline-flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setScheduledDate(todayKey);
                      if (error) setError(null);
                    }}
                    className={`px-2 py-0.5 rounded text-[11px] font-medium border transition-colors cursor-pointer ${
                      scheduledDate === todayKey
                        ? 'bg-[#10B981]/15 border-[#10B981]/50 text-[#6EE7B7]'
                        : 'bg-[#0B0E11] border-[#262D38] text-[#8B949E] hover:text-[#E6EDF3]'
                    }`}
                  >
                    Today
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setScheduledDate(shiftDateKey(todayKey, 1));
                      if (error) setError(null);
                    }}
                    className={`px-2 py-0.5 rounded text-[11px] font-medium border transition-colors cursor-pointer ${
                      scheduledDate === shiftDateKey(todayKey, 1)
                        ? 'bg-[#10B981]/15 border-[#10B981]/50 text-[#6EE7B7]'
                        : 'bg-[#0B0E11] border-[#262D38] text-[#8B949E] hover:text-[#E6EDF3]'
                    }`}
                  >
                    Tomorrow
                  </button>
                </div>
              </div>
              <input
                id="task-date-input"
                type="date"
                value={scheduledDate}
                onChange={(e) => {
                  setScheduledDate(e.target.value);
                  if (error) setError(null);
                }}
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0E11] border border-[#262D38] focus:border-[#10B981] focus:outline-none text-sm font-mono text-[#E6EDF3] [color-scheme:dark]"
              />
              <p className="text-[11px] text-[#6E7681]">
                {formattedScheduledDate
                  ? `Scheduled for ${formattedScheduledDate} (past, today, or future).`
                  : 'Pick any calendar date to schedule this one-time task.'}
              </p>
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="task-target-input" className="block text-xs font-medium text-[#8B949E]">
              Target <span className="text-[#6E7681] font-normal">(optional)</span>
            </label>
            <input
              id="task-target-input"
              type="text"
              value={target}
              maxLength={MAX_TARGET_LEN}
              onChange={(e) => setTarget(e.target.value)}
              placeholder="e.g., 45 min, 2 problems, 20 pages"
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0E11] border border-[#262D38] focus:border-[#10B981] focus:outline-none text-sm text-[#E6EDF3] placeholder:text-[#6E7681]"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="task-notes-input" className="block text-xs font-medium text-[#8B949E]">
              Notes <span className="text-[#6E7681] font-normal">(optional)</span>
            </label>
            <textarea
              id="task-notes-input"
              rows={2}
              value={notes}
              maxLength={MAX_NOTES_LEN}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Cue, context, or friction reducer..."
              className="w-full px-3.5 py-2 rounded-lg bg-[#0B0E11] border border-[#262D38] focus:border-[#10B981] focus:outline-none text-sm text-[#E6EDF3] placeholder:text-[#6E7681] resize-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[#262D38]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-sm font-medium text-[#8B949E] hover:text-[#E6EDF3] hover:bg-[#1A212B] transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-[#10B981] hover:bg-[#059669] text-[#052E16] text-sm font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981]"
            >
              {editingTask ? 'Save changes' : 'Add task'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
