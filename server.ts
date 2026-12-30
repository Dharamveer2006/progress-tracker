import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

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

interface CoachTaskSummary {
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

interface CoachCategorySummary {
  id: string;
  name: string;
  color: string;
}

interface CoachCompetitionSummary {
  id: string;
  title: string;
  status: string;
  isCreator: boolean;
  memberCount: number;
  allowLinkJoin: boolean;
  endDate: string;
  invitedEmails: string[];
}

interface CoachPendingInviteSummary {
  id: string;
  title: string;
  creatorName: string;
}

interface CoachContextPayload {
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

interface ChatMessageInput {
  role: 'user' | 'assistant';
  text: string;
}

const VALID_ACTION_TYPES = new Set([
  'add_task',
  'update_task',
  'delete_task',
  'pause_task',
  'resume_task',
  'set_task_completion',
  'complete_all_today',
  'add_category',
  'update_category',
  'delete_category',
  'navigate',
  'set_filters',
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
]);

const COACH_CHAT_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    reply: {
      type: 'string',
      description:
        'Concise, warm, plain-language response to the user. If executing actions, state clearly what you did (or what confirmation dialog will open). Never invent metrics or pretend an unsupported action ran.',
    },
    actions: {
      type: 'array',
      description:
        'Ordered list of concrete website actions to execute immediately to satisfy the user request (max 10). Return an empty array for pure questions/advice.',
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
            enum: ['daily', 'weekdays', 'custom'],
          },
          customDays: {
            type: 'array',
            items: { type: 'integer' },
            description: 'Day numbers 0=Sun..6=Sat when frequency is custom.',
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
            description: 'Optional YYYY-MM-DD end date for create_competition.',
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

function formatContextForPrompt(ctx: CoachContextPayload): string {
  const activeTasks = ctx.tasks.filter((t) => !t.archived);
  const pausedTasks = ctx.tasks.filter((t) => t.archived);

  const categoryLines = (ctx.categories || []).map((c) => `${c.name} [${c.id}, ${c.color}]`).join(', ');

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
      t.target ? `target: ${t.target}` : '',
      t.notes ? `notes: ${t.notes}` : '',
    ]
      .filter(Boolean)
      .join('; ');
    return `- [${t.id}] "${t.title}" | ${t.category} | ${freqLabel} | ${statusParts.join('/')} | streak ${t.currentStreak}d (best ${t.bestStreak}d) | 30d ${Math.round(t.completionRate30d * 100)}%${extras ? ` | ${extras}` : ''}`;
  });

  const pausedLines = pausedTasks
    .slice(0, 30)
    .map((t) => `- [PAUSED ${t.id}] "${t.title}" (${t.category})`);

  const compLines = (ctx.competitions || []).map(
    (c) =>
      `- [${c.id}] "${c.title}" | ${c.status} | ${c.isCreator ? 'creator' : 'member'} | ${c.memberCount} players | linkJoin:${c.allowLinkJoin ? 'on' : 'off'}${c.endDate ? ` | ends ${c.endDate}` : ''}${c.invitedEmails.length ? ` | invited: ${c.invitedEmails.join(', ')}` : ''}`,
  );

  const inviteLines = (ctx.pendingInvites || []).map(
    (i) => `- [${i.id}] "${i.title}" (from ${i.creatorName})`,
  );

  const recentLines = (ctx.recentDays || [])
    .slice(-14)
    .map((d) => `${d.date}: ${d.completed}/${d.total}`)
    .join(', ');

  return [
    `Local Today: ${ctx.today}${ctx.todayDayOfWeek ? ` (${ctx.todayDayOfWeek})` : ''} | Viewing Date: ${ctx.selectedDate} | Active Tab: ${ctx.activeView || 'today'}`,
    `Today's Progress: ${ctx.todayCompleted}/${ctx.todayTotal} scheduled tasks completed`,
    `Perfect Day Streak: ${ctx.perfectDayStreak} days (Best: ${ctx.bestPerfectDayStreak} days)`,
    `Overall Completion Rate: 30-day ${Math.round(ctx.overallRate30d * 100)}% | 16-week ${Math.round(ctx.overallRate16w * 100)}%`,
    `Categories (${(ctx.categories || []).length}): ${categoryLines || 'Default'}`,
    `Active Tasks (${activeTasks.length}):`,
    taskLines.length ? taskLines.join('\n') : '(No active tasks yet)',
    pausedLines.length ? `Paused/Archived Tasks (${pausedTasks.length}):\n${pausedLines.join('\n')}` : '',
    `Joined Competitions (${compLines.length}):`,
    compLines.length ? compLines.join('\n') : '(None yet)',
    inviteLines.length ? `Pending Gmail Invites (${inviteLines.length}):\n${inviteLines.join('\n')}` : '',
    `Last 14 Days: ${recentLines || 'No recent records'}`,
  ]
    .filter(Boolean)
    .join('\n');
}

function formatErrorResponse(err: unknown): { status: number; message: string } {
  const rawMessage = err instanceof Error ? err.message : String(err);
  if (rawMessage.includes('GEMINI_API_KEY is not configured')) {
    return { status: 503, message: 'Gemini API key is not configured. Check Settings > Secrets.' };
  }
  if (rawMessage.includes('429') || rawMessage.includes('RESOURCE_EXHAUSTED')) {
    return { status: 429, message: 'Gemini rate limit or quota reached. Please wait a moment and try again.' };
  }
  if (rawMessage.includes('403') || rawMessage.includes('PERMISSION_DENIED') || rawMessage.includes('API_KEY_INVALID')) {
    return { status: 403, message: 'Gemini API authorization failed. Verify the API key in Settings > Secrets.' };
  }
  return { status: 500, message: rawMessage || 'Unexpected server error while contacting Gemini.' };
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
            .slice(0, 10)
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
  if (raw.frequency === 'daily' || raw.frequency === 'weekdays' || raw.frequency === 'custom') {
    out.frequency = raw.frequency;
  }
  if (Array.isArray(raw.customDays)) {
    const days = [...new Set(raw.customDays.map((d) => Number(d)).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort(
      (a, b) => a - b,
    );
    if (days.length > 0) out.customDays = days;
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
  // Normalize `name` alias -> `categoryName` for add_category
  if (raw.type === 'add_category' && !out.categoryName && typeof raw.name === 'string' && raw.name.trim()) {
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
  if (raw.scheduleFilter === 'scheduled' || raw.scheduleFilter === 'all' || raw.scheduleFilter === 'archived') {
    out.scheduleFilter = raw.scheduleFilter;
  }
  copyStr('categoryFilter', 40);
  if (raw.statusFilter === 'all' || raw.statusFilter === 'pending' || raw.statusFilter === 'completed') {
    out.statusFilter = raw.statusFilter;
  }
  copyStr('searchQuery', 80);
  copyStr('competitionId', 128);
  copyStr('competitionTitle', 80);
  copyStr('goalDescription', 160);
  if (typeof raw.endDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.endDate.trim())) {
    out.endDate = raw.endDate.trim();
  }
  copyStr('email', 254);
  copyStr('codeOrLink', 400);
  copyBool('allowLinkJoin');

  return out;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '512kb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, service: 'progress-tracker-api' });
  });

  app.post('/api/coach/chat', async (req: Request, res: Response) => {
    try {
      const body = req.body as {
        messages?: ChatMessageInput[];
        context?: CoachContextPayload;
      };

      const rawMessages = Array.isArray(body?.messages) ? body.messages : [];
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

      if (sanitizedMessages.length === 0) {
        res.status(400).json({ error: 'Please include at least one message.' });
        return;
      }

      const contextText = isValidContext(body?.context)
        ? formatContextForPrompt(body.context)
        : 'No task context provided.';

      const transcript = sanitizedMessages
        .slice(0, -1)
        .map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.text}`)
        .join('\n\n');

      const latestUserMessage = sanitizedMessages[sanitizedMessages.length - 1];

      const inputParts = [
        'Live Progress Tracker Snapshot:',
        contextText,
      ];
      if (transcript) {
        inputParts.push('', 'Recent Conversation:', transcript);
      }
      inputParts.push('', 'Latest User Request:', latestUserMessage.text);

      const ai = getGeminiClient();
      const interaction = await ai.interactions.create({
        model: 'gemini-3.5-flash-lite',
        system_instruction: [
          'You are the Progress Tracker Assistant — a fast, practical, full-permission copilot inside a daily task, calendar, streak, and friend-competition web app.',
          'You HAVE full permission to execute website actions via the `actions` JSON array whenever the user asks you to do something (adding/editing/deleting/pausing/resuming/completing tasks, managing category tags, switching tabs or dates, filtering tasks, creating/joining/inviting/toggling/ending/leaving/deleting competitions, syncing leaderboards, exporting JSON, backing up or restoring cloud data, resetting demo data, deleting all data, or clearing chat).',
          'Rules:',
          '1. For advice or questions only, return `actions: []`.',
          '2. Always match existing tasks, categories, and competitions using their EXACT IDs from the snapshot (and include `taskTitle`/`categoryName`/`competitionTitle` as fallback).',
          '3. When adding a task, default `frequency` to "daily" and `category` to the closest existing tag unless the user specifies a new one.',
          '4. You may combine multiple actions in one turn (e.g., add 3 tasks, mark one done, navigate to Calendar).',
          '5. For irreversible actions (`delete_all_data`, `reset_demo_data`, `restore_cloud`, `end_competition`, `leave_competition`, `delete_competition`), still emit the action — the UI automatically opens a confirmation prompt before running it. Mention that briefly in `reply`.',
          '6. Keep `reply` crisp, friendly, and grounded strictly in the snapshot (never invent metrics). No markdown clutter; short sentences or compact bullets.',
        ].join('\n'),
        input: inputParts.join('\n'),
        generation_config: { thinking_level: 'minimal' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: COACH_CHAT_RESPONSE_SCHEMA,
        },
        store: false,
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({ error: 'Gemini returned an empty response. Please try again.' });
        return;
      }

      const { reply, actions } = extractJsonObject(rawText);
      const normalizedActions = actions.map(normalizeAction);
      res.json({ reply, actions: normalizedActions });
    } catch (err) {
      const { status, message } = formatErrorResponse(err);
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/coach/analyze', async (req: Request, res: Response) => {
    try {
      const body = req.body as { context?: CoachContextPayload };
      if (!isValidContext(body?.context)) {
        res.status(400).json({ error: 'Missing valid task snapshot context.' });
        return;
      }

      const contextText = formatContextForPrompt(body.context);
      const ai = getGeminiClient();

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction:
          'You are a pragmatic habit strategist analyzing a user\'s Progress Tracker streak snapshot. Be specific, honest, and concise. Only reference real task IDs present in the snapshot when suggesting task tweaks. Never invent metrics.',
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
      });

      const rawJson = interaction.output_text?.trim();
      if (!rawJson) {
        res.status(502).json({ error: 'Gemini returned an empty analysis.' });
        return;
      }

      const parsed = JSON.parse(rawJson) as Record<string, unknown>;
      res.json({ analysis: parsed });
    } catch (err) {
      const { status, message } = formatErrorResponse(err);
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/coach/quick-prompt', async (req: Request, res: Response) => {
    try {
      const body = req.body as {
        intent?: string;
        context?: CoachContextPayload;
      };
      const intent = sanitizeString(body?.intent, 200) || 'Give me one fast focus tip for today.';
      const contextText = isValidContext(body?.context)
        ? formatContextForPrompt(body.context)
        : 'No context provided.';

      const ai = getGeminiClient();
      const interaction = await ai.interactions.create({
        model: 'gemini-3.5-flash-lite',
        system_instruction:
          'Give one sharp, actionable habit tip in 1 to 2 short sentences based strictly on the snapshot. Plain prose, no markdown headings.',
        input: `Request: ${intent}\n\nSnapshot:\n${contextText}`,
        generation_config: { thinking_level: 'minimal' },
        store: false,
      });

      const tip = interaction.output_text?.trim();
      if (!tip) {
        res.status(502).json({ error: 'Gemini returned an empty suggestion.' });
        return;
      }

      res.json({ tip });
    } catch (err) {
      const { status, message } = formatErrorResponse(err);
      res.status(status).json({ error: message });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Progress Tracker server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Progress Tracker server:', err);
  process.exit(1);
});
