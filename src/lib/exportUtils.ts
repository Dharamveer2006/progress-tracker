import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import type { AppSnapshot, CategoryTag, Task } from '../types';
import {
  computeOverallAnalytics,
  formatFrequencyLabel,
  getDayCompletionSummary,
  isTaskScheduledOnDate,
} from './streaks';
import { listDateRange, shiftDateKey } from './date';
import { resolveCategoryColor } from './categories';

export interface ExportMeta {
  fromDate: string;
  toDate: string;
  todayKey: string;
  userEmail?: string | null;
  includeArchived: boolean;
}

export interface CategoryExportRow {
  category: string;
  colorHex: string;
  taskCount: number;
  completed: number;
  scheduled: number;
  ratePct: number;
}

export interface TaskExportRow {
  id: string;
  title: string;
  category: string;
  schedule: string;
  target: string;
  notes: string;
  archived: boolean;
  completedInRange: number;
  scheduledInRange: number;
  ratePct: number;
  currentStreak: number;
  bestStreak: number;
}

export interface DailyExportRow {
  date: string;
  completed: number;
  scheduled: number;
  ratePct: number;
  status: string;
  completedTasks: string;
}

export interface ExportDataset {
  snapshot: AppSnapshot;
  fromDate: string;
  toDate: string;
  daysCount: number;
  activeDays: number;
  perfectDays: number;
  totalCompleted: number;
  totalScheduled: number;
  overallRatePct: number;
  tasks: TaskExportRow[];
  categories: CategoryExportRow[];
  dailyRows: DailyExportRow[];
}

export function getDefaultExportBounds(
  snapshot: AppSnapshot,
  todayKey: string,
): { minDate: string; maxDate: string } {
  const keys = Object.keys(snapshot.completions).filter((k) => /^\d{4}-\d{2}-\d{2}$/.test(k)).sort();
  if (keys.length === 0) {
    return {
      minDate: shiftDateKey(todayKey, -29),
      maxDate: todayKey,
    };
  }
  return {
    minDate: keys[0],
    maxDate: keys[keys.length - 1] > todayKey ? keys[keys.length - 1] : todayKey,
  };
}

export function buildExportDataset(
  snapshot: AppSnapshot,
  categories: CategoryTag[],
  meta: ExportMeta,
): ExportDataset {
  const rawFrom = meta.fromDate <= meta.toDate ? meta.fromDate : meta.toDate;
  const rawTo = meta.fromDate <= meta.toDate ? meta.toDate : meta.fromDate;

  const selectedTasks: Task[] = meta.includeArchived
    ? snapshot.tasks
    : snapshot.tasks.filter((t) => !t.archived);

  const dateKeys = listDateRange(rawFrom, rawTo);
  const filteredCompletions: AppSnapshot['completions'] = {};
  const taskIdSet = new Set(selectedTasks.map((t) => t.id));

  for (const dateKey of dateKeys) {
    const dayMap = snapshot.completions[dateKey];
    if (!dayMap) continue;
    const kept: Record<string, boolean> = {};
    for (const [taskId, done] of Object.entries(dayMap)) {
      if (done && taskIdSet.has(taskId)) {
        kept[taskId] = true;
      }
    }
    if (Object.keys(kept).length > 0) {
      filteredCompletions[dateKey] = kept;
    }
  }

  const filteredSnapshot: AppSnapshot = {
    schemaVersion: 1,
    tasks: selectedTasks,
    completions: filteredCompletions,
    categories,
    seeded: snapshot.seeded,
  };

  const fullAnalytics = computeOverallAnalytics(selectedTasks, snapshot.completions, meta.todayKey, 16);

  const perTaskCounts = new Map<string, { completed: number; scheduled: number }>();
  for (const t of selectedTasks) {
    perTaskCounts.set(t.id, { completed: 0, scheduled: 0 });
  }

  let totalCompleted = 0;
  let totalScheduled = 0;
  let activeDays = 0;
  let perfectDays = 0;
  const dailyRows: DailyExportRow[] = [];

  for (const dateKey of dateKeys) {
    const summary = getDayCompletionSummary(selectedTasks, filteredCompletions, dateKey);
    totalCompleted += summary.completed;
    totalScheduled += summary.total;
    if (summary.completed > 0) activeDays += 1;
    if (summary.isPerfect) perfectDays += 1;

    const doneMap = filteredCompletions[dateKey] || {};
    const completedNames: string[] = [];

    for (const t of selectedTasks) {
      const bucket = perTaskCounts.get(t.id);
      if (!bucket) continue;
      const isDone = Boolean(doneMap[t.id]);
      if (isDone) {
        bucket.completed += 1;
        completedNames.push(t.title);
      }
      if (!t.archived && isTaskScheduledOnDate(t, dateKey)) {
        bucket.scheduled += 1;
      }
    }

    const ratePct = summary.total > 0 ? Math.round((summary.completed / summary.total) * 100) : 0;
    dailyRows.push({
      date: dateKey,
      completed: summary.completed,
      scheduled: summary.total,
      ratePct,
      status:
        summary.total === 0
          ? 'Rest day'
          : summary.isPerfect
            ? 'Perfect'
            : summary.completed > 0
              ? 'Partial'
              : 'Missed',
      completedTasks: completedNames.join('; '),
    });
  }

  const tasks: TaskExportRow[] = selectedTasks.map((t) => {
    const counts = perTaskCounts.get(t.id) ?? { completed: 0, scheduled: 0 };
    const stats = fullAnalytics.perTask[t.id];
    const ratePct =
      counts.scheduled > 0 ? Math.min(100, Math.round((counts.completed / counts.scheduled) * 100)) : 0;
    return {
      id: t.id,
      title: t.title,
      category: t.category,
      schedule: formatFrequencyLabel(t),
      target: t.target || '',
      notes: t.notes || '',
      archived: t.archived,
      completedInRange: counts.completed,
      scheduledInRange: counts.scheduled,
      ratePct,
      currentStreak: stats?.currentStreak ?? 0,
      bestStreak: stats?.bestStreak ?? 0,
    };
  });

  const catMap = new Map<string, CategoryExportRow>();
  for (const t of tasks) {
    const key = t.category.toLowerCase();
    const spec = resolveCategoryColor(t.category, categories);
    const existing = catMap.get(key) ?? {
      category: t.category,
      colorHex: spec.swatchHex,
      taskCount: 0,
      completed: 0,
      scheduled: 0,
      ratePct: 0,
    };
    existing.taskCount += 1;
    existing.completed += t.completedInRange;
    existing.scheduled += t.scheduledInRange;
    catMap.set(key, existing);
  }
  const categoryRows = Array.from(catMap.values())
    .map((c) => ({
      ...c,
      ratePct: c.scheduled > 0 ? Math.min(100, Math.round((c.completed / c.scheduled) * 100)) : 0,
    }))
    .sort((a, b) => b.ratePct - a.ratePct || b.completed - a.completed);

  return {
    snapshot: filteredSnapshot,
    fromDate: rawFrom,
    toDate: rawTo,
    daysCount: dateKeys.length,
    activeDays,
    perfectDays,
    totalCompleted,
    totalScheduled,
    overallRatePct:
      totalScheduled > 0 ? Math.min(100, Math.round((totalCompleted / totalScheduled) * 100)) : 0,
    tasks,
    categories: categoryRows,
    dailyRows,
  };
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

function makeFilename(fromDate: string, toDate: string, ext: string): string {
  return `progress-tracker_${fromDate}_to_${toDate}.${ext}`;
}

export function exportDatasetAsJson(dataset: ExportDataset): string {
  const filename = makeFilename(dataset.fromDate, dataset.toDate, 'json');
  const content = JSON.stringify(dataset.snapshot, null, 2);
  triggerDownload(new Blob([content], { type: 'application/json;charset=utf-8' }), filename);
  return filename;
}

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportDatasetAsCsv(dataset: ExportDataset): string {
  const filename = makeFilename(dataset.fromDate, dataset.toDate, 'csv');
  const lines: string[] = [
    ['Date', 'Completed', 'Scheduled', 'Completion Rate (%)', 'Status', 'Completed Tasks'].join(','),
    ...dataset.dailyRows.map((row) =>
      [
        row.date,
        row.completed,
        row.scheduled,
        row.ratePct,
        row.status,
        row.completedTasks,
      ]
        .map(escapeCsvCell)
        .join(','),
    ),
  ];
  triggerDownload(new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }), filename);
  return filename;
}

export function exportDatasetAsExcel(dataset: ExportDataset, userEmail?: string | null): string {
  const filename = makeFilename(dataset.fromDate, dataset.toDate, 'xlsx');
  const wb = XLSX.utils.book_new();

  const summarySheet = XLSX.utils.json_to_sheet([
    { Metric: 'Report Period', Value: `${dataset.fromDate} to ${dataset.toDate}` },
    { Metric: 'Account', Value: userEmail || 'Local Workspace' },
    { Metric: 'Generated At', Value: new Date().toLocaleString() },
    { Metric: 'Days in Range', Value: dataset.daysCount },
    { Metric: 'Active Days', Value: dataset.activeDays },
    { Metric: 'Perfect Days', Value: dataset.perfectDays },
    { Metric: 'Total Tasks Included', Value: dataset.tasks.length },
    { Metric: 'Total Check-Ins', Value: dataset.totalCompleted },
    { Metric: 'Total Scheduled', Value: dataset.totalScheduled },
    { Metric: 'Overall Completion Rate (%)', Value: dataset.overallRatePct },
  ]);
  summarySheet['!cols'] = [{ wch: 28 }, { wch: 36 }];
  XLSX.utils.book_append_sheet(wb, summarySheet, 'Summary');

  const taskSheet = XLSX.utils.json_to_sheet(
    dataset.tasks.map((t) => ({
      Title: t.title,
      Category: t.category,
      Schedule: t.schedule,
      Target: t.target,
      Status: t.archived ? 'Paused' : 'Active',
      'Completed (Range)': t.completedInRange,
      'Scheduled (Range)': t.scheduledInRange,
      'Rate (%)': t.ratePct,
      'Current Streak (d)': t.currentStreak,
      'Best Streak (d)': t.bestStreak,
      Notes: t.notes,
    })),
  );
  taskSheet['!cols'] = [
    { wch: 28 },
    { wch: 16 },
    { wch: 14 },
    { wch: 14 },
    { wch: 10 },
    { wch: 16 },
    { wch: 16 },
    { wch: 10 },
    { wch: 16 },
    { wch: 14 },
    { wch: 32 },
  ];
  XLSX.utils.book_append_sheet(wb, taskSheet, 'Tasks & Streaks');

  const catSheet = XLSX.utils.json_to_sheet(
    dataset.categories.map((c) => ({
      'Category / Skill': c.category,
      Tasks: c.taskCount,
      Completed: c.completed,
      Scheduled: c.scheduled,
      'Completion Rate (%)': c.ratePct,
    })),
  );
  catSheet['!cols'] = [{ wch: 22 }, { wch: 10 }, { wch: 12 }, { wch: 12 }, { wch: 20 }];
  XLSX.utils.book_append_sheet(wb, catSheet, 'Skills & Categories');

  const dailySheet = XLSX.utils.json_to_sheet(
    dataset.dailyRows.map((d) => ({
      Date: d.date,
      Completed: d.completed,
      Scheduled: d.scheduled,
      'Rate (%)': d.ratePct,
      Status: d.status,
      'Completed Tasks': d.completedTasks,
    })),
  );
  dailySheet['!cols'] = [
    { wch: 14 },
    { wch: 12 },
    { wch: 12 },
    { wch: 10 },
    { wch: 12 },
    { wch: 48 },
  ];
  XLSX.utils.book_append_sheet(wb, dailySheet, 'Daily Log');

  XLSX.writeFile(wb, filename);
  return filename;
}

export function exportDatasetAsPdf(dataset: ExportDataset, userEmail?: string | null): string {
  const filename = makeFilename(dataset.fromDate, dataset.toDate, 'pdf');
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  // Header banner
  doc.setFillColor(11, 14, 17);
  doc.rect(0, 0, pageWidth, 88, 'F');
  doc.setFillColor(16, 185, 129);
  doc.rect(0, 84, pageWidth, 4, 'F');

  doc.setTextColor(230, 237, 243);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.text('Progress Tracker Report', 40, 42);

  doc.setTextColor(139, 148, 158);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(
    `Range: ${dataset.fromDate} to ${dataset.toDate} (${dataset.daysCount} days)${userEmail ? `  |  ${userEmail}` : ''}`,
    40,
    63,
  );

  // KPI cards row
  const kpis = [
    { label: 'COMPLETION RATE', value: `${dataset.overallRatePct}%` },
    { label: 'CHECK-INS', value: `${dataset.totalCompleted}` },
    { label: 'ACTIVE DAYS', value: `${dataset.activeDays}/${dataset.daysCount}` },
    { label: 'PERFECT DAYS', value: `${dataset.perfectDays}` },
  ];
  const cardGap = 10;
  const cardW = (pageWidth - 80 - cardGap * 3) / 4;
  kpis.forEach((kpi, idx) => {
    const x = 40 + idx * (cardW + cardGap);
    doc.setFillColor(244, 246, 248);
    doc.setDrawColor(218, 224, 230);
    doc.roundedRect(x, 108, cardW, 56, 6, 6, 'FD');

    doc.setTextColor(100, 116, 139);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.text(kpi.label, x + 12, 128);

    doc.setTextColor(11, 14, 17);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.text(kpi.value, x + 12, 151);
  });

  let cursorY = 188;

  // Categories table
  if (dataset.categories.length > 0) {
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text('Skills & Category Progress', 40, cursorY);

    autoTable(doc, {
      startY: cursorY + 8,
      margin: { left: 40, right: 40 },
      head: [['Category / Skill', 'Tasks', 'Completed', 'Scheduled', 'Completion Rate']],
      body: dataset.categories.map((c) => [
        c.category,
        String(c.taskCount),
        String(c.completed),
        String(c.scheduled),
        `${c.ratePct}%`,
      ]),
      styles: { fontSize: 9, cellPadding: 6, textColor: [30, 41, 59] },
      headStyles: { fillColor: [16, 185, 129], textColor: [5, 46, 22], fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [248, 250, 252] },
    });

    cursorY = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? cursorY + 60) + 22;
  }

  // Tasks & streaks table
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('Tasks & Streaks', 40, cursorY);

  autoTable(doc, {
    startY: cursorY + 8,
    margin: { left: 40, right: 40 },
    head: [['Task', 'Category', 'Schedule', 'Done', 'Rate', 'Streak', 'Best']],
    body:
      dataset.tasks.length > 0
        ? dataset.tasks.map((t) => [
            t.archived ? `${t.title} (Paused)` : t.title,
            t.category,
            t.schedule,
            `${t.completedInRange}/${t.scheduledInRange}`,
            `${t.ratePct}%`,
            `${t.currentStreak}d`,
            `${t.bestStreak}d`,
          ])
        : [['No tasks in selected range', '-', '-', '-', '-', '-', '-']],
    styles: { fontSize: 8.5, cellPadding: 5.5, textColor: [30, 41, 59] },
    headStyles: { fillColor: [19, 24, 31], textColor: [230, 237, 243], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });

  cursorY = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? cursorY + 60) + 22;

  // Daily log table (capped visually to avoid giant empty ranges; all days still exported in Excel/CSV/JSON)
  if (cursorY > pageHeight - 130) {
    doc.addPage();
    cursorY = 48;
  }

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('Daily Completion Log', 40, cursorY);

  autoTable(doc, {
    startY: cursorY + 8,
    margin: { left: 40, right: 40 },
    head: [['Date', 'Done', 'Rate', 'Status', 'Completed Tasks']],
    body: dataset.dailyRows.map((d) => [
      d.date,
      `${d.completed}/${d.scheduled}`,
      `${d.ratePct}%`,
      d.status,
      d.completedTasks || '—',
    ]),
    styles: { fontSize: 8, cellPadding: 5, textColor: [30, 41, 59] },
    headStyles: { fillColor: [30, 41, 59], textColor: [241, 245, 249], fontStyle: 'bold' },
    columnStyles: {
      0: { cellWidth: 68 },
      1: { cellWidth: 46 },
      2: { cellWidth: 42 },
      3: { cellWidth: 56 },
    },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });

  // Page footer numbering
  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i += 1) {
    doc.setPage(i);
    doc.setTextColor(148, 163, 184);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.text(
      `Generated by Progress Tracker on ${new Date().toLocaleDateString()}`,
      40,
      pageHeight - 24,
    );
    doc.text(`Page ${i} of ${pageCount}`, pageWidth - 40, pageHeight - 24, { align: 'right' });
  }

  doc.save(filename);
  return filename;
}
