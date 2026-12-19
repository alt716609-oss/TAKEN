import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Bot, Clock, Crown, Lock, Play, Plus, ShieldCheck, Sparkles, Users } from 'lucide-react';
import type { JackpotRound, UserProfile } from '../types';
import { formatGems } from '../data/mockData';
import { playClick, playCoinTick, playWinFanfare } from '../lib/soundFx';
import { buildWheelSegments, computeWinningWheelRotation } from '../lib/jackpotWheel';
import { JackpotCardArt } from './CoinChip';
import { JackpotWheel } from './JackpotWheel';
import { AvatarImage, GemIcon, PetThumbnail } from './Icons';

interface JackpotViewProps {
  activeRound: JackpotRound | null;
  recentRounds: JackpotRound[];
  user: UserProfile | null;
  canForceWin?: boolean;
  canCallBot?: boolean;
  isCallingBot?: boolean;
  avatars: Record<number, string>;
  onJoinPot: () => void;
  onCallBot?: () => void;
  onForceWinPot?: () => void;
  onFinalizeRound: (round: JackpotRound) => Promise<void>;
  onCelebrate?: () => void;
}

interface TapeTile {
  uid: string;
  username: string;
  avatarUrl?: string;
  userId: number;
  color: string;
}

function buildSpinTape(
  participants: Array<{
    uid: string;
    username: string;
    avatarUrl?: string;
    userId: number;
    color: string;
    wagerValue: number;
  }>,
  winnerUid: string | null
): TapeTile[] {
  if (participants.length === 0) return [];
  const total = participants.reduce((s, e) => s + e.wagerValue, 0) || 1;
  const pickWeighted = () => {
    let r = Math.random() * total;
    for (const e of participants) {
      r -= e.wagerValue;
      if (r <= 0) return e;
    }
    return participants[0];
  };
  const winEntry = participants.find((e) => e.uid === winnerUid) || participants[0];
  const tiles: TapeTile[] = [];
  for (let i = 0; i < 42; i++) {
    const src = i === 34 ? winEntry : pickWeighted();
    tiles.push({
      uid: src.uid,
      username: src.username,
      avatarUrl: src.avatarUrl,
      userId: src.userId,
      color: src.color,
    });
  }
  return tiles;
}

export function JackpotView({
  activeRound,
  recentRounds,
  user,
  canForceWin = false,
  canCallBot = false,
  isCallingBot = false,
  avatars,
  onJoinPot,
  onCallBot,
  onForceWinPot,
  onFinalizeRound,
  onCelebrate,
}: JackpotViewProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const finalizingIdRef = useRef<string | null>(null);
  const seenLatestIdRef = useRef<string | null>(recentRounds[0]?.id || null);
  const timeoutsRef = useRef<number[]>([]);

  const [spinRound, setSpinRound] = useState<JackpotRound | null>(null);
  const [spinTape, setSpinTape] = useState<TapeTile[]>([]);
  const [spinningActive, setSpinningActive] = useState(false);
  const [wheelRotationDeg, setWheelRotationDeg] = useState(0);

  const clearScheduledTimeouts = () => {
    timeoutsRef.current.forEach((id) => window.clearTimeout(id));
    timeoutsRef.current = [];
  };

  useEffect(() => {
    return () => {
      clearScheduledTimeouts();
    };
  }, []);

  const triggerReelAnimation = (round: JackpotRound) => {
    if (round.entries.length === 0) return;
    clearScheduledTimeouts();
    const tape = buildSpinTape(round.entries, round.winnerUid);
    const aggMap = new Map<string, { uid: string; username: string; color: string; totalValue: number }>();
    for (const entry of round.entries) {
      const prev = aggMap.get(entry.uid);
      if (prev) {
        prev.totalValue += entry.wagerValue;
      } else {
        aggMap.set(entry.uid, {
          uid: entry.uid,
          username: entry.username,
          color: entry.color,
          totalValue: entry.wagerValue,
        });
      }
    }
    const targetRot = computeWinningWheelRotation(
      buildWheelSegments(Array.from(aggMap.values())),
      round.winnerUid,
      5
    );
    setSpinRound(round);
    setSpinTape(tape);
    setSpinningActive(false);
    setWheelRotationDeg(0);

    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        setSpinningActive(true);
        setWheelRotationDeg(targetRot);
      });
    });

    const ticks = [180, 420, 700, 1020, 1400, 1840, 2320, 2820];
    ticks.forEach((ms, i) => {
      const id = window.setTimeout(() => playCoinTick(i), ms);
      timeoutsRef.current.push(id);
    });

    const endId = window.setTimeout(() => {
      playWinFanfare();
      onCelebrate?.();
    }, 3250);
    timeoutsRef.current.push(endId);
  };

  useEffect(() => {
    const newest = recentRounds[0];
    if (!newest) return;
    if (seenLatestIdRef.current && seenLatestIdRef.current !== newest.id) {
      seenLatestIdRef.current = newest.id;
      triggerReelAnimation(newest);
    } else if (!seenLatestIdRef.current) {
      seenLatestIdRef.current = newest.id;
    }
  }, [recentRounds[0]?.id]);

  useEffect(() => {
    if (!activeRound || activeRound.status !== 'waiting' || activeRound.endsAtMs <= 0) {
      return;
    }
    setNowMs(Date.now());
    const id = setInterval(() => {
      setNowMs(Date.now());
    }, 250);
    return () => clearInterval(id);
  }, [activeRound?.id, activeRound?.status, activeRound?.endsAtMs]);

  useEffect(() => {
    if (
      activeRound &&
      activeRound.status === 'waiting' &&
      activeRound.endsAtMs > 0 &&
      nowMs >= activeRound.endsAtMs &&
      finalizingIdRef.current !== activeRound.id
    ) {
      finalizingIdRef.current = activeRound.id;
      onFinalizeRound(activeRound).catch(() => {
        finalizingIdRef.current = null;
      });
    }
  }, [activeRound, nowMs, onFinalizeRound]);

  const totalPot = activeRound?.totalValue || 0;
  const entries = activeRound?.entries || [];

  const uniquePlayerCount = useMemo(
    () => new Set(entries.map((e) => e.uid)).size,
    [entries]
  );

  const aggregatedPlayers = useMemo(() => {
    const map = new Map<
      string,
      {
        uid: string;
        userId: number;
        username: string;
        avatarUrl?: string;
        color: string;
        totalValue: number;
      }
    >();
    for (const entry of entries) {
      const prev = map.get(entry.uid);
      if (prev) {
        prev.totalValue += entry.wagerValue;
      } else {
        map.set(entry.uid, {
          uid: entry.uid,
          userId: entry.userId,
          username: entry.username,
          avatarUrl: entry.avatarUrl,
          color: entry.color,
          totalValue: entry.wagerValue,
        });
      }
    }
    return Array.from(map.values());
  }, [entries]);

  const mySharePct = useMemo(() => {
    if (!user || totalPot <= 0) return 0;
    const myVal = entries
      .filter((e) => e.uid === user.uid)
      .reduce((acc, e) => acc + e.wagerValue, 0);
    return (myVal / totalPot) * 100;
  }, [entries, totalPot, user]);

  const secondsLeft =
    activeRound && activeRound.endsAtMs > 0
      ? Math.max(0, Math.ceil((activeRound.endsAtMs - nowMs) / 1000))
      : null;

  const latestCompleted = recentRounds[0] || null;

  return (
    <div className="max-w-5xl mx-auto p-4 sm:p-5 lg:p-6 space-y-5 pb-20 md:pb-8">
      {/* Main Live PvP Jackpot Vault Card */}
      <div className="game-banner-emerald rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <div className="group w-20 h-16 sm:w-24 sm:h-[72px] shrink-0 rounded-xl overflow-hidden border border-emerald-400/25 bg-[#04100b] shadow-lg flex items-center justify-center">
              <JackpotCardArt />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="font-display text-xl sm:text-2xl font-extrabold text-white tracking-tight">
                  Jackpot
                </h1>
                <span className="text-[11px] font-semibold text-emerald-300/90">
                  100% PvP · 5% Tax
                </span>
              </div>
              <p className="text-xs text-slate-300/85 mt-0.5">
                Multi-player PvP pot · Deposit PS99 Pets or Gems · Winner takes pot minus 5% event tax
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 sm:gap-4">
            <div className="text-right">
              <p className="text-[11px] text-slate-400">Current Pot</p>
              <div className="flex items-center justify-end gap-1.5 font-mono-num text-xl font-extrabold text-white">
                <GemIcon className="w-4 h-4" />
                <span>{formatGems(totalPot)}</span>
              </div>
            </div>

            {canCallBot && onCallBot && (
              <button
                type="button"
                disabled={isCallingBot}
                onClick={() => {
                  playClick();
                  onCallBot();
                }}
                className="btn-surface !border-amber-400/45 !text-amber-200 hover:!bg-amber-500/15 inline-flex items-center gap-1.5 text-xs sm:text-sm font-extrabold uppercase tracking-wide px-4 py-3 rounded-xl cursor-pointer whitespace-nowrap disabled:opacity-60"
              >
                <Bot className="w-4 h-4 text-amber-400" />
                <span>{isCallingBot ? 'Calling...' : 'Call Bot'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                playClick();
                onJoinPot();
              }}
              className="btn-crimson inline-flex items-center gap-2 text-xs sm:text-sm font-extrabold uppercase tracking-wide px-5 py-3 rounded-xl cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Join Pot</span>
            </button>

            {canForceWin && onForceWinPot && (
              <button
                type="button"
                onClick={() => {
                  playClick();
                  onForceWinPot();
                }}
                className="btn-gold inline-flex items-center gap-1.5 text-slate-950 text-xs sm:text-sm font-extrabold uppercase tracking-wide px-4 py-3 rounded-xl cursor-pointer whitespace-nowrap"
              >
                <Crown className="w-4 h-4" />
                <span>Force Win</span>
              </button>
            )}
          </div>
        </div>

        {/* Live Segmented Jackpot Wheel + Odds Summary */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
          <div className="md:col-span-5 flex items-center justify-center py-1">
            <JackpotWheel
              participants={
                spinRound && spinRound.entries.length > 0
                  ? Array.from(
                      spinRound.entries
                        .reduce((map, entry) => {
                          const prev = map.get(entry.uid);
                          if (prev) {
                            prev.totalValue += entry.wagerValue;
                          } else {
                            map.set(entry.uid, {
                              uid: entry.uid,
                              username: entry.username,
                              color: entry.color,
                              totalValue: entry.wagerValue,
                            });
                          }
                          return map;
                        }, new Map<string, { uid: string; username: string; color: string; totalValue: number }>())
                        .values()
                    )
                  : aggregatedPlayers
              }
              totalPot={spinRound ? spinRound.totalValue : totalPot}
              rotationDeg={wheelRotationDeg}
              spinning={spinningActive}
              labelTop={
                spinRound
                  ? spinningActive
                    ? 'Winner Drawn'
                    : 'Spinning'
                  : totalPot > 0
                    ? 'Live Pot'
                    : 'Open Pot'
              }
              labelSub={
                spinRound?.winnerUsername
                  ? spinRound.winnerUsername
                  : secondsLeft !== null
                    ? `${secondsLeft}s remaining`
                    : uniquePlayerCount === 1
                      ? 'Waiting 2nd player'
                      : 'Join to spin'
              }
            />
          </div>

          <div className="md:col-span-7 grid grid-cols-1 sm:grid-cols-3 md:grid-cols-1 gap-3">
            <div className="rounded-xl bg-[#071510]/85 border border-emerald-500/20 px-4 py-3 flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs text-slate-300">
                <Clock className="w-4 h-4 text-amber-400" />
                <span>Draw Timer</span>
              </div>
              <span
                className={`font-mono-num text-sm font-bold ${
                  secondsLeft !== null && secondsLeft <= 5 ? 'text-rose-400' : 'text-white'
                }`}
              >
                {secondsLeft !== null
                  ? `${secondsLeft}s`
                  : uniquePlayerCount === 1
                    ? 'Waiting 2nd Player'
                    : 'Open Round'}
              </span>
            </div>

            <div className="rounded-xl bg-[#071510]/85 border border-emerald-500/20 px-4 py-3 flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs text-slate-300">
                <Users className="w-4 h-4 text-sky-400" />
                <span>Players in Pot</span>
              </div>
              <span className="font-mono-num text-sm font-bold text-white">
                {uniquePlayerCount}
              </span>
            </div>

            <div className="rounded-xl bg-[#071510]/85 border border-emerald-500/20 px-4 py-3 flex items-center justify-between">
              <span className="text-xs text-slate-300">Your Win Chance</span>
              <span className="font-mono-num text-sm font-bold text-emerald-400">
                {mySharePct.toFixed(1)}%
              </span>
            </div>
          </div>
        </div>

        {/* Proportional Color Odds Bar with Shimmer */}
        <div className="space-y-2">
          <div className="relative h-6 w-full rounded-xl bg-[#0f1619] border border-[#24343c] overflow-hidden flex">
            {aggregatedPlayers.length === 0 ? (
              <div className="w-full h-full flex items-center justify-center text-[10px] text-slate-500 font-semibold">
                Live pot is open — click Join Pot with Vault Pets or Gems
              </div>
            ) : (
              aggregatedPlayers.map((p) => {
                const widthPct = totalPot > 0 ? (p.totalValue / totalPot) * 100 : 0;
                return (
                  <div
                    key={p.uid}
                    style={{ width: `${widthPct}%`, backgroundColor: p.color }}
                    title={`${p.username}: ${widthPct.toFixed(1)}%`}
                    className="h-full transition-all duration-300 border-r border-[#080c14]/60 last:border-r-0"
                  />
                );
              })
            )}
            {aggregatedPlayers.length > 0 && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 w-24 bg-gradient-to-r from-transparent via-white/25 to-transparent animate-pot-shimmer"
              />
            )}
          </div>

          {aggregatedPlayers.length > 0 && (
            <div className="flex flex-wrap items-center gap-3 pt-1">
              {aggregatedPlayers.map((p) => {
                const pct = totalPot > 0 ? ((p.totalValue / totalPot) * 100).toFixed(1) : '0.0';
                return (
                  <div
                    key={`legend-${p.uid}`}
                    className="inline-flex items-center gap-2 bg-[#0f1619] border border-[#24343c] rounded-lg px-2.5 py-1 text-xs"
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: p.color }}
                    />
                    <span className="font-semibold text-white">{p.username}</span>
                    <span className="font-mono-num text-sky-400">{pct}%</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Live Animated Winner Reel Tape */}
        {spinRound && spinTape.length > 0 && (
          <div className="rounded-xl bg-[#080c14] border border-amber-500/40 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-amber-300">
                Winner Draw Reel · {formatGems(spinRound.totalValue)} Pot
              </span>
              <span className="font-semibold text-emerald-400">
                Winner: {spinRound.winnerUsername}
              </span>
            </div>
            <div className="relative overflow-hidden rounded-lg bg-[#0d1421] border border-slate-800 h-16">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute left-1/2 -translate-x-1/2 inset-y-0 w-0.5 bg-amber-400 shadow-[0_0_12px_#fbbf24] z-20"
              />
              <div
                style={{
                  transform: spinningActive
                    ? 'translate3d(-2484px, -50%, 0)'
                    : 'translate3d(-36px, -50%, 0)',
                  transition: spinningActive
                    ? 'transform 3.2s cubic-bezier(0.08, 0.92, 0.14, 1)'
                    : 'none',
                }}
                className="absolute top-1/2 left-1/2 flex items-center gap-2 px-1"
              >
                {spinTape.map((tile, idx) => (
                  <div
                    key={`${spinRound.id}-tile-${idx}`}
                    style={{ borderColor: tile.color }}
                    className={`w-16 h-12 shrink-0 rounded-lg bg-[#101724] border-2 flex flex-col items-center justify-center p-1 ${
                      idx === 34 ? 'ring-2 ring-amber-400/70' : ''
                    }`}
                  >
                    <AvatarImage
                      src={tile.avatarUrl || avatars[tile.userId]}
                      username={tile.username}
                      sizeClass="w-6 h-6"
                    />
                    <span className="text-[9px] text-slate-200 truncate w-full text-center mt-0.5 font-semibold">
                      {tile.username}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Entries Feed */}
        <div className="space-y-2.5">
          {entries.length === 0 ? (
            <div className="rounded-xl bg-[#0f1619] border border-[#24343c] p-8 text-center space-y-2">
              <Crown className="w-6 h-6 text-slate-600 mx-auto" />
              <p className="text-sm font-semibold text-white">Live PvP pot is currently empty</p>
              <p className="text-xs text-slate-400">
                Click <strong className="text-white">Join Pot</strong> with Vault Pets or Gems to open the round for other players.
              </p>
            </div>
          ) : (
            entries.map((entry, idx) => {
              const pct = totalPot > 0 ? ((entry.wagerValue / totalPot) * 100).toFixed(1) : '0.0';
              return (
                <div
                  key={`${entry.uid}-${idx}`}
                  className="rounded-xl bg-[#0f1619] border border-[#24343c] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className="w-1.5 h-9 rounded-full shrink-0"
                      style={{ backgroundColor: entry.color }}
                    />
                    <AvatarImage
                      src={entry.avatarUrl || avatars[entry.userId]}
                      username={entry.username}
                      sizeClass="w-9 h-9"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-white truncate">{entry.username}</p>
                      <p className="text-[11px] font-mono-num text-slate-400">
                        {entry.pets.length > 0 && `${entry.pets.length} Pet(s)`}
                        {entry.pets.length > 0 && entry.gemAmount > 0 && ' + '}
                        {entry.gemAmount > 0 && `${formatGems(entry.gemAmount)} Gems`}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 overflow-x-auto">
                    {entry.pets.slice(0, 4).map((pet, pIdx) => (
                      <PetThumbnail
                        key={`jp-pet-${idx}-${pIdx}`}
                        pet={pet}
                        sizeClass="w-8 h-8"
                      />
                    ))}
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-4 font-mono-num shrink-0">
                    <span className="text-xs font-bold text-sky-400">{pct}%</span>
                    <div className="flex items-center gap-1 text-sm font-bold text-white">
                      <GemIcon className="w-3.5 h-3.5" />
                      <span>{formatGems(entry.wagerValue)}</span>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {activeRound && (
          <div className="px-3.5 py-2 rounded-xl bg-[#0f1619] border border-[#24343c] flex items-center justify-between gap-3 text-[11px]">
            <div className="flex items-center gap-2 min-w-0">
              <Lock className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span className="text-slate-400 shrink-0">Round hash:</span>
              <span className="font-mono-num text-slate-300 truncate">
                {activeRound.seedCommitment}
              </span>
            </div>
            <span className="text-emerald-400 font-semibold shrink-0">Provably Fair</span>
          </div>
        )}
      </div>

      {/* Latest Winner Spotlight + Recent Rounds */}
      {latestCompleted && (
        <div className="vault-card rounded-2xl border-emerald-500/30 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Sparkles className="w-5 h-5 text-emerald-400" />
              <div>
                <h2 className="font-display text-base font-bold text-white">
                  Last Jackpot Winner: {latestCompleted.winnerUsername}
                </h2>
                <p className="text-xs text-slate-400">
                  Won {formatGems(latestCompleted.totalValue)} Pot ({latestCompleted.entries.length}{' '}
                  entries)
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              {latestCompleted.entries.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    playClick();
                    triggerReelAnimation(latestCompleted);
                  }}
                  className="inline-flex items-center gap-1.5 bg-[#172133] hover:bg-[#1f2d45] border border-slate-700 text-slate-200 text-xs font-semibold px-3 py-1.5 rounded-lg cursor-pointer"
                >
                  <Play className="w-3 h-3 text-amber-400" />
                  <span>Replay Draw</span>
                </button>
              )}
              <div className="flex items-center gap-1.5 font-mono-num text-base font-bold text-emerald-400">
                <GemIcon className="w-4 h-4" />
                <span>+{formatGems(latestCompleted.totalValue)}</span>
              </div>
            </div>
          </div>

          {recentRounds.length > 1 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 pt-2 border-t border-slate-800">
              {recentRounds.slice(1, 7).map((rd) => (
                <div
                  key={rd.id}
                  className="rounded-xl bg-[#0f1619] border border-[#24343c] px-3 py-2.5 flex items-center justify-between text-xs"
                >
                  <span className="font-semibold text-white truncate">
                    {rd.winnerUsername || 'Winner'}
                  </span>
                  <span className="font-mono-num font-bold text-emerald-400 shrink-0">
                    {formatGems(rd.totalValue)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
