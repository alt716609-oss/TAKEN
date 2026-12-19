export const FOUR_HOURS_MS = 4 * 60 * 60 * 1000;
export const ONE_HOUR_MS = 60 * 60 * 1000;

export const OFFICIAL_DISCORD_INVITE_URL = 'https://discord.gg/8MktVrUhY';

export type LaunchCountdownStatus = 'counting' | 'awaiting_release' | 'released' | 'held';

export type LaunchIdeaCategory = 'Game Mode' | 'Event' | 'Rewards' | 'Discord' | 'Feature';

export const LAUNCH_IDEA_CATEGORIES: LaunchIdeaCategory[] = [
  'Game Mode',
  'Event',
  'Rewards',
  'Discord',
  'Feature',
];

export interface LaunchIdeaItem {
  id: string;
  author: string;
  authorRole?: string;
  text: string;
  category: LaunchIdeaCategory;
  createdAtMs: number;
  votes: number;
  viewerVoted?: boolean;
}

export interface LaunchCountdownRecord {
  status: LaunchCountdownStatus;
  startedAtMs: number;
  endsAtMs: number;
  durationMs: number;
  startDmSentAtMs: number | null;
  endDmSentAtMs: number | null;
  releaseDecisionAtMs: number | null;
  releaseDecisionBy: string | null;
}

export interface LaunchCountdownPublicState extends LaunchCountdownRecord {
  discordInviteUrl: string;
  ideas: LaunchIdeaItem[];
  alertSubscriberCount?: number;
  verifiedMemberCount?: number;
  viewerAlertSubscribed?: boolean;
}

export interface CountdownBreakdown {
  totalMs: number;
  hours: number;
  minutes: number;
  seconds: number;
  hoursStr: string;
  minutesStr: string;
  secondsStr: string;
  progressPercent: number;
  isComplete: boolean;
}

export function createInitialLaunchCountdown(nowMs: number = Date.now()): LaunchCountdownRecord {
  const safeNow = Math.max(0, Math.round(nowMs));
  return {
    status: 'counting',
    startedAtMs: safeNow,
    endsAtMs: safeNow + FOUR_HOURS_MS,
    durationMs: FOUR_HOURS_MS,
    startDmSentAtMs: null,
    endDmSentAtMs: null,
    releaseDecisionAtMs: null,
    releaseDecisionBy: null,
  };
}

export function computeCountdownBreakdown(
  startedAtMs: number,
  endsAtMs: number,
  nowMs: number = Date.now()
): CountdownBreakdown {
  const safeEnds = Math.max(0, Math.round(endsAtMs));
  const safeStarts = Math.max(0, Math.round(startedAtMs));
  const safeNow = Math.max(0, Math.round(nowMs));
  const totalMs = Math.max(0, safeEnds - safeNow);

  const hours = Math.floor(totalMs / 3_600_000);
  const minutes = Math.floor((totalMs % 3_600_000) / 60_000);
  const seconds = Math.floor((totalMs % 60_000) / 1_000);

  const span = Math.max(1, safeEnds - safeStarts);
  const elapsed = Math.min(span, Math.max(0, safeNow - safeStarts));
  const progressPercent = Number(((elapsed / span) * 100).toFixed(2));

  return {
    totalMs,
    hours,
    minutes,
    seconds,
    hoursStr: String(hours).padStart(2, '0'),
    minutesStr: String(minutes).padStart(2, '0'),
    secondsStr: String(seconds).padStart(2, '0'),
    progressPercent,
    isComplete: totalMs <= 0,
  };
}

export function evaluateLaunchCountdownTick(
  state: LaunchCountdownRecord,
  nowMs: number = Date.now()
): {
  nextState: LaunchCountdownRecord;
  changed: boolean;
  shouldSendStartDm: boolean;
  shouldSendEndDm: boolean;
} {
  let nextState: LaunchCountdownRecord = { ...state };
  let changed = false;

  if (nextState.status === 'counting' && nowMs >= nextState.endsAtMs) {
    nextState = {
      ...nextState,
      status: 'awaiting_release',
    };
    changed = true;
  }

  const shouldSendStartDm = !nextState.startDmSentAtMs;
  const shouldSendEndDm =
    (nextState.status === 'awaiting_release' ||
      (nextState.status === 'counting' && nowMs >= nextState.endsAtMs)) &&
    !nextState.endDmSentAtMs;

  return {
    nextState,
    changed,
    shouldSendStartDm,
    shouldSendEndDm,
  };
}

export type OwnerLaunchDecision = 'release' | 'hold' | 'restart_4h' | 'extend_1h' | 'keep_counting';

export function applyLaunchDecision(
  state: LaunchCountdownRecord,
  decision: OwnerLaunchDecision,
  actorName: string,
  nowMs: number = Date.now()
): LaunchCountdownRecord {
  const safeActor = actorName.trim().slice(0, 48) || 'Owner';
  const safeNow = Math.max(0, Math.round(nowMs));

  if (decision === 'release') {
    return {
      ...state,
      status: 'released',
      releaseDecisionAtMs: safeNow,
      releaseDecisionBy: safeActor,
    };
  }

  if (decision === 'keep_counting') {
    const expired = safeNow >= state.endsAtMs;
    return {
      ...state,
      status: expired ? 'awaiting_release' : 'counting',
      releaseDecisionAtMs: safeNow,
      releaseDecisionBy: safeActor,
    };
  }

  if (decision === 'hold') {
    return {
      ...state,
      status: 'held',
      releaseDecisionAtMs: safeNow,
      releaseDecisionBy: safeActor,
    };
  }

  if (decision === 'extend_1h') {
    const baseEnd = Math.max(safeNow, state.endsAtMs);
    const nextEnds = baseEnd + ONE_HOUR_MS;
    const nextDuration = Math.max(FOUR_HOURS_MS, nextEnds - state.startedAtMs);
    return {
      ...state,
      status: 'counting',
      endsAtMs: nextEnds,
      durationMs: nextDuration,
      endDmSentAtMs: null,
      releaseDecisionAtMs: safeNow,
      releaseDecisionBy: safeActor,
    };
  }

  // restart_4h
  return {
    status: 'counting',
    startedAtMs: safeNow,
    endsAtMs: safeNow + FOUR_HOURS_MS,
    durationMs: FOUR_HOURS_MS,
    startDmSentAtMs: null,
    endDmSentAtMs: null,
    releaseDecisionAtMs: null,
    releaseDecisionBy: null,
  };
}

export function sanitizeIdeaCategory(raw: unknown): LaunchIdeaCategory {
  if (
    raw === 'Game Mode' ||
    raw === 'Event' ||
    raw === 'Rewards' ||
    raw === 'Discord' ||
    raw === 'Feature'
  ) {
    return raw;
  }
  return 'Feature';
}
