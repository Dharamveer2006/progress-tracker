import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Loader2,
  MessageSquare,
  Send,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import type {
  CoachMessage,
  CoachTaskTweak,
  OverallAnalytics,
  Task,
} from '../types';

interface CoachDrawerProps {
  open: boolean;
  onClose: () => void;
  todayKey: string;
  selectedDate: string;
  todayCompleted: number;
  todayTotal: number;
  tasks: Task[];
  analytics: OverallAnalytics;
  messages: CoachMessage[];
  historyLoading: boolean;
  onSendMessage: (text: string) => Promise<void>;
  onClearHistory: () => Promise<void>;
  onApplyTweak?: (tweak: CoachTaskTweak) => void;
}

const STARTER_PROMPTS = [
  'Add a daily 20-min walk task under Health',
  'Mark my pending tasks done and check streaks',
  'Start a 30-day competition and open Compete',
  'Analyze my habits and suggest tweaks',
];

export function CoachDrawer({
  open,
  onClose,
  messages,
  historyLoading,
  onSendMessage,
  onClearHistory,
}: CoachDrawerProps) {
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [open, onClose]);

  useEffect(() => {
    if (open) {
      endRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [open, messages.length, sending]);

  useEffect(() => {
    if (open) {
      const id = window.setTimeout(() => inputRef.current?.focus(), 140);
      return () => window.clearTimeout(id);
    }
  }, [open]);

  const handleChatSubmit = async (textToSend?: string) => {
    const clean = (textToSend ?? draft).trim();
    if (!clean || sending) return;
    setChatError(null);
    if (!textToSend) setDraft('');
    setSending(true);
    try {
      await onSendMessage(clean);
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Unable to reach AI Chat right now.');
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      <div
        className={`fixed inset-0 z-40 bg-black/50 transition-opacity duration-200 ${
          open ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
        onClick={onClose}
        aria-hidden="true"
      />

      <aside
        aria-label="AI Chat"
        className={`fixed top-0 right-0 z-50 h-[100dvh] w-full sm:w-[400px] bg-[#13181F] border-l border-[#262D38] flex flex-col transition-transform duration-200 ease-out pb-[env(safe-area-inset-bottom)] ${
          open ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between px-5 h-14 border-b border-[#262D38] shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <MessageSquare className="w-4 h-4 text-[#10B981] shrink-0" />
            <h2 className="font-display text-sm font-semibold text-[#E6EDF3] truncate">
              AI Assistant
            </h2>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {messages.length > 0 && (
              <button
                type="button"
                onClick={() => void onClearHistory()}
                aria-label="Clear chat"
                title="Clear chat"
                className="p-2 rounded-md text-[#8B949E] hover:text-[#E6EDF3] hover:bg-[#1A212B] transition-colors cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close AI Chat"
              className="p-2 rounded-md text-[#8B949E] hover:text-[#E6EDF3] hover:bg-[#1A212B] transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto scrollbar-thin px-5 py-4 space-y-3.5">
          {historyLoading ? (
            <div className="space-y-3 animate-pulse">
              <div className="h-12 bg-[#1A212B] rounded-lg w-3/4" />
              <div className="h-14 bg-[#1A212B] rounded-lg w-4/5 ml-auto" />
            </div>
          ) : messages.length === 0 ? (
            <div className="space-y-4 py-6">
              <p className="text-sm text-[#8B949E] leading-relaxed">
                Ask for coaching or tell me to add, edit, complete, pause, or delete tasks, manage tags, switch tabs, run competitions, and back up your data.
              </p>

              <div className="space-y-2">
                {STARTER_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => void handleChatSubmit(prompt)}
                    className="w-full text-left px-3.5 py-2.5 rounded-lg bg-[#0B0E11] border border-[#262D38] hover:border-[#343D4B] text-xs text-[#E6EDF3] transition-colors cursor-pointer"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col gap-1.5 ${
                  msg.role === 'user' ? 'items-end' : 'items-start'
                }`}
              >
                <div
                  className={`max-w-[90%] px-3.5 py-2.5 rounded-lg text-[13px] leading-relaxed whitespace-pre-wrap ${
                    msg.role === 'user'
                      ? 'bg-[#10B981]/15 border border-[#10B981]/30 text-[#E6EDF3]'
                      : 'bg-[#0B0E11] border border-[#262D38] text-[#E6EDF3]'
                  }`}
                >
                  {msg.text}
                </div>

                {msg.role === 'assistant' && Array.isArray(msg.actions) && msg.actions.length > 0 && (
                  <div className="max-w-[90%] flex flex-wrap gap-1.5">
                    {msg.actions.map((act, idx) => (
                      <div
                        key={`${msg.id}-act-${idx}`}
                        title={act.detail || act.label}
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-medium ${
                          act.status === 'done'
                            ? 'bg-[#10B981]/10 border-[#10B981]/30 text-[#6EE7B7]'
                            : act.status === 'confirm'
                              ? 'bg-[#F59E0B]/10 border-[#F59E0B]/30 text-[#FCD34D]'
                              : 'bg-[#EF4444]/10 border-[#EF4444]/30 text-[#FCA5A5]'
                        }`}
                      >
                        {act.status === 'done' ? (
                          <Check className="w-3 h-3 shrink-0" />
                        ) : act.status === 'confirm' ? (
                          <ShieldAlert className="w-3 h-3 shrink-0" />
                        ) : (
                          <AlertCircle className="w-3 h-3 shrink-0" />
                        )}
                        <span className="truncate max-w-[260px]">{act.label}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))
          )}

          {sending && (
            <div className="flex items-center gap-2 text-xs text-[#8B949E]">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#10B981]" />
              <span>Working on it…</span>
            </div>
          )}

          {chatError && (
            <div className="flex items-start gap-2 px-3 py-2.5 rounded-lg bg-[#EF4444]/10 border border-[#EF4444]/30 text-xs text-[#EF4444]">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{chatError}</span>
            </div>
          )}

          <div ref={endRef} />
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleChatSubmit();
          }}
          className="p-4 border-t border-[#262D38] flex items-center gap-2 shrink-0"
        >
          <input
            ref={inputRef}
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Message AI Chat…"
            disabled={sending}
            className="flex-1 px-3.5 py-2.5 rounded-lg bg-[#0B0E11] border border-[#262D38] focus:border-[#10B981] focus:outline-none text-base sm:text-sm text-[#E6EDF3] placeholder:text-[#6E7681] disabled:opacity-60"
          />
          <button
            type="submit"
            disabled={sending || !draft.trim()}
            aria-label="Send message"
            className="p-2.5 rounded-lg bg-[#10B981] hover:bg-[#059669] text-[#052E16] transition-colors disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </aside>
    </>
  );
}
