import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUp,
  Bell,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Crown,
  ExternalLink,
  Gift,
  Lock,
  LogIn,
  PauseCircle,
  Play,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  Swords,
  Ticket,
  Trophy,
} from 'lucide-react';
import {
  LAUNCH_IDEA_CATEGORIES,
  OFFICIAL_DISCORD_INVITE_URL,
  computeCountdownBreakdown,
  type LaunchIdeaCategory,
  type OwnerLaunchDecision,
} from '../lib/launchCountdown';
import type { LaunchCountdownPublicState, UserProfile } from '../types';
import { playClick, playSuccessChime } from '../lib/soundFx';

interface LaunchCountdownShowcaseProps {
  countdown: LaunchCountdownPublicState;
  user: UserProfile | null;
  isOwner: boolean;
  onOpenAuth: () => void;
  onOpenDiscordInfo: () => void;
  onSubscribeLaunchAlert: () => Promise<{
    ok: boolean;
    alreadySubscribed?: boolean;
    openedAuthModal?: boolean;
    error?: string;
  }>;
  onSubmitIdea: (text: string, category: LaunchIdeaCategory) => Promise<{ ok: boolean; error?: string }>;
  onVoteIdea: (ideaId: string) => Promise<void>;
  onOwnerDecision: (decision: OwnerLaunchDecision) => Promise<{ ok: boolean; error?: string }>;
}

function DiscordMark({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M20.317 4.37a19.79 19.79 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994a.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028ZM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418Zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418Z" />
    </svg>
  );
}

function formatRelativeIdeaTime(createdAtMs: number, nowMs: number): string {
  const diffSec = Math.max(0, Math.floor((nowMs - createdAtMs) / 1000));
  if (diffSec < 60) return 'just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86_400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86_400)}d ago`;
}

export function LaunchCountdownShowcase({
  countdown,
  user,
  isOwner,
  onOpenAuth,
  onOpenDiscordInfo,
  onSubscribeLaunchAlert,
  onSubmitIdea,
  onVoteIdea,
  onOwnerDecision,
}: LaunchCountdownShowcaseProps) {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [alertBusy, setAlertBusy] = useState(false);
  const [alertFeedback, setAlertFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [ideaText, setIdeaText] = useState('');
  const [ideaCategory, setIdeaCategory] = useState<LaunchIdeaCategory>('Feature');
  const [ideaBusy, setIdeaBusy] = useState(false);
  const [ideaFeedback, setIdeaFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [decisionBusy, setDecisionBusy] = useState<OwnerLaunchDecision | null>(null);
  const [decisionMsg, setDecisionMsg] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const inviteUrl = countdown.discordInviteUrl || OFFICIAL_DISCORD_INVITE_URL;
  const ideas = countdown.ideas || [];

  const breakdown = useMemo(
    () => computeCountdownBreakdown(countdown.startedAtMs, countdown.endsAtMs, nowMs),
    [countdown.startedAtMs, countdown.endsAtMs, nowMs]
  );

  const effectiveStatus =
    countdown.status === 'counting' && breakdown.isComplete ? 'awaiting_release' : countdown.status;

  const formattedDropTime = useMemo(() => {
    try {
      return new Date(countdown.endsAtMs).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return 'in 4 hours';
    }
  }, [countdown.endsAtMs]);

  const handleCopyInvite = async () => {
    playClick();
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopiedInvite(true);
      window.setTimeout(() => setCopiedInvite(false), 2200);
    } catch {
      // Clipboard blocked in non-HTTPS contexts
    }
  };

  const handleIdeaSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = ideaText.trim();
    if (clean.length < 3 || ideaBusy) return;
    playClick();
    setIdeaBusy(true);
    setIdeaFeedback(null);
    try {
      const res = await onSubmitIdea(clean, ideaCategory);
      if (res.ok) {
        setIdeaText('');
        setIdeaFeedback({ ok: true, text: 'Idea added to the launch board.' });
        playSuccessChime();
      } else {
        setIdeaFeedback({ ok: false, text: res.error || 'Could not post idea.' });
      }
    } finally {
      setIdeaBusy(false);
    }
  };

  const handleLaunchAlertClick = async () => {
    if (alertBusy || countdown.viewerAlertSubscribed) return;
    playClick();
    setAlertBusy(true);
    setAlertFeedback(null);
    try {
      const res = await onSubscribeLaunchAlert();
      if (res.ok) {
        setAlertFeedback({
          ok: true,
          text: res.alreadySubscribed
            ? 'You are already verified and on the launch DM alert list.'
            : 'Verified! Added to the verified list — you will get a Discord DM when 99flip launches.',
        });
      } else if (res.error) {
        setAlertFeedback({ ok: false, text: res.error });
      }
    } finally {
      setAlertBusy(false);
    }
  };

  const handleOwnerAction = async (decision: OwnerLaunchDecision) => {
    if (!isOwner || decisionBusy) return;
    playClick();
    setDecisionBusy(decision);
    setDecisionMsg(null);
    try {
      const res = await onOwnerDecision(decision);
      if (res.ok) {
        playSuccessChime();
        setDecisionMsg(
          decision === 'release'
            ? 'Confirmed! Opening 99flip and DMing all verified launch subscribers...'
            : decision === 'hold'
              ? 'Launch held. Site remains locked on countdown screen.'
              : decision === 'extend_1h'
                ? 'Added +1 hour to countdown.'
                : 'Started a fresh 4-hour countdown and triggered bot DM.'
        );
      } else {
        setDecisionMsg(res.error || 'Decision failed.');
      }
    } finally {
      setDecisionBusy(null);
    }
  };

  const statusMeta =
    effectiveStatus === 'held'
      ? {
          eyebrow: 'Site Locked · Held By Owner',
          headline: 'Launch Held Until Owner Confirms',
          subcopy:
            'The 4-hour countdown ended and the site remains locked. Join our Discord server for updates — the site opens as soon as the Owner clicks Confirm.',
          borderClass: 'border-rose-400/35',
          accentText: 'text-rose-300',
          barGradient: 'from-rose-400 via-amber-400 to-amber-300',
        }
      : effectiveStatus === 'awaiting_release'
        ? {
            eyebrow: 'Timer Complete · Waiting For Owner Confirmation',
            headline: 'Countdown Ended — Waiting to Open',
            subcopy:
              'The 4-hour countdown finished at 00:00:00. Our Discord bot has DM’d the Owner asking to confirm release — the site opens right after confirmation.',
            borderClass: 'border-amber-400/40',
            accentText: 'text-amber-300',
            barGradient: 'from-amber-400 via-yellow-300 to-emerald-400',
          }
        : {
            eyebrow: '4-Hour Pre-Launch Countdown · Site Locked',
            headline: '99flip Launches Soon',
            subcopy:
              'The site stays locked until the 4-hour countdown finishes and the Owner confirms release in Discord. Join the Discord server and drop your launch ideas below.',
            borderClass: 'border-indigo-400/30',
            accentText: 'text-sky-300',
            barGradient: 'from-sky-400 via-indigo-400 to-amber-300',
          };

  const segments = [
    { label: 'Hours', value: breakdown.hoursStr },
    { label: 'Minutes', value: breakdown.minutesStr },
    { label: 'Seconds', value: breakdown.secondsStr },
  ];

  return (
    <div className="relative z-10 min-h-screen supports-[min-height:100dvh]:min-h-[100dvh] w-full overflow-y-auto flex flex-col justify-between p-4 sm:p-6 lg:p-8">
      {/* Minimal Standalone Top Bar (Brand + Pre-Launch Lock + Account Access) */}
      <header className="max-w-6xl mx-auto w-full flex items-center justify-between gap-4 pb-4">
        <div className="flex items-center gap-2.5 shrink-0">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-sky-500/20 to-indigo-500/25 border border-sky-400/35 flex items-center justify-center">
            <Swords className="w-4 h-4 text-sky-300" />
          </div>
          <span className="font-display text-xl font-extrabold tracking-tight text-white whitespace-nowrap">
            99<span className="text-sky-400">flip</span>
          </span>
        </div>

        <div className="hidden sm:flex items-center gap-2 text-xs text-slate-400">
          <Lock className="w-3.5 h-3.5 text-amber-300" />
          <span>Pre-Launch Countdown Lock</span>
        </div>

        <button
          type="button"
          onClick={() => {
            playClick();
            onOpenAuth();
          }}
          className="btn-surface inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
        >
          {user ? (
            <>
              {isOwner ? (
                <Crown className="w-3.5 h-3.5 text-amber-400" />
              ) : (
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              )}
              <span>@{user.username}</span>
            </>
          ) : (
            <>
              <LogIn className="w-3.5 h-3.5 text-sky-400" />
              <span>Sign In</span>
            </>
          )}
        </button>
      </header>

      {/* Main Centered Countdown Showcase */}
      <main className="max-w-6xl mx-auto w-full my-auto py-2">
        <section
          aria-label="99flip 4-hour launch countdown and Discord hub"
          className={`relative rounded-2xl overflow-hidden border ${statusMeta.borderClass} bg-[#0b0f1b]/95 shadow-2xl`}
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 -left-16 w-80 h-80 rounded-full bg-indigo-500/14 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-24 right-0 w-96 h-96 rounded-full bg-amber-500/10 blur-3xl"
          />

          <div className="relative z-10 p-5 sm:p-7 grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            {/* Left 7 Columns: Precision 4-Hour Flip Clock, Progress & Drop Lineup */}
            <div className="lg:col-span-7 flex flex-col justify-between gap-6">
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p
                    className={`text-[11px] font-bold uppercase tracking-[0.18em] ${statusMeta.accentText}`}
                  >
                    {statusMeta.eyebrow}
                  </p>
                  <span className="font-mono-num text-[11px] text-slate-300">
                    {effectiveStatus === 'counting'
                      ? `Target Drop · ${formattedDropTime}`
                      : 'Waiting Owner Confirm'}
                  </span>
                </div>

                <div>
                  <h1 className="font-display text-3xl sm:text-5xl font-extrabold tracking-tight text-white leading-[1.08] text-balance">
                    {statusMeta.headline}
                  </h1>
                  <p className="text-xs sm:text-sm text-slate-300 mt-2.5 max-w-2xl leading-relaxed">
                    {statusMeta.subcopy}
                  </p>
                </div>

                {/* Segmented Flip-Style Countdown Clock */}
                <div className="pt-1">
                  <div className="grid grid-cols-3 gap-3 sm:gap-4 max-w-xl">
                    {segments.map((seg) => (
                      <div
                        key={seg.label}
                        className="relative rounded-2xl bg-gradient-to-b from-[#131a2c] to-[#080c15] border border-white/[0.1] px-3 py-5 sm:py-6 text-center shadow-inner overflow-hidden"
                      >
                        <div
                          aria-hidden="true"
                          className="absolute inset-x-0 top-1/2 h-px bg-black/55"
                        />
                        <div
                          aria-hidden="true"
                          className="absolute inset-x-3 top-0 h-px bg-gradient-to-r from-transparent via-white/20 to-transparent"
                        />
                        <div
                          data-testid={`countdown-${seg.label.toLowerCase()}`}
                          className="relative font-mono-num text-4xl sm:text-6xl font-extrabold tracking-tight text-white leading-none"
                        >
                          {seg.value}
                        </div>
                        <p className="relative text-[10px] sm:text-[11px] font-semibold uppercase tracking-[0.2em] text-slate-400 mt-2.5">
                          {seg.label}
                        </p>
                      </div>
                    ))}
                  </div>

                  {/* Elapsed Progress Track */}
                  <div className="mt-4 max-w-xl space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] font-mono-num text-slate-400">
                      <span className="inline-flex items-center gap-1.5 text-slate-300">
                        <Clock className="w-3.5 h-3.5 text-sky-400" />
                        <span>{breakdown.progressPercent.toFixed(0)}% elapsed</span>
                      </span>
                      <span>04:00:00 Window</span>
                    </div>
                    <div className="h-2 rounded-full bg-[#070a12] border border-white/[0.06] overflow-hidden">
                      <div
                        className={`h-full rounded-full bg-gradient-to-r ${statusMeta.barGradient} transition-all duration-500`}
                        style={{
                          width: `${Math.max(2, breakdown.progressPercent)}%`,
                        }}
                      />
                    </div>
                  </div>

                  {/* Primary Launch Alert Verification Action */}
                  <div className="mt-5 max-w-xl rounded-2xl bg-[#101626] border border-emerald-400/25 p-4 space-y-2.5">
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                      <div className="space-y-0.5 min-w-0">
                        <p className="text-xs font-bold text-white">
                          {countdown.viewerAlertSubscribed
                            ? 'Verified & on Launch Alert List'
                            : 'Get Alerted at Launch'}
                        </p>
                        <p className="text-[11px] text-slate-300 leading-snug">
                          {countdown.viewerAlertSubscribed
                            ? 'You are on our verified player list for the moment 99flip opens.'
                            : 'Sign in with Discord to join the verified list for launch.'}
                        </p>
                      </div>

                      {countdown.viewerAlertSubscribed ? (
                        <div
                          data-testid="launch-alert-confirmed"
                          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500/15 border border-emerald-400/40 text-emerald-300 text-xs font-extrabold whitespace-nowrap shrink-0"
                        >
                          <CheckCircle2 className="w-4 h-4 shrink-0" />
                          <span>Alert Active</span>
                        </div>
                      ) : (
                        <button
                          type="button"
                          data-testid="launch-alert-button"
                          disabled={alertBusy}
                          onClick={() => void handleLaunchAlertClick()}
                          className="btn-emerald inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-extrabold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-55"
                        >
                          <Bell className="w-4 h-4 shrink-0" />
                          <span>
                            {alertBusy ? 'Subscribing...' : 'Sign In & Join Launch List'}
                          </span>
                        </button>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/[0.06] text-[11px] font-mono-num text-slate-400">
                      <span data-testid="launch-alert-stats">
                        {countdown.alertSubscriberCount ?? 0} waiting ·{' '}
                        {countdown.verifiedMemberCount ?? 0} verified
                      </span>
                      {(user?.robloxUsername || user?.discordUsername) && (
                        <span className="text-emerald-300 font-sans font-semibold">
                          Signed in (@{user.robloxUsername || user.discordUsername || user.username})
                        </span>
                      )}
                    </div>

                    {alertFeedback && (
                      <p
                        className={`text-[11px] font-medium ${
                          alertFeedback.ok ? 'text-emerald-300' : 'text-amber-300'
                        }`}
                      >
                        {alertFeedback.text}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {/* Drop Preview Tiles (Informational only — locked until Owner confirms) */}
              <div className="space-y-2.5">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-300">
                  Opening When Confirmed Live
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div className="rounded-xl bg-[#101626] border border-white/[0.07] p-3.5">
                    <div className="flex items-center gap-2 text-amber-300 text-xs font-bold">
                      <Trophy className="w-3.5 h-3.5 shrink-0" />
                      <span>1T Wager Race</span>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-1.5 leading-snug">
                      1 Trillion Gems prize pool across all live PvP modes.
                    </p>
                  </div>

                  <div className="rounded-xl bg-[#101626] border border-white/[0.07] p-3.5">
                    <div className="flex items-center gap-2 text-sky-300 text-xs font-bold">
                      <Swords className="w-3.5 h-3.5 shrink-0" />
                      <span>PvP Duels &amp; Flips</span>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-1.5 leading-snug">
                      Classic Dice, Color Dice, Heads vs Tails Coinflip &amp; Jackpot.
                    </p>
                  </div>

                  <div className="rounded-xl bg-[#101626] border border-white/[0.07] p-3.5">
                    <div className="flex items-center gap-2 text-emerald-300 text-xs font-bold">
                      <Gift className="w-3.5 h-3.5 shrink-0" />
                      <span>Vault &amp; Rain Drops</span>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-1.5 leading-snug">
                      Automated Discord ticket vault, live rain pools &amp; promo drops.
                    </p>
                  </div>
                </div>
              </div>

              {/* Owner Onsite Launch Gate Controls */}
              {isOwner && (
                <div className="rounded-xl bg-[#0e1422] border border-amber-400/25 p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-300">
                      <Crown className="w-3.5 h-3.5" />
                      Owner Release Gate
                    </span>
                    <span className="font-mono-num text-[11px] text-slate-400">
                      Start DM: {countdown.startDmSentAtMs ? 'Sent' : 'Pending'} · End DM:{' '}
                      {countdown.endDmSentAtMs ? 'Sent' : 'At 00:00:00'} · Alerts:{' '}
                      {countdown.alertSubscriberCount ?? 0} waiting
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={Boolean(decisionBusy)}
                      onClick={() => void handleOwnerAction('release')}
                      className="btn-emerald inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-extrabold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>
                        {decisionBusy === 'release' ? 'Opening...' : 'Confirm & Release Site'}
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={Boolean(decisionBusy) || effectiveStatus === 'held'}
                      onClick={() => void handleOwnerAction('hold')}
                      className="btn-ruby inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45"
                    >
                      <PauseCircle className="w-3.5 h-3.5" />
                      <span>{decisionBusy === 'hold' ? 'Holding...' : 'Hold Launch'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={Boolean(decisionBusy)}
                      onClick={() => void handleOwnerAction('extend_1h')}
                      className="btn-surface inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45"
                    >
                      <Clock className="w-3.5 h-3.5 text-sky-300" />
                      <span>+1 Hour</span>
                    </button>

                    <button
                      type="button"
                      disabled={Boolean(decisionBusy)}
                      onClick={() => void handleOwnerAction('restart_4h')}
                      className="btn-surface inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45"
                    >
                      <RotateCcw className="w-3.5 h-3.5 text-amber-300" />
                      <span>Restart 4h</span>
                    </button>
                  </div>

                  {decisionMsg && (
                    <p className="text-[11px] font-medium text-emerald-300">{decisionMsg}</p>
                  )}
                </div>
              )}
            </div>

            {/* Right 5 Columns: Official Discord Server Hub + Interactive Ideas Board */}
            <div className="lg:col-span-5 flex flex-col gap-4">
              {/* Official Discord Server Showcase Card */}
              <div className="rounded-2xl bg-gradient-to-br from-[#1b2248] via-[#12182d] to-[#0d1222] border border-[#5865F2]/40 p-4 space-y-3 shadow-xl">
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-[#5865F2] text-white flex items-center justify-center shrink-0 shadow-lg shadow-[#5865F2]/30">
                      <DiscordMark className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <h2 className="font-display text-sm sm:text-base font-extrabold text-white">
                        99flip Official Discord
                      </h2>
                      <p className="font-mono-num text-[11px] text-indigo-200 truncate">
                        discord.gg/8MktVrUhY
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleCopyInvite()}
                    className="btn-surface inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {copiedInvite ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                        <span className="text-emerald-300">Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5 text-slate-300" />
                        <span>Copy Invite</span>
                      </>
                    )}
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-200">
                  <div className="rounded-lg bg-black/25 border border-white/[0.06] px-2.5 py-2 flex items-center gap-2">
                    <Ticket className="w-3.5 h-3.5 text-indigo-300 shrink-0" />
                    <span className="truncate">Vault Tickets</span>
                  </div>
                  <div className="rounded-lg bg-black/25 border border-white/[0.06] px-2.5 py-2 flex items-center gap-2">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                    <span className="truncate">Launch Bot Alerts</span>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <a
                    href={inviteUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => playClick()}
                    className="btn-discord flex-1 inline-flex items-center justify-center gap-2 font-bold text-xs px-4 py-2.5 rounded-xl whitespace-nowrap"
                  >
                    <DiscordMark className="w-4 h-4" />
                    <span>Join Discord Server</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>

                  <button
                    type="button"
                    onClick={() => {
                      playClick();
                      onOpenDiscordInfo();
                    }}
                    className="btn-surface inline-flex items-center justify-center px-3.5 py-2.5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {user?.discordId ? 'Linked' : 'Link Account'}
                  </button>
                </div>
              </div>

              {/* Interactive Community Launch Ideas Board */}
              <div className="rounded-2xl bg-[#0e1320] border border-white/[0.08] p-4 flex-1 flex flex-col justify-start gap-3">
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-display text-sm font-bold text-white">
                      Drop Launch Ideas
                    </h2>
                    <span className="font-mono-num text-[11px] text-slate-400">
                      {ideas.length} {ideas.length === 1 ? 'idea' : 'ideas'}
                    </span>
                  </div>

                  <form onSubmit={handleIdeaSubmit} className="space-y-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {LAUNCH_IDEA_CATEGORIES.map((cat) => (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => {
                            playClick();
                            setIdeaCategory(cat);
                          }}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                            ideaCategory === cat
                              ? 'bg-sky-500/20 border-sky-400/50 text-sky-200'
                              : 'bg-[#080b14] border-white/[0.07] text-slate-400 hover:text-white'
                          }`}
                        >
                          {cat}
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={ideaText}
                        onChange={(e) => setIdeaText(e.target.value)}
                        maxLength={140}
                        placeholder="Suggest an event, game twist, or reward..."
                        className="flex-1 min-w-0 bg-[#080b14] border border-white/[0.1] focus:border-sky-400 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={ideaBusy || ideaText.trim().length < 3}
                        className="btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>{ideaBusy ? 'Posting...' : 'Drop'}</span>
                      </button>
                    </div>
                  </form>

                  {ideaFeedback && (
                    <p
                      className={`text-[11px] font-medium ${
                        ideaFeedback.ok ? 'text-emerald-300' : 'text-rose-300'
                      }`}
                    >
                      {ideaFeedback.text}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                  {ideas.length === 0 ? (
                    <div className="rounded-xl bg-[#080b14] border border-white/[0.05] px-3 py-4 text-center text-[11px] text-slate-400">
                      <Sparkles className="w-4 h-4 text-amber-300 mx-auto mb-1" />
                      <span>
                        No ideas dropped yet. Suggest features or giveaways for the 4h launch!
                      </span>
                    </div>
                  ) : (
                    ideas.slice(0, 8).map((idea) => (
                      <div
                        key={idea.id}
                        className="rounded-xl bg-[#080b14] border border-white/[0.06] px-3 py-2 flex items-start justify-between gap-2.5"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="text-xs text-slate-100 break-words leading-snug">
                            {idea.text}
                          </p>
                          <p className="text-[10px] text-slate-400 mt-1 flex items-center gap-1.5 flex-wrap">
                            <span className="font-semibold text-sky-300">{idea.category}</span>
                            <span>·</span>
                            <span className="text-slate-300">@{idea.author}</span>
                            <span>·</span>
                            <span className="font-mono-num">
                              {formatRelativeIdeaTime(idea.createdAtMs, nowMs)}
                            </span>
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            playClick();
                            void onVoteIdea(idea.id);
                          }}
                          aria-label={`Upvote idea by ${idea.author}`}
                          className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-mono-num font-bold shrink-0 cursor-pointer transition-colors ${
                            idea.viewerVoted
                              ? 'bg-amber-400/20 border-amber-400/50 text-amber-300'
                              : 'bg-[#101626] border-white/[0.08] text-slate-300 hover:border-white/25'
                          }`}
                        >
                          <ArrowUp className="w-3 h-3" />
                          <span>{idea.votes}</span>
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Pre-Launch Footer */}
      <footer className="max-w-6xl mx-auto w-full pt-4 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
        <span>99flip · 4-Hour Launch Countdown</span>
        <span>Official Discord · discord.gg/8MktVrUhY</span>
      </footer>
    </div>
  );
}
