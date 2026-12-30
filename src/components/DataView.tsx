import React, { useRef, useState } from 'react';
import {
  Cloud,
  CloudDownload,
  CloudUpload,
  Download,
  Loader2,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react';
import type { AppSnapshot } from '../types';
import { formatTimestampLabel } from '../lib/date';

interface DataViewProps {
  snapshot: AppSnapshot;
  userEmail: string | null;
  lastCloudBackupAt?: string;
  cloudBusy: 'backup' | 'restore' | 'delete-all' | null;
  onCloudBackup: () => Promise<void>;
  onCloudRestore: () => Promise<void>;
  onExportJson: () => void;
  onImportJson: (raw: string) => { ok: boolean; error?: string };
  onRequestResetDemo: () => void;
  onRequestDeleteAll: () => void;
}

export function DataView({
  snapshot,
  userEmail,
  lastCloudBackupAt,
  cloudBusy,
  onCloudBackup,
  onCloudRestore,
  onExportJson,
  onImportJson,
  onRequestResetDemo,
  onRequestDeleteAll,
}: DataViewProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [pasteText, setPasteText] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const [showPasteBox, setShowPasteBox] = useState(false);

  const completionDayCount = Object.keys(snapshot.completions).length;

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
      <section className="bg-[#13181F] border border-[#262D38] rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Cloud className="w-4 h-4 text-[#10B981]" />
              <h2 className="font-display text-base font-semibold text-[#E6EDF3]">
                Cloud Firestore backup
              </h2>
            </div>
            <p className="text-xs text-[#8B949E] leading-relaxed max-w-lg">
              Daily check-ins save instantly to local browser storage for offline speed. Use these
              controls to explicitly back up or restore your snapshot for{' '}
              <span className="text-[#E6EDF3]">{userEmail || 'your account'}</span>.
            </p>
          </div>
          <div className="text-left sm:text-right text-xs font-mono tabular-nums text-[#6E7681]">
            <div>Last backup</div>
            <div className="text-[#E6EDF3] mt-0.5">{formatTimestampLabel(lastCloudBackupAt)}</div>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-3 pt-4 border-t border-[#262D38]">
          <button
            type="button"
            disabled={cloudBusy !== null}
            onClick={() => void onCloudBackup()}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 sm:py-2 rounded-lg bg-[#10B981] hover:bg-[#059669] text-[#052E16] text-sm font-semibold transition-colors disabled:opacity-60 cursor-pointer disabled:cursor-not-allowed w-full sm:w-auto"
          >
            {cloudBusy === 'backup' ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <CloudUpload className="w-4 h-4" />
            )}
            <span>{cloudBusy === 'backup' ? 'Backing up…' : 'Back up to cloud'}</span>
          </button>

          <button
            type="button"
            disabled={cloudBusy !== null}
            onClick={() => void onCloudRestore()}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 sm:py-2 rounded-lg bg-[#1A212B] hover:bg-[#262D38] border border-[#343D4B] text-[#E6EDF3] text-sm font-medium transition-colors disabled:opacity-60 cursor-pointer disabled:cursor-not-allowed w-full sm:w-auto"
          >
            {cloudBusy === 'restore' ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <CloudDownload className="w-4 h-4" />
            )}
            <span>{cloudBusy === 'restore' ? 'Restoring…' : 'Restore from cloud'}</span>
          </button>
        </div>
      </section>

      <section className="bg-[#13181F] border border-[#262D38] rounded-xl p-6 space-y-5">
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

      <section className="bg-[#13181F] border border-[#262D38] rounded-xl p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="font-display text-base font-semibold text-[#E6EDF3]">
            Reset demo data
          </h2>
          <p className="text-xs text-[#8B949E] max-w-md leading-relaxed">
            Replaces your local tasks and completion history with the 6 sample tasks and 16 weeks
            of demonstration streaks.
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

      <section className="bg-[#13181F] border border-[#EF4444]/30 rounded-xl p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="font-display text-base font-semibold text-[#E6EDF3]">
            Delete all data
          </h2>
          <p className="text-xs text-[#8B949E] max-w-md leading-relaxed">
            Permanently clears all tasks, completion history, custom tags, AI chat history, and
            your Cloud Firestore backup in one step.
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
