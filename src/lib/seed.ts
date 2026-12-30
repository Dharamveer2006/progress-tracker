import type { AppSnapshot, CompletionMap, Task } from '../types';
import { DEFAULT_CATEGORIES } from './categories';
import { getTodayKey, listDateRange, shiftDateKey } from './date';
import { isTaskScheduledOnDate } from './streaks';

/**
 * Deterministic pseudo-random generator so sample data is reproducible,
 * balanced, and immediately demonstrates streaks and heatmap gradations.
 */
function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0xffffffff;
  };
}

export function createSeedSnapshot(): AppSnapshot {
  const todayKey = getTodayKey();
  const createdKey = shiftDateKey(todayKey, -112);
  const createdIso = `${createdKey}T08:00:00.000Z`;

  const tasks: Task[] = [
    {
      id: 'task-deep-work',
      title: 'Deep work block (90m)',
      category: 'Focus',
      frequency: 'weekdays',
      customDays: [1, 2, 3, 4, 5],
      target: '1 uninterrupted sprint before noon',
      notes: 'Phone in another room, single tab open.',
      archived: false,
      sortOrder: 0,
      createdAt: createdIso,
      updatedAt: createdIso,
    },
    {
      id: 'task-dsa-practice',
      title: 'Algorithms & problem solving',
      category: 'Coding',
      frequency: 'daily',
      customDays: [0, 1, 2, 3, 4, 5, 6],
      target: '2 medium problems',
      notes: 'Write down the time/space complexity after each solution.',
      archived: false,
      sortOrder: 1,
      createdAt: createdIso,
      updatedAt: createdIso,
    },
    {
      id: 'task-reading',
      title: 'Technical & textbook reading',
      category: 'Academics',
      frequency: 'weekdays',
      customDays: [1, 2, 3, 4, 5],
      target: '20 pages',
      notes: 'Summarize key concepts in 3 bullet points.',
      archived: false,
      sortOrder: 2,
      createdAt: createdIso,
      updatedAt: createdIso,
    },
    {
      id: 'task-strength-run',
      title: 'Cardio or strength training',
      category: 'Health',
      frequency: 'custom',
      customDays: [1, 3, 5, 6],
      target: '40 min session',
      notes: 'Alternate upper/lower split with zone-2 runs.',
      archived: false,
      sortOrder: 3,
      createdAt: createdIso,
      updatedAt: createdIso,
    },
    {
      id: 'task-hydration',
      title: 'Hydrate & morning mobility',
      category: 'Health',
      frequency: 'daily',
      customDays: [0, 1, 2, 3, 4, 5, 6],
      target: '500ml water + 10m stretch',
      notes: 'Do immediately before opening laptop.',
      archived: false,
      sortOrder: 4,
      createdAt: createdIso,
      updatedAt: createdIso,
    },
    {
      id: 'task-journal',
      title: 'Evening shutdown review',
      category: 'Personal',
      frequency: 'daily',
      customDays: [0, 1, 2, 3, 4, 5, 6],
      target: 'Top 3 priorities for tomorrow',
      notes: 'Note one win and one adjustment.',
      archived: false,
      sortOrder: 5,
      createdAt: createdIso,
      updatedAt: createdIso,
    },
  ];

  const rand = seededRandom(20261230);
  const completions: CompletionMap = {};
  const dates = listDateRange(createdKey, todayKey);

  // Give each task a realistic base reliability, with a strong recent 9-day streak leading up to yesterday
  const reliabilityByTask: Record<string, number> = {
    'task-deep-work': 0.84,
    'task-dsa-practice': 0.78,
    'task-reading': 0.72,
    'task-strength-run': 0.76,
    'task-hydration': 0.90,
    'task-journal': 0.68,
  };

  for (let i = 0; i < dates.length; i += 1) {
    const key = dates[i];
    const daysAgo = dates.length - 1 - i;
    const dayEntry: Record<string, boolean> = {};

    for (const task of tasks) {
      if (!isTaskScheduledOnDate(task, key)) continue;

      if (daysAgo === 0) {
        // Pre-check 2 morning tasks for today so user sees live progress & can check off the rest
        if (task.id === 'task-hydration' || task.id === 'task-deep-work') {
          dayEntry[task.id] = true;
        }
        continue;
      }

      if (daysAgo >= 1 && daysAgo <= 5) {
        // Crisp recent streak showing Perfect Days in action
        dayEntry[task.id] = true;
        continue;
      }

      const base = reliabilityByTask[task.id] ?? 0.75;
      // Gentle wave so heatmap shows realistic lighter and darker emerald weeks
      const wave = Math.sin(i / 8) * 0.14;
      if (rand() < base + wave) {
        dayEntry[task.id] = true;
      }
    }

    if (Object.keys(dayEntry).length > 0) {
      completions[key] = dayEntry;
    }
  }

  const enrichedTasks = tasks.map((task) => {
    const match = DEFAULT_CATEGORIES.find((c) => c.name === task.category);
    return match ? { ...task, categoryColor: match.color } : task;
  });

  return {
    schemaVersion: 1,
    tasks: enrichedTasks,
    completions,
    categories: DEFAULT_CATEGORIES.map((c) => ({ ...c })),
    seeded: true,
  };
}
