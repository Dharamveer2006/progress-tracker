import { Fragment, useEffect, useRef, useState } from 'react';
import type { ChangeEvent, KeyboardEvent as ReactKeyboardEvent, ReactNode } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  ExternalLink,
  Globe,
  ImagePlus,
  Loader2,
  Maximize2,
  Minimize2,
  RotateCcw,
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

export interface CoachImageAttachment {
  mimeType: string;
  data: string;
  name: string;
  previewUrl: string;
}

export interface CoachSendOptions {
  webSearch?: boolean;
  image?: { mimeType: string; data: string };
}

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
  onSendMessage: (text: string, options?: CoachSendOptions) => Promise<void>;
  onClearHistory: () => Promise<void>;
  onApplyTweak?: (tweak: CoachTaskTweak) => void;
}

const STARTER_PROMPTS: { text: string; search?: boolean }[] = [
  { text: 'Set up 3 daily habits, create a Focus tag, and mark Reading done' },
  { text: 'Analyze my streaks, pause lagging habits, and open Analytics' },
  { text: 'Explain how spaced repetition works in 5 sharp bullets' },
  { text: 'Search Google for science-backed habit stacking tips', search: true },
];

const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);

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
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [attachment, setAttachment] = useState<CoachImageAttachment | null>(null);
  const [chatError, setChatError] = useState<{
    message: string;
    canRetryWithoutSearch?: boolean;
    lastText?: string;
  } | null>(null);

  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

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

  // Auto-resize composer textarea cleanly
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 132)}px`;
  }, [draft, open]);

  const handleCopyMessage = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      setCopiedId(null);
    }
  };

  const handlePickImage = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (fileRef.current) fileRef.current.value = '';
    if (!file) return;
    if (!ALLOWED_MIME_TYPES.has(file.type)) {
      setChatError({ message: 'Please choose a PNG, JPEG, or WebP image.' });
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setChatError({ message: 'Image must be 4 MB or smaller.' });
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      if (commaIdx < 0) {
        setChatError({ message: 'Could not read the selected image.' });
        return;
      }
      setChatError(null);
      setWebSearch(false);
      setAttachment({
        mimeType: file.type,
        data: result.slice(commaIdx + 1),
        name: file.name,
        previewUrl: result,
      });
    };
    reader.onerror = () => {
      setChatError({ message: 'Could not read the selected image.' });
    };
    reader.readAsDataURL(file);
  };

  const handleChatSubmit = async (textToSend?: string, forceSearch?: boolean) => {
    const clean = (textToSend ?? draft).trim();
    const activeAttachment = textToSend !== undefined ? null : attachment;
    if ((!clean && !activeAttachment) || sending) return;

    const promptText = clean || 'Analyze this image and help me with it.';
    const useSearch = activeAttachment ? false : (forceSearch ?? (webSearch ? true : false));

    setChatError(null);
    if (textToSend === undefined) {
      setDraft('');
      setAttachment(null);
    }
    setSending(true);
    try {
      await onSendMessage(promptText, {
        webSearch: useSearch,
        ...(activeAttachment
          ? { image: { mimeType: activeAttachment.mimeType, data: activeAttachment.data } }
          : {}),
      });
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Unable to reach Stride right now.';
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code ?? '')
          : '';
      const isQuotaSearch = code === 'SEARCH_QUOTA_EXCEEDED';
      setChatError({
        message: errMsg,
        canRetryWithoutSearch: isQuotaSearch,
        lastText: isQuotaSearch ? promptText : undefined,
      });
    } finally {
      setSending(false);
    }
  };

  const handleTextareaKeyDown = (e: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleChatSubmit();
    }
  };

  const lastUserPrompt = [...messages].reverse().find((m) => m.role === 'user')?.text;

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
        aria-label="Stride"
        className={`fixed top-0 right-0 z-50 h-[100dvh] w-full ${
          expanded ? 'sm:w-[440px] lg:w-[680px]' : 'sm:w-[420px]'
        } bg-[#13181F] border-l border-[#262D38] flex flex-col transition-all duration-200 ease-out pb-[env(safe-area-inset-bottom)] ${
          open ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between px-3.5 sm:px-5 h-14 border-b border-[#262D38] shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Sparkles className="w-4 h-4 text-[#10B981] shrink-0" />
            <div className="flex items-baseline gap-2 min-w-0">
              <h2 className="font-display text-sm font-semibold text-[#E6EDF3] truncate">
                Stride
              </h2>
              <span className="text-[11px] text-[#6E7681] truncate hidden sm:inline">
                Progress Tracker AI
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              aria-label={expanded ? 'Narrow Stride panel' : 'Expand Stride panel'}
              title={expanded ? 'Narrow Stride panel' : 'Expand Stride panel'}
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
              aria-label="Close Stride"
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
                Ask Stride anything — coding, study notes, writing, images, or web search — or run multiple Progress Tracker actions at once in a single prompt.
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
            messages.map((msg, msgIdx) => {
              const isLastAssistant =
                msg.role === 'assistant' && msgIdx === messages.length - 1;
              return (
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

                  {msg.role === 'assistant' && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void handleCopyMessage(msg.id, msg.text)}
                        aria-label="Copy response"
                        title="Copy response"
                        className="inline-flex items-center gap-1 px-1.5 py-1 rounded text-[11px] text-[#6E7681] hover:text-[#E6EDF3] hover:bg-[#1A212B] transition-colors cursor-pointer"
                      >
                        {copiedId === msg.id ? (
                          <>
                            <Check className="w-3 h-3 text-[#10B981]" />
                            <span className="text-[#6EE7B7]">Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>

                      {isLastAssistant && lastUserPrompt && !sending && (
                        <button
                          type="button"
                          onClick={() => void handleChatSubmit(lastUserPrompt, false)}
                          aria-label="Regenerate response"
                          title="Regenerate response"
                          className="inline-flex items-center gap-1 px-1.5 py-1 rounded text-[11px] text-[#6E7681] hover:text-[#E6EDF3] hover:bg-[#1A212B] transition-colors cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Retry</span>
                        </button>
                      )}
                    </div>
                  )}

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
                          <span className="truncate max-w-full">{act.label}</span>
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
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[#13181F] border border-[#262D38] hover:border-[#10B981]/50 text-[11px] text-[#8B949E] hover:text-[#E6EDF3] transition-colors max-w-full"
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
              );
            })
          )}

          {sending && (
            <div className="flex items-center gap-2 text-xs text-[#8B949E]">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#10B981]" />
              <span>{webSearch ? 'Searching web…' : 'Stride is thinking…'}</span>
            </div>
          )}

          {chatError && (
            <div className="px-3 py-2.5 rounded-lg bg-[#EF4444]/10 border border-[#EF4444]/30 space-y-2">
              <div className="flex items-start gap-2 text-xs text-[#FCA5A5] leading-relaxed">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#EF4444]" />
                <span>{chatError.message}</span>
              </div>
              {chatError.canRetryWithoutSearch && chatError.lastText && (
                <button
                  type="button"
                  onClick={() => {
                    const retryPrompt = chatError.lastText!;
                    setWebSearch(false);
                    void handleChatSubmit(retryPrompt, false);
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#1A212B] hover:bg-[#262D38] border border-[#343D4B] text-[11px] font-medium text-[#E6EDF3] transition-colors cursor-pointer"
                >
                  <Sparkles className="w-3 h-3 text-[#10B981]" />
                  <span>Answer directly with Stride</span>
                </button>
              )}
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
          {attachment && (
            <div className="flex items-center gap-2.5 px-2.5 py-2 rounded-lg bg-[#0B0E11] border border-[#262D38]">
              <img
                src={attachment.previewUrl}
                alt={attachment.name}
                className="w-9 h-9 rounded object-cover shrink-0 border border-[#262D38]"
              />
              <span className="text-xs text-[#E6EDF3] truncate flex-1">{attachment.name}</span>
              <button
                type="button"
                onClick={() => setAttachment(null)}
                aria-label="Remove attached image"
                className="p-1 rounded text-[#8B949E] hover:text-[#E6EDF3] hover:bg-[#1A212B] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setWebSearch((prev) => !prev)}
                aria-pressed={webSearch}
                disabled={Boolean(attachment)}
                title="Use live Google Search grounding for web answers and sources"
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                  webSearch
                    ? 'bg-[#10B981]/15 border-[#10B981]/40 text-[#6EE7B7]'
                    : 'bg-[#0B0E11] border-[#262D38] text-[#8B949E] hover:text-[#E6EDF3]'
                }`}
              >
                <Globe className="w-3 h-3 shrink-0" />
                <span>Search web</span>
              </button>

              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                disabled={sending}
                aria-label="Attach image"
                title="Attach an image (PNG, JPEG, WebP up to 4 MB)"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#262D38] bg-[#0B0E11] text-[11px] font-medium text-[#8B949E] hover:text-[#E6EDF3] transition-colors cursor-pointer disabled:opacity-45"
              >
                <ImagePlus className="w-3 h-3 shrink-0" />
                <span>Image</span>
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handlePickImage}
                className="hidden"
              />
            </div>

            <span className="text-[11px] text-[#6E7681] truncate hidden sm:inline">
              {attachment
                ? 'Vision analysis ready'
                : webSearch
                  ? 'Google Search'
                  : 'Shift+Enter newline'}
            </span>
          </div>

          <div className="flex items-end gap-2">
            <textarea
              ref={inputRef}
              rows={1}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={handleTextareaKeyDown}
              placeholder={
                attachment
                  ? 'Ask Stride about this image…'
                  : webSearch
                    ? 'Search Google & ask Stride…'
                    : 'Ask Stride anything or run tasks in one prompt…'
              }
              disabled={sending}
              className="flex-1 min-w-0 px-3.5 py-2.5 rounded-lg bg-[#0B0E11] border border-[#262D38] focus:border-[#10B981] focus:outline-none text-base sm:text-sm text-[#E6EDF3] placeholder:text-[#6E7681] disabled:opacity-60 resize-none leading-snug max-h-32 overflow-y-auto scrollbar-thin"
            />
            <button
              type="submit"
              disabled={sending || (!draft.trim() && !attachment)}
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
