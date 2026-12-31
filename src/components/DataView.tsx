import React, { useMemo, useRef, useState } from 'react';
import {
  CalendarRange,
  Cloud,
  CloudDownload,
  CloudUpload,
  FileJson,
  FileSpreadsheet,
  FileText,
  History,
  Loader2,
  RotateCcw,
  Table2,
  Trash2,
  Upload,
} from 'lucide-react';
import type { AppSnapshot, BackupSummary, BackupTrigger, CategoryTag } from '../types';
import { formatTimestampLabel, shiftDateKey } from '../lib/date';
import {
  buildExportDataset,
  exportDatasetAsCsv,
  exportDatasetAsExcel,
  exportDatasetAsJson,
  exportDatasetAsPdf,
  getDefaultExportBounds,
} from '../lib/exportUtils';
import type { CsvExportMode } from '../lib/exportUtils';

interface DataViewProps {
  snapshot: AppSnapshot;
  categories: CategoryTag[];
  todayKey: string;
  userEmail: string | null;
  lastCloudBackupAt?: string;
  cloudBusy: 'backup' | 'restore' | 'delete-all' | null;
  backups: BackupSummary[];
  backupsLoading: boolean;
  onCloudBackup: (label?: string) => Promise<void>;
  onCloudRestoreLatest: () => void;
  onRequestRollback: (backup: BackupSummary) => void;
  onRequestDeleteBackup: (backup: BackupSummary) => void;
  onExportJson?: () => void;
  onImportJson: (raw: string) => { ok: boolean; error?: string };
  onRequestResetDemo: () => void;
  onRequestDeleteAll: () => void;
  onNotify?: (message: string, tone: 'success' | 'error' | 'info') => void;
}

const TRIGGER_LABELS: Record<BackupTrigger, { label: string; className: string }> = {
  manual: {
    label: 'Manual',
    className: 'bg-[#10B981]/10 border-[#10B981]/30 text-[#6EE7B7]',
  },
  auto: {
    label: 'Auto',
    className: 'bg-[#1A212B] border-[#343D4B] text-[#8B949E]',
  },
  'pre-rollback': {
    label: 'Safety copy',
    className: 'bg-[#F59E0B]/10 border-[#F59E0B]/30 text-[#FCD34D]',
  },
  'pre-reset': {
    label: 'Before reset',
    className: 'bg-[#3B82F6]/10 border-[#3B82F6]/30 text-[#93C5FD]',
  },
  'pre-import': {
    label: 'Before import',
    className: 'bg-[#8B5CF6]/10 border-[#8B5CF6]/30 text-[#C4B5FD]',
  },
};

export function DataView({
  snapshot,
  categories,
  todayKey,
  userEmail,
  lastCloudBackupAt,
  cloudBusy,
  backups,
  backupsLoading,
  onCloudBackup,
  onCloudRestoreLatest,
  onRequestRollback,
  onRequestDeleteBackup,
  onImportJson,
  onRequestResetDemo,
  onRequestDeleteAll,
  onNotify,
}: DataViewProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [backupLabel, setBackupLabel] = useState('');
  const [pasteText, setPasteText] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const [showPasteBox, setShowPasteBox] = useState(false);

  const bounds = useMemo(
    () => getDefaultExportBounds(snapshot, todayKey),
    [snapshot, todayKey],
  );
  const [fromDate, setFromDate] = useState<string>(() => bounds.minDate);
  const [toDate, setToDate] = useState<string>(() => bounds.maxDate);
  const [includeArchived, setIncludeArchived] = useState<boolean>(true);
  const [csvMode, setCsvMode] = useState<CsvExportMode>('date-by-date');
  const [activePreset, setActivePreset] = useState<'7d' | '30d' | '90d' | 'ytd' | 'all' | 'custom'>('all');
  const [exportBusy, setExportBusy] = useState<'pdf' | 'excel' | 'csv' | 'json' | null>(null);

  const effectiveFromDate = activePreset === 'all' ? bounds.minDate : fromDate;
  const effectiveToDate = activePreset === 'all' ? bounds.maxDate : toDate;

  const exportDataset = useMemo(
    () =>
      buildExportDataset(snapshot, categories, {
        fromDate: effectiveFromDate,
        toDate: effectiveToDate,
        todayKey,
        userEmail,
        includeArchived,
      }),
    [snapshot, categories, effectiveFromDate, effectiveToDate, todayKey, userEmail, includeArchived],
  );

  const applyPreset = (preset: '7d' | '30d' | '90d' | 'ytd' | 'all') => {
    setActivePreset(preset);
    if (preset === '7d') {
      setFromDate(shiftDateKey(todayKey, -6));
      setToDate(todayKey);
    } else if (preset === '30d') {
      setFromDate(shiftDateKey(todayKey, -29));
      setToDate(todayKey);
    } else if (preset === '90d') {
      setFromDate(shiftDateKey(todayKey, -89));
      setToDate(todayKey);
    } else if (preset === 'ytd') {
      setFromDate(`${todayKey.slice(0, 4)}-01-01`);
      setToDate(todayKey);
    } else {
      setFromDate(bounds.minDate);
      setToDate(bounds.maxDate);
    }
  };

  const handleExportFormat = (format: 'pdf' | 'excel' | 'csv' | 'json') => {
    setExportBusy(format);
    try {
      let filename = '';
      if (format === 'pdf') {
        filename = exportDatasetAsPdf(exportDataset, userEmail);
      } else if (format === 'excel') {
        filename = exportDatasetAsExcel(exportDataset, userEmail);
      } else if (format === 'csv') {
        filename = exportDatasetAsCsv(exportDataset, csvMode);
      } else {
        filename = exportDatasetAsJson(exportDataset);
      }
      onNotify?.(`Exported ${filename}.`, 'success');
    } catch (err) {
      onNotify?.(
        `Export failed: ${err instanceof Error ? err.message : 'Unable to generate file.'}`,
        'error',
      );
    } finally {
      window.setTimeout(() => setExportBusy(null), 250);
    }
  };

  const completionDayCount = Object.keys(snapshot.completions).length;

  const handleSaveNamedBackup = async () => {
    const label = backupLabel.trim();
    await onCloudBackup(label || undefined);
    setBackupLabel('');
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportError(null);

    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      const res = onImportJson(content);
      if (!res.ok) {
        setImportError(res.error || 'Import failed.');
      }
      if (fileInputRef.current) fileInputRef.current.value = '';
    };
    reader.onerror = () => {
      setImportError('Could not read the selected file.');
    };
    reader.readAsText(file);
  };

  const handlePasteImport = () => {
    setImportError(null);
    const res = onImportJson(pasteText);
    if (!res.ok) {
      setImportError(res.error || 'Import failed.');
    } else {
      setPasteText('');
      setShowPasteBox(false);
    }
  };

  return (
    <div className="space-y-6 w-full max-w-5xl 2xl:max-w-6xl">
      <section className="bg-[#13181F] border border-[#262D38] rounded-xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Cloud className="w-4 h-4 text-[#10B981]" />
              <h2 className="font-display text-base font-semibold text-[#E6EDF3]">
                Cloud backup &amp; sync
              </h2>
            </div>
            <p className="text-xs text-[#8B949E] leading-relaxed max-w-lg">
              All tasks, streaks, categories, and AI chats automatically sync to your account{' '}
              <span className="text-[#E6EDF3] font-medium break-all">
                {userEmail || 'your email'}
              </span>
              . Sign in on any device with this verified email to access and roll back your data.
            </p>
          </div>
          <div className="text-left sm:text-right text-xs font-mono tabular-nums text-[#6E7681]">
            <div>Last backup</div>
            <div className="text-[#E6EDF3] mt-0.5">{formatTimestampLabel(lastCloudBackupAt)}</div>
          </div>
        </div>

        <div className="space-y-3 pt-4 border-t border-[#262D38]">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
            <input
              type="text"
              value={backupLabel}
              onChange={(e) => setBackupLabel(e.target.value)}
              maxLength={80}
              placeholder="Optional backup label (e.g., Before changing schedule)"
              aria-label="Optional backup label"
              className="flex-1 min-w-0 px-3.5 py-2.5 sm:py-2 rounded-lg bg-[#0B0E11] border border-[#262D38] focus:border-[#10B981] focus:outline-none text-base sm:text-xs text-[#E6EDF3] placeholder:text-[#6E7681]"
            />
            <button
              type="button"
              disabled={cloudBusy !== null}
              onClick={() => void handleSaveNamedBackup()}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 sm:py-2 rounded-lg bg-[#10B981] hover:bg-[#059669] text-[#052E16] text-sm font-semibold transition-colors disabled:opacity-60 cursor-pointer disabled:cursor-not-allowed whitespace-nowrap w-full sm:w-auto"
            >
              {cloudBusy === 'backup' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <CloudUpload className="w-4 h-4" />
              )}
              <span>{cloudBusy === 'backup' ? 'Saving…' : 'Save backup'}</span>
            </button>
            <button
              type="button"
              disabled={cloudBusy !== null || backups.length === 0}
              onClick={onCloudRestoreLatest}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 sm:py-2 rounded-lg bg-[#1A212B] hover:bg-[#262D38] border border-[#343D4B] text-[#E6EDF3] text-sm font-medium transition-colors disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed whitespace-nowrap w-full sm:w-auto"
            >
              {cloudBusy === 'restore' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <CloudDownload className="w-4 h-4" />
              )}
              <span>{cloudBusy === 'restore' ? 'Restoring…' : 'Restore latest'}</span>
            </button>
          </div>
        </div>

        {/* Version History / Rollback */}
        <div className="space-y-3 pt-4 border-t border-[#262D38]">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <History className="w-4 h-4 text-[#8B949E]" />
              <h3 className="font-display text-sm font-semibold text-[#E6EDF3]">
                Backup history &amp; rollback
              </h3>
            </div>
            <span className="text-xs font-mono tabular-nums text-[#6E7681]">
              {backups.length} saved
            </span>
          </div>

          {backupsLoading ? (
            <div className="space-y-2 animate-pulse">
              <div className="h-12 bg-[#0B0E11] border border-[#262D38] rounded-lg" />
              <div className="h-12 bg-[#0B0E11] border border-[#262D38] rounded-lg" />
            </div>
          ) : backups.length === 0 ? (
            <p className="text-xs text-[#6E7681] py-3">
              No backup checkpoints yet. Save one above or continue checking off tasks—automatic
              checkpoints are created periodically.
            </p>
          ) : (
            <div className="divide-y divide-[#262D38] rounded-lg border border-[#262D38] bg-[#0B0E11] max-h-80 overflow-y-auto scrollbar-thin">
              {backups.map((item) => {
                const badge = TRIGGER_LABELS[item.trigger] ?? TRIGGER_LABELS.manual;
                return (
                  <div
                    key={item.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 px-3.5 py-3 hover:bg-[#13181F]/60 transition-colors"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-medium text-[#E6EDF3] truncate max-w-full sm:max-w-[280px]">
                          {item.label}
                        </span>
                        <span
                          className={`inline-flex items-center px-1.5 py-0.5 rounded border text-[10px] font-medium ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-mono tabular-nums text-[#6E7681]">
                        <span>{formatTimestampLabel(item.createdAt)}</span>
                        <span aria-hidden="true">·</span>
                        <span>{item.taskCount} tasks</span>
                        <span aria-hidden="true">·</span>
                        <span>{item.completionDayCount} days</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={cloudBusy !== null}
                        onClick={() => onRequestRollback(item)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#1A212B] hover:bg-[#262D38] border border-[#343D4B] text-xs font-medium text-[#E6EDF3] transition-colors disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
                      >
                        <RotateCcw className="w-3 h-3 text-[#10B981]" />
                        <span>Rollback</span>
                      </button>
                      <button
                        type="button"
                        disabled={cloudBusy !== null}
                        onClick={() => onRequestDeleteBackup(item)}
                        aria-label={`Delete backup "${item.label}"`}
                        title="Delete backup"
                        className="p-1.5 rounded-md text-[#6E7681] hover:text-[#EF4444] hover:bg-[#EF4444]/10 transition-colors disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <p className="text-[11px] text-[#6E7681] leading-relaxed">
            Every rollback automatically saves a safety copy of your current state first, so you can
            always switch back.
          </p>
        </div>
      </section>

      <section className="bg-[#13181F] border border-[#262D38] rounded-xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <CalendarRange className="w-4 h-4 text-[#10B981]" />
              <h2 className="font-display text-base font-semibold text-[#E6EDF3]">
                Export &amp; import data
              </h2>
            </div>
            <p className="text-xs text-[#8B949E] leading-relaxed max-w-lg">
              Choose any date range for full date-by-date data in PDF, multi-sheet Excel, or CSV,
              plus a re-importable JSON backup (v1).
            </p>
          </div>
          <div className="text-xs font-mono tabular-nums text-[#6E7681]">
            {snapshot.tasks.length} tasks · {completionDayCount} logged days
          </div>
        </div>

        {/* Date range controls */}
        <div className="space-y-3 pt-4 border-t border-[#262D38]">
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Export date range presets">
            {(
              [
                { id: '7d', label: '7D' },
                { id: '30d', label: '30D' },
                { id: '90d', label: '90D' },
                { id: 'ytd', label: 'This year' },
                { id: 'all', label: 'All time' },
              ] as const
            ).map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyPreset(preset.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
                  activePreset === preset.id
                    ? 'bg-[#10B981]/15 border-[#10B981]/50 text-[#6EE7B7]'
                    : 'bg-[#0B0E11] border-[#262D38] text-[#8B949E] hover:text-[#E6EDF3] hover:border-[#343D4B]'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="text-[11px] font-medium text-[#8B949E]">From date</span>
              <input
                type="date"
                value={effectiveFromDate}
                max={effectiveToDate || todayKey}
                onChange={(e) => {
                  if (!e.target.value) return;
                  setFromDate(e.target.value);
                  if (activePreset === 'all') setToDate(bounds.maxDate);
                  setActivePreset('custom');
                }}
                className="w-full px-3 py-2 rounded-lg bg-[#0B0E11] border border-[#262D38] focus:border-[#10B981] focus:outline-none text-xs font-mono text-[#E6EDF3] [color-scheme:dark]"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[11px] font-medium text-[#8B949E]">To date</span>
              <input
                type="date"
                value={effectiveToDate}
                min={effectiveFromDate || undefined}
                onChange={(e) => {
                  if (!e.target.value) return;
                  if (activePreset === 'all') setFromDate(bounds.minDate);
                  setToDate(e.target.value);
                  setActivePreset('custom');
                }}
                className="w-full px-3 py-2 rounded-lg bg-[#0B0E11] border border-[#262D38] focus:border-[#10B981] focus:outline-none text-xs font-mono text-[#E6EDF3] [color-scheme:dark]"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-0.5">
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-2 text-xs text-[#8B949E] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={includeArchived}
                  onChange={(e) => setIncludeArchived(e.target.checked)}
                  className="rounded border-[#343D4B] bg-[#0B0E11] text-[#10B981] focus:ring-[#10B981]"
                />
                <span>Include paused tasks</span>
              </label>

              <div
                className="inline-flex items-center rounded-md border border-[#262D38] bg-[#0B0E11] p-0.5 text-[11px]"
                role="group"
                aria-label="CSV export layout"
              >
                <button
                  type="button"
                  onClick={() => setCsvMode('date-by-date')}
                  className={`px-2 py-1 rounded transition-colors cursor-pointer ${
                    csvMode === 'date-by-date'
                      ? 'bg-[#10B981]/15 text-[#6EE7B7] font-medium'
                      : 'text-[#8B949E] hover:text-[#E6EDF3]'
                  }`}
                >
                  CSV: Date-by-date
                </button>
                <button
                  type="button"
                  onClick={() => setCsvMode('daily-summary')}
                  className={`px-2 py-1 rounded transition-colors cursor-pointer ${
                    csvMode === 'daily-summary'
                      ? 'bg-[#10B981]/15 text-[#6EE7B7] font-medium'
                      : 'text-[#8B949E] hover:text-[#E6EDF3]'
                  }`}
                >
                  Daily summary
                </button>
              </div>
            </div>

            <span className="text-[11px] font-mono tabular-nums text-[#6E7681]">
              {exportDataset.daysCount} days · {exportDataset.dateTaskRows.length} date entries ·{' '}
              {exportDataset.totalCompleted} check-ins · {exportDataset.overallRatePct}% rate
            </span>
          </div>
        </div>

        {/* Multi-format export buttons */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-3 border-t border-[#262D38]">
          <button
            type="button"
            disabled={exportBusy !== null}
            onClick={() => handleExportFormat('pdf')}
            className="inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg bg-[#10B981] hover:bg-[#059669] text-[#052E16] text-xs font-semibold transition-colors disabled:opacity-60 cursor-pointer"
          >
            {exportBusy === 'pdf' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <FileText className="w-3.5 h-3.5" />
            )}
            <span>Export PDF</span>
          </button>

          <button
            type="button"
            disabled={exportBusy !== null}
            onClick={() => handleExportFormat('excel')}
            className="inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg bg-[#1A212B] hover:bg-[#262D38] border border-[#343D4B] text-[#6EE7B7] text-xs font-semibold transition-colors disabled:opacity-60 cursor-pointer"
          >
            {exportBusy === 'excel' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <FileSpreadsheet className="w-3.5 h-3.5" />
            )}
            <span>Excel (.xlsx)</span>
          </button>

          <button
            type="button"
            disabled={exportBusy !== null}
            onClick={() => handleExportFormat('csv')}
            className="inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg bg-[#1A212B] hover:bg-[#262D38] border border-[#343D4B] text-[#7DD3FC] text-xs font-medium transition-colors disabled:opacity-60 cursor-pointer"
          >
            {exportBusy === 'csv' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Table2 className="w-3.5 h-3.5" />
            )}
            <span>Export CSV</span>
          </button>

          <button
            type="button"
            disabled={exportBusy !== null}
            onClick={() => handleExportFormat('json')}
            className="inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg bg-[#1A212B] hover:bg-[#262D38] border border-[#343D4B] text-[#E6EDF3] text-xs font-medium transition-colors disabled:opacity-60 cursor-pointer"
          >
            {exportBusy === 'json' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <FileJson className="w-3.5 h-3.5" />
            )}
            <span>Export JSON</span>
          </button>
        </div>

        {/* JSON Import */}
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2.5 sm:gap-3 pt-3 border-t border-[#262D38]">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-[#1A212B] hover:bg-[#262D38] border border-[#343D4B] text-[#E6EDF3] text-xs font-medium transition-colors cursor-pointer w-full sm:w-auto"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Import JSON file</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setShowPasteBox((prev) => !prev);
              setImportError(null);
            }}
            className="px-3 py-2 text-xs font-medium text-[#8B949E] hover:text-[#E6EDF3] transition-colors cursor-pointer self-start sm:self-auto"
          >
            {showPasteBox ? 'Hide JSON paste' : 'Paste JSON instead'}
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleFileChange}
            className="hidden"
          />
        </div>

        {showPasteBox && (
          <div className="space-y-2.5 pt-2">
            <textarea
              rows={5}
              value={pasteText}
              onChange={(e) => {
                setPasteText(e.target.value);
                if (importError) setImportError(null);
              }}
              placeholder='{"schemaVersion": 1, "tasks": [...], "completions": {...}}'
              className="w-full p-3 rounded-lg bg-[#0B0E11] border border-[#262D38] focus:border-[#10B981] focus:outline-none text-xs font-mono text-[#E6EDF3] placeholder:text-[#6E7681]"
            />
            <button
              type="button"
              onClick={handlePasteImport}
              disabled={!pasteText.trim()}
              className="px-3.5 py-2 rounded-lg bg-[#10B981] hover:bg-[#059669] text-[#052E16] text-xs font-semibold transition-colors disabled:opacity-40 cursor-pointer"
            >
              Validate &amp; import
            </button>
          </div>
        )}

        {importError && (
          <p className="text-xs text-[#EF4444]" role="alert">
            {importError}
          </p>
        )}
      </section>

      <section className="bg-[#13181F] border border-[#262D38] rounded-xl p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="font-display text-base font-semibold text-[#E6EDF3]">
            Reset demo data
          </h2>
          <p className="text-xs text-[#8B949E] max-w-md leading-relaxed">
            Saves a safety backup first, then replaces your tasks and history with 6 sample tasks
            and 16 weeks of demonstration streaks.
          </p>
        </div>

        <button
          type="button"
          disabled={cloudBusy !== null}
          onClick={onRequestResetDemo}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-[#1A212B] hover:bg-[#262D38] border border-[#343D4B] text-[#E6EDF3] text-sm font-medium transition-colors disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed whitespace-nowrap w-full sm:w-auto"
        >
          <RotateCcw className="w-4 h-4" />
          <span>Reset demo data</span>
        </button>
      </section>

      <section className="bg-[#13181F] border border-[#EF4444]/30 rounded-xl p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="font-display text-base font-semibold text-[#E6EDF3]">
            Delete all data
          </h2>
          <p className="text-xs text-[#8B949E] max-w-md leading-relaxed">
            Permanently clears all tasks, completion history, custom tags, AI chat history, and
            every saved cloud backup version for your account.
          </p>
        </div>

        <button
          type="button"
          disabled={cloudBusy !== null}
          onClick={onRequestDeleteAll}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-[#EF4444]/10 hover:bg-[#EF4444] border border-[#EF4444]/40 hover:border-[#EF4444] text-[#EF4444] hover:text-white text-sm font-semibold transition-colors disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed whitespace-nowrap w-full sm:w-auto"
        >
          {cloudBusy === 'delete-all' ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Trash2 className="w-4 h-4" />
          )}
          <span>{cloudBusy === 'delete-all' ? 'Deleting…' : 'Delete all data'}</span>
        </button>
      </section>
    </div>
  );
}
