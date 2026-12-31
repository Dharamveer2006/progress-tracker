export type CategoryColorId =
  | 'emerald'
  | 'sky'
  | 'violet'
  | 'amber'
  | 'rose'
  | 'teal'
  | 'orange'
  | 'slate';

export interface CategoryTag {
  id: string;
  name: string;
  color: CategoryColorId;
  isDefault?: boolean;
}

export type TaskCategory = string;

export type TaskFrequency = 'daily' | 'weekdays' | 'custom' | 'once';

export interface Task {
  id: string;
  title: string;
  category: TaskCategory;
  /** Stored alongside task so custom category badge colors survive Cloud Firestore backup/restore. */
  categoryColor?: CategoryColorId;
  frequency: TaskFrequency;
  /** 0 = Sunday, 1 = Monday, ..., 6 = Saturday. Used when frequency === 'custom'. */
  customDays: number[];
  /** YYYY-MM-DD local calendar date key. Used when frequency === 'once'. */
  scheduledDate?: string;
  target?: string;
  notes?: string;
  archived: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export type CompletionMap = Record<string, Record<string, boolean>>;

export interface AppSnapshot {
  schemaVersion: 1;
  tasks: Task[];
  completions: CompletionMap;
  categories?: CategoryTag[];
  seeded: boolean;
  lastCloudBackupAt?: string;
}

export type BackupTrigger = 'manual' | 'auto' | 'pre-rollback' | 'pre-reset' | 'pre-import';

export interface BackupSummary {
  id: number;
  label: string;
  trigger: BackupTrigger;
  taskCount: number;
  completionDayCount: number;
  ownerEmail: string;
  createdAt: string;
}

export interface TaskStreakStats {
  taskId: string;
  currentStreak: number;
  bestStreak: number;
  completedCount30d: number;
  scheduledCount30d: number;
  completionRate30d: number;
  totalCompletions: number;
}

export interface HeatmapDayCell {
  dateKey: string;
  completed: number;
  total: number;
  ratio: number;
  level: 0 | 1 | 2 | 3 | 4;
  isFuture: boolean;
  isToday: boolean;
  isPerfect: boolean;
}

export interface OverallAnalytics {
  perfectDayStreak: number;
  bestPerfectDayStreak: number;
  overallRate30d: number;
  overallRate16w: number;
  totalLoggedCompletions: number;
  perfectDaysIn16w: number;
  activeDaysIn16w: number;
  perTask: Record<string, TaskStreakStats>;
  heatmapWeeks: HeatmapDayCell[][];
  recentDays: { date: string; completed: number; total: number }[];
}

export type CoachActionType =
  | 'add_task'
  | 'generate_tasks'
  | 'update_task'
  | 'delete_task'
  | 'pause_task'
  | 'resume_task'
  | 'pause_all_tasks'
  | 'resume_all_tasks'
  | 'set_task_completion'
  | 'complete_all_today'
  | 'uncheck_all_today'
  | 'add_category'
  | 'update_category'
  | 'delete_category'
  | 'navigate'
  | 'set_filters'
  | 'clear_filters'
  | 'create_competition'
  | 'invite_to_competition'
  | 'join_competition'
  | 'toggle_competition_link_join'
  | 'end_competition'
  | 'leave_competition'
  | 'delete_competition'
  | 'sync_competitions'
  | 'export_json'
  | 'backup_cloud'
  | 'restore_cloud'
  | 'reset_demo_data'
  | 'delete_all_data'
  | 'clear_chat'
  | 'close_assistant';

export interface CoachAction {
  type: CoachActionType;
  taskId?: string;
  taskTitle?: string;
  title?: string;
  category?: string;
  frequency?: TaskFrequency;
  customDays?: number[];
  scheduledDate?: string;
  target?: string;
  notes?: string;
  date?: string;
  completed?: boolean;
  completeOnDate?: boolean;
  categoryId?: string;
  categoryName?: string;
  newName?: string;
  color?: CategoryColorId;
  view?: ActiveView;
  scheduleFilter?: ScheduleFilter;
  categoryFilter?: string;
  statusFilter?: StatusFilter;
  searchQuery?: string;
  competitionId?: string;
  competitionTitle?: string;
  goalDescription?: string;
  endDate?: string;
  email?: string;
  codeOrLink?: string;
  allowLinkJoin?: boolean;
  startDate?: string;
  count?: number;
  dates?: string[];
  titles?: string[];
  markCompleted?: boolean;
}

export interface CoachActionResult {
  type: CoachActionType;
  label: string;
  status: 'done' | 'confirm' | 'error';
  detail?: string;
}

export interface CoachSource {
  title: string;
  url: string;
}

export interface CoachMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  actions?: CoachActionResult[];
  sources?: CoachSource[];
  usedWebSearch?: boolean;
}

export interface CoachTaskTweak {
  taskId: string;
  taskTitle: string;
  rationale: string;
  proposedFrequency?: 'daily' | 'weekdays';
  proposedTarget?: string;
}

export interface CoachAnalysis {
  summary: string;
  strengths: string[];
  frictionPoints: string[];
  recommendations: string[];
  suggestedTweaks: CoachTaskTweak[];
}

export interface ToastItem {
  id: string;
  message: string;
  tone: 'success' | 'error' | 'info';
  actionLabel?: string;
  onAction?: () => void;
}

export type ActiveView = 'today' | 'calendar' | 'compete' | 'analytics' | 'data' | 'admin';

export type ScheduleFilter = 'scheduled' | 'all' | 'archived';

export type StatusFilter = 'all' | 'pending' | 'completed';

export type CompetitionStatus = 'active' | 'ended';

export interface Competition {
  id: string;
  title: string;
  goalDescription: string;
  creatorId: string;
  creatorName: string;
  startDate: string;
  endDate: string;
  status: CompetitionStatus;
  participantIds: string[];
  invitedEmails: string[];
  allowLinkJoin: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface CompetitionSharedTask {
  id: string;
  title: string;
  category: string;
  doneToday: boolean;
  streak: number;
  rate30d: number;
}

export interface CompetitionParticipant {
  uid: string;
  competitionId: string;
  displayName: string;
  photoURL: string;
  currentStreak: number;
  bestStreak: number;
  completedToday: number;
  totalToday: number;
  rate30d: number;
  totalCompleted: number;
  lastDateKey: string;
  shareTasks?: boolean;
  tasks?: CompetitionSharedTask[];
}

export interface CompetitionStatsSnapshot {
  currentStreak: number;
  bestStreak: number;
  completedToday: number;
  totalToday: number;
  rate30d: number;
  totalCompleted: number;
  lastDateKey: string;
  shareTasks: boolean;
  tasks: CompetitionSharedTask[];
}

export const TASK_CATEGORIES: TaskCategory[] = [
  'Academics',
  'Coding',
  'Health',
  'Personal',
  'Focus',
];

export const DAY_LABELS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export const DAY_LABELS_MINI = ['S', 'M', 'T', 'W', 'T', 'F', 'S'] as const;

export const MAX_TASKS = 200;
export const MAX_CATEGORIES = 24;
export const MAX_CATEGORY_NAME_LEN = 24;
export const MAX_TITLE_LEN = 80;
export const MAX_TARGET_LEN = 60;
export const MAX_NOTES_LEN = 240;
export const MAX_COMPLETION_DAYS = 730;
export const MAX_COACH_MESSAGES = 80;
export const MAX_COMPETITION_TITLE_LEN = 80;
export const MAX_COMPETITION_GOAL_LEN = 160;
export const MAX_COMPETITION_MEMBERS = 25;
export const MAX_COMPETITION_INVITES = 25;
export const MAX_COMPETITION_SHARED_TASKS = 25;

export interface HabitRepository {
  load(scopeKey: string): AppSnapshot | null;
  save(scopeKey: string, snapshot: AppSnapshot): void;
  clear(scopeKey: string): void;
  exportJson(snapshot: AppSnapshot): string;
  parseAndValidateImport(raw: string): { ok: true; snapshot: AppSnapshot } | { ok: false; error: string };
}
