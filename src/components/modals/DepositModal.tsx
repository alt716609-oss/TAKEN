import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Gamepad2,
  Loader2,
  Lock,
  Mail,
  MessageSquare,
  Search,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type { PetItem, PublicAutoBotStatus, SiteConfig, TradeRequest } from '../../types';
import { DISCORD_INVITE_URL, formatGems } from '../../data/mockData';
import type { DiscordSessionPayload } from '../../lib/discordOAuth';
import {
  DEPOSIT_CHECKING_SECONDS,
  DEPOSIT_MAIL_TIMER_SECONDS,
  canClickDepositDone,
  computeCheckingProgressPercent,
  computeMailTimerProgressPercent,
  formatCountdownClock,
} from '../../lib/depositTimer';
import { filterAndSortRapPets } from '../../lib/arenaMath';
import { lookupRobloxAccount } from '../../lib/robloxAuth';
import { AvatarImage, GemIcon, PetThumbnail } from '../Icons';
import { ModalShell } from './ModalShell';

interface DepositModalProps {
  open: boolean;
  onClose: () => void;
  siteConfig: SiteConfig;
  robloxUsername: string;
  discordId?: string;
  discordUsername?: string;
  discordGuildJoined?: boolean;
  discordGuildJoinError?: string | null;
  liveRapPets: PetItem[];
  userTrades: TradeRequest[];
  onOpenAuth?: () => void;
  onVerifyDiscord?: () => Promise<void>;
  onDiscordSessionConnected?: (payload: DiscordSessionPayload) => Promise<void> | void;
  onRetryGuildJoin?: () => Promise<void>;
  onCreateDepositRequest: (
    items: PetItem[],
    gemAmount: number,
    note: string
  ) => Promise<{ tradeId?: string | null; ticketUrl?: string | null; ticketError?: string | null } | void>;
  onAutoDepositConfirmed?: () => Promise<void> | void;
  onCancelTrade: (tradeId: string) => Promise<void>;
}

const GEM_PRESETS = [
  { label: '10M', value: 10_000_000 },
  { label: '50M', value: 50_000_000 },
  { label: '100M', value: 100_000_000 },
  { label: '500M', value: 500_000_000 },
  { label: '1B', value: 1_000_000_000 },
];

export function DepositModal({
  open,
  onClose,
  siteConfig,
  robloxUsername,
  discordId,
  discordUsername,
  liveRapPets,
  userTrades,
  onOpenAuth,
  onCreateDepositRequest,
  onAutoDepositConfirmed,
  onCancelTrade,
}: DepositModalProps) {
  const [step, setStep] = useState<'select' | 'send' | 'checking' | 'not_found' | 'confirmed'>('select');
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [gemInput, setGemInput] = useState('0');
  const [note, setNote] = useState('');
  const [discordContact, setDiscordContact] = useState(discordUsername || '');
  const [submitting, setSubmitting] = useState(false);
  const [mailSecondsLeft, setMailSecondsLeft] = useState(DEPOSIT_MAIL_TIMER_SECONDS);
  const [checkingSecondsLeft, setCheckingSecondsLeft] = useState(DEPOSIT_CHECKING_SECONDS);
  const [ticketRequestDone, setTicketRequestDone] = useState(false);
  const [copiedUser, setCopiedUser] = useState(false);
  const [holderAvatarUrl, setHolderAvatarUrl] = useState<string>('');
  const [lastTradeId, setLastTradeId] = useState<string | null>(null);
  const [lastTicketUrl, setLastTicketUrl] = useState<string | null>(null);
  const [lastTicketNotice, setLastTicketNotice] = useState<string | null>(null);
  const [autoBotMode, setAutoBotMode] = useState<'auto' | 'manual'>('manual');
  const [botStatus, setBotStatus] = useState<PublicAutoBotStatus | null>(null);
  const [depositMode, setDepositMode] = useState<'auto_choice' | 'auto_mail' | 'auto_trade'>('auto_choice');
  const [copiedServerLink, setCopiedServerLink] = useState(false);

  const holderUsername = siteConfig.holderRobloxUsername?.trim() || 'littlechimp_og';
  const liveServerJoinUrl = botStatus?.joinUrl || botStatus?.tradeServerUrl || siteConfig.tradeServerUrl || '';
  const liveServerDeepLink = botStatus?.deepLinkUrl || null;

  useEffect(() => {
    if (!open) return;
    let active = true;
    if (discordUsername && !discordContact) {
      setDiscordContact(discordUsername);
    }

    const fetchBotMode = () => {
      fetch('/api/bot/public-status', { cache: 'no-store' })
        .then((r) => r.json())
        .then((data) => {
          if (!active || !data) return;
          if (data.mode === 'auto' || data.mode === 'manual') {
            setAutoBotMode(data.mode);
          }
          setBotStatus({
            isOnline: Boolean(data.isOnline),
            mode: data.mode === 'auto' ? 'auto' : 'manual',
            autoApproveDeposits: Boolean(data.autoApproveDeposits),
            autoFulfillWithdrawals: Boolean(data.autoFulfillWithdrawals),
            holderRobloxUsername: String(data.holderRobloxUsername || holderUsername),
            activePlaceId: typeof data.activePlaceId === 'number' ? data.activePlaceId : null,
            activeJobId: typeof data.activeJobId === 'string' ? data.activeJobId : null,
            joinUrl: typeof data.joinUrl === 'string' ? data.joinUrl : null,
            deepLinkUrl: typeof data.deepLinkUrl === 'string' ? data.deepLinkUrl : null,
            tradeServerUrl: typeof data.tradeServerUrl === 'string' ? data.tradeServerUrl : '',
            lastSeenAtMs: typeof data.lastSeenAtMs === 'number' ? data.lastSeenAtMs : null,
          });
        })
        .catch(() => {});
    };
    fetchBotMode();
    const botPoll = window.setInterval(fetchBotMode, 10_000);

    if (siteConfig.holderRobloxUsername) {
      lookupRobloxAccount(siteConfig.holderRobloxUsername)
        .then((result) => {
          if (active && result.ok && typeof result.data.user.avatarUrl === 'string') {
            setHolderAvatarUrl(result.data.user.avatarUrl);
          }
        })
        .catch(() => {});
    }
    return () => {
      active = false;
      window.clearInterval(botPoll);
    };
  }, [open, discordUsername, siteConfig.holderRobloxUsername, holderUsername]);

  const filteredCatalog = useMemo(
    () => filterAndSortRapPets(liveRapPets, search, 'All').slice(0, 60),
    [liveRapPets, search]
  );

  const selectedPets = useMemo(
    () => liveRapPets.filter((p) => selectedIds.includes(p.id)),
    [liveRapPets, selectedIds]
  );

  const selectedTotalRap = selectedPets.reduce((acc, p) => acc + p.value, 0);
  const parsedGems = Math.max(0, Math.round(Number(gemInput) || 0));
  const totalDepositValue = selectedTotalRap + parsedGems;

  const depositTrades = userTrades.filter((t) => t.type === 'deposit');
  const isSignedIn = Boolean(robloxUsername?.trim() || discordId || discordUsername);

  const togglePet = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : prev.length < 15 ? [...prev, id] : prev
    );
  };

  const handleProceedToSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSignedIn || !siteConfig.queueOpen) return;
    if (selectedPets.length === 0 && parsedGems <= 0 && !note.trim()) return;
    setMailSecondsLeft(DEPOSIT_MAIL_TIMER_SECONDS);
    setStep('send');
  };

  const handleConfirmSent = async () => {
    if (!canClickDepositDone(mailSecondsLeft, submitting) || !siteConfig.queueOpen || !isSignedIn) {
      return;
    }
    setSubmitting(true);
    setTicketRequestDone(false);
    setLastTradeId(null);
    setLastTicketUrl(null);
    setLastTicketNotice(null);
    setCheckingSecondsLeft(DEPOSIT_CHECKING_SECONDS);
    setStep('checking');

    const itemsToSubmit = [...selectedPets];
    const gemsToSubmit = parsedGems;
    const cleanContact = discordContact.trim().replace(/^@+/, '');
    const noteToSubmit = [
      note.trim(),
      cleanContact ? `Discord: @${cleanContact}` : '',
    ]
      .filter(Boolean)
      .join(' · ')
      .slice(0, 200);

    try {
      const result = await onCreateDepositRequest(itemsToSubmit, gemsToSubmit, noteToSubmit);
      if (result && typeof result === 'object') {
        setLastTradeId(result.tradeId || null);
        setLastTicketUrl(result.ticketUrl || null);
        setLastTicketNotice(result.ticketError || null);
      }
      setSelectedIds([]);
      setGemInput('0');
      setNote('');
    } catch (err) {
      setLastTicketNotice(
        err instanceof Error ? err.message : 'Please check the Discord server for your ticket.'
      );
    } finally {
      setSubmitting(false);
      setTicketRequestDone(true);
    }
  };

  const resetAndClose = () => {
    setStep('select');
    setDepositMode('auto_choice');
    setMailSecondsLeft(DEPOSIT_MAIL_TIMER_SECONDS);
    setCheckingSecondsLeft(DEPOSIT_CHECKING_SECONDS);
    setTicketRequestDone(false);
    setLastTradeId(null);
    setCopiedUser(false);
    setCopiedServerLink(false);
    onClose();
  };

  const copyHolderUsername = () => {
    navigator.clipboard?.writeText(holderUsername).catch(() => {});
    setCopiedUser(true);
    setTimeout(() => setCopiedUser(false), 2000);
  };

  const copyServerJoinLink = () => {
    if (!liveServerJoinUrl) return;
    navigator.clipboard?.writeText(liveServerJoinUrl).catch(() => {});
    setCopiedServerLink(true);
    setTimeout(() => setCopiedServerLink(false), 2000);
  };

  // 1 minute 15 seconds countdown timer during Step 2 (Mail to holder)
  useEffect(() => {
    if (!open || step !== 'send') return;
    if (mailSecondsLeft <= 0) return;
    const timer = window.setInterval(() => {
      setMailSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [open, step, mailSecondsLeft > 0]);

  // 20-second "Checking..." countdown after clicking Done
  useEffect(() => {
    if (!open || step !== 'checking') return;
    if (checkingSecondsLeft <= 0) {
      if (ticketRequestDone) {
        setStep('not_found');
      }
      return;
    }
    const timer = window.setInterval(() => {
      setCheckingSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [open, step, checkingSecondsLeft, ticketRequestDone]);

  // Poll live ticket status so Auto-Deposit Bot confirmations immediately flip UI to Confirmed
  useEffect(() => {
    if (!open || step !== 'checking' || !lastTradeId) return;
    let cancelled = false;
    const checkStatus = async () => {
      try {
        const res = await fetch(`/api/discord/tickets/status/${encodeURIComponent(lastTradeId)}`, {
          credentials: 'include',
        });
        if (!res.ok || cancelled) return;
        const data = await res.json().catch(() => null);
        if (!cancelled && data?.trade?.status === 'completed') {
          setStep('confirmed');
          void onAutoDepositConfirmed?.();
        }
      } catch {
        // Ignore transient poll error
      }
    };
    const poll = window.setInterval(() => void checkStatus(), 2000);
    return () => {
      cancelled = true;
      window.clearInterval(poll);
    };
  }, [open, step, lastTradeId, onAutoDepositConfirmed]);

  return (
    <ModalShell
      open={open}
      onClose={resetAndClose}
      title="Deposit PS99 Pets or Gems"
      subtitle="Roblox-verified deposit queue — Gems & Pets credit straight to your vault."
      maxWidthClass="max-w-2xl"
    >
      <div className="p-4 sm:p-6 space-y-5">
        {/* 3-Step Deposit Indicator */}
        {isSignedIn && (
          <div className="flex items-center justify-center gap-2 sm:gap-4 pb-1">
            {[
              { n: 1, label: 'Request', active: step === 'select', done: step !== 'select' },
              {
                n: 2,
                label: 'Roblox Trade',
                active: step === 'send' || step === 'checking' || step === 'not_found',
                done: step === 'confirmed',
              },
              { n: 3, label: 'Confirmed', active: step === 'confirmed', done: false },
            ].map((s, idx) => (
              <React.Fragment key={s.n}>
                <div className="flex flex-col items-center gap-1 min-w-[68px]">
                  <span
                    className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-extrabold border transition-colors ${
                      s.done
                        ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                        : s.active
                          ? 'bg-rose-600 border-rose-400 text-white shadow-[0_0_16px_rgba(244,63,94,0.45)]'
                          : 'bg-[#0f1619] border-[#24343c] text-slate-400'
                    }`}
                  >
                    {s.done ? <Check className="w-4 h-4" /> : s.n}
                  </span>
                  <span
                    className={`text-[10px] font-bold uppercase tracking-wider ${
                      s.active ? 'text-white' : s.done ? 'text-emerald-300' : 'text-slate-500'
                    }`}
                  >
                    {s.label}
                  </span>
                </div>
                {idx < 2 && (
                  <div
                    aria-hidden="true"
                    className={`h-[2px] flex-1 max-w-[64px] -mt-4 rounded-full ${
                      s.done ? 'bg-emerald-400/60' : 'bg-[#24343c]'
                    }`}
                  />
                )}
              </React.Fragment>
            ))}
          </div>
        )}

        {!isSignedIn ? (
          <div className="rounded-2xl bg-[#0f1619] border border-emerald-500/35 p-5 sm:p-6 text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-[#5865F2]/15 border border-[#5865F2]/35 flex items-center justify-center mx-auto">
              <MessageSquare className="w-6 h-6 text-[#8c97ff]" />
            </div>
            <div>
              <h3 className="font-display text-lg font-bold text-white">
                Sign In with Discord First
              </h3>
              <p className="text-xs text-slate-400 mt-1.5 max-w-md mx-auto leading-relaxed">
                Sign in with Discord first, then verify your Roblox account in Step 2 so our bot can open trade tickets and credit PS99 Pets or Gems straight to you.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              {onOpenAuth && (
                <button
                  type="button"
                  onClick={() => {
                    resetAndClose();
                    onOpenAuth();
                  }}
                  className="btn-discord text-white text-sm font-extrabold px-6 py-3 rounded-xl inline-flex items-center gap-2 cursor-pointer"
                >
                  <MessageSquare className="w-4 h-4" />
                  <span>Sign In with Discord</span>
                </button>
              )}
              <a
                href={DISCORD_INVITE_URL}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 bg-[#101724] hover:bg-[#172133] border border-slate-700 text-slate-200 text-xs font-semibold px-4 py-3 rounded-xl"
              >
                <span>Discord Server</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        ) : autoBotMode === 'auto' && step === 'select' ? (
          <div className="space-y-4">
            <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/35 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-emerald-300">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                <span>Auto-Deposit Bot is LIVE — No ticket needed!</span>
              </div>
              <span className="text-[11px] font-mono-num text-emerald-200">
                @{holderUsername}
              </span>
            </div>

            {depositMode === 'auto_choice' && (
              <div className="space-y-3">
                <div className="grid sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setDepositMode('auto_mail')}
                    className="text-left rounded-2xl bg-[#080c14] hover:bg-[#101829] border border-amber-500/35 p-4 space-y-2 transition-colors cursor-pointer"
                  >
                    <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-400/35 flex items-center justify-center">
                      <Mail className="w-5 h-5 text-amber-300" />
                    </div>
                    <p className="text-sm font-bold text-white">PS99 Mailbox (Fastest)</p>
                    <p className="text-[11px] text-slate-400 leading-relaxed">
                      Send Gems or Huge+ pets straight to <strong className="text-amber-300">@{holderUsername}</strong>. Balance credits automatically in ~5 seconds.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setDepositMode('auto_trade')}
                    className="text-left rounded-2xl bg-[#080c14] hover:bg-[#101829] border border-sky-500/35 p-4 space-y-2 transition-colors cursor-pointer"
                  >
                    <div className="w-10 h-10 rounded-xl bg-sky-500/15 border border-sky-400/35 flex items-center justify-center">
                      <Gamepad2 className="w-5 h-5 text-sky-300" />
                    </div>
                    <p className="text-sm font-bold text-white">In-Game Trade</p>
                    <p className="text-[11px] text-slate-400 leading-relaxed">
                      Join <strong className="text-sky-300">@{holderUsername}</strong>&apos;s live server and trade directly. Auto-accepts &amp; credits instantly.
                    </p>
                  </button>
                </div>

                <div className="rounded-xl bg-[#080c14] border border-white/[0.06] px-3.5 py-2.5 text-[11px] text-slate-400 text-center">
                  Only <strong className="text-white">Huge, Titanic, and Gargantuan</strong> pets + <strong className="text-white">Gems</strong> are accepted.
                </div>
              </div>
            )}

            {depositMode === 'auto_mail' && (
              <div className="space-y-4">
                <button
                  type="button"
                  onClick={() => setDepositMode('auto_choice')}
                  className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Choose another method</span>
                </button>
                <div className="rounded-2xl bg-[#080c14] border border-amber-500/35 p-5 text-center space-y-3">
                  <div className="w-12 h-12 rounded-2xl bg-amber-500/15 border border-amber-400/35 flex items-center justify-center mx-auto">
                    <Mail className="w-6 h-6 text-amber-300" />
                  </div>
                  <h3 className="font-display text-lg font-bold text-white">
                    Mail to @{holderUsername}
                  </h3>
                  <p className="text-xs text-slate-300 max-w-md mx-auto leading-relaxed">
                    Send <strong className="text-white">Gems</strong> or <strong className="text-white">Huge, Titanic, or Gargantuan</strong> pets in Pet Simulator 99 Mailbox directly to <strong className="text-amber-300">@{holderUsername}</strong>. Your vault balance updates automatically in ~5 seconds!
                  </p>
                  <button
                    type="button"
                    onClick={copyHolderUsername}
                    className="inline-flex items-center gap-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs px-5 py-2.5 rounded-xl cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>{copiedUser ? 'Copied!' : `Copy @${holderUsername}`}</span>
                  </button>
                </div>
              </div>
            )}

            {depositMode === 'auto_trade' && (
              <div className="space-y-4">
                <button
                  type="button"
                  onClick={() => setDepositMode('auto_choice')}
                  className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Choose another method</span>
                </button>
                <div className="rounded-2xl bg-[#080c14] border border-sky-500/35 p-5 text-center space-y-3.5">
                  <div className="w-12 h-12 rounded-2xl bg-sky-500/15 border border-sky-400/35 flex items-center justify-center mx-auto">
                    <Gamepad2 className="w-6 h-6 text-sky-300" />
                  </div>
                  <div>
                    <h3 className="font-display text-lg font-bold text-white">
                      Join @{holderUsername}&apos;s Live Server
                    </h3>
                    <p className="text-xs text-slate-300 mt-1 max-w-md mx-auto leading-relaxed">
                      Join the exact PS99 server where the Auto-Bot is standing, send a trade to <strong className="text-amber-300">@{holderUsername}</strong>, place your <strong className="text-white">Huge+ pets or Gems</strong>, and click Ready.
                    </p>
                  </div>

                  {botStatus?.activeJobId && (
                    <div className="inline-flex items-center gap-2 rounded-lg bg-[#0f1619] border border-[#24343c] px-3 py-1 text-[11px] font-mono-num text-emerald-300">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                      <span>Live Server · {botStatus.activeJobId.slice(0, 8)}...</span>
                    </div>
                  )}

                  {liveServerJoinUrl ? (
                    <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                      <a
                        href={liveServerJoinUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-2 bg-sky-500 hover:bg-sky-400 text-slate-950 font-extrabold text-xs px-5 py-2.5 rounded-xl"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Join Bot&apos;s Server Now</span>
                      </a>
                      {liveServerDeepLink && (
                        <a
                          href={liveServerDeepLink}
                          className="inline-flex items-center gap-1.5 bg-[#101724] hover:bg-[#172133] border border-sky-500/40 text-sky-300 text-xs font-semibold px-4 py-2.5 rounded-xl"
                        >
                          <Gamepad2 className="w-3.5 h-3.5" />
                          <span>Launch Roblox App</span>
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={copyServerJoinLink}
                        className="inline-flex items-center gap-1.5 bg-[#101724] hover:bg-[#172133] border border-slate-700 text-slate-200 text-xs font-semibold px-4 py-2.5 rounded-xl cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span>{copiedServerLink ? 'Link Copied!' : 'Copy Link'}</span>
                      </button>
                    </div>
                  ) : (
                    <div className="rounded-xl bg-amber-500/10 border border-amber-500/35 px-4 py-2.5 text-xs text-amber-200">
                      Waiting for the bot&apos;s next heartbeat (~12s)... You can also join <strong className="text-white">@{holderUsername}</strong> directly on Roblox.
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        ) : (
          <>
            {step === 'select' && (
              <>
                {/* Official Holder + Roblox Account Banner */}
                <div className="rounded-xl bg-[#0f1619] border border-[#24343c] p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <AvatarImage
                      src={holderAvatarUrl}
                      username={siteConfig.holderRobloxUsername}
                      sizeClass="w-11 h-11"
                    />
                    <div>
                      <p className="text-xs font-bold text-white">
                        Official Holder:{' '}
                        <span className="text-amber-300 font-mono-num">
                          @{siteConfig.holderRobloxUsername}
                        </span>
                      </p>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        Depositing as <span className="text-emerald-300 font-semibold">@{robloxUsername || discordUsername}</span>
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className={`inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-lg border ${
                        autoBotMode === 'auto'
                          ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-300'
                          : 'bg-amber-500/12 border-amber-500/35 text-amber-300'
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          autoBotMode === 'auto' ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'
                        }`}
                      />
                      {autoBotMode === 'auto' ? 'Auto-Deposit Online' : 'Manual Mode (Ticket)'}
                    </span>
                    <span
                      className={`text-[11px] font-bold px-2.5 py-1 rounded-lg border ${
                        siteConfig.queueOpen
                          ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                          : 'bg-rose-500/10 border-rose-500/30 text-rose-400'
                      }`}
                    >
                      {siteConfig.queueOpen ? 'Queue Open' : 'Queue Paused'}
                    </span>
                    <a
                      href={DISCORD_INVITE_URL}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 bg-[#141a30] hover:bg-[#1b2342] border border-[#5865F2]/40 text-[#9aa8ff] text-xs font-semibold px-3 py-1.5 rounded-lg"
                    >
                      <MessageSquare className="w-3 h-3" />
                      <span>Discord</span>
                    </a>
                    {siteConfig.tradeServerUrl && (
                      <a
                        href={siteConfig.tradeServerUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold px-3 py-1.5 rounded-lg"
                      >
                        <span>Join Server</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                </div>

                <form onSubmit={handleProceedToSend} className="space-y-4">
                  {/* Gems Deposit Input */}
                  <div className="rounded-xl bg-[#0f1619] border border-[#24343c] p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-bold text-white flex items-center gap-1.5">
                        <GemIcon className="w-3.5 h-3.5" />
                        <span>Deposit PS99 Gems (Diamonds)</span>
                      </label>
                      {parsedGems > 0 && (
                        <span className="font-mono-num text-xs font-bold text-sky-400">
                          +{formatGems(parsedGems)} Gems
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="number"
                        min={0}
                        value={gemInput}
                        onChange={(e) => setGemInput(e.target.value)}
                        placeholder="Enter Gem amount (e.g. 50000000)..."
                        className="flex-1 min-w-[160px] bg-[#101724] border border-slate-700 rounded-xl px-3.5 py-2 text-xs font-mono-num text-white focus:outline-none focus:border-sky-500"
                      />
                      {GEM_PRESETS.map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => setGemInput(String(preset.value))}
                          className="px-2.5 py-2 rounded-lg bg-[#101724] border border-slate-700 hover:border-sky-500 text-xs font-mono-num font-bold text-slate-300 hover:text-white cursor-pointer"
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Select Pets from Live Big Games Catalog */}
                  <div className="flex items-center justify-between gap-3">
                    <label className="text-xs font-bold text-white">
                      Or Select PS99 Pets to Deposit (Optional)
                    </label>
                    {totalDepositValue > 0 && (
                      <span className="inline-flex items-center gap-1 text-xs font-mono-num font-bold text-sky-400">
                        <GemIcon className="w-3.5 h-3.5" />
                        Total: {formatGems(totalDepositValue)}
                      </span>
                    )}
                  </div>

                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder={`Search all ${liveRapPets.length.toLocaleString()} PS99 pets (Huge, Titanic, Golden...)`}
                      className="w-full bg-[#0f1619] border border-[#24343c] rounded-xl pl-8 pr-3 py-2 text-xs text-white focus:outline-none focus:border-sky-500"
                    />
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-44 overflow-y-auto pr-1">
                    {filteredCatalog.map((pet) => {
                      const selected = selectedIds.includes(pet.id);
                      return (
                        <button
                          key={pet.id}
                          type="button"
                          onClick={() => togglePet(pet.id)}
                          className={`p-2.5 rounded-xl border text-left flex items-center gap-2.5 cursor-pointer transition-colors ${
                            selected
                              ? 'bg-rose-500/15 border-rose-500'
                              : 'bg-[#080c14] border-slate-800 hover:border-slate-700'
                          }`}
                        >
                          <PetThumbnail pet={pet} sizeClass="w-9 h-9" />
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-semibold text-white truncate">{pet.name}</p>
                            <p className="font-mono-num text-[11px] text-amber-300">
                              {formatGems(pet.value)}
                            </p>
                          </div>
                          {selected && <Check className="w-3.5 h-3.5 text-rose-400 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      type="text"
                      value={discordContact}
                      onChange={(e) => setDiscordContact(e.target.value)}
                      maxLength={40}
                      placeholder="Your Discord @username (Optional)"
                      className="w-full bg-[#0f1619] border border-[#24343c] rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-sky-500"
                    />
                    <input
                      type="text"
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      maxLength={140}
                      placeholder="Note (e.g. 'Sent via PS99 Mailbox')..."
                      className="w-full bg-[#0f1619] border border-[#24343c] rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-sky-500"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={
                      !siteConfig.queueOpen ||
                      (selectedPets.length === 0 && parsedGems <= 0 && note.trim().length === 0)
                    }
                    className="w-full btn-crimson disabled:opacity-40 text-white font-extrabold text-sm py-3 rounded-xl flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <span>
                      {siteConfig.queueOpen
                        ? 'Deposit Selected Items'
                        : 'Trade Queue Currently Paused'}
                    </span>
                  </button>
                </form>
              </>
            )}

            {step === 'send' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => setStep('select')}
                    className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Back to selection</span>
                  </button>

                  <div
                    data-testid="deposit-mail-timer"
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border font-mono-num text-xs font-extrabold ${
                      mailSecondsLeft <= 0
                        ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                        : 'bg-amber-500/15 border-amber-500/45 text-amber-300'
                    }`}
                  >
                    {mailSecondsLeft > 0 ? (
                      <Lock className="w-3.5 h-3.5" />
                    ) : (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {mailSecondsLeft > 0
                        ? `Done unlocks in ${formatCountdownClock(mailSecondsLeft)}`
                        : '00:00 — Ready to Click Done'}
                    </span>
                  </div>
                </div>

                {/* Live 1:15 Unlock Progress Bar */}
                <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full transition-all duration-1000 ${
                      mailSecondsLeft <= 0 ? 'bg-emerald-400' : 'bg-amber-400'
                    }`}
                    style={{
                      width: `${Math.max(2, computeMailTimerProgressPercent(mailSecondsLeft))}%`,
                    }}
                  />
                </div>

                <div className="rounded-2xl bg-[#080c14] border border-amber-500/40 p-5 flex flex-col items-center text-center space-y-3">
                  <AvatarImage
                    src={holderAvatarUrl}
                    username={holderUsername}
                    sizeClass="w-20 h-20"
                  />
                  <div>
                    <p className="text-xs font-semibold text-amber-300 uppercase tracking-wider">
                      Step 2 · Mail in Pet Simulator 99 (1:15 Wait)
                    </p>
                    <h3 className="font-display text-lg font-bold text-white mt-1">
                      Mail your item to @{holderUsername}
                    </h3>
                    <p className="text-xs text-slate-400 mt-1 max-w-md leading-relaxed">
                      Open Pet Simulator 99 and mail your{' '}
                      {selectedPets.length > 0 && (
                        <strong className="text-white">{selectedPets.length} pet(s)</strong>
                      )}
                      {selectedPets.length > 0 && parsedGems > 0 && ' and '}
                      {parsedGems > 0 && (
                        <strong className="text-white">{formatGems(parsedGems)} Gems</strong>
                      )}
                      {selectedPets.length === 0 && parsedGems <= 0 && (
                        <strong className="text-white">item(s)</strong>
                      )}{' '}
                      via the <strong className="text-white">PS99 Mailbox</strong> to{' '}
                      <strong className="text-amber-300">@{holderUsername}</strong>. Wait for the{' '}
                      <strong className="text-sky-300">1:15 timer</strong> to finish, then click{' '}
                      <strong className="text-white">Done</strong>.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={copyHolderUsername}
                      className="inline-flex items-center gap-1.5 bg-[#101724] hover:bg-[#172133] border border-slate-700 text-xs font-semibold text-white px-3.5 py-2 rounded-xl cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5 text-sky-400" />
                      <span>{copiedUser ? 'Copied!' : `Copy ${holderUsername}`}</span>
                    </button>
                    {siteConfig.tradeServerUrl && (
                      <a
                        href={siteConfig.tradeServerUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold px-3.5 py-2 rounded-xl"
                      >
                        <span>Join Trade Server</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                </div>

                {mailSecondsLeft > 0 ? (
                  <div className="rounded-xl bg-amber-500/10 border border-amber-500/40 p-3.5 flex items-start gap-2.5 text-xs text-amber-200/95">
                    <Clock className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    <span>
                      <strong className="text-amber-300">Beware of fake accounts:</strong> double-check the exact spelling of{' '}
                      <strong className="text-white">@{holderUsername}</strong> and include{' '}
                      <strong className="text-white">@{robloxUsername || discordUsername}</strong> in your PS99 mail note. <strong>Done</strong> unlocks in{' '}
                      <strong className="font-mono-num text-white">{formatCountdownClock(mailSecondsLeft)}</strong>.
                    </span>
                  </div>
                ) : (
                  <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/35 p-3.5 flex items-start gap-2.5 text-xs text-emerald-200">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span>
                      The <strong>1:15</strong> timer is complete! Click <strong>Done</strong> below to check the PS99 Mailbox and open your private Discord ticket.
                    </span>
                  </div>
                )}

                <button
                  type="button"
                  data-testid="deposit-done-btn"
                  disabled={!canClickDepositDone(mailSecondsLeft, submitting)}
                  onClick={handleConfirmSent}
                  className="w-full bg-[#e11d48] hover:bg-[#f43f5e] disabled:bg-slate-800 disabled:text-slate-400 disabled:border disabled:border-slate-700 disabled:cursor-not-allowed text-white font-semibold text-sm py-3 rounded-xl flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  {submitting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : mailSecondsLeft > 0 ? (
                    <Lock className="w-4 h-4" />
                  ) : (
                    <Mail className="w-4 h-4" />
                  )}
                  <span>
                    {mailSecondsLeft > 0
                      ? `Wait ${formatCountdownClock(mailSecondsLeft)} to Click Done`
                      : `Done — I Mailed It to @${holderUsername}`}
                  </span>
                </button>
              </div>
            )}

            {step === 'checking' && (
              <div
                data-testid="deposit-checking-panel"
                className="rounded-2xl bg-[#080c14] border border-sky-500/35 p-6 text-center space-y-4"
              >
                <div className="w-14 h-14 rounded-2xl bg-sky-500/15 border border-sky-500/35 flex items-center justify-center mx-auto">
                  <Loader2 className="w-7 h-7 text-sky-400 animate-spin" />
                </div>
                <div className="space-y-1.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-sky-400">
                    Checking Deposit · {checkingSecondsLeft}s
                  </p>
                  <h3 className="font-display text-lg font-bold text-white">
                    Checking PS99 Mailbox...
                  </h3>
                  <p className="text-xs text-slate-400 max-w-md mx-auto leading-relaxed">
                    {checkingSecondsLeft > 13
                      ? `Scanning incoming mailbox items sent to @${holderUsername}...`
                      : checkingSecondsLeft > 6
                        ? 'Verifying item details and checking pending mail delivery...'
                        : 'Finalizing mailbox lookup & syncing with Owner ticket queue...'}
                  </p>
                </div>

                <div className="max-w-sm mx-auto space-y-1.5">
                  <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-sky-500 to-emerald-400 transition-all duration-1000"
                      style={{
                        width: `${Math.max(5, computeCheckingProgressPercent(checkingSecondsLeft))}%`,
                      }}
                    />
                  </div>
                  <p className="text-[11px] font-mono-num text-slate-400">
                    {computeCheckingProgressPercent(checkingSecondsLeft)}% · Please wait ({checkingSecondsLeft}s remaining)
                  </p>
                </div>
              </div>
            )}

            {step === 'not_found' && (
              <div
                data-testid="deposit-not-found-panel"
                className="rounded-2xl bg-[#080c14] border border-rose-500/40 p-6 text-center space-y-4"
              >
                <div className="w-12 h-12 rounded-2xl bg-rose-500/15 border border-rose-500/35 flex items-center justify-center mx-auto">
                  <AlertCircle className="w-6 h-6 text-rose-400" />
                </div>
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-rose-400">
                    Error · Manual Owner Verification Ready
                  </p>
                  <h3 className="font-display text-lg font-bold text-white mt-1">
                    Couldn&apos;t Find the Item You Deposited
                  </h3>
                  <p className="text-xs text-slate-300 mt-2 max-w-md mx-auto leading-relaxed">
                    Error: Couldn&apos;t find the item you deposited. Please check the Discord server — I&apos;ve already made a ticket for you and the owners will instantly check it out!
                  </p>
                </div>

                {lastTicketNotice && (
                  <p className="text-[11px] text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-lg px-3 py-2">
                    Ticket note: {lastTicketNotice}
                  </p>
                )}

                <div className="rounded-xl bg-[#101724] border border-slate-800 p-4 space-y-2.5">
                  <p className="text-xs text-slate-300 flex items-center justify-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>
                      {lastTicketUrl
                        ? 'Your private Discord deposit ticket is open and the owners have been pinged!'
                        : 'Your deposit ticket has been queued for the owners in Discord!'}
                    </span>
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2.5">
                    <a
                      href={lastTicketUrl || DISCORD_INVITE_URL}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-2 bg-[#5865F2] hover:bg-[#6975ff] text-white text-xs font-semibold px-4 py-2.5 rounded-xl"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>{lastTicketUrl ? 'Open My Discord Ticket' : 'Check Discord Server'}</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                    <button
                      type="button"
                      onClick={() => {
                        setMailSecondsLeft(DEPOSIT_MAIL_TIMER_SECONDS);
                        setStep('select');
                      }}
                      className="bg-[#172133] hover:bg-[#1f2d45] border border-slate-700 text-slate-200 text-xs font-semibold px-4 py-2.5 rounded-xl cursor-pointer"
                    >
                      Back to Deposits
                    </button>
                  </div>
                </div>
              </div>
            )}

            {step === 'confirmed' && (
              <div
                data-testid="deposit-confirmed-panel"
                className="rounded-2xl bg-[#080c14] border border-emerald-500/45 p-6 text-center space-y-4"
              >
                <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-6 h-6 text-emerald-400" />
                </div>
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-400">
                    Verified · Credited to Your Vault
                  </p>
                  <h3 className="font-display text-lg font-bold text-white mt-1">
                    Deposit Confirmed Automatically!
                  </h3>
                  <p className="text-xs text-slate-300 mt-1.5 max-w-md mx-auto leading-relaxed">
                    Your PS99 items or Gems were verified by the Auto-Deposit Bot and added directly to your 99flip vault balance.
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={resetAndClose}
                    className="btn-emerald text-slate-950 text-xs font-extrabold px-5 py-2.5 rounded-xl cursor-pointer"
                  >
                    Done &amp; Play
                  </button>
                </div>
              </div>
            )}
          </>
        )}

        {/* Live Deposit Queue Status */}
        {depositTrades.length > 0 && (
          <div className="pt-3 border-t border-slate-800 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold text-slate-300">Your Deposit Requests</h3>
              <a
                href={DISCORD_INVITE_URL}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-400 hover:text-sky-300"
              >
                <ShieldCheck className="w-3 h-3" />
                <span>Discord Server</span>
              </a>
            </div>
            <div className="space-y-2 max-h-40 overflow-y-auto">
              {depositTrades.map((t) => {
                const petVal = t.items.reduce((a, p) => a + p.value, 0);
                const summaryParts: string[] = [];
                if (t.items.length > 0) summaryParts.push(`${t.items.length} pet(s) (${formatGems(petVal)} RAP)`);
                if (t.gemAmount > 0) summaryParts.push(`${formatGems(t.gemAmount)} Gems`);
                const summary = summaryParts.length > 0 ? summaryParts.join(' + ') : t.note || 'Custom Deposit Request';

                return (
                  <div
                    key={t.id}
                    className="rounded-xl bg-[#0f1619] border border-[#24343c] px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-white truncate">{summary}</p>
                      <p className="text-[11px] text-slate-400">
                        {t.createdAtText} · Holder @{siteConfig.holderRobloxUsername}
                        {t.handledVia === 'discord' ? ' · Confirmed via Discord' : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold uppercase ${
                          t.status === 'completed'
                            ? 'bg-emerald-500/15 text-emerald-400'
                            : t.status === 'in_trade'
                              ? 'bg-sky-500/15 text-sky-400'
                              : t.status === 'declined'
                                ? 'bg-rose-500/15 text-rose-400'
                                : 'bg-amber-500/15 text-amber-400'
                        }`}
                      >
                        {t.status === 'pending' && <Clock className="w-3 h-3" />}
                        {t.status === 'declined' && <XCircle className="w-3 h-3" />}
                        {t.status.replace('_', ' ')}
                      </span>
                      {t.status === 'pending' && (
                        <button
                          type="button"
                          onClick={() => onCancelTrade(t.id)}
                          className="text-[11px] text-slate-400 hover:text-rose-400 cursor-pointer"
                        >
                          Cancel
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </ModalShell>
  );
}
