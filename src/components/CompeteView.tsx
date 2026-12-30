import type React from 'react';
import { useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Check,
  ChevronDown,
  Copy,
  Crown,
  Flame,
  Link2,
  Loader2,
  LogOut,
  Mail,
  Plus,
  RefreshCw,
  Share2,
  Trash2,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import type {
  Competition,
  CompetitionParticipant,
  CompetitionSharedTask,
  CompetitionStatsSnapshot,
} from '../types';
import {
  MAX_COMPETITION_GOAL_LEN,
  MAX_COMPETITION_MEMBERS,
  MAX_COMPETITION_TITLE_LEN,
} from '../types';
import {
  buildCompetitionShareUrl,
  buildGmailComposeUrl,
  createCompetition,
  deleteCompetition,
  endCompetition,
  extractCompetitionCode,
  fetchCompetitionById,
  inviteEmailToCompetition,
  joinCompetition,
  leaveCompetition,
  normalizeInviteEmail,
  removeInviteFromCompetition,
  subscribeCompetitionParticipants,
  toggleCompetitionLinkJoin,
} from '../lib/competitions';
import { ConfirmDialog } from './ConfirmDialog';

interface CompeteViewProps {
  user: User;
  joinedCompetitions: Competition[];
  pendingInvites: Competition[];
  myStats: CompetitionStatsSnapshot;
  todayKey: string;
  incomingLinkCode: string | null;
  focusCompetitionId?: string | null;
  listenerError?: string | null;
  shareTasksEnabled?: boolean;
  onToggleShareTasks?: (enabled: boolean) => void;
  onCopyTaskFromFriend?: (task: CompetitionSharedTask, fromPlayerName: string) => void;
  onConsumeIncomingLinkCode: () => void;
  onConsumeFocusCompetitionId?: () => void;
  onNotify: (message: string, tone?: 'success' | 'error' | 'info') => void;
  onSyncMyStats: (competitionIds?: string[]) => Promise<void>;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function parseErrorMessage(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : fallback;
  try {
    const parsed = JSON.parse(raw) as { error?: string };
    if (parsed.error) return parsed.error;
  } catch {
    // plain message
  }
  return raw || fallback;
}

export function CompeteView({
  user,
  joinedCompetitions,
  pendingInvites,
  myStats,
  todayKey,
  incomingLinkCode,
  focusCompetitionId,
  listenerError,
  shareTasksEnabled = true,
  onToggleShareTasks,
  onCopyTaskFromFriend,
  onConsumeIncomingLinkCode,
  onConsumeFocusCompetitionId,
  onNotify,
  onSyncMyStats,
}: CompeteViewProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [participants, setParticipants] = useState<CompetitionParticipant[]>([]);
  const [leaderboardLoading, setLeaderboardLoading] = useState(false);
  const [leaderboardError, setLeaderboardError] = useState<string | null>(null);
  const [copiedCodeId, setCopiedCodeId] = useState<string | null>(null);
  const [expandedPlayerUid, setExpandedPlayerUid] = useState<string | null>(null);

  // Create form
  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState('');
  const [goal, setGoal] = useState('');
  const [endDate, setEndDate] = useState('');
  const [initialEmail, setInitialEmail] = useState('');
  const [allowLinkJoin, setAllowLinkJoin] = useState(true);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Join by link/code
  const [joinInput, setJoinInput] = useState('');
  const [lookupBusy, setLookupBusy] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [previewCompetition, setPreviewCompetition] = useState<Competition | null>(null);
  const [joiningId, setJoiningId] = useState<string | null>(null);

  // Invite & share inside selected competition
  const [inviteEmailInput, setInviteEmailInput] = useState('');
  const [inviting, setInviting] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);

  // Action confirmation dialog
  const [confirmAction, setConfirmAction] = useState<
    | { kind: 'end'; competition: Competition }
    | { kind: 'leave'; competition: Competition }
    | { kind: 'delete'; competition: Competition }
    | null
  >(null);

  // Keep a valid competition selected
  useEffect(() => {
    if (selectedId && joinedCompetitions.some((c) => c.id === selectedId)) return;
    setSelectedId(joinedCompetitions[0]?.id ?? null);
  }, [joinedCompetitions, selectedId]);

  const selectedCompetition = useMemo(
    () => joinedCompetitions.find((c) => c.id === selectedId) ?? null,
    [joinedCompetitions, selectedId],
  );

  // Focus a specific competition (e.g., created or joined via AI Assistant)
  useEffect(() => {
    if (!focusCompetitionId) return;
    if (joinedCompetitions.some((c) => c.id === focusCompetitionId)) {
      setSelectedId(focusCompetitionId);
      onConsumeFocusCompetitionId?.();
    }
  }, [focusCompetitionId, joinedCompetitions, onConsumeFocusCompetitionId]);

  // Subscribe to live leaderboard for selected competition
  useEffect(() => {
    if (!selectedCompetition) {
      setParticipants([]);
      setLeaderboardError(null);
      return;
    }
    setLeaderboardLoading(true);
    setLeaderboardError(null);
    const unsub = subscribeCompetitionParticipants(
      selectedCompetition.id,
      (list) => {
        setParticipants(list);
        setLeaderboardLoading(false);
        setLeaderboardError(null);
      },
      (err) => {
        setLeaderboardLoading(false);
        setLeaderboardError(parseErrorMessage(err, 'Could not load the live leaderboard.'));
      },
    );
    return unsub;
  }, [selectedCompetition]);

  // Handle incoming shareable link code (?compete=...)
  useEffect(() => {
    if (!incomingLinkCode) return;
    let active = true;
    const existing = joinedCompetitions.find((c) => c.id === incomingLinkCode);
    if (existing) {
      setSelectedId(existing.id);
      setPreviewCompetition(null);
      onConsumeIncomingLinkCode();
      return;
    }

    setLookupBusy(true);
    setLookupError(null);
    void (async () => {
      try {
        const comp = await fetchCompetitionById(incomingLinkCode);
        if (!active) return;
        if (!comp) {
          setLookupError('Invite link was not found or link-joining is turned off for this competition.');
        } else if (comp.participantIds.includes(user.uid)) {
          setSelectedId(comp.id);
          setPreviewCompetition(null);
        } else {
          setPreviewCompetition(comp);
        }
      } catch (err) {
        if (!active) return;
        setLookupError(parseErrorMessage(err, 'Could not load that competition invite.'));
      } finally {
        if (active) {
          setLookupBusy(false);
          onConsumeIncomingLinkCode();
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [incomingLinkCode, joinedCompetitions, onConsumeIncomingLinkCode, user.uid]);

  const handleLookupByInput = async (e: React.FormEvent) => {
    e.preventDefault();
    setLookupError(null);
    setPreviewCompetition(null);
    const code = extractCompetitionCode(joinInput);
    if (!code) {
      setLookupError('Paste a valid competition code (e.g. K7M9PQ2X) or shareable link.');
      return;
    }
    const existing = joinedCompetitions.find(
      (c) => c.id === code || c.id.toUpperCase() === code.toUpperCase(),
    );
    if (existing) {
      setSelectedId(existing.id);
      setJoinInput('');
      onNotify(`Opened "${existing.title}".`, 'info');
      return;
    }

    setLookupBusy(true);
    try {
      let found = await fetchCompetitionById(code);
      if (!found && code !== code.toUpperCase()) {
        found = await fetchCompetitionById(code.toUpperCase());
      }
      if (!found) {
        setLookupError('No accessible competition matched that code or link.');
      } else {
        setPreviewCompetition(found);
      }
    } catch (err) {
      setLookupError(parseErrorMessage(err, 'Could not look up that invite code.'));
    } finally {
      setLookupBusy(false);
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setCreateError('Give your competition a short name.');
      return;
    }
    const initialInviteEmails: string[] = [];
    if (initialEmail.trim()) {
      const normalized = normalizeInviteEmail(initialEmail);
      if (!normalized) {
        setCreateError('Enter a valid Gmail/email address or leave it blank.');
        return;
      }
      initialInviteEmails.push(normalized);
    }
    if (endDate && endDate < todayKey) {
      setCreateError('End date cannot be in the past.');
      return;
    }

    setCreating(true);
    try {
      const created = await createCompetition(
        user,
        {
          title: cleanTitle,
          goalDescription: goal,
          endDate,
          allowLinkJoin,
          initialInviteEmails,
        },
        myStats,
      );
      setSelectedId(created.id);
      setTitle('');
      setGoal('');
      setEndDate('');
      setInitialEmail('');
      setAllowLinkJoin(true);
      setShowCreate(false);
      onNotify(`Created "${created.title}". Share the link or invite by Gmail!`, 'success');
    } catch (err) {
      setCreateError(parseErrorMessage(err, 'Could not create competition.'));
    } finally {
      setCreating(false);
    }
  };

  const handleJoin = async (comp: Competition) => {
    setJoiningId(comp.id);
    try {
      await joinCompetition(user, comp, myStats);
      setSelectedId(comp.id);
      setPreviewCompetition(null);
      setJoinInput('');
      setLookupError(null);
      onNotify(`Joined "${comp.title}"! Your streak is now live on the leaderboard.`, 'success');
    } catch (err) {
      onNotify(parseErrorMessage(err, 'Could not join competition.'), 'error');
    } finally {
      setJoiningId(null);
    }
  };

  const handleInviteEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCompetition) return;
    setInviteError(null);
    const normalized = normalizeInviteEmail(inviteEmailInput);
    if (!normalized) {
      setInviteError('Enter a valid Gmail/email address.');
      return;
    }
    if (user.email && normalized === user.email.trim().toLowerCase()) {
      setInviteError('That is your own account email.');
      return;
    }

    setInviting(true);
    try {
      const added = await inviteEmailToCompetition(selectedCompetition, normalized, user.email);
      setInviteEmailInput('');
      onNotify(`Invited ${added}. They can join from their Compete tab or Gmail link.`, 'success');
    } catch (err) {
      setInviteError(parseErrorMessage(err, 'Failed to add invite.'));
    } finally {
      setInviting(false);
    }
  };

  const handleCopyCode = async (comp: Competition) => {
    try {
      await navigator.clipboard.writeText(comp.id);
      setCopiedCodeId(comp.id);
      window.setTimeout(() => setCopiedCodeId((prev) => (prev === comp.id ? null : prev)), 2000);
      onNotify(`Copied invite code: ${comp.id}`, 'success');
    } catch {
      onNotify(`Code: ${comp.id}`, 'info');
    }
  };

  const handleCopyShareLink = async (comp: Competition) => {
    const shareUrl = buildCompetitionShareUrl(comp.id);
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedId(comp.id);
      window.setTimeout(() => setCopiedId((prev) => (prev === comp.id ? null : prev)), 2200);
      onNotify('Shareable competition link copied!', 'success');
    } catch {
      onNotify('Could not copy automatically. Copy the link shown below.', 'info');
    }
  };

  const handleNativeShare = async (comp: Competition) => {
    const shareUrl = buildCompetitionShareUrl(comp.id);
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: comp.title,
          text: `Compete with me on "${comp.title}" in Progress Tracker! Enter code ${comp.id} or open the link:`,
          url: shareUrl,
        });
      } catch {
        // user canceled share sheet
      }
    } else {
      await handleCopyShareLink(comp);
    }
  };

  const handleManualSync = async () => {
    if (!selectedCompetition) return;
    setSyncing(true);
    try {
      await onSyncMyStats([selectedCompetition.id]);
      onNotify('Your streak and today progress are up to date.', 'success');
    } catch (err) {
      onNotify(parseErrorMessage(err, 'Could not sync your stats right now.'), 'error');
    } finally {
      setSyncing(false);
    }
  };

  const handleConfirmAction = async () => {
    if (!confirmAction) return;
    const action = confirmAction;
    setConfirmAction(null);
    try {
      if (action.kind === 'end') {
        await endCompetition(action.competition);
        onNotify(`Ended "${action.competition.title}". Final standings are locked.`, 'info');
      } else if (action.kind === 'leave') {
        await leaveCompetition(user, action.competition);
        onNotify(`Left "${action.competition.title}".`, 'info');
      } else if (action.kind === 'delete') {
        await deleteCompetition(action.competition, participants);
        setSelectedId(null);
        onNotify(`Deleted "${action.competition.title}".`, 'info');
      }
    } catch (err) {
      onNotify(parseErrorMessage(err, 'Action could not be completed.'), 'error');
    }
  };

  const shareUrl = selectedCompetition ? buildCompetitionShareUrl(selectedCompetition.id) : '';
  const isCreator = selectedCompetition?.creatorId === user.uid;
  const canNativeShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <section className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="space-y-0.5">
          <h1 className="font-display text-xl sm:text-2xl font-semibold tracking-tight text-[#E6EDF3]">
            Compete with friends
          </h1>
          <p className="text-xs sm:text-sm text-[#8B949E]">
            Challenge friends by Gmail or shareable link with live streak leaderboards.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setShowCreate((prev) => !prev);
            setCreateError(null);
          }}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 sm:py-2 rounded-lg bg-[#10B981] hover:bg-[#059669] text-[#052E16] text-sm sm:text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer w-full sm:w-auto"
        >
          {showCreate ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4 stroke-[2.5]" />}
          <span>{showCreate ? 'Close form' : 'New competition'}</span>
        </button>
      </section>

      {listenerError && (
        <section
          role="alert"
          className="bg-[#EF4444]/10 border border-[#EF4444]/35 rounded-xl px-4 py-3 text-xs text-[#FCA5A5]"
        >
          {listenerError}
        </section>
      )}

      {/* Incoming Shareable-Link Preview Card */}
      {(lookupBusy || previewCompetition) && (
        <section className="bg-[#13181F] border border-[#10B981]/50 rounded-xl p-5 space-y-4">
          {lookupBusy ? (
            <div className="flex items-center gap-2.5 text-sm text-[#8B949E]">
              <Loader2 className="w-4 h-4 animate-spin text-[#10B981]" />
              <span>Loading competition invite…</span>
            </div>
          ) : (
            previewCompetition && (
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div className="space-y-1 min-w-0">
                  <p className="text-xs font-medium text-[#10B981]">Competition invite</p>
                  <h2 className="font-display text-lg font-semibold text-[#E6EDF3] truncate">
                    {previewCompetition.title}
                  </h2>
                  {previewCompetition.goalDescription && (
                    <p className="text-xs text-[#8B949E]">{previewCompetition.goalDescription}</p>
                  )}
                  <p className="text-xs font-mono tabular-nums text-[#6E7681]">
                    Hosted by {previewCompetition.creatorName} · {previewCompetition.participantIds.length}/{MAX_COMPETITION_MEMBERS} joined
                    {previewCompetition.endDate ? ` · Ends ${previewCompetition.endDate}` : ''}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={() => setPreviewCompetition(null)}
                    className="flex-1 sm:flex-none px-3.5 py-2.5 sm:py-2 rounded-lg text-xs font-medium text-[#8B949E] hover:text-[#E6EDF3] hover:bg-[#1A212B] transition-colors cursor-pointer"
                  >
                    Dismiss
                  </button>
                  <button
                    type="button"
                    disabled={joiningId === previewCompetition.id || previewCompetition.status !== 'active'}
                    onClick={() => void handleJoin(previewCompetition)}
                    className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-4 py-2.5 sm:py-2 rounded-lg bg-[#10B981] hover:bg-[#059669] text-[#052E16] text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                  >
                    {joiningId === previewCompetition.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Trophy className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {previewCompetition.status !== 'active' ? 'Ended' : 'Accept & join'}
                    </span>
                  </button>
                </div>
              </div>
            )
          )}
        </section>
      )}

      {/* Pending Gmail Invites */}
      {pendingInvites.length > 0 && (
        <section className="bg-[#13181F] border border-[#262D38] rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#262D38] flex items-center gap-2">
            <Mail className="w-4 h-4 text-[#10B981]" />
            <h2 className="font-display text-sm font-semibold text-[#E6EDF3]">
              Gmail invites for you ({pendingInvites.length})
            </h2>
          </div>
          <div className="divide-y divide-[#262D38]">
            {pendingInvites.map((invite) => (
              <div
                key={invite.id}
                className="px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
              >
                <div className="space-y-0.5 min-w-0">
                  <p className="text-sm font-semibold text-[#E6EDF3] truncate">{invite.title}</p>
                  <p className="text-xs text-[#8B949E]">
                    Invited by {invite.creatorName}
                    <span aria-hidden="true"> · </span>
                    <span className="font-mono tabular-nums">
                      {invite.participantIds.length} {invite.participantIds.length === 1 ? 'player' : 'players'}
                    </span>
                  </p>
                </div>
                <button
                  type="button"
                  disabled={joiningId === invite.id}
                  onClick={() => void handleJoin(invite)}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#10B981] hover:bg-[#059669] text-[#052E16] text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer shrink-0 w-full sm:w-auto"
                >
                  {joiningId === invite.id ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                  )}
                  <span>Join competition</span>
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Create Competition Panel */}
      {showCreate && (
        <section className="bg-[#13181F] border border-[#262D38] rounded-xl p-5 sm:p-6">
          <form onSubmit={(e) => void handleCreateSubmit(e)} className="space-y-4">
            <h2 className="font-display text-base font-semibold text-[#E6EDF3]">
              Start a new competition
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="comp-title" className="block text-xs font-medium text-[#8B949E]">
                  Competition name
                </label>
                <input
                  id="comp-title"
                  type="text"
                  maxLength={MAX_COMPETITION_TITLE_LEN}
                  value={title}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    if (createError) setCreateError(null);
                  }}
                  placeholder="e.g., 30-Day Consistency Duel"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0E11] border border-[#262D38] focus:border-[#10B981] focus:outline-none text-sm text-[#E6EDF3] placeholder:text-[#6E7681]"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="comp-invite-email" className="block text-xs font-medium text-[#8B949E]">
                  Friend&apos;s Gmail <span className="text-[#6E7681] font-normal">(optional)</span>
                </label>
                <input
                  id="comp-invite-email"
                  type="email"
                  value={initialEmail}
                  onChange={(e) => {
                    setInitialEmail(e.target.value);
                    if (createError) setCreateError(null);
                  }}
                  placeholder="friend@gmail.com"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0E11] border border-[#262D38] focus:border-[#10B981] focus:outline-none text-sm text-[#E6EDF3] placeholder:text-[#6E7681]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="sm:col-span-2 space-y-1.5">
                <label htmlFor="comp-goal" className="block text-xs font-medium text-[#8B949E]">
                  Short rule or goal <span className="text-[#6E7681] font-normal">(optional)</span>
                </label>
                <input
                  id="comp-goal"
                  type="text"
                  maxLength={MAX_COMPETITION_GOAL_LEN}
                  value={goal}
                  onChange={(e) => setGoal(e.target.value)}
                  placeholder="e.g., Complete all daily tasks before midnight"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0E11] border border-[#262D38] focus:border-[#10B981] focus:outline-none text-sm text-[#E6EDF3] placeholder:text-[#6E7681]"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="comp-end" className="block text-xs font-medium text-[#8B949E]">
                  End date <span className="text-[#6E7681] font-normal">(optional)</span>
                </label>
                <input
                  id="comp-end"
                  type="date"
                  min={todayKey}
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0E11] border border-[#262D38] focus:border-[#10B981] focus:outline-none text-sm text-[#E6EDF3] [color-scheme:dark]"
                />
              </div>
            </div>

            <label className="flex items-center gap-2.5 text-xs text-[#8B949E] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={allowLinkJoin}
                onChange={(e) => setAllowLinkJoin(e.target.checked)}
                className="w-4 h-4 accent-[#10B981] rounded cursor-pointer"
              />
              <span>Allow anyone signed in with Google who has the shareable link to join</span>
            </label>

            {createError && (
              <p className="text-xs text-[#EF4444]" role="alert">
                {createError}
              </p>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[#262D38]">
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="px-4 py-2 rounded-lg text-sm font-medium text-[#8B949E] hover:text-[#E6EDF3] hover:bg-[#1A212B] transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creating}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#10B981] hover:bg-[#059669] text-[#052E16] text-sm font-semibold transition-colors disabled:opacity-60 cursor-pointer"
              >
                {creating && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{creating ? 'Creating…' : 'Create competition'}</span>
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Main 2-column Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Your Competitions + Join by Link */}
        <div className="lg:col-span-5 space-y-4">
          <section className="bg-[#13181F] border border-[#262D38] rounded-xl p-4 sm:p-5 space-y-3">
            <div className="space-y-0.5">
              <h2 className="font-display text-sm font-semibold text-[#E6EDF3]">
                Enter code or link to join
              </h2>
              <p className="text-[11px] text-[#6E7681]">
                Paste a friend&apos;s code (e.g. K7M9PQ2X) to compete directly with their tasks &amp; progress.
              </p>
            </div>
            <form onSubmit={(e) => void handleLookupByInput(e)} className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1 min-w-0">
                <Link2 className="w-3.5 h-3.5 text-[#6E7681] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={joinInput}
                  onChange={(e) => {
                    setJoinInput(e.target.value);
                    if (lookupError) setLookupError(null);
                  }}
                  placeholder="Enter code or paste link…"
                  aria-label="Paste competition code or link"
                  className="w-full pl-9 pr-3 py-2.5 sm:py-2 rounded-lg bg-[#0B0E11] border border-[#262D38] focus:border-[#10B981] focus:outline-none text-base sm:text-xs font-mono text-[#E6EDF3] placeholder:text-[#6E7681] placeholder:font-sans"
                />
              </div>
              <button
                type="submit"
                disabled={lookupBusy || !joinInput.trim()}
                className="px-4 py-2.5 sm:py-2 rounded-lg bg-[#10B981] hover:bg-[#059669] text-[#052E16] text-xs font-semibold whitespace-nowrap transition-colors disabled:opacity-45 cursor-pointer w-full sm:w-auto"
              >
                Join
              </button>
            </form>
            {lookupError && (
              <p className="text-xs text-[#EF4444]" role="alert">
                {lookupError}
              </p>
            )}
          </section>

          <section className="bg-[#13181F] border border-[#262D38] rounded-xl overflow-hidden">
            <div className="px-4 sm:px-5 py-3.5 border-b border-[#262D38] flex items-center justify-between">
              <h2 className="font-display text-sm font-semibold text-[#E6EDF3]">
                Your competitions
              </h2>
              <span className="font-mono tabular-nums text-xs text-[#6E7681]">
                {joinedCompetitions.length}
              </span>
            </div>

            {joinedCompetitions.length === 0 ? (
              <div className="px-5 py-10 text-center space-y-2.5">
                <Trophy className="w-6 h-6 text-[#6E7681] mx-auto" />
                <p className="text-sm font-medium text-[#E6EDF3]">No active competitions yet</p>
                <p className="text-xs text-[#8B949E] max-w-xs mx-auto leading-relaxed">
                  Create one to get a shareable link and invite friends using their Gmail address.
                </p>
                <button
                  type="button"
                  onClick={() => setShowCreate(true)}
                  className="mt-1 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#10B981] hover:bg-[#059669] text-[#052E16] text-xs font-semibold transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                  <span>Start first competition</span>
                </button>
              </div>
            ) : (
              <div className="divide-y divide-[#262D38]">
                {joinedCompetitions.map((comp) => {
                  const active = comp.id === selectedCompetition?.id;
                  return (
                    <button
                      key={comp.id}
                      type="button"
                      onClick={() => setSelectedId(comp.id)}
                      className={`w-full text-left px-4 sm:px-5 py-3.5 transition-colors cursor-pointer ${
                        active ? 'bg-[#1A212B]' : 'hover:bg-[#1A212B]/50'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-medium text-[#E6EDF3] truncate">{comp.title}</p>
                        <span
                          className={`text-[11px] font-medium shrink-0 ${
                            comp.status === 'active' ? 'text-[#10B981]' : 'text-[#6E7681]'
                          }`}
                        >
                          {comp.status === 'active' ? 'Live' : 'Ended'}
                        </span>
                      </div>
                      <p className="text-xs text-[#6E7681] mt-1 font-mono tabular-nums">
                        {comp.participantIds.length} {comp.participantIds.length === 1 ? 'player' : 'players'}
                        {comp.endDate ? ` · Ends ${comp.endDate}` : ' · Ongoing'}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Right Column: Live Leaderboard & Share / Gmail Invite */}
        <div className="lg:col-span-7 space-y-4">
          {!selectedCompetition ? (
            <section className="bg-[#13181F] border border-[#262D38] rounded-xl p-8 sm:p-10 text-center space-y-2">
              <Users className="w-7 h-7 text-[#6E7681] mx-auto" />
              <h2 className="font-display text-base font-semibold text-[#E6EDF3]">
                Live leaderboard
              </h2>
              <p className="text-xs sm:text-sm text-[#8B949E] max-w-sm mx-auto leading-relaxed">
                Select or create a competition to view real-time streaks, invite friends via Gmail,
                and copy your shareable link.
              </p>
            </section>
          ) : (
            <>
              <section className="bg-[#13181F] border border-[#262D38] rounded-xl overflow-hidden">
                <div className="px-4 sm:px-5 py-4 border-b border-[#262D38] flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h2 className="font-display text-base sm:text-lg font-semibold text-[#E6EDF3] truncate">
                        {selectedCompetition.title}
                      </h2>
                      <span
                        className={`text-xs font-medium ${
                          selectedCompetition.status === 'active' ? 'text-[#10B981]' : 'text-[#6E7681]'
                        }`}
                      >
                        {selectedCompetition.status === 'active' ? '· Live' : '· Ended'}
                      </span>
                    </div>
                    {selectedCompetition.goalDescription && (
                      <p className="text-xs text-[#8B949E] leading-relaxed">
                        {selectedCompetition.goalDescription}
                      </p>
                    )}
                    <p className="text-[11px] font-mono tabular-nums text-[#6E7681]">
                      Started {selectedCompetition.startDate}
                      {selectedCompetition.endDate ? ` · Ends ${selectedCompetition.endDate}` : ' · Ongoing'}
                    </p>
                  </div>

                  {selectedCompetition.status === 'active' && (
                    <button
                      type="button"
                      disabled={syncing}
                      onClick={() => void handleManualSync()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1A212B] hover:bg-[#262D38] border border-[#343D4B] text-xs font-medium text-[#E6EDF3] whitespace-nowrap transition-colors disabled:opacity-50 cursor-pointer shrink-0"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                      <span>Sync</span>
                    </button>
                  )}
                </div>

                {/* Quick Share Code Strip */}
                <div className="px-4 sm:px-5 py-3 bg-[#0B0E11]/70 border-b border-[#262D38] flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="text-[11px] uppercase tracking-wider text-[#6E7681] font-medium shrink-0">
                      Invite code
                    </span>
                    <span className="font-mono tabular-nums text-base sm:text-lg font-bold tracking-[0.12em] sm:tracking-[0.14em] text-[#E6EDF3] select-all break-all">
                      {selectedCompetition.id}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleCopyCode(selectedCompetition)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#10B981] hover:bg-[#059669] text-[#052E16] text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer"
                    >
                      {copiedCodeId === selectedCompetition.id ? (
                        <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedCodeId === selectedCompetition.id ? 'Code copied' : 'Copy code'}</span>
                    </button>
                    {canNativeShare && (
                      <button
                        type="button"
                        onClick={() => void handleNativeShare(selectedCompetition)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1A212B] hover:bg-[#262D38] border border-[#343D4B] text-xs font-medium text-[#E6EDF3] whitespace-nowrap transition-colors cursor-pointer"
                      >
                        <Share2 className="w-3.5 h-3.5" />
                        <span>Share</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Live Leaderboard Rows with Expandable Task & Progress Comparison */}
                <div className="divide-y divide-[#262D38]">
                  {leaderboardError ? (
                    <div className="p-6 text-center text-xs text-[#FCA5A5]" role="alert">
                      {leaderboardError}
                    </div>
                  ) : leaderboardLoading ? (
                    <div className="p-5 space-y-3 animate-pulse">
                      <div className="h-12 bg-[#1A212B] rounded-lg" />
                      <div className="h-12 bg-[#1A212B] rounded-lg" />
                    </div>
                  ) : participants.length === 0 ? (
                    <div className="p-8 text-center text-xs text-[#8B949E]">
                      Waiting for participants to sync their tasks &amp; streaks…
                    </div>
                  ) : (
                    participants.map((player, index) => {
                      const isMe = player.uid === user.uid;
                      const isLeader = index === 0 && participants.length > 1;
                      const todayPct =
                        player.totalToday > 0
                          ? Math.round((player.completedToday / player.totalToday) * 100)
                          : 0;
                      const checkedToday = player.lastDateKey === todayKey;
                      const sharedList = player.shareTasks !== false ? player.tasks || [] : [];
                      const isExpanded = expandedPlayerUid === player.uid;

                      return (
                        <div
                          key={player.uid}
                          className={isMe ? 'bg-[#10B981]/[0.05]' : ''}
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedPlayerUid((prev) => (prev === player.uid ? null : player.uid))
                            }
                            aria-expanded={isExpanded}
                            className="w-full text-left px-4 sm:px-5 py-3.5 flex items-center gap-3 sm:gap-4 hover:bg-[#1A212B]/40 transition-colors cursor-pointer"
                          >
                            <div className="w-6 text-center font-mono tabular-nums text-xs font-semibold shrink-0">
                              {isLeader ? (
                                <Crown className="w-4 h-4 text-[#F59E0B] mx-auto" aria-label="1st place" />
                              ) : (
                                <span className="text-[#6E7681]">{index + 1}</span>
                              )}
                            </div>

                            {player.photoURL ? (
                              <img
                                src={player.photoURL}
                                alt={player.displayName}
                                referrerPolicy="no-referrer"
                                className="w-9 h-9 rounded-full object-cover border border-[#262D38] shrink-0"
                              />
                            ) : (
                              <span className="w-9 h-9 rounded-full bg-[#1A212B] border border-[#343D4B] flex items-center justify-center text-xs font-semibold text-[#E6EDF3] shrink-0">
                                {getInitials(player.displayName)}
                              </span>
                            )}

                            <div className="flex-1 min-w-0 space-y-1">
                              <div className="flex items-center justify-between gap-2">
                                <p className="text-sm font-medium text-[#E6EDF3] truncate">
                                  {player.displayName}
                                  {isMe && (
                                    <span className="text-xs font-normal text-[#10B981] ml-1.5">
                                      (You)
                                    </span>
                                  )}
                                </p>
                                <div className="flex items-center gap-2 shrink-0">
                                  <div className="inline-flex items-center gap-1 font-mono tabular-nums text-sm font-semibold text-[#39D353]">
                                    <Flame className="w-3.5 h-3.5" />
                                    <span>{player.currentStreak}d</span>
                                  </div>
                                  <ChevronDown
                                    className={`w-4 h-4 text-[#6E7681] transition-transform duration-150 ${
                                      isExpanded ? 'rotate-180 text-[#E6EDF3]' : ''
                                    }`}
                                  />
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono tabular-nums text-[#8B949E]">
                                <div className="flex items-center gap-1.5 min-w-[100px] flex-1 max-w-[160px]">
                                  <div className="h-1.5 flex-1 rounded-full bg-[#1A212B] overflow-hidden">
                                    <div
                                      className="h-full rounded-full bg-[#10B981] origin-left transition-transform duration-200"
                                      style={{
                                        transform: `scaleX(${checkedToday ? todayPct / 100 : 0})`,
                                      }}
                                    />
                                  </div>
                                  <span>
                                    {checkedToday
                                      ? `${player.completedToday}/${player.totalToday}`
                                      : '0 today'}
                                  </span>
                                </div>
                                <span className="text-[#6E7681]">30d {player.rate30d}%</span>
                                <span className="hidden sm:inline text-[#6E7681]">
                                  Best {player.bestStreak}d
                                </span>
                                <span className="text-[#10B981]/90 font-sans">
                                  {player.shareTasks === false
                                    ? 'Tasks private'
                                    : sharedList.length > 0
                                      ? `${sharedList.length} ${sharedList.length === 1 ? 'task' : 'tasks'}`
                                      : 'View tasks'}
                                </span>
                              </div>
                            </div>
                          </button>

                          {isExpanded && (
                            <div className="px-4 sm:px-5 pb-4 pt-1 border-t border-[#262D38]/70 bg-[#0B0E11]/55">
                              {player.shareTasks === false ? (
                                <p className="text-xs text-[#6E7681] py-2">
                                  {isMe
                                    ? 'Your task list is currently hidden. Toggle "Share my tasks & progress" below to display them.'
                                    : `${player.displayName} chose to share only streak & daily completion totals.`}
                                </p>
                              ) : sharedList.length === 0 ? (
                                <p className="text-xs text-[#6E7681] py-2">
                                  No active tasks synced yet.
                                </p>
                              ) : (
                                <div className="divide-y divide-[#262D38]/60">
                                  {sharedList.map((task) => {
                                    const taskDone = checkedToday && task.doneToday;
                                    return (
                                      <div
                                        key={task.id}
                                        className="py-2 flex items-center justify-between gap-3"
                                      >
                                        <div className="flex items-center gap-2.5 min-w-0">
                                          <span
                                            className={`w-4 h-4 rounded-[4px] flex items-center justify-center border shrink-0 ${
                                              taskDone
                                                ? 'bg-[#10B981] border-[#10B981] text-[#052E16]'
                                                : 'border-[#343D4B] bg-[#13181F]'
                                            }`}
                                          >
                                            {taskDone && <Check className="w-3 h-3 stroke-[3]" />}
                                          </span>
                                          <div className="min-w-0">
                                            <p
                                              className={`text-xs truncate ${
                                                taskDone
                                                  ? 'text-[#8B949E] line-through'
                                                  : 'text-[#E6EDF3]'
                                              }`}
                                            >
                                              {task.title}
                                            </p>
                                            <p className="text-[10px] text-[#6E7681] font-mono tabular-nums">
                                              {task.category} · {task.streak}d streak · {task.rate30d}% 30d
                                            </p>
                                          </div>
                                        </div>

                                        {!isMe && onCopyTaskFromFriend && (
                                          <button
                                            type="button"
                                            onClick={() =>
                                              onCopyTaskFromFriend(task, player.displayName)
                                            }
                                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#1A212B] hover:bg-[#262D38] border border-[#343D4B] text-[11px] font-medium text-[#E6EDF3] whitespace-nowrap transition-colors cursor-pointer shrink-0"
                                          >
                                            <Plus className="w-3 h-3" />
                                            <span>Add</span>
                                          </button>
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </section>

              {/* Shareable Link, Privacy Toggle & Gmail Invite Panel */}
              <section className="bg-[#13181F] border border-[#262D38] rounded-xl p-4 sm:p-5 space-y-5">
                {onToggleShareTasks && (
                  <label className="flex items-start gap-2.5 text-xs text-[#E6EDF3] cursor-pointer select-none pb-4 border-b border-[#262D38]">
                    <input
                      type="checkbox"
                      checked={shareTasksEnabled}
                      onChange={(e) => onToggleShareTasks(e.target.checked)}
                      className="w-4 h-4 mt-0.5 accent-[#10B981] rounded cursor-pointer shrink-0"
                    />
                    <span className="space-y-0.5">
                      <span className="block font-medium">Share my tasks &amp; progress with players</span>
                      <span className="block text-[11px] text-[#6E7681]">
                        Shows your active task titles, today&apos;s status, and per-task streaks (never private notes or email).
                      </span>
                    </span>
                  </label>
                )}

                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <h3 className="font-display text-sm font-semibold text-[#E6EDF3]">
                      Shareable invite link
                    </h3>
                    {isCreator && selectedCompetition.status === 'active' && (
                      <label className="inline-flex items-center gap-2 text-xs text-[#8B949E] cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={selectedCompetition.allowLinkJoin}
                          onChange={(e) => {
                            void toggleCompetitionLinkJoin(
                              selectedCompetition,
                              e.target.checked,
                            ).catch((err) =>
                              onNotify(parseErrorMessage(err, 'Could not update link setting.'), 'error'),
                            );
                          }}
                          className="w-3.5 h-3.5 accent-[#10B981] rounded cursor-pointer"
                        />
                        <span>Anyone with code or link can join</span>
                      </label>
                    )}
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      readOnly
                      value={shareUrl}
                      onFocus={(e) => e.currentTarget.select()}
                      aria-label="Shareable competition link"
                      className="flex-1 min-w-0 px-3 py-2.5 sm:py-2 rounded-lg bg-[#0B0E11] border border-[#262D38] text-xs font-mono text-[#8B949E] truncate focus:outline-none focus:border-[#10B981]"
                    />
                    <div className="flex gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleCopyShareLink(selectedCompetition)}
                        className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 sm:py-2 rounded-lg bg-[#10B981] hover:bg-[#059669] text-[#052E16] text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer"
                      >
                        {copiedId === selectedCompetition.id ? (
                          <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>{copiedId === selectedCompetition.id ? 'Copied' : 'Copy link'}</span>
                      </button>

                      {canNativeShare && (
                        <button
                          type="button"
                          onClick={() => void handleNativeShare(selectedCompetition)}
                          aria-label="Share link"
                          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 sm:py-2 rounded-lg bg-[#1A212B] hover:bg-[#262D38] border border-[#343D4B] text-xs font-medium text-[#E6EDF3] transition-colors cursor-pointer"
                        >
                          <Share2 className="w-3.5 h-3.5" />
                          <span>Share</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {isCreator && selectedCompetition.status === 'active' && (
                  <div className="pt-4 border-t border-[#262D38] space-y-3">
                    <h3 className="font-display text-sm font-semibold text-[#E6EDF3]">
                      Invite via Gmail
                    </h3>
                    <form onSubmit={(e) => void handleInviteEmail(e)} className="flex flex-col sm:flex-row gap-2">
                      <div className="relative flex-1 min-w-0">
                        <Mail className="w-3.5 h-3.5 text-[#6E7681] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="email"
                          value={inviteEmailInput}
                          onChange={(e) => {
                            setInviteEmailInput(e.target.value);
                            if (inviteError) setInviteError(null);
                          }}
                          placeholder="friend@gmail.com"
                          aria-label="Friend Gmail address"
                          className="w-full pl-9 pr-3 py-2.5 sm:py-2 rounded-lg bg-[#0B0E11] border border-[#262D38] focus:border-[#10B981] focus:outline-none text-xs text-[#E6EDF3] placeholder:text-[#6E7681]"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={inviting || !inviteEmailInput.trim()}
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 sm:py-2 rounded-lg bg-[#1A212B] hover:bg-[#262D38] border border-[#343D4B] text-xs font-medium text-[#E6EDF3] whitespace-nowrap transition-colors disabled:opacity-45 cursor-pointer"
                      >
                        {inviting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                        <span>Add invite</span>
                      </button>
                    </form>
                    {inviteError && (
                      <p className="text-xs text-[#EF4444]" role="alert">
                        {inviteError}
                      </p>
                    )}

                    {selectedCompetition.invitedEmails.length > 0 && (
                      <div className="divide-y divide-[#262D38] rounded-lg border border-[#262D38] bg-[#0B0E11]">
                        {selectedCompetition.invitedEmails.map((email) => (
                          <div
                            key={email}
                            className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
                          >
                            <span className="text-[#E6EDF3] truncate">{email}</span>
                            <div className="flex items-center gap-2 shrink-0">
                              <a
                                href={buildGmailComposeUrl(
                                  email,
                                  selectedCompetition.title,
                                  selectedCompetition.creatorName,
                                  shareUrl,
                                )}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 font-medium text-[#10B981] hover:text-[#39D353] whitespace-nowrap"
                              >
                                <Mail className="w-3 h-3" />
                                <span>Send Gmail</span>
                              </a>
                              <button
                                type="button"
                                onClick={() => {
                                  void removeInviteFromCompetition(selectedCompetition, email).catch(
                                    (err) =>
                                      onNotify(parseErrorMessage(err, 'Could not remove invite.'), 'error'),
                                  );
                                }}
                                aria-label={`Remove invite for ${email}`}
                                className="p-1 rounded text-[#6E7681] hover:text-[#EF4444] cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Management Actions */}
                <div className="pt-4 border-t border-[#262D38] flex flex-wrap items-center justify-end gap-2">
                  {isCreator ? (
                    <>
                      {selectedCompetition.status === 'active' && (
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmAction({ kind: 'end', competition: selectedCompetition })
                          }
                          className="px-3.5 py-2 rounded-lg bg-[#1A212B] hover:bg-[#262D38] border border-[#343D4B] text-xs font-medium text-[#E6EDF3] transition-colors cursor-pointer"
                        >
                          End competition
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmAction({ kind: 'delete', competition: selectedCompetition })
                        }
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#EF4444]/40 text-[#EF4444] hover:bg-[#EF4444]/10 text-xs font-medium transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Delete</span>
                      </button>
                    </>
                  ) : (
                    selectedCompetition.status === 'active' && (
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmAction({ kind: 'leave', competition: selectedCompetition })
                        }
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#EF4444]/40 text-[#EF4444] hover:bg-[#EF4444]/10 text-xs font-medium transition-colors cursor-pointer"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        <span>Leave competition</span>
                      </button>
                    )
                  )}
                </div>
              </section>
            </>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={confirmAction?.kind === 'end'}
        title="End this competition?"
        description="Final leaderboard standings will be locked and no new players can join."
        confirmLabel="End competition"
        onConfirm={() => void handleConfirmAction()}
        onCancel={() => setConfirmAction(null)}
      />

      <ConfirmDialog
        open={confirmAction?.kind === 'leave'}
        title="Leave this competition?"
        description="Your progress will be removed from the leaderboard. You can rejoin later if link-joining is enabled."
        confirmLabel="Leave"
        destructive
        onConfirm={() => void handleConfirmAction()}
        onCancel={() => setConfirmAction(null)}
      />

      <ConfirmDialog
        open={confirmAction?.kind === 'delete'}
        title="Delete this competition?"
        description="This permanently removes the competition and leaderboard for all participants."
        confirmLabel="Delete competition"
        destructive
        onConfirm={() => void handleConfirmAction()}
        onCancel={() => setConfirmAction(null)}
      />
    </div>
  );
}
