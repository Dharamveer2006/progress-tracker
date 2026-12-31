import React, { useRef, useState } from 'react';
import {
  Cloud,
  CloudDownload,
  CloudUpload,
  Download,
  History,
  Loader2,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react';
import type { AppSnapshot, BackupSummary, BackupTrigger } from '../types';
import { formatTimestampLabel } from '../lib/date';

interface DataViewProps {
  snapshot: AppSnapshot;
  userEmail: string | null;
  lastCloudBackupAt?: string;
  cloudBusy: 'backup' | 'restore' | 'delete-all' | null;
  backups: BackupSummary[];
  backupsLoading: boolean;
  onCloudBackup: (label?: string) => Promise<void>;
  onCloudRestoreLatest: () => void;
  onRequestRollback: (backup: BackupSummary) => void;
  onRequestDeleteBackup: (backup: BackupSummary) => void;
  onExportJson: () => void;
  onImportJson: (raw: string) => { ok: boolean; error?: string };
  onRequestResetDemo: () => void;
  onRequestDeleteAll: () => void;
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
  userEmail,
  lastCloudBackupAt,
  cloudBusy,
  backups,
  backupsLoading,
  onCloudBackup,
  onCloudRestoreLatest,
  onRequestRollback,
  onRequestDeleteBackup,
  onExportJson,
  onImportJson,
  onRequestResetDemo,
  onRequestDeleteAll,
}: DataViewProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [backupLabel, setBackupLabel] = useState('');
  const [pasteText, setPasteText] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const [showPasteBox, setShowPasteBox] = useState(false);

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
    <div className="space-y-6 max-w-3xl">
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
                        <span className="text-xs font-medium text-[#E6EDF3] truncate max-w-[260px]">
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
            <h2 className="font-display text-base font-semibold text-[#E6EDF3]">
              Export &amp; import JSON
            </h2>
            <p className="text-xs text-[#8B949E] leading-relaxed">
              Versioned schema (v1) with strict date-key and task validation. Includes custom tags
              and badge colors.
            </p>
          </div>
          <div className="text-xs font-mono tabular-nums text-[#6E7681]">
            {snapshot.tasks.length} tasks · {completionDayCount} logged days
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2.5 sm:gap-3 pt-4 border-t border-[#262D38]">
          <button
            type="button"
            onClick={onExportJson}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 sm:py-2 rounded-lg bg-[#1A212B] hover:bg-[#262D38] border border-[#343D4B] text-[#E6EDF3] text-sm font-medium transition-colors cursor-pointer w-full sm:w-auto"
          >
            <Download className="w-4 h-4" />
            <span>Export JSON</span>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 sm:py-2 rounded-lg bg-[#1A212B] hover:bg-[#262D38] border border-[#343D4B] text-[#E6EDF3] text-sm font-medium transition-colors cursor-pointer w-full sm:w-auto"
          >
            <Upload className="w-4 h-4" />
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
