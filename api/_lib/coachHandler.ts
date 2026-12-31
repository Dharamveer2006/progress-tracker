import { GoogleGenAI } from '@google/genai';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in environment secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

export interface CoachTaskSummary {
  id: string;
  title: string;
  category: string;
  frequency: string;
  customDays?: number[];
  notes?: string;
  target?: string;
  archived: boolean;
  doneToday?: boolean;
  doneOnSelectedDate?: boolean;
  currentStreak: number;
  bestStreak: number;
  completionRate30d: number;
}

export interface CoachCategorySummary {
  id: string;
  name: string;
  color: string;
}

export interface CoachCompetitionSummary {
  id: string;
  title: string;
  status: string;
  isCreator: boolean;
  memberCount: number;
  allowLinkJoin: boolean;
  endDate: string;
  invitedEmails: string[];
}

export interface CoachPendingInviteSummary {
  id: string;
  title: string;
  creatorName: string;
}

export interface CoachContextPayload {
  today: string;
  todayDayOfWeek?: string;
  selectedDate: string;
  activeView?: string;
  todayCompleted: number;
  todayTotal: number;
  perfectDayStreak: number;
  bestPerfectDayStreak: number;
  overallRate30d: number;
  overallRate16w: number;
  categories?: CoachCategorySummary[];
  tasks: CoachTaskSummary[];
  competitions?: CoachCompetitionSummary[];
  pendingInvites?: CoachPendingInviteSummary[];
  recentDays: { date: string; completed: number; total: number }[];
}

export interface ChatMessageInput {
  role: 'user' | 'assistant';
  text: string;
}

export interface ApiResult {
  status: number;
  json: Record<string, unknown>;
}

const VALID_ACTION_TYPES = new Set([
  'add_task',
  'generate_tasks',
  'update_task',
  'delete_task',
  'pause_task',
  'resume_task',
  'pause_all_tasks',
  'resume_all_tasks',
  'set_task_completion',
  'complete_all_today',
  'uncheck_all_today',
  'add_category',
  'update_category',
  'delete_category',
  'navigate',
  'set_filters',
  'clear_filters',
  'create_competition',
  'invite_to_competition',
  'join_competition',
  'toggle_competition_link_join',
  'end_competition',
  'leave_competition',
  'delete_competition',
  'sync_competitions',
  'export_json',
  'backup_cloud',
  'restore_cloud',
  'reset_demo_data',
  'delete_all_data',
  'clear_chat',
  'close_assistant',
]);

const COACH_CHAT_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    reply: {
      type: 'string',
      description:
        'Concise, crisp, helpful response from Stride. If executing actions, summarize what you did (or which confirmation dialog opened). For general Q&A, give a thorough Markdown answer. Never invent metrics or pretend an unsupported action ran.',
    },
    actions: {
      type: 'array',
      description:
        'Ordered list of concrete website actions to execute immediately in a single turn to fulfill the entire user request (max 60). Return an empty array for pure questions/advice.',
      items: {
        type: 'object',
        properties: {
          type: {
            type: 'string',
            enum: Array.from(VALID_ACTION_TYPES),
          },
          taskId: {
            type: 'string',
            description: 'Exact task ID from the snapshot when modifying/deleting/toggling a task.',
          },
          taskTitle: {
            type: 'string',
            description: 'Existing task title fallback if matching by name.',
          },
          title: {
            type: 'string',
            description: 'New task title (for add_task/update_task) or competition name (for create_competition).',
          },
          category: {
            type: 'string',
            description: 'Task category name (existing or new).',
          },
          frequency: {
            type: 'string',
            enum: ['daily', 'weekdays', 'custom', 'once'],
            description: 'Use "daily", "custom" (with customDays), or "once" (with scheduledDate for a single random day). Keep "weekdays" only when referring to existing legacy tasks.',
          },
          customDays: {
            type: 'array',
            items: { type: 'integer' },
            description: 'Day numbers 0=Sun..6=Sat when frequency is custom.',
          },
          scheduledDate: {
            type: 'string',
            description: 'YYYY-MM-DD local date key when frequency is "once" (can be past, today, or future).',
          },
          target: {
            type: 'string',
            description: 'Short optional target (e.g. "20 min" or "2 liters").',
          },
          notes: {
            type: 'string',
            description: 'Optional brief note for the task.',
          },
          date: {
            type: 'string',
            description: 'YYYY-MM-DD local date key (defaults to today or selectedDate).',
          },
          completed: {
            type: 'boolean',
            description: 'Completion state for set_task_completion.',
          },
          completeOnDate: {
            type: 'boolean',
            description: 'If true on add_task, also mark the newly created task completed on date/today.',
          },
          categoryId: {
            type: 'string',
            description: 'Exact category ID from snapshot for update_category/delete_category.',
          },
          categoryName: {
            type: 'string',
            description: 'Existing category name for update_category/delete_category.',
          },
          newName: {
            type: 'string',
            description: 'New category name for update_category.',
          },
          name: {
            type: 'string',
            description: 'Category name for add_category.',
          },
          color: {
            type: 'string',
            enum: ['emerald', 'sky', 'violet', 'amber', 'rose', 'teal', 'orange', 'slate'],
          },
          view: {
            type: 'string',
            enum: ['today', 'calendar', 'compete', 'analytics', 'data'],
          },
          scheduleFilter: {
            type: 'string',
            enum: ['scheduled', 'all', 'archived'],
          },
          categoryFilter: {
            type: 'string',
            description: 'Category name or "all".',
          },
          statusFilter: {
            type: 'string',
            enum: ['all', 'pending', 'completed'],
          },
          searchQuery: {
            type: 'string',
          },
          competitionId: {
            type: 'string',
            description: 'Exact competition ID from snapshot.',
          },
          competitionTitle: {
            type: 'string',
            description: 'Existing competition title fallback.',
          },
          goalDescription: {
            type: 'string',
            description: 'Optional short rule/goal for create_competition.',
          },
          endDate: {
            type: 'string',
            description:
              'YYYY-MM-DD end date for create_competition or generate_tasks (REQUIRED for generate_tasks, e.g. "2025-12-31"; supports past, current, or future dates).',
          },
          startDate: {
            type: 'string',
            description:
              'YYYY-MM-DD start date of the range for generate_tasks (REQUIRED for generate_tasks, e.g. "2025-12-01"; supports past, current, or future dates).',
          },
          count: {
            type: 'integer',
            description:
              'Total number of tasks to generate for generate_tasks (REQUIRED for generate_tasks, integer 1 to 100, e.g. 30).',
          },
          dates: {
            type: 'array',
            items: { type: 'string' },
            description:
              'Optional explicit YYYY-MM-DD dates for generate_tasks when exact dates are specified.',
          },
          titles: {
            type: 'array',
            items: { type: 'string' },
            description:
              'Diverse list of realistic task titles for generate_tasks to distribute across the generated tasks.',
          },
          markCompleted: {
            type: 'boolean',
            description:
              'For generate_tasks only: set true ONLY if the user explicitly asked to mark the generated tasks completed.',
          },
          email: {
            type: 'string',
            description: 'Gmail/email address for invite_to_competition or optional initial invite on create_competition.',
          },
          codeOrLink: {
            type: 'string',
            description: 'Competition invite code or shareable URL for join_competition.',
          },
          allowLinkJoin: {
            type: 'boolean',
            description: 'Whether anyone with the shareable link can join.',
          },
        },
        required: ['type'],
      },
    },
  },
  required: ['reply', 'actions'],
};

export function formatContextForPrompt(ctx: CoachContextPayload): string {
  const activeTasks = ctx.tasks.filter((t) => !t.archived);
  const pausedTasks = ctx.tasks.filter((t) => t.archived);

  const categoryLines = (ctx.categories || [])
    .map((c) => `${c.name} [${c.id}, ${c.color}]`)
    .join(', ');

  const taskLines = activeTasks.slice(0, 60).map((t) => {
    const freqLabel =
      t.frequency === 'custom' && Array.isArray(t.customDays)
        ? `custom(${t.customDays.join(',')})`
        : t.frequency;
    const statusParts = [
      t.doneToday ? 'doneToday' : 'pendingToday',
      ctx.selectedDate !== ctx.today
        ? t.doneOnSelectedDate
          ? 'doneSelected'
          : 'pendingSelected'
        : '',
    ].filter(Boolean);
    const extras = [
      t.target ? `target:${t.target}` : '',
      t.notes ? `notes:${t.notes.slice(0, 80)}` : '',
    ]
      .filter(Boolean)
      .join(';');
    return `- [${t.id}] "${t.title}" | ${t.category} | ${freqLabel} | ${statusParts.join('/')} | ${t.currentStreak}d(best ${t.bestStreak}d) | 30d:${Math.round(t.completionRate30d * 100)}%${extras ? ` | ${extras}` : ''}`;
  });

  const pausedLines = pausedTasks
    .slice(0, 25)
    .map((t) => `- [PAUSED ${t.id}] "${t.title}" (${t.category})`);

  const compLines = (ctx.competitions || []).map(
    (c) =>
      `- [${c.id}] "${c.title}" | ${c.status} | ${c.isCreator ? 'creator' : 'member'} | ${c.memberCount}p | link:${c.allowLinkJoin ? 'on' : 'off'}${c.endDate ? ` | end:${c.endDate}` : ''}${c.invitedEmails.length ? ` | inv:${c.invitedEmails.join(',')}` : ''}`,
  );

  const inviteLines = (ctx.pendingInvites || []).map(
    (i) => `- [${i.id}] "${i.title}" (from ${i.creatorName})`,
  );

  const recentLines = (ctx.recentDays || [])
    .slice(-10)
    .map((d) => `${d.date}:${d.completed}/${d.total}`)
    .join(', ');

  return [
    `Local Today: ${ctx.today}${ctx.todayDayOfWeek ? ` (${ctx.todayDayOfWeek})` : ''} | Viewing Date: ${ctx.selectedDate} | Active Tab: ${ctx.activeView || 'today'}`,
    `Today's Progress: ${ctx.todayCompleted}/${ctx.todayTotal} scheduled tasks completed`,
    `Perfect Day Streak: ${ctx.perfectDayStreak} days (Best: ${ctx.bestPerfectDayStreak} days)`,
    `Overall Completion Rate: 30-day ${Math.round(ctx.overallRate30d * 100)}% | 16-week ${Math.round(ctx.overallRate16w * 100)}%`,
    `Categories (${(ctx.categories || []).length}): ${categoryLines || 'Default'}`,
    `Active Tasks (${activeTasks.length}):`,
    taskLines.length ? taskLines.join('\n') : '(No active tasks yet)',
    pausedLines.length
      ? `Paused/Archived Tasks (${pausedTasks.length}):\n${pausedLines.join('\n')}`
      : '',
    `Joined Competitions (${compLines.length}):`,
    compLines.length ? compLines.join('\n') : '(None yet)',
    inviteLines.length
      ? `Pending Gmail Invites (${inviteLines.length}):\n${inviteLines.join('\n')}`
      : '',
    `Last 14 Days: ${recentLines || 'No recent records'}`,
  ]
    .filter(Boolean)
    .join('\n');
}

function formatErrorResponse(
  err: unknown,
  options?: { isWebSearch?: boolean },
): { status: number; message: string; code?: string } {
  const rawMessage = err instanceof Error ? err.message : String(err);
  if (rawMessage.includes('GEMINI_API_KEY is not configured')) {
    return {
      status: 503,
      message:
        'GEMINI_API_KEY is not configured. Add it in Vercel Project Settings > Environment Variables (or AI Studio Settings > Secrets) and redeploy.',
    };
  }
  if (rawMessage.includes('429') || rawMessage.includes('RESOURCE_EXHAUSTED')) {
    if (options?.isWebSearch) {
      return {
        status: 429,
        code: 'SEARCH_QUOTA_EXCEEDED',
        message:
          'Live Google Search hit a quota limit on this API key. Tap below to get an instant direct answer from Stride instead.',
      };
    }
    return {
      status: 429,
      message: 'Stride hit a temporary rate limit. Please try again in a moment.',
    };
  }
  if (rawMessage.includes('503') || rawMessage.includes('UNAVAILABLE')) {
    return {
      status: 503,
      message: 'Stride is temporarily busy. Please try again in a few seconds.',
    };
  }
  if (
    rawMessage.includes('timed out') ||
    rawMessage.includes('TimeoutError') ||
    rawMessage.includes('AbortError') ||
    rawMessage.includes('ETIMEDOUT')
  ) {
    return {
      status: 504,
      ...(options?.isWebSearch ? { code: 'SEARCH_QUOTA_EXCEEDED' } : {}),
      message: options?.isWebSearch
        ? 'Google Search took too long to respond. Tap below to get an instant answer from Stride instead.'
        : 'Stride took too long to respond. Please try again.',
    };
  }
  if (
    rawMessage.includes('403') ||
    rawMessage.includes('PERMISSION_DENIED') ||
    rawMessage.includes('API_KEY_INVALID')
  ) {
    return {
      status: 403,
      message:
        'Gemini API authorization failed. Verify GEMINI_API_KEY in your environment variables.',
    };
  }
  return {
    status: 500,
    message: rawMessage || 'Unexpected server error while contacting Stride.',
  };
}

function sanitizeString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function isValidContext(ctx: unknown): ctx is CoachContextPayload {
  if (!ctx || typeof ctx !== 'object') return false;
  const candidate = ctx as Partial<CoachContextPayload>;
  return typeof candidate.today === 'string' && Array.isArray(candidate.tasks);
}

function extractJsonObject(raw: string): { reply: string; actions: Record<string, unknown>[] } {
  const trimmed = raw.trim();
  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    const parsed = JSON.parse(unfenced) as { reply?: unknown; actions?: unknown };
    if (parsed && typeof parsed === 'object') {
      const reply = typeof parsed.reply === 'string' ? parsed.reply.trim() : '';
      const actions = Array.isArray(parsed.actions)
        ? parsed.actions
            .filter((a): a is Record<string, unknown> => {
              if (!a || typeof a !== 'object') return false;
              const t = (a as Record<string, unknown>).type;
              return typeof t === 'string' && VALID_ACTION_TYPES.has(t);
            })
            .slice(0, 60)
        : [];
      return { reply: reply || unfenced, actions };
    }
  } catch {
    // fallback if Gemini returned plain text
  }

  return { reply: trimmed, actions: [] };
}

function normalizeAction(raw: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { type: raw.type };
  const copyStr = (key: string, maxLen = 240) => {
    if (typeof raw[key] === 'string' && raw[key].trim()) {
      out[key] = raw[key].trim().slice(0, maxLen);
    }
  };
  const copyBool = (key: string) => {
    if (typeof raw[key] === 'boolean') {
      out[key] = raw[key];
    }
  };

  copyStr('taskId', 120);
  copyStr('taskTitle', 120);
  copyStr('title', 80);
  copyStr('category', 24);
  if (
    raw.frequency === 'daily' ||
    raw.frequency === 'weekdays' ||
    raw.frequency === 'custom' ||
    raw.frequency === 'once'
  ) {
    out.frequency = raw.frequency;
  }
  if (Array.isArray(raw.customDays)) {
    const days = [
      ...new Set(
        raw.customDays
          .map((d) => Number(d))
          .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6),
      ),
    ].sort((a, b) => a - b);
    if (days.length > 0) out.customDays = days;
  }
  if (typeof raw.scheduledDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.scheduledDate.trim())) {
    out.scheduledDate = raw.scheduledDate.trim();
  }
  copyStr('target', 60);
  copyStr('notes', 240);
  if (typeof raw.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.date.trim())) {
    out.date = raw.date.trim();
  }
  copyBool('completed');
  copyBool('completeOnDate');
  copyStr('categoryId', 80);
  copyStr('categoryName', 24);
  if (
    raw.type === 'add_category' &&
    !out.categoryName &&
    typeof raw.name === 'string' &&
    raw.name.trim()
  ) {
    out.categoryName = raw.name.trim().slice(0, 24);
  }
  copyStr('newName', 24);
  copyStr('color', 16);
  if (
    raw.view === 'today' ||
    raw.view === 'calendar' ||
    raw.view === 'compete' ||
    raw.view === 'analytics' ||
    raw.view === 'data'
  ) {
    out.view = raw.view;
  }
  if (
    raw.scheduleFilter === 'scheduled' ||
    raw.scheduleFilter === 'all' ||
    raw.scheduleFilter === 'archived'
  ) {
    out.scheduleFilter = raw.scheduleFilter;
  }
  copyStr('categoryFilter', 40);
  if (
    raw.statusFilter === 'all' ||
    raw.statusFilter === 'pending' ||
    raw.statusFilter === 'completed'
  ) {
    out.statusFilter = raw.statusFilter;
  }
  copyStr('searchQuery', 80);
  copyStr('competitionId', 128);
  copyStr('competitionTitle', 80);
  copyStr('goalDescription', 160);
  if (typeof raw.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.startDate.trim())) {
    out.startDate = raw.startDate.trim();
  }
  if (typeof raw.endDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.endDate.trim())) {
    out.endDate = raw.endDate.trim();
  }
  const parsedCount =
    typeof raw.count === 'number'
      ? raw.count
      : typeof raw.count === 'string' && raw.count.trim() !== ''
        ? Number(raw.count)
        : NaN;
  if (Number.isFinite(parsedCount)) {
    out.count = Math.max(1, Math.min(100, Math.round(parsedCount)));
  }
  if (Array.isArray(raw.dates)) {
    const validDates = raw.dates
      .filter((d): d is string => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d.trim()))
      .map((d) => d.trim())
      .slice(0, 100);
    if (validDates.length > 0) out.dates = validDates;
  }
  if (Array.isArray(raw.titles)) {
    const cleanTitles = raw.titles
      .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
      .map((t) => t.trim().slice(0, 80))
      .slice(0, 40);
    if (cleanTitles.length > 0) out.titles = cleanTitles;
  }
  copyBool('markCompleted');
  copyStr('email', 254);
  copyStr('codeOrLink', 400);
  copyBool('allowLinkJoin');

  return out;
}

interface GroundedSource {
  title: string;
  url: string;
}

function shouldAutoUseWebSearch(text: string): boolean {
  const lower = text.toLowerCase();
  return /\b(search google|google search|search the web|search online|look up online|find online|browse the web|check online|google\s+(?:for|about|who|what|when|where|how|why))\b/.test(
    lower,
  );
}

const ALLOWED_IMAGE_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const MAX_IMAGE_BASE64_LEN = 5_600_000;

function sanitizeImageInput(raw: unknown): { mimeType: string; data: string } | null {
  if (!raw || typeof raw !== 'object') return null;
  const candidate = raw as { mimeType?: unknown; data?: unknown };
  const mimeType = typeof candidate.mimeType === 'string' ? candidate.mimeType.trim().toLowerCase() : '';
  const data = typeof candidate.data === 'string' ? candidate.data.trim() : '';
  if (!ALLOWED_IMAGE_MIME_TYPES.has(mimeType)) return null;
  if (!data || data.length > MAX_IMAGE_BASE64_LEN) return null;
  if (!/^[A-Za-z0-9+/=\s]+$/.test(data)) return null;
  return { mimeType, data: data.replace(/\s+/g, '') };
}

function extractUrlCitations(interaction: {
  steps?: Array<{
    type?: string;
    content?: Array<{
      type?: string;
      annotations?: Array<{ type?: string; url?: string; title?: string }>;
    }>;
  }>;
}): GroundedSource[] {
  const byUrl = new Map<string, GroundedSource>();
  for (const step of interaction.steps ?? []) {
    if (step.type !== 'model_output') continue;
    for (const block of step.content ?? []) {
      if (block.type !== 'text') continue;
      for (const ann of block.annotations ?? []) {
        if (ann.type === 'url_citation' && ann.url && /^https?:\/\//i.test(ann.url)) {
          if (!byUrl.has(ann.url)) {
            let label = (ann.title || '').trim();
            if (!label) {
              try {
                label = new URL(ann.url).hostname.replace(/^www\./, '');
              } catch {
                label = ann.url;
              }
            }
            byUrl.set(ann.url, {
              title: label.slice(0, 120),
              url: ann.url.slice(0, 500),
            });
          }
        }
      }
    }
  }
  return Array.from(byUrl.values()).slice(0, 8);
}

export async function runCoachChat(body: unknown): Promise<ApiResult> {
  let useWebSearch = false;
  try {
    const payload = (body && typeof body === 'object' ? body : {}) as {
      messages?: ChatMessageInput[];
      context?: CoachContextPayload;
      webSearch?: boolean;
      image?: unknown;
    };

    const rawMessages = Array.isArray(payload.messages) ? payload.messages : [];
    const sanitizedMessages = rawMessages
      .filter(
        (m): m is ChatMessageInput =>
          Boolean(m) &&
          (m.role === 'user' || m.role === 'assistant') &&
          typeof m.text === 'string' &&
          m.text.trim().length > 0,
      )
      .slice(-20)
      .map((m) => ({ role: m.role, text: sanitizeString(m.text, 2000) }));

    const attachedImage = sanitizeImageInput(payload.image);

    if (sanitizedMessages.length === 0 && !attachedImage) {
      return { status: 400, json: { error: 'Please include a message or image.' } };
    }

    const contextText = isValidContext(payload.context)
      ? formatContextForPrompt(payload.context)
      : 'No task context provided.';

    const transcript = sanitizedMessages
      .slice(0, -1)
      .map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.text}`)
      .join('\n\n');

    const latestUserText =
      sanitizedMessages[sanitizedMessages.length - 1]?.text || 'Describe and analyze this image.';
    useWebSearch =
      payload.webSearch === true ||
      (payload.webSearch !== false && !attachedImage && shouldAutoUseWebSearch(latestUserText));

    const ai = getGeminiClient();

    if (useWebSearch) {
      const searchInputParts = [
        `Today's Date: ${isValidContext(payload.context) ? payload.context.today : new Date().toISOString().slice(0, 10)}`,
        'Optional Progress Tracker context (use only if relevant to the user question):',
        contextText,
      ];
      if (transcript) {
        searchInputParts.push('', 'Recent Conversation:', transcript);
      }
      searchInputParts.push('', 'User Message:', latestUserText);

      const interaction = await ai.interactions.create(
        {
          model: 'gemini-3.5-flash-lite',
          system_instruction: [
            'You are Stride — the fast, intelligent AI assistant built into Progress Tracker with live Google Search access.',
            'Answer general knowledge, research, coding, study, health, current events, and productivity questions clearly and directly in clean Markdown.',
            'Use Google Search whenever facts could be recent, time-sensitive, or benefit from verification.',
            'If the user asks to modify tasks, tags, competitions, or app settings while Search web is active, remind them to toggle Search web off so Stride can execute website actions directly.',
          ].join('\n'),
          input: searchInputParts.join('\n'),
          tools: [{ type: 'google_search' }],
          generation_config: { thinking_level: 'minimal' },
          store: false,
        },
        { timeout: 10000, maxRetries: 0 },
      );

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        return {
          status: 502,
          json: { error: 'Stride returned an empty web search response. Please try again.' },
        };
      }

      const sources = extractUrlCitations(interaction as Parameters<typeof extractUrlCitations>[0]);
      return {
        status: 200,
        json: {
          reply: rawText,
          actions: [],
          sources,
          usedWebSearch: true,
        },
      };
    }

    const inputParts = ['Live Progress Tracker Snapshot:', contextText];
    if (transcript) {
      inputParts.push('', 'Recent Conversation:', transcript);
    }
    inputParts.push('', 'Latest User Request:', latestUserText);
    const promptText = inputParts.join('\n');

    const interactionInput = attachedImage
      ? [
          {
            type: 'image' as const,
            mime_type: attachedImage.mimeType,
            data: attachedImage.data,
          },
          {
            type: 'text' as const,
            text: promptText,
          },
        ]
      : promptText;

    const interaction = await ai.interactions.create(
      {
        model: 'gemini-3.5-flash-lite',
        system_instruction: [
          'You are Stride — the fast, conversational, full-permission AI command assistant built into Progress Tracker (a daily task, calendar, streak, backup, and friend-competition web app).',
          'Answer ANY general question (coding, math, study, writing, image analysis, productivity, health, everyday questions) thoroughly, fast, and clearly in clean Markdown.',
          'You can execute ALL website tasks in a SINGLE prompt by emitting an ordered list of up to 60 actions inside `actions`: adding/editing/deleting/pausing/resuming tasks, bulk random/scheduled multi-day task creation (`generate_tasks`), bulk pausing/resuming tasks (`pause_all_tasks`/`resume_all_tasks`, optional `category`), completing/unchecking tasks, `complete_all_today` / `uncheck_all_today`, creating/renaming/recoloring/deleting category tags, navigating tabs or dates, setting or clearing filters (`set_filters`/`clear_filters`), creating/joining/inviting/toggling/ending/leaving/deleting competitions, syncing leaderboards, exporting JSON, backing up or restoring cloud data, resetting demo data, deleting all data, clearing chat, or closing the Stride drawer (`close_assistant`).',
          'Rules:',
          '1. For pure questions, explanations, coding, brainstorming, image analysis, or advice, return `actions: []` and give a rich, crisp Markdown answer (bold, bullets, numbered steps, fenced code blocks where helpful).',
          '2. When the user requests multiple changes in one prompt — even bulk or multi-day requests across an entire month, year, or random dates — ALWAYS execute the request in one turn. Never refuse creating or scheduling tasks in past months/years (such as December 2025 or any historical period), present dates, or future dates; ALL valid calendar dates are supported.',
          '3. Always match existing tasks, categories, and competitions using their EXACT IDs from the snapshot (and include `taskTitle`/`categoryName`/`competitionTitle` as fallback).',
          '4. When adding a single task, default `frequency` to "daily" and `category` to the closest existing tag unless the user specifies a new one. For a single task on a specific calendar day (past, today, or future), set `frequency: "once"` and `scheduledDate: "YYYY-MM-DD"`. If they ask to add a task AND mark it done now, set `completeOnDate: true`.',
          '5. For bulk, random, or multi-day task generation requests (e.g. "add tasks randomly for 30 days for December 2025", "create 15 random tasks next month", "schedule 10 study sessions across Jan 2026"), emit ONE `generate_tasks` action containing `startDate`, `endDate`, `count`, `category` (a specific tag name or `"mix"`), `titles` (10–20 varied realistic task names), and `markCompleted` (`true` ONLY if requested). Example: `{"type":"generate_tasks","startDate":"2025-12-01","endDate":"2025-12-31","count":30,"category":"mix","titles":["Review lecture notes","Practice algorithms","30m deep work"],"markCompleted":false}`.',
          '6. For irreversible actions (`delete_all_data`, `reset_demo_data`, `restore_cloud`, `end_competition`, `leave_competition`, `delete_competition`), still emit the action — the UI automatically opens a confirmation dialog before running it. Mention that briefly in `reply`.',
          '7. When referencing app stats, use only real metrics from the snapshot (never invent numbers). Never pretend you searched the live web when Search web is off — let the user know they can toggle "Search web" on for live Google Search citations.',
        ].join('\n'),
        input: interactionInput,
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: COACH_CHAT_RESPONSE_SCHEMA,
        },
        store: false,
      },
      { timeout: 18000, maxRetries: 1 },
    );

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      return {
        status: 502,
        json: { error: 'Stride returned an empty response. Please try again.' },
      };
    }

    const { reply, actions } = extractJsonObject(rawText);
    const normalizedActions = actions.map((raw) => {
      const normalized = normalizeAction(raw);
      if (normalized.type !== 'generate_tasks') return normalized;

      const userCategories = payload.context?.categories || [];
      if (typeof normalized.startDate === 'string' && !normalized.endDate) {
        if (normalized.startDate.endsWith('-01')) {
          const [yr, mo] = normalized.startDate.split('-').map(Number);
          const lastDay = new Date(yr, mo, 0).getDate();
          normalized.endDate = `${String(yr).padStart(4, '0')}-${String(mo).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
        }
      }
      if (normalized.count === undefined) {
        const countMatch =
          latestUserText.match(/\b(\d{1,3})\s*(?:dyas|days?|tasks?|items?|sessions?|habits?)\b/i) ||
          reply.match(/\b(\d{1,3})\s*(?:[a-z]+\s+){0,2}(?:tasks?|days?|sessions?|items?)\b/i);
        if (countMatch) {
          const n = Number(countMatch[1]);
          if (Number.isFinite(n) && n >= 1) {
            normalized.count = Math.max(1, Math.min(100, Math.round(n)));
          }
        } else if (Array.isArray(normalized.titles) && normalized.titles.length > 1) {
          normalized.count = normalized.titles.length;
        }
      }
      if (!normalized.category && !normalized.categoryName && userCategories.length > 0) {
        const lowerPrompt = latestUserText.toLowerCase();
        const matchedCat = userCategories.find((c) => {
          const escaped = c.name.trim().toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          return escaped ? new RegExp(`\\b${escaped}\\b`, 'i').test(lowerPrompt) : false;
        });
        if (matchedCat) {
          normalized.category = matchedCat.name;
        }
      }
      return normalized;
    });

    return {
      status: 200,
      json: { reply, actions: normalizedActions, sources: [], usedWebSearch: false },
    };
  } catch (err) {
    const { status, message, code } = formatErrorResponse(err, { isWebSearch: useWebSearch });
    return { status, json: { error: message, ...(code ? { code } : {}) } };
  }
}

export async function runCoachAnalyze(body: unknown): Promise<ApiResult> {
  try {
    const payload = (body && typeof body === 'object' ? body : {}) as {
      context?: CoachContextPayload;
    };
    if (!isValidContext(payload.context)) {
      return { status: 400, json: { error: 'Missing valid task snapshot context.' } };
    }

    const contextText = formatContextForPrompt(payload.context);
    const ai = getGeminiClient();

    const interaction = await ai.interactions.create(
      {
        model: 'gemini-3.5-flash-lite',
        generation_config: { thinking_level: 'minimal' },
        system_instruction:
          "You are Stride, a pragmatic habit strategist analyzing a user's Progress Tracker streak snapshot. Be specific, honest, and concise. Only reference real task IDs present in the snapshot when suggesting task tweaks. Never invent metrics.",
        input: `Analyze this daily habit tracker snapshot and return structured coaching insights plus up to 3 concrete task tweaks (only if helpful):\n\n${contextText}`,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              summary: {
                type: 'string',
                description: 'A concise 2-sentence overview of current momentum and consistency.',
              },
              strengths: {
                type: 'array',
                items: { type: 'string' },
                description: '2 to 3 concrete strengths grounded in the data.',
              },
              frictionPoints: {
                type: 'array',
                items: { type: 'string' },
                description: '1 to 3 realistic bottlenecks or drop-off patterns.',
              },
              recommendations: {
                type: 'array',
                items: { type: 'string' },
                description: '2 to 3 actionable steps for the next 7 days.',
              },
              suggestedTweaks: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    taskId: {
                      type: 'string',
                      description: 'Exact ID of an existing active task from the snapshot.',
                    },
                    taskTitle: { type: 'string' },
                    rationale: {
                      type: 'string',
                      description: 'One short sentence explaining why this tweak helps.',
                    },
                    proposedFrequency: {
                      type: 'string',
                      enum: ['daily', 'weekdays'],
                      description: 'Optional proposed simpler frequency.',
                    },
                    proposedTarget: {
                      type: 'string',
                      description: 'Optional clearer or smaller target/note text.',
                    },
                  },
                  required: ['taskId', 'taskTitle', 'rationale'],
                },
                description: 'Optional concrete edits to apply directly to existing tasks.',
              },
            },
            required: ['summary', 'strengths', 'frictionPoints', 'recommendations', 'suggestedTweaks'],
          },
        },
      },
      { timeout: 15000, maxRetries: 1 },
    );

    const rawJson = interaction.output_text?.trim();
    if (!rawJson) {
      return { status: 502, json: { error: 'Stride returned an empty analysis.' } };
    }

    const parsed = JSON.parse(rawJson) as Record<string, unknown>;
    return { status: 200, json: { analysis: parsed } };
  } catch (err) {
    const { status, message } = formatErrorResponse(err);
    return { status, json: { error: message } };
  }
}

export async function runCoachQuickPrompt(body: unknown): Promise<ApiResult> {
  try {
    const payload = (body && typeof body === 'object' ? body : {}) as {
      intent?: string;
      context?: CoachContextPayload;
    };
    const intent = sanitizeString(payload.intent, 200) || 'Give me one fast focus tip for today.';
    const contextText = isValidContext(payload.context)
      ? formatContextForPrompt(payload.context)
      : 'No context provided.';

    const ai = getGeminiClient();
    const interaction = await ai.interactions.create(
      {
        model: 'gemini-3.5-flash-lite',
        system_instruction:
          'You are Stride. Give one sharp, actionable habit tip in 1 to 2 short sentences based strictly on the snapshot. Plain prose, no markdown headings.',
        input: `Request: ${intent}\n\nSnapshot:\n${contextText}`,
        generation_config: { thinking_level: 'minimal' },
        store: false,
      },
      { timeout: 12000, maxRetries: 1 },
    );

    const tip = interaction.output_text?.trim();
    if (!tip) {
      return { status: 502, json: { error: 'Stride returned an empty suggestion.' } };
    }

    return { status: 200, json: { tip } };
  } catch (err) {
    const { status, message } = formatErrorResponse(err);
    return { status, json: { error: message } };
  }
}

export async function parseVercelBody(req: {
  body?: unknown;
  on?: (event: string, listener: (chunk: unknown) => void) => void;
}): Promise<unknown> {
  if (typeof req.body === 'object' && req.body !== null) {
    return req.body;
  }
  if (typeof req.body === 'string' && req.body.trim()) {
    try {
      return JSON.parse(req.body);
    } catch {
      return {};
    }
  }
  if (typeof req.on !== 'function') return {};
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    req.on?.('data', (chunk) => {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
    });
    req.on?.('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        resolve({});
      }
    });
    req.on?.('error', () => resolve({}));
  });
}
