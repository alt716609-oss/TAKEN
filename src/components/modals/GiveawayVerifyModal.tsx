import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Gift,
  Loader2,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import type { LiveGiveaway, TurnstilePublicConfig, UserProfile } from '../../types';
import { formatGems } from '../../data/mockData';
import {
  checkGiveawayEligibility,
  formatGiveawayPrizeSummary,
  formatGiveawayWagerRequirement,
} from '../../lib/giveawayUtils';
import { ModalShell } from './ModalShell';

declare global {
  interface Window {
    turnstile?: {
      render: (
        container: HTMLElement | string,
        options: {
          sitekey: string;
          theme?: 'dark' | 'light' | 'auto';
          callback?: (token: string) => void;
          'expired-callback'?: () => void;
          'error-callback'?: () => void;
        }
      ) => string;
      reset?: (widgetId?: string) => void;
      remove?: (widgetId?: string) => void;
    };
  }
}

interface GiveawayVerifyModalProps {
  open: boolean;
  onClose: () => void;
  giveaway: LiveGiveaway | null;
  user: UserProfile | null;
  turnstileConfig: TurnstilePublicConfig;
  getAuthHeaders: (extra?: Record<string, string>) => Promise<Record<string, string>>;
  onSubmitJoin: (verification: {
    turnstileToken?: string;
    challengeToken?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
}

const TURNSTILE_SCRIPT_ID = 'cf-turnstile-explicit-script';

export function GiveawayVerifyModal({
  open,
  onClose,
  giveaway,
  user,
  turnstileConfig,
  getAuthHeaders,
  onSubmitJoin,
}: GiveawayVerifyModalProps) {
  const [challengeToken, setChallengeToken] = useState('');
  const [minWaitMs, setMinWaitMs] = useState(900);
  const [loadingChallenge, setLoadingChallenge] = useState(false);
  const [humanChecking, setHumanChecking] = useState(false);
  const [humanChecked, setHumanChecked] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  const widgetContainerRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | null>(null);

  const eligibility = checkGiveawayEligibility(
    giveaway?.minWagerGems || 0,
    user?.totalWagered || 0
  );

  const isCloudflareMode =
    turnstileConfig.mode === 'cloudflare' && Boolean(turnstileConfig.siteKey);

  // Reset state whenever modal opens for a giveaway
  useEffect(() => {
    if (!open || !giveaway) return;
    setChallengeToken('');
    setHumanChecking(false);
    setHumanChecked(false);
    setTurnstileToken('');
    setErrorText(null);
    setSubmitting(false);

    if (isCloudflareMode) {
      let cancelled = false;
      const mountWidget = () => {
        if (cancelled || !widgetContainerRef.current || !window.turnstile) return;
        if (widgetIdRef.current && window.turnstile.remove) {
          try {
            window.turnstile.remove(widgetIdRef.current);
          } catch {
            // Ignore stale widget removal errors
          }
          widgetIdRef.current = null;
        }
        widgetIdRef.current = window.turnstile.render(widgetContainerRef.current, {
          sitekey: turnstileConfig.siteKey || '',
          theme: 'dark',
          callback: (token: string) => {
            if (!cancelled) {
              setTurnstileToken(token);
              setErrorText(null);
            }
          },
          'expired-callback': () => {
            if (!cancelled) setTurnstileToken('');
          },
          'error-callback': () => {
            if (!cancelled) {
              setTurnstileToken('');
              setErrorText('Cloudflare verification failed to load. Please retry.');
            }
          },
        });
      };

      if (window.turnstile) {
        mountWidget();
      } else {
        let script = document.getElementById(TURNSTILE_SCRIPT_ID) as HTMLScriptElement | null;
        if (!script) {
          script = document.createElement('script');
          script.id = TURNSTILE_SCRIPT_ID;
          script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
          script.async = true;
          script.defer = true;
          document.head.appendChild(script);
        }
        const onLoad = () => mountWidget();
        script.addEventListener('load', onLoad);
        return () => {
          cancelled = true;
          script?.removeEventListener('load', onLoad);
          if (widgetIdRef.current && window.turnstile?.remove) {
            try {
              window.turnstile.remove(widgetIdRef.current);
            } catch {
              // Ignore cleanup failure
            }
            widgetIdRef.current = null;
          }
        };
      }

      return () => {
        cancelled = true;
        if (widgetIdRef.current && window.turnstile?.remove) {
          try {
            window.turnstile.remove(widgetIdRef.current);
          } catch {
            // Ignore cleanup failure
          }
          widgetIdRef.current = null;
        }
      };
    }

    // Built-in signed challenge mode
    let active = true;
    setLoadingChallenge(true);
    getAuthHeaders()
      .then((headers) =>
        fetch('/api/giveaway/challenge', {
          credentials: 'include',
          headers,
        })
      )
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!active) return;
        if (!res.ok || !data?.challengeToken) {
          setErrorText(data?.error || 'Could not initialize anti-bot challenge.');
          return;
        }
        setChallengeToken(String(data.challengeToken));
        setMinWaitMs(Math.max(400, Number(data.minWaitMs) || 900));
      })
      .catch(() => {
        if (active) setErrorText('Network error preparing anti-bot check.');
      })
      .finally(() => {
        if (active) setLoadingChallenge(false);
      });

    return () => {
      active = false;
    };
  }, [open, giveaway?.id, isCloudflareMode, turnstileConfig.siteKey]);

  const handleToggleBuiltinHumanCheck = () => {
    if (humanChecked || humanChecking || loadingChallenge || !challengeToken) return;
    setErrorText(null);
    setHumanChecking(true);
    window.setTimeout(() => {
      setHumanChecking(false);
      setHumanChecked(true);
    }, Math.max(950, minWaitMs + 100));
  };

  const canSubmit =
    Boolean(giveaway) &&
    eligibility.eligible &&
    !submitting &&
    (isCloudflareMode ? Boolean(turnstileToken) : Boolean(challengeToken) && humanChecked);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    setSubmitting(true);
    setErrorText(null);
    try {
      const res = await onSubmitJoin(
        isCloudflareMode
          ? { turnstileToken }
          : { challengeToken }
      );
      if (!res.ok) {
        setErrorText(res.error || 'Verification failed. Please try again.');
        if (isCloudflareMode && widgetIdRef.current && window.turnstile?.reset) {
          window.turnstile.reset(widgetIdRef.current);
          setTurnstileToken('');
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  const wagerProgressPct =
    eligibility.requiredGems > 0
      ? Math.min(100, Math.round((eligibility.currentWagered / eligibility.requiredGems) * 100))
      : 100;

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      title="Verify & Enter Giveaway"
      subtitle="Wager requirement check & anti-bot protection"
      maxWidthClass="max-w-md"
    >
      <form onSubmit={handleSubmit} className="p-5 space-y-4">
        {giveaway && (
          <div className="rounded-xl bg-[#080c14] border border-emerald-500/30 p-3.5 space-y-1">
            <div className="flex items-center gap-2 text-xs font-extrabold text-white">
              <Gift className="w-4 h-4 text-emerald-400 shrink-0" />
              <span className="truncate">{giveaway.title || 'Owner Giveaway'}</span>
            </div>
            <p className="text-xs font-bold text-amber-300">
              {formatGiveawayPrizeSummary(giveaway.prizeGems, giveaway.prizePets)}
            </p>
          </div>
        )}

        {/* Wager Requirement Status */}
        <div
          className={`rounded-xl border p-3.5 space-y-2 ${
            eligibility.eligible
              ? 'bg-emerald-500/8 border-emerald-500/30'
              : 'bg-amber-500/10 border-amber-500/35'
          }`}
        >
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-bold text-white flex items-center gap-1.5">
              {eligibility.eligible ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              ) : (
                <Lock className="w-4 h-4 text-amber-400 shrink-0" />
              )}
              <span>{formatGiveawayWagerRequirement(giveaway?.minWagerGems)}</span>
            </span>
            <span
              className={`font-mono-num text-[11px] font-bold ${
                eligibility.eligible ? 'text-emerald-300' : 'text-amber-300'
              }`}
            >
              {eligibility.eligible ? 'Qualified' : 'Locked'}
            </span>
          </div>

          {eligibility.requiredGems > 0 && (
            <div className="space-y-1.5">
              <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className={`h-full transition-all duration-300 ${
                    eligibility.eligible ? 'bg-emerald-400' : 'bg-amber-400'
                  }`}
                  style={{ width: `${wagerProgressPct}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] font-mono-num text-slate-300">
                <span>Your Wagered: {formatGems(eligibility.currentWagered)}</span>
                <span>Required: {formatGems(eligibility.requiredGems)}</span>
              </div>
              {!eligibility.eligible && (
                <p className="text-[11px] text-amber-200">
                  Play Coinflip, Dice Duels, or Jackpot to wager{' '}
                  <strong className="font-mono-num">{formatGems(eligibility.remainingGems)}</strong>{' '}
                  more Gems to unlock this giveaway.
                </p>
              )}
            </div>
          )}
        </div>

        {/* Cloudflare Turnstile / Built-in Human Verification */}
        <div className="rounded-xl bg-[#080c14] border border-white/[0.08] p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-white flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-sky-400" />
              <span>Anti-Bot Human Check</span>
            </span>
            <span className="text-[10px] font-bold uppercase tracking-wider text-sky-300">
              {isCloudflareMode ? 'Cloudflare Turnstile' : 'Signed Security Check'}
            </span>
          </div>

          {isCloudflareMode ? (
            <div className="flex justify-center py-1">
              <div ref={widgetContainerRef} data-testid="turnstile-widget" />
            </div>
          ) : (
            <button
              type="button"
              data-testid="giveaway-human-checkbox"
              disabled={!eligibility.eligible || loadingChallenge || humanChecked || humanChecking}
              onClick={handleToggleBuiltinHumanCheck}
              className={`w-full rounded-xl border px-3.5 py-3 flex items-center justify-between gap-3 transition-colors cursor-pointer disabled:cursor-default ${
                humanChecked
                  ? 'bg-emerald-500/12 border-emerald-400/50 text-emerald-200'
                  : 'bg-[#101724] hover:bg-[#151e30] border-slate-700 text-slate-200'
              }`}
            >
              <div className="flex items-center gap-3">
                <span
                  className={`w-5 h-5 rounded border flex items-center justify-center shrink-0 ${
                    humanChecked
                      ? 'bg-emerald-500 border-emerald-400 text-slate-950'
                      : 'bg-[#080c14] border-slate-600'
                  }`}
                >
                  {loadingChallenge || humanChecking ? (
                    <Loader2 className="w-3.5 h-3.5 text-sky-400 animate-spin" />
                  ) : humanChecked ? (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  ) : null}
                </span>
                <span className="text-xs font-semibold">
                  {loadingChallenge
                    ? 'Preparing verification...'
                    : humanChecking
                      ? 'Verifying you are human...'
                      : humanChecked
                        ? 'Verified human'
                        : 'Verify you are human'}
                </span>
              </div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Anti-Bot
              </span>
            </button>
          )}
        </div>

        {errorText && (
          <div className="rounded-xl bg-rose-500/12 border border-rose-500/35 px-3.5 py-2.5 flex items-start gap-2 text-xs text-rose-300">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorText}</span>
          </div>
        )}

        <div className="flex items-center justify-end gap-2.5 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="btn-surface px-4 py-2.5 rounded-xl text-xs font-semibold text-slate-300 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            data-testid="confirm-giveaway-join-btn"
            disabled={!canSubmit}
            className="btn-emerald disabled:opacity-45 disabled:cursor-not-allowed text-slate-950 px-5 py-2.5 rounded-xl text-xs font-extrabold uppercase tracking-wide inline-flex items-center gap-2 cursor-pointer"
          >
            {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Gift className="w-4 h-4" />}
            <span>{submitting ? 'Entering...' : 'Enter Giveaway'}</span>
          </button>
        </div>
      </form>
    </ModalShell>
  );
}
