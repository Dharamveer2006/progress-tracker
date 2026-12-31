import { Fragment, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import {
  AlertCircle,
  Check,
  ExternalLink,
  Globe,
  Loader2,
  Maximize2,
  Minimize2,
  Send,
  ShieldAlert,
  Sparkles,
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
  onSendMessage: (text: string, options?: { webSearch?: boolean }) => Promise<void>;
  onClearHistory: () => Promise<void>;
  onApplyTweak?: (tweak: CoachTaskTweak) => void;
}

const STARTER_PROMPTS: { text: string; search?: boolean }[] = [
  { text: 'Add a daily 20-min walk task under Health' },
  { text: 'Analyze my habits and suggest tweaks' },
  { text: 'Search Google for the best science-backed habit stacking tips', search: true },
  { text: 'Explain how spaced repetition works in 5 bullets' },
];

function isSafeHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function renderInlineMarkdown(text: string, keyPrefix: string): ReactNode[] {
  const tokenRegex =
    /(\[[^\]]+\]\(https?:\/\/[^\s)]+\)|`[^`]+`|\*\*[^*]+\*\*|\*[^*\n]+\*)/g;
  const parts = text.split(tokenRegex);

  return parts.map((part, idx) => {
    const key = `${keyPrefix}-${idx}`;
    if (!part) return null;

    const linkMatch = /^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/.exec(part);
    if (linkMatch && isSafeHttpUrl(linkMatch[2])) {
      return (
        <a
          key={key}
          href={linkMatch[2]}
          target="_blank"
          rel="noopener noreferrer"
          className="text-[#10B981] hover:text-[#39D353] underline underline-offset-2 break-words"
        >
          {linkMatch[1]}
        </a>
      );
    }

    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={key}
          className="px-1.5 py-0.5 rounded bg-[#1A212B] text-[#6EE7B7] font-mono text-[12px]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }

    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={key} className="font-semibold text-[#F3F6FA]">
          {part.slice(2, -2)}
        </strong>
      );
    }

    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return (
        <em key={key} className="italic text-[#D0D7DE]">
          {part.slice(1, -1)}
        </em>
      );
    }

    return <Fragment key={key}>{part}</Fragment>;
  });
}

function MarkdownMessage({ text }: { text: string }) {
  const blocks = text.split(/(```[\s\S]*?```)/g);

  return (
    <div className="space-y-2 text-[13px] leading-relaxed break-words">
      {blocks.map((block, blockIdx) => {
        if (block.startsWith('```') && block.endsWith('```')) {
          const inner = block.slice(3, -3).replace(/^[a-zA-Z0-9_-]*\n/, '');
          return (
            <pre
              key={`code-${blockIdx}`}
              className="overflow-x-auto rounded-md bg-[#13181F] border border-[#262D38] p-2.5 text-[12px] font-mono text-[#E6EDF3]"
            >
              <code>{inner.trimEnd()}</code>
            </pre>
          );
        }

        const lines = block.split('\n');
        const elements: ReactNode[] = [];
        let listItems: { ordered: boolean; text: string }[] = [];
        let listKey = 0;

        const flushList = () => {
          if (listItems.length === 0) return;
          const ordered = listItems[0].ordered;
          const items = listItems.map((item, idx) => (
            <li key={`li-${blockIdx}-${listKey}-${idx}`} className="leading-relaxed">
              {renderInlineMarkdown(item.text, `li-${blockIdx}-${listKey}-${idx}`)}
            </li>
          ));
          if (ordered) {
            elements.push(
              <ol
                key={`ol-${blockIdx}-${listKey}`}
                className="list-decimal pl-5 space-y-1 text-[#E6EDF3]"
              >
                {items}
              </ol>,
            );
          } else {
            elements.push(
              <ul
                key={`ul-${blockIdx}-${listKey}`}
                className="list-disc pl-5 space-y-1 text-[#E6EDF3]"
              >
                {items}
              </ul>,
            );
          }
          listItems = [];
          listKey += 1;
        };

        lines.forEach((rawLine, lineIdx) => {
          const trimmed = rawLine.trim();
          if (!trimmed) {
            flushList();
            return;
          }

          const headingMatch = /^(#{1,3})\s+(.*)$/.exec(trimmed);
          if (headingMatch) {
            flushList();
            elements.push(
              <p
                key={`h-${blockIdx}-${lineIdx}`}
                className="font-display text-[13px] font-semibold text-[#F3F6FA] pt-1"
              >
                {renderInlineMarkdown(headingMatch[2], `h-${blockIdx}-${lineIdx}`)}
              </p>,
            );
            return;
          }

          const bulletMatch = /^[-*•]\s+(.*)$/.exec(trimmed);
          if (bulletMatch) {
            if (listItems.length > 0 && listItems[0].ordered) flushList();
            listItems.push({ ordered: false, text: bulletMatch[1] });
            return;
          }

          const orderedMatch = /^\d+\.\s+(.*)$/.exec(trimmed);
          if (orderedMatch) {
            if (listItems.length > 0 && !listItems[0].ordered) flushList();
            listItems.push({ ordered: true, text: orderedMatch[1] });
            return;
          }

          flushList();
          elements.push(
            <p key={`p-${blockIdx}-${lineIdx}`} className="text-[#E6EDF3]">
              {renderInlineMarkdown(rawLine, `p-${blockIdx}-${lineIdx}`)}
            </p>,
          );
        });

        flushList();
        return <Fragment key={`blk-${blockIdx}`}>{elements}</Fragment>;
      })}
    </div>
  );
}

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
  const [webSearch, setWebSearch] = useState(false);
  const [expanded, setExpanded] = useState(false);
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

  const handleChatSubmit = async (textToSend?: string, forceSearch?: boolean) => {
    const clean = (textToSend ?? draft).trim();
    if (!clean || sending) return;
    const useSearch = forceSearch ?? (webSearch ? true : undefined);
    setChatError(null);
    if (!textToSend) setDraft('');
    setSending(true);
    try {
      await onSendMessage(clean, useSearch !== undefined ? { webSearch: useSearch } : undefined);
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Unable to reach Gemini right now.');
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
        aria-label="Gemini Assistant"
        className={`fixed top-0 right-0 z-50 h-[100dvh] w-full ${
          expanded ? 'sm:w-[440px] lg:w-[680px]' : 'sm:w-[420px]'
        } bg-[#13181F] border-l border-[#262D38] flex flex-col transition-all duration-200 ease-out pb-[env(safe-area-inset-bottom)] ${
          open ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between px-5 h-14 border-b border-[#262D38] shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Sparkles className="w-4 h-4 text-[#10B981] shrink-0" />
            <h2 className="font-display text-sm font-semibold text-[#E6EDF3] truncate">
              Gemini Assistant
            </h2>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              aria-label={expanded ? 'Narrow chat panel' : 'Expand chat panel'}
              title={expanded ? 'Narrow chat panel' : 'Expand chat panel'}
              className="hidden lg:inline-flex p-2 rounded-md text-[#8B949E] hover:text-[#E6EDF3] hover:bg-[#1A212B] transition-colors cursor-pointer"
            >
              {expanded ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>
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
              aria-label="Close Gemini Assistant"
              className="p-2 rounded-md text-[#8B949E] hover:text-[#E6EDF3] hover:bg-[#1A212B] transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto scrollbar-thin px-5 py-4 space-y-4">
          {historyLoading ? (
            <div className="space-y-3 animate-pulse">
              <div className="h-12 bg-[#1A212B] rounded-lg w-3/4" />
              <div className="h-14 bg-[#1A212B] rounded-lg w-4/5 ml-auto" />
            </div>
          ) : messages.length === 0 ? (
            <div className="space-y-4 py-6">
              <p className="text-sm text-[#8B949E] leading-relaxed">
                Chat like Gemini for research, explanations, and live Google Search answers — or ask me to add, edit, complete, pause, or delete tasks, manage tags, switch tabs, and run competitions.
              </p>

              <div className="space-y-2">
                {STARTER_PROMPTS.map((item) => (
                  <button
                    key={item.text}
                    type="button"
                    onClick={() => void handleChatSubmit(item.text, item.search)}
                    className="w-full text-left px-3.5 py-2.5 rounded-lg bg-[#0B0E11] border border-[#262D38] hover:border-[#343D4B] text-xs text-[#E6EDF3] transition-colors cursor-pointer flex items-center justify-between gap-2"
                  >
                    <span>{item.text}</span>
                    {item.search && <Globe className="w-3.5 h-3.5 text-[#10B981] shrink-0" />}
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
                {msg.role === 'assistant' && msg.usedWebSearch && (
                  <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#6EE7B7]">
                    <Globe className="w-3 h-3 shrink-0" />
                    <span>Searched Google</span>
                  </div>
                )}

                <div
                  className={`max-w-[92%] px-3.5 py-2.5 rounded-lg ${
                    msg.role === 'user'
                      ? 'bg-[#10B981]/15 border border-[#10B981]/30 text-[#E6EDF3] text-[13px] leading-relaxed whitespace-pre-wrap'
                      : 'bg-[#0B0E11] border border-[#262D38] text-[#E6EDF3]'
                  }`}
                >
                  {msg.role === 'assistant' ? (
                    <MarkdownMessage text={msg.text} />
                  ) : (
                    msg.text
                  )}
                </div>

                {msg.role === 'assistant' && Array.isArray(msg.actions) && msg.actions.length > 0 && (
                  <div className="max-w-[92%] flex flex-wrap gap-1.5">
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

                {msg.role === 'assistant' && Array.isArray(msg.sources) && msg.sources.length > 0 && (
                  <div className="max-w-[92%] flex flex-wrap gap-1.5 pt-0.5">
                    {msg.sources.map((src, idx) =>
                      isSafeHttpUrl(src.url) ? (
                        <a
                          key={`${msg.id}-src-${idx}`}
                          href={src.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[#13181F] border border-[#262D38] hover:border-[#10B981]/50 text-[11px] text-[#8B949E] hover:text-[#E6EDF3] transition-colors max-w-[260px]"
                        >
                          <Globe className="w-3 h-3 shrink-0 text-[#10B981]" />
                          <span className="truncate">{src.title}</span>
                          <ExternalLink className="w-2.5 h-2.5 shrink-0 opacity-70" />
                        </a>
                      ) : null,
                    )}
                  </div>
                )}
              </div>
            ))
          )}

          {sending && (
            <div className="flex items-center gap-2 text-xs text-[#8B949E]">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#10B981]" />
              <span>{webSearch ? 'Searching Google…' : 'Thinking…'}</span>
            </div>
          )}

          {chatError && (
            <div className="flex items-start gap-2 px-3 py-2.5 rounded-lg bg-[#EF4444]/10 border border-[#EF4444]/30 text-xs text-[#FCA5A5] leading-relaxed">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#EF4444]" />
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
          className="p-3.5 sm:p-4 border-t border-[#262D38] space-y-2.5 shrink-0"
        >
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setWebSearch((prev) => !prev)}
              aria-pressed={webSearch}
              title="Use live Google Search grounding for web answers and sources"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] font-medium transition-colors cursor-pointer ${
                webSearch
                  ? 'bg-[#10B981]/15 border-[#10B981]/40 text-[#6EE7B7]'
                  : 'bg-[#0B0E11] border-[#262D38] text-[#8B949E] hover:text-[#E6EDF3]'
              }`}
            >
              <Globe className="w-3 h-3 shrink-0" />
              <span>Search web</span>
            </button>
            <span className="text-[11px] text-[#6E7681] truncate">
              {webSearch ? 'Google Search grounded' : 'App actions + Gemini chat'}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <input
              ref={inputRef}
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={
                webSearch ? 'Search Google & ask Gemini…' : 'Ask Gemini or command the app…'
              }
              disabled={sending}
              className="flex-1 min-w-0 px-3.5 py-2.5 rounded-lg bg-[#0B0E11] border border-[#262D38] focus:border-[#10B981] focus:outline-none text-base sm:text-sm text-[#E6EDF3] placeholder:text-[#6E7681] disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={sending || !draft.trim()}
              aria-label="Send message"
              className="p-2.5 rounded-lg bg-[#10B981] hover:bg-[#059669] text-[#052E16] transition-colors disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed shrink-0"
            >
              <Send className="w-4 h-4" />
            </button>
          </div>
        </form>
      </aside>
    </>
  );
}
