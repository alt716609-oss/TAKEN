import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Gamepad2,
  Loader2,
  Lock,
  MessageSquare,
  RefreshCw,
  ShieldCheck,
  Ticket,
} from 'lucide-react';
import { DISCORD_INVITE_URL } from '../../data/mockData';
import {
  prepareDirectDiscordTabFlow,
  type DiscordSessionPayload,
} from '../../lib/discordOAuth';
import {
  lookupRobloxAccount,
  setRobloxSessionToken,
  verifyRobloxBioRequest,
  type RobloxSessionPayload,
} from '../../lib/robloxAuth';
import { playClick } from '../../lib/soundFx';
import { AvatarImage } from '../Icons';
import { RobloxBioGuide } from '../RobloxBioGuide';
import { ModalShell } from './ModalShell';

interface LookedUpUser {
  id: number;
  name: string;
  displayName: string;
  hasVerifiedBadge: boolean;
  created: string | null;
  avatarUrl: string | null;
}

interface DiagnosticItem {
  endpoint: string;
  status: number;
  bioReturned: boolean;
  note: string;
}

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  isSignedIn: boolean;
  discordUsername?: string | null;
  discordAvatarUrl?: string | null;
  discordGuildJoined?: boolean;
  discordGuildJoinStatus?: 'joined' | 'already_member' | 'skipped' | 'error';
  discordGuildJoinError?: string | null;
  robloxId?: number;
  robloxUsername?: string | null;
  isRobloxVerified?: boolean;
  verificationMethod?: string;
  onDiscordSignIn?: () => Promise<void>;
  onDiscordSessionConnected?: (payload: DiscordSessionPayload) => Promise<void> | void;
  onRobloxBioSignIn: (payload: RobloxSessionPayload) => Promise<void>;
  onRetryGuildJoin?: () => Promise<void>;
  onLinkRoblox: (data: {
    robloxId: number;
    robloxUsername: string;
    displayName: string;
    avatarUrl: string;
    isVerified: boolean;
    verificationMethod: string;
  }) => Promise<void>;
}

export function AuthModal({
  open,
  onClose,
  isSignedIn,
  discordUsername,
  discordAvatarUrl,
  discordGuildJoined,
  discordGuildJoinStatus,
  discordGuildJoinError,
  robloxId,
  robloxUsername,
  isRobloxVerified,
  verificationMethod,
  onDiscordSignIn,
  onDiscordSessionConnected,
  onRetryGuildJoin,
  onLinkRoblox,
}: AuthModalProps) {
  const [showSafestDetails, setShowSafestDetails] = useState(false);

  // Step 1: Discord OAuth state
  const [discordLoading, setDiscordLoading] = useState(false);
  const [discordError, setDiscordError] = useState<string | null>(null);
  const [retryingJoin, setRetryingJoin] = useState(false);
  const [directTabHref, setDirectTabHref] = useState<string | null>(null);
  const tabFlowRef = useRef<{ href: string; startPolling: () => void; stop: () => void } | null>(
    null
  );

  // Step 2: Roblox Bio Verification state (only shown after Discord is verified)
  const [usernameInput, setUsernameInput] = useState('');
  const [loadingLookup, setLoadingLookup] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [savingLink, setSavingLink] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorReason, setErrorReason] = useState<'hidden' | 'tagged' | 'not_found' | null>(null);
  const [lookedUp, setLookedUp] = useState<LookedUpUser | null>(null);
  const [challengeCode, setChallengeCode] = useState<string>('');
  const [challengeToken, setChallengeToken] = useState<string>('');
  const [copied, setCopied] = useState(false);
  const [diagnostics, setDiagnostics] = useState<DiagnosticItem[]>([]);
  const [bioHiddenNotice, setBioHiddenNotice] = useState<string | null>(null);
  const [verifiedNotice, setVerifiedNotice] = useState<{
    username: string;
    robloxId: number;
    avatarUrl?: string;
  } | null>(null);

  const discordConnected = Boolean(discordUsername);
  const robloxLinked = Boolean(isRobloxVerified && robloxId && robloxId > 0);
  const activeStep: 1 | 2 | 3 = !discordConnected ? 1 : !robloxLinked ? 2 : 3;

  useEffect(() => {
    if (!open || discordConnected) {
      if (tabFlowRef.current) {
        tabFlowRef.current.stop();
        tabFlowRef.current = null;
      }
      setDirectTabHref(null);
      return;
    }

    let cancelled = false;
    void prepareDirectDiscordTabFlow((payload) => {
      if (cancelled) return;
      setDiscordError(null);
      void onDiscordSessionConnected?.(payload);
    }).then((flow) => {
      if (cancelled) {
        flow.stop();
        return;
      }
      tabFlowRef.current = flow;
      setDirectTabHref(flow.href);
    });

    return () => {
      cancelled = true;
      if (tabFlowRef.current) {
        tabFlowRef.current.stop();
        tabFlowRef.current = null;
      }
    };
  }, [open, discordConnected, onDiscordSessionConnected]);

  const handleReset = () => {
    setLookedUp(null);
    setChallengeCode('');
    setChallengeToken('');
    setError(null);
    setErrorReason(null);
    setDiagnostics([]);
    setBioHiddenNotice(null);
  };

  const handleCloseModal = () => {
    setVerifiedNotice(null);
    setDiscordError(null);
    handleReset();
    onClose();
  };

  const handleDiscordClick = async () => {
    if (!onDiscordSignIn || discordLoading) return;
    playClick();
    setDiscordError(null);
    setDiscordLoading(true);
    try {
      await onDiscordSignIn();
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Could not start Discord sign in. Please try again.';
      setDiscordError(msg);
      tabFlowRef.current?.startPolling();
    } finally {
      setDiscordLoading(false);
    }
  };

  const handleRetryJoin = async () => {
    if (!onRetryGuildJoin || retryingJoin) return;
    playClick();
    setRetryingJoin(true);
    try {
      await onRetryGuildJoin();
    } finally {
      setRetryingJoin(false);
    }
  };

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    playClick();
    setError(null);
    setErrorReason(null);
    setBioHiddenNotice(null);
    setDiagnostics([]);
    setLoadingLookup(true);
    try {
      const result = await lookupRobloxAccount(usernameInput);
      if (result.ok === false) {
        setError(result.error);
        return;
      }
      setLookedUp(result.data.user);
      setChallengeCode(result.data.challengeCode);
      setChallengeToken(result.data.challengeToken || '');
    } finally {
      setLoadingLookup(false);
    }
  };

  const handleVerifyBio = async () => {
    if (!lookedUp || !discordConnected) return;
    playClick();
    setVerifying(true);
    setError(null);
    setErrorReason(null);
    setBioHiddenNotice(null);
    try {
      const result = await verifyRobloxBioRequest({
        userId: lookedUp.id,
        challengeCode,
        challengeToken: challengeToken || undefined,
        signIn: false,
      });
      if (result.ok === false) {
        setError(result.error);
        return;
      }
      const data = result.data;
      if (Array.isArray(data.diagnostics)) {
        setDiagnostics(data.diagnostics);
      }

      if (data.verified) {
        setSavingLink(true);
        if (typeof data.sessionToken === 'string' && data.sessionToken) {
          setRobloxSessionToken(data.sessionToken);
        }
        await onLinkRoblox({
          robloxId: lookedUp.id,
          robloxUsername: lookedUp.name,
          displayName: lookedUp.displayName,
          avatarUrl: lookedUp.avatarUrl || '',
          isVerified: true,
          verificationMethod: `Verified (${data.method})`,
        });
        const verifiedSummary = {
          username: lookedUp.name,
          robloxId: lookedUp.id,
          avatarUrl: lookedUp.avatarUrl || undefined,
        };
        setSavingLink(false);
        handleReset();
        setVerifiedNotice(verifiedSummary);
        return;
      }

      if (data.reason === 'BIO_HIDDEN_BY_ROBLOX_2026_API') {
        setErrorReason('hidden');
        setBioHiddenNotice(
          data.message ||
            'Your Roblox bio is private right now. Follow Picture 1 below to set Visibility / About to Everyone, or link via lookup.'
        );
      } else if (data.reason === 'BIO_TAGGED_BY_ROBLOX') {
        setErrorReason('tagged');
        setError(
          data.message ||
            'Roblox filtered part of your bio into "###". Clear old bio text first, tap "New Phrase", paste ONLY those plain words, and click Save.'
        );
      } else {
        setErrorReason('not_found');
        setError(
          data.message ||
            data.error ||
            'Phrase not found in your Roblox bio yet. Make sure your bio visibility is set to Everyone and you clicked Save.'
        );
      }
    } catch {
      setError('Error contacting Roblox Bio Verification API.');
    } finally {
      setVerifying(false);
      setSavingLink(false);
    }
  };

  const handleCopy = () => {
    navigator.clipboard?.writeText(challengeCode).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleRefreshPhrase = async () => {
    if (!lookedUp || loadingLookup) return;
    playClick();
    setError(null);
    setErrorReason(null);
    setLoadingLookup(true);
    try {
      const result = await lookupRobloxAccount(lookedUp.name);
      if (result.ok === false) {
        setError(result.error);
        return;
      }
      setChallengeCode(result.data.challengeCode);
      setChallengeToken(result.data.challengeToken || '');
    } finally {
      setLoadingLookup(false);
    }
  };

  const handleLookupLink = async () => {
    if (!lookedUp || savingLink || !discordConnected) return;
    playClick();
    setSavingLink(true);
    setError(null);
    try {
      await onLinkRoblox({
        robloxId: lookedUp.id,
        robloxUsername: lookedUp.name,
        displayName: lookedUp.displayName,
        avatarUrl: lookedUp.avatarUrl || '',
        isVerified: true,
        verificationMethod: 'Roblox Account Linked',
      });
      const verifiedSummary = {
        username: lookedUp.name,
        robloxId: lookedUp.id,
        avatarUrl: lookedUp.avatarUrl || undefined,
      };
      handleReset();
      setVerifiedNotice(verifiedSummary);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save Roblox link.');
    } finally {
      setSavingLink(false);
    }
  };

  const renderStepBar = () => (
    <div
      data-testid="auth-step-indicator"
      className="grid grid-cols-2 gap-2.5"
    >
      <div
        className={`rounded-xl border px-3 py-2.5 flex items-center gap-2.5 transition-colors ${
          discordConnected
            ? 'bg-emerald-500/10 border-emerald-500/40'
            : 'bg-[#5865F2]/12 border-[#5865F2]/50'
        }`}
      >
        <div
          className={`w-6 h-6 rounded-full text-[11px] font-extrabold flex items-center justify-center shrink-0 ${
            discordConnected
              ? 'bg-emerald-500 text-slate-950'
              : 'bg-[#5865F2] text-white'
          }`}
        >
          {discordConnected ? <Check className="w-3.5 h-3.5" /> : '1'}
        </div>
        <div className="min-w-0">
          <p className="text-[11px] font-extrabold uppercase tracking-wider text-white truncate">
            Step 1 · Discord
          </p>
          <p className="text-[10px] text-slate-300 truncate">
            {discordConnected ? `@${discordUsername}` : 'Required sign-in'}
          </p>
        </div>
      </div>

      <div
        className={`rounded-xl border px-3 py-2.5 flex items-center gap-2.5 transition-colors ${
          robloxLinked
            ? 'bg-emerald-500/10 border-emerald-500/40'
            : discordConnected
              ? 'bg-emerald-500/10 border-emerald-400/45'
              : 'bg-[#0e1319] border-white/[0.08] opacity-75'
        }`}
      >
        <div
          className={`w-6 h-6 rounded-full text-[11px] font-extrabold flex items-center justify-center shrink-0 ${
            robloxLinked
              ? 'bg-emerald-500 text-slate-950'
              : discordConnected
                ? 'bg-emerald-400 text-slate-950'
                : 'bg-slate-800 text-slate-400'
          }`}
        >
          {robloxLinked ? <Check className="w-3.5 h-3.5" /> : '2'}
        </div>
        <div className="min-w-0">
          <p className="text-[11px] font-extrabold uppercase tracking-wider text-white truncate">
            Step 2 · Roblox
          </p>
          <p className="text-[10px] text-slate-300 truncate">
            {robloxLinked ? `@${robloxUsername}` : 'Verify for trade tickets'}
          </p>
        </div>
      </div>
    </div>
  );

  const renderDiscordStep = () => (
    <div data-testid="discord-login-step" className="space-y-4">
      <div className="rounded-2xl bg-[#0b1017] border border-[#5865F2]/30 p-4 sm:p-5 space-y-3">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-xl bg-[#5865F2]/20 border border-[#5865F2]/40 flex items-center justify-center shrink-0">
            <MessageSquare className="w-5 h-5 text-[#8c97ff]" />
          </div>
          <div className="space-y-1">
            <h3 className="font-display text-base font-extrabold text-white">
              Verify with Discord First
            </h3>
            <p className="text-xs text-slate-300 leading-relaxed">
              Discord is the only sign-in method on 99flip. Once connected, you will immediately verify your Roblox account in Step 2 so our bot can open automated trade tickets for you.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 text-[11px] text-slate-300">
          <div className="rounded-lg bg-[#121820] border border-white/[0.06] px-3 py-2 flex items-center gap-2">
            <Ticket className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>Auto deposit &amp; withdraw tickets</span>
          </div>
          <div className="rounded-lg bg-[#121820] border border-white/[0.06] px-3 py-2 flex items-center gap-2">
            <ShieldCheck className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <span>No Roblox password ever needed</span>
          </div>
        </div>
      </div>

      {discordError && (
        <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/35 text-xs text-rose-200 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
          <span>{discordError}</span>
        </div>
      )}

      <button
        type="button"
        data-testid="discord-signin-button"
        onClick={handleDiscordClick}
        disabled={discordLoading}
        className="btn-discord w-full disabled:opacity-60 text-white text-sm font-extrabold py-3.5 rounded-xl flex items-center justify-center gap-2.5 cursor-pointer shadow-lg"
      >
        {discordLoading ? (
          <Loader2 className="w-4 h-4 animate-spin" />
        ) : (
          <MessageSquare className="w-4 h-4" />
        )}
        <span>
          {discordLoading ? 'Connecting to Discord...' : 'Continue with Discord'}
        </span>
      </button>

      {directTabHref && (
        <div className="text-center space-y-1.5">
          <p className="text-[11px] text-slate-400">
            Popup blocked by your browser?
          </p>
          <a
            href={directTabHref}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => tabFlowRef.current?.startPolling()}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[#95a0ff] hover:text-white underline underline-offset-4"
          >
            <span>Open Discord Verification in New Tab</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      )}

      <div className="rounded-xl bg-[#0e1319] border border-white/[0.06] px-3.5 py-2.5 flex items-center gap-2.5 text-[11px] text-slate-400">
        <Gamepad2 className="w-4 h-4 text-slate-500 shrink-0" />
        <span>
          Next step after Discord: <strong className="text-slate-200">Roblox Bio Verification</strong> links your in-game username to your trade tickets.
        </span>
      </div>
    </div>
  );

  const renderRobloxVerificationForm = () =>
    !lookedUp ? (
      <form onSubmit={handleLookup} className="space-y-4">
        <div className="rounded-xl bg-[#0b1017] border border-slate-800 p-3.5 text-xs text-slate-300 leading-relaxed space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <p className="font-bold text-white flex items-center gap-1.5">
              <Gamepad2 className="w-4 h-4 text-emerald-400" />
              <span>
                {robloxLinked
                  ? 'Switch or Re-Verify Roblox Account'
                  : 'Step 2: Verify Your Roblox Account'}
              </span>
            </p>
            <span className="text-[11px] font-semibold text-emerald-400 shrink-0">
              No Password Needed
            </span>
          </div>
          <p className="text-[11px] text-slate-400">
            Enter your Roblox username and paste a 4-word phrase into your public Roblox About / Bio so our Discord bot links your exact Roblox account when opening trade tickets.
          </p>
        </div>

        <div>
          <label
            htmlFor="roblox-username-input"
            className="block text-xs font-semibold text-slate-300 mb-1.5"
          >
            Roblox Username
          </label>
          <input
            id="roblox-username-input"
            type="text"
            value={usernameInput}
            onChange={(e) => setUsernameInput(e.target.value)}
            placeholder="e.g. littlechimp_og"
            required
            className="w-full bg-[#0b1017] border border-slate-700 focus:border-emerald-500 rounded-xl px-4 py-3 text-sm text-white placeholder-slate-500 focus:outline-none"
          />
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={loadingLookup || usernameInput.trim().length < 3}
          className="btn-emerald w-full disabled:opacity-50 text-slate-950 text-sm font-extrabold py-3 rounded-xl flex items-center justify-center gap-2 cursor-pointer"
        >
          {loadingLookup ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Gamepad2 className="w-4 h-4" />
          )}
          <span>
            {loadingLookup ? 'Searching Roblox...' : 'Find My Roblox Account'}
          </span>
        </button>

        <RobloxBioGuide />

        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => {
              playClick();
              setShowSafestDetails((prev) => !prev);
            }}
            aria-expanded={showSafestDetails}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-400 hover:text-emerald-300 cursor-pointer"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>{showSafestDetails ? 'Hide security details' : 'Account security details'}</span>
          </button>
        </div>

        {showSafestDetails && (
          <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-3.5 text-xs text-emerald-100 space-y-1.5 animate-modal-enter">
            <div className="flex items-start gap-2">
              <Lock className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <ul className="text-[11px] text-emerald-100/85 space-y-1 list-disc pl-4">
                <li>Zero Roblox password or cookie ever asked — one-time bio phrase check only.</li>
                <li>Uses filter-safe plain English words so Roblox will not censor them in your bio.</li>
                <li>Clear the phrase from your Roblox bio right after verification finishes.</li>
              </ul>
            </div>
          </div>
        )}
      </form>
    ) : (
      <div className="space-y-4">
        <div className="rounded-xl bg-[#0b1017] border border-slate-800 p-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <AvatarImage
              src={lookedUp.avatarUrl || undefined}
              username={lookedUp.name}
              sizeClass="w-12 h-12"
            />
            <div className="min-w-0">
              <p className="text-sm font-bold text-white truncate">{lookedUp.displayName}</p>
              <p className="text-xs text-slate-400 font-mono-num">
                @{lookedUp.name} · ID {lookedUp.id}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleReset}
            className="text-xs text-sky-400 hover:underline cursor-pointer shrink-0"
          >
            Change
          </button>
        </div>

        <div className="rounded-xl bg-[#0b1017] border border-slate-800 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-white">
              Paste ONLY these 4 plain words into your Roblox About / Bio
            </span>
            <a
              href={`https://www.roblox.com/users/${lookedUp.id}/profile`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs text-sky-400 hover:text-sky-300 shrink-0"
            >
              <span>Open Profile</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 bg-[#121922] border border-slate-700 rounded-xl px-3.5 py-2.5">
            <code className="font-mono-num text-xs font-bold text-sky-300 select-all break-words">
              {challengeCode}
            </code>
            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={handleRefreshPhrase}
                disabled={loadingLookup}
                title="Generate a different safe word phrase"
                className="inline-flex items-center gap-1 text-xs font-semibold text-slate-400 hover:text-white disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingLookup ? 'animate-spin' : ''}`} />
                <span>New Phrase</span>
              </button>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1 text-xs font-semibold text-slate-300 hover:text-white cursor-pointer"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    <span className="text-emerald-400">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="flex items-start gap-2 rounded-lg bg-amber-500/10 border border-amber-500/35 px-3 py-2 text-[11px] text-amber-200 leading-relaxed">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <span>
              <strong className="text-amber-300">Tip:</strong> Clear any old text from your bio before pasting (so Roblox doesn&apos;t tag it with <strong className="text-white">###</strong>), set Bio Visibility to <strong className="text-emerald-300">Everyone</strong>, and remove this phrase after verification.
            </span>
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <RobloxBioGuide
          reason={errorReason}
          challengeCode={challengeCode}
          profileUrl={`https://www.roblox.com/users/${lookedUp.id}/profile`}
        />

        {bioHiddenNotice && (
          <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/35 text-xs text-amber-200 space-y-2.5">
            <div className="flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <p className="leading-relaxed">{bioHiddenNotice}</p>
            </div>
            <button
              type="button"
              onClick={handleLookupLink}
              disabled={savingLink}
              className="w-full bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-bold text-xs py-2.5 rounded-lg transition-colors cursor-pointer"
            >
              {savingLink
                ? 'Linking Account...'
                : `Link @${lookedUp.name} to Discord for Tickets`}
            </button>
          </div>
        )}

        {diagnostics.length > 0 && (
          <div className="rounded-xl bg-[#0b1017] border border-slate-800 p-3 space-y-1.5">
            <p className="text-[11px] font-semibold text-slate-300">
              Roblox API Verification Check
            </p>
            {diagnostics.map((d, i) => (
              <div key={i} className="text-[11px] text-slate-400 flex items-start gap-2">
                <span className="font-mono-num text-slate-500 shrink-0">[{d.status}]</span>
                <span>
                  <strong className="text-slate-300">{d.endpoint}:</strong> {d.note}
                </span>
              </div>
            ))}
          </div>
        )}

        <button
          type="button"
          onClick={handleVerifyBio}
          disabled={verifying || savingLink}
          className="btn-emerald w-full disabled:opacity-50 text-slate-950 text-sm font-extrabold py-3 rounded-xl flex items-center justify-center gap-2 cursor-pointer"
        >
          {verifying || savingLink ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <CheckCircle2 className="w-4 h-4" />
          )}
          <span>
            {verifying ? 'Checking Roblox Bio...' : 'Verify Bio & Link Roblox'}
          </span>
        </button>
      </div>
    );

  const modalTitle = verifiedNotice
    ? 'Discord & Roblox Linked'
    : activeStep === 1
      ? 'Sign In with Discord'
      : activeStep === 2
        ? 'Verify Your Roblox Account'
        : 'Account Verification';

  const modalSubtitle = verifiedNotice
    ? 'You are verified and ready for automatic Discord trade tickets.'
    : activeStep === 1
      ? 'Step 1 of 2: Sign in with Discord. Step 2 links your Roblox account for trade tickets.'
      : activeStep === 2
        ? 'Step 2 of 2: Verify your Roblox account so our bot can create trade tickets for you.'
        : 'Your Discord and Roblox accounts are linked for trade tickets and giveaways.';

  return (
    <ModalShell
      open={open}
      onClose={handleCloseModal}
      title={modalTitle}
      subtitle={modalSubtitle}
      maxWidthClass="max-w-xl"
    >
      <div className="p-4 sm:p-6 space-y-4">
        {!verifiedNotice && renderStepBar()}

        {verifiedNotice ? (
          <div className="space-y-4">
            <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/35 p-4 flex items-center gap-3.5">
              <AvatarImage
                src={verifiedNotice.avatarUrl}
                username={verifiedNotice.username}
                sizeClass="w-12 h-12"
              />
              <div className="min-w-0">
                <p className="text-sm font-bold text-emerald-300 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span className="truncate">
                    @{verifiedNotice.username} Linked to Discord!
                  </span>
                </p>
                <p className="text-xs text-slate-300 mt-0.5 leading-relaxed">
                  Your Discord bot trade tickets will now automatically use @{verifiedNotice.username} for deposits &amp; withdrawals.
                </p>
              </div>
            </div>

            <div className="rounded-xl bg-amber-500/15 border border-amber-400/50 p-4 space-y-2.5">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                <div className="space-y-1 text-xs">
                  <p className="font-bold text-amber-300">
                    Important: Remove the Verification Code from Your Roblox Bio
                  </p>
                  <p className="text-amber-100/90 leading-relaxed">
                    Verification is complete — you can delete those 4 words from your Roblox About / Bio now.
                  </p>
                </div>
              </div>
              <a
                href={`https://www.roblox.com/users/${verifiedNotice.robloxId}/profile`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-300 hover:text-amber-200 underline"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Open Roblox Profile to Clean Up Bio</span>
              </a>
            </div>

            <button
              type="button"
              onClick={() => {
                playClick();
                handleCloseModal();
              }}
              className="btn-emerald w-full text-slate-950 text-sm font-extrabold py-3 rounded-xl cursor-pointer"
            >
              Done — Continue to 99flip
            </button>
          </div>
        ) : !discordConnected ? (
          renderDiscordStep()
        ) : (
          <div className="space-y-4">
            {/* Step 1 completed card */}
            <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/35 px-3.5 py-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <AvatarImage
                  src={discordAvatarUrl || undefined}
                  username={discordUsername || 'Discord'}
                  sizeClass="w-9 h-9 shrink-0"
                />
                <div className="min-w-0">
                  <p className="text-xs font-extrabold text-emerald-300 flex items-center gap-1.5 truncate">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">Discord Verified · @{discordUsername}</span>
                  </p>
                  <p className="text-[11px] text-slate-300 truncate">
                    {discordGuildJoined ||
                    discordGuildJoinStatus === 'joined' ||
                    discordGuildJoinStatus === 'already_member'
                      ? 'Joined official 99flip Discord server'
                      : discordGuildJoinStatus === 'error'
                        ? discordGuildJoinError || 'Could not auto-join server'
                        : 'Ready for automated trade tickets'}
                  </p>
                </div>
              </div>
              {discordGuildJoinStatus === 'error' && onRetryGuildJoin ? (
                <button
                  type="button"
                  onClick={handleRetryJoin}
                  disabled={retryingJoin}
                  className="text-[11px] font-bold text-amber-300 hover:text-amber-200 underline shrink-0 cursor-pointer disabled:opacity-50"
                >
                  {retryingJoin ? 'Joining...' : 'Retry Join'}
                </button>
              ) : (
                <a
                  href={DISCORD_INVITE_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-400 hover:text-sky-300 shrink-0"
                >
                  <span>Server</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>

            {robloxLinked && (
              <div className="px-3.5 py-2.5 rounded-xl bg-[#0b1017] border border-emerald-500/30 text-xs text-emerald-200 flex items-center justify-between gap-2">
                <span className="truncate">
                  Roblox linked: <strong className="text-white">@{robloxUsername}</strong>{' '}
                  <span className="text-slate-400 font-mono-num">({robloxId})</span>
                </span>
                <span className="text-[11px] font-semibold text-emerald-400 shrink-0">
                  {verificationMethod || 'Bio Verified'}
                </span>
              </div>
            )}

            {isSignedIn && renderRobloxVerificationForm()}
          </div>
        )}
      </div>
    </ModalShell>
  );
}
