import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  Clock,
  Crown,
  ExternalLink,
  Gamepad2,
  Gift,
  Loader2,
  LogIn,
  Search,
  ShoppingBag,
  Sparkles,
  Swords,
  Trophy,
  UserCheck,
  Users,
  Zap,
} from 'lucide-react';
import type {
  ActivePage,
  CoinflipGame,
  DiceDuelMode,
  DiceRoom,
  JackpotRound,
  LiveGiveaway,
  PetItem,
  UserProfile,
} from '../types';
import { formatGems } from '../data/mockData';
import { HERO_BANNER_IMG } from '../data/mediaAssets';
import { CoinflipCardArt, ColorDiceCardArt, DiceCardArt, JackpotCardArt } from './CoinChip';
import { computeLevelProgress, filterAndSortRapPets } from '../lib/arenaMath';
import {
  checkGiveawayEligibility,
  formatGiveawayCountdown,
  formatGiveawayWagerRequirement,
  isGiveawayVisibleOnSite,
} from '../lib/giveawayUtils';
import { getEffectiveRole } from '../lib/staffUtils';
import { playClick } from '../lib/soundFx';
import { AvatarImage, GemIcon, PetThumbnail } from './Icons';

interface HomeViewProps {
  user: UserProfile | null;
  isOwner: boolean;
  petRapTotal: number;
  avatars: Record<number, string>;
  rooms: DiceRoom[];
  coinflips: CoinflipGame[];
  activeJackpot: JackpotRound | null;
  liveRapPets: PetItem[];
  rapSource: 'biggames' | 'fallback';
  liveGiveaway?: LiveGiveaway | null;
  joiningGiveaway?: boolean;
  onJoinGiveaway?: () => void;
  onNavigate: (page: ActivePage, duelMode?: DiceDuelMode) => void;
  onOpenProfile: () => void;
  onOpenAuth: () => void;
  onOpenDeposit: () => void;
  onOpenDiscordInfo: () => void;
  onOpenRules: () => void;
  onOpenSettings: () => void;
}

export function HomeView({
  user,
  isOwner,
  petRapTotal,
  avatars,
  rooms,
  coinflips,
  activeJackpot,
  liveRapPets,
  rapSource,
  liveGiveaway = null,
  joiningGiveaway = false,
  onJoinGiveaway,
  onNavigate,
  onOpenProfile,
  onOpenAuth,
  onOpenDeposit,
  onOpenDiscordInfo,
  onOpenRules,
  onOpenSettings,
}: HomeViewProps) {
  const [rapSearch, setRapSearch] = useState('');
  const [rapRarity, setRapRarity] = useState<
    'All' | 'Gargantuan' | 'Titanic' | 'Huge' | 'Exclusive'
  >('All');
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!liveGiveaway || liveGiveaway.status !== 'live') return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [liveGiveaway?.id, liveGiveaway?.status]);

  const showGiveawayBanner = isGiveawayVisibleOnSite(liveGiveaway, nowMs);

  const avatarSrc = user ? user.avatarUrl || avatars[user.id] : undefined;
  const levelInfo = computeLevelProgress(user?.totalWagered || 0);
  const effectiveRole = user ? getEffectiveRole(user) : 'Player';
  const roleTextColor =
    effectiveRole === 'Owner'
      ? 'text-amber-400'
      : effectiveRole === 'Admin'
        ? 'text-rose-400'
        : effectiveRole === 'Moderator'
          ? 'text-emerald-400'
          : effectiveRole === 'Helper'
            ? 'text-cyan-400'
            : effectiveRole === 'VIP'
              ? 'text-purple-400'
              : 'text-sky-400';

  const activeDuelsCount = rooms.filter((r) => r.status !== 'completed').length;
  const activeDuelsValue = rooms
    .filter((r) => r.status !== 'completed')
    .reduce((acc, r) => acc + r.totalValue, 0);
  const activeClassicDuelsCount = rooms.filter(
    (r) => r.status !== 'completed' && (r.mode || 'classic') === 'classic'
  ).length;
  const activeClassicDuelsValue = rooms
    .filter((r) => r.status !== 'completed' && (r.mode || 'classic') === 'classic')
    .reduce((acc, r) => acc + r.totalValue, 0);
  const activeColorDuelsCount = rooms.filter(
    (r) => r.status !== 'completed' && (r.mode || 'classic') === 'color'
  ).length;
  const activeColorDuelsValue = rooms
    .filter((r) => r.status !== 'completed' && (r.mode || 'classic') === 'color')
    .reduce((acc, r) => acc + r.totalValue, 0);

  const activeFlipsCount = coinflips.filter((g) => g.status !== 'completed').length;
  const activeFlipsValue = coinflips
    .filter((g) => g.status !== 'completed')
    .reduce((acc, g) => acc + g.totalValue, 0);

  const potValue = activeJackpot?.totalValue || 0;
  const potPlayers = activeJackpot ? new Set(activeJackpot.entries.map((e) => e.uid)).size : 0;

  const tickerPets = useMemo(
    () => filterAndSortRapPets(liveRapPets, '', 'All').slice(0, 12),
    [liveRapPets]
  );
  const featuredPet = useMemo(() => {
    const withImg = liveRapPets.filter((p) => Boolean(p.imageUrl));
    return (
      withImg.find((p) => p.name.toLowerCase() === 'titanic cat') ||
      withImg.find((p) => p.name.toLowerCase().includes('balloon')) ||
      withImg[0] ||
      null
    );
  }, [liveRapPets]);
  const filteredRapPets = useMemo(
    () =>
      filterAndSortRapPets(liveRapPets, rapSearch, rapRarity).slice(
        0,
        rapSearch.trim().length > 0 ? 24 : 12
      ),
    [liveRapPets, rapSearch, rapRarity]
  );

  const recentWins = useMemo(() => {
    const items: Array<{
      id: string;
      username: string;
      avatarUrl?: string;
      userId: number;
      game: string;
      bet: number;
      multiplier: string;
      payout: number;
      timestampMs: number;
    }> = [];

    for (const r of rooms) {
      if (r.status !== 'completed' || !r.rightPlayer) continue;
      const winner = r.leftScore >= r.rightScore ? r.leftPlayer : r.rightPlayer;
      const bet = Math.max(1, winner.wagerValue || Math.round(r.totalValue / 2));
      const payout = Math.round(r.totalValue * 0.95);
      items.push({
        id: `d-${r.id}`,
        username: winner.username,
        avatarUrl: winner.avatarUrl,
        userId: winner.userId,
        game: (r.mode || 'classic') === 'color' ? 'Color Dice' : 'Dice Duels',
        bet,
        multiplier: `x${(payout / bet).toFixed(2)}`,
        payout,
        timestampMs: r.createdAtMs || 0,
      });
    }

    for (const g of coinflips) {
      if (g.status !== 'completed' || !g.rightPlayer || !g.winnerUid) continue;
      const winner = g.winnerUid === g.leftPlayer.uid ? g.leftPlayer : g.rightPlayer;
      const bet = Math.max(1, winner.wagerValue || Math.round(g.totalValue / 2));
      const payout = Math.round(g.totalValue * 0.95);
      items.push({
        id: `c-${g.id}`,
        username: winner.username,
        avatarUrl: winner.avatarUrl,
        userId: winner.userId,
        game: 'Coinflip',
        bet,
        multiplier: `x${(payout / bet).toFixed(2)}`,
        payout,
        timestampMs: g.createdAtMs || 0,
      });
    }

    return items.sort((a, b) => b.timestampMs - a.timestampMs).slice(0, 8);
  }, [rooms, coinflips]);

  const scrollToRapCatalog = () => {
    const el = document.getElementById('rap-catalog');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-3.5 sm:px-5 pt-6 sm:pt-7 space-y-4 pb-20 md:pb-10">
      {/* Live Site-Wide Giveaway Banner */}
      {showGiveawayBanner && liveGiveaway && (
        <section
          data-testid="home-giveaway-banner"
          className={`rounded-2xl border p-4 sm:p-5 shadow-2xl space-y-3.5 ${
            liveGiveaway.status === 'live'
              ? 'bg-gradient-to-r from-[#121f2b] via-[#172826] to-[#1b1a2f] border-emerald-400/45'
              : 'bg-gradient-to-r from-[#1d1c2b] via-[#262015] to-[#161c2b] border-amber-400/45'
          }`}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
            <div className="flex items-start gap-3 min-w-0">
              <div
                className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 ${
                  liveGiveaway.status === 'live'
                    ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
                    : 'bg-amber-400/15 border-amber-400/40 text-amber-300'
                }`}
              >
                {liveGiveaway.status === 'live' ? (
                  <Gift className="w-5 h-5" />
                ) : (
                  <Trophy className="w-5 h-5" />
                )}
              </div>

              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-md border ${
                      liveGiveaway.status === 'live'
                        ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-300'
                        : 'bg-amber-400/20 border-amber-400/40 text-amber-300'
                    }`}
                  >
                    {liveGiveaway.status === 'live' && (
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    )}
                    {liveGiveaway.status === 'live' ? 'Live Giveaway' : 'Giveaway Winner'}
                  </span>
                  <span className="text-[11px] text-slate-300">
                    Hosted by <strong className="text-amber-300">@{liveGiveaway.hostUsername}</strong>
                  </span>
                </div>

                <h2 className="font-display text-base sm:text-lg font-extrabold text-white tracking-tight truncate">
                  {liveGiveaway.title || 'Owner Giveaway'}
                </h2>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono-num text-slate-300">
                  {liveGiveaway.status === 'live' ? (
                    <span className="inline-flex items-center gap-1 text-emerald-300 font-bold">
                      <Clock className="w-3.5 h-3.5" />
                      Ends in {formatGiveawayCountdown(liveGiveaway.endsAtMs, nowMs)}
                    </span>
                  ) : liveGiveaway.winnerUsername ? (
                    <span className="inline-flex items-center gap-1 text-amber-300 font-bold">
                      <Trophy className="w-3.5 h-3.5" />
                      Winner: @{liveGiveaway.winnerUsername}
                    </span>
                  ) : (
                    <span className="text-slate-400">Ended with 0 entries</span>
                  )}
                  <span className="hidden sm:inline text-slate-600">·</span>
                  <span className="inline-flex items-center gap-1 text-slate-300">
                    <Users className="w-3.5 h-3.5 text-sky-400" />
                    {liveGiveaway.participantsCount} entered
                  </span>
                  <span className="hidden sm:inline text-slate-600">·</span>
                  <span
                    data-testid="home-giveaway-min-wager"
                    className={`inline-flex items-center gap-1 font-bold ${
                      !liveGiveaway.minWagerGems
                        ? 'text-emerald-300'
                        : user &&
                            !checkGiveawayEligibility(
                              liveGiveaway.minWagerGems,
                              user.totalWagered
                            ).eligible
                          ? 'text-amber-300'
                          : 'text-sky-300'
                    }`}
                  >
                    {formatGiveawayWagerRequirement(liveGiveaway.minWagerGems)}
                  </span>
                </div>
              </div>
            </div>

            {liveGiveaway.status === 'live' && (
              <button
                type="button"
                disabled={joiningGiveaway || Boolean(liveGiveaway.joined)}
                onClick={() => {
                  playClick();
                  if (!user) {
                    onOpenAuth();
                  } else if (!liveGiveaway.joined && onJoinGiveaway) {
                    onJoinGiveaway();
                  }
                }}
                className={`inline-flex items-center justify-center gap-2 font-extrabold text-xs uppercase tracking-wide px-5 py-2.5 rounded-xl cursor-pointer whitespace-nowrap shrink-0 ${
                  liveGiveaway.joined
                    ? 'bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 cursor-default'
                    : 'btn-emerald text-slate-950'
                }`}
              >
                {joiningGiveaway ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : liveGiveaway.joined ? (
                  <Check className="w-4 h-4" />
                ) : (
                  <Gift className="w-4 h-4" />
                )}
                <span>
                  {liveGiveaway.joined ? 'Entered Giveaway' : user ? 'Enter Giveaway' : 'Sign In & Enter'}
                </span>
              </button>
            )}
          </div>

          {/* Giveaway Prize Display (Gems + PS99 Pets) */}
          <div className="flex flex-wrap items-center gap-2.5">
            {liveGiveaway.prizeGems > 0 && (
              <div className="inline-flex items-center gap-2 rounded-xl bg-[#0b111b]/90 border border-amber-400/35 px-3 py-2">
                <GemIcon className="w-5 h-5 shrink-0" />
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-amber-300/80 font-bold">
                    Gem Prize
                  </p>
                  <p className="font-mono-num text-sm font-extrabold text-amber-300">
                    {formatGems(liveGiveaway.prizeGems)} Gems
                  </p>
                </div>
              </div>
            )}

            {liveGiveaway.prizePets.map((pet) => (
              <div
                key={`home-gw-pet-${pet.id}`}
                className="inline-flex items-center gap-2.5 rounded-xl bg-[#0b111b]/90 border border-white/[0.1] px-3 py-1.5"
              >
                <PetThumbnail pet={pet} sizeClass="w-10 h-10" />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`text-[9px] font-extrabold uppercase tracking-wider px-1.5 py-0.5 rounded ${
                        pet.rarity === 'Gargantuan'
                          ? 'bg-rose-500/20 text-rose-300 border border-rose-400/40'
                          : pet.rarity === 'Titanic'
                            ? 'bg-sky-500/20 text-sky-300 border border-sky-400/40'
                            : pet.rarity === 'Huge'
                              ? 'bg-amber-500/20 text-amber-300 border border-amber-400/40'
                              : 'bg-purple-500/20 text-purple-300 border border-purple-400/40'
                      }`}
                    >
                      {pet.rarity}
                    </span>
                    <span className="font-mono-num text-[10px] font-bold text-amber-300">
                      {formatGems(pet.value)} RAP
                    </span>
                  </div>
                  <p className="text-xs font-bold text-white truncate mt-0.5">{pet.name}</p>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Top 1 Trillion Christmas / Weekly Wager Race Banner */}
      <section className="rounded-2xl bg-gradient-to-r from-[#1c212e] via-[#272219] to-[#19202e] border border-amber-400/25 px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xl">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-amber-400/15 border border-amber-400/35 flex items-center justify-center shrink-0">
            <Trophy className="w-5 h-5 text-amber-300" />
          </div>
          <div className="min-w-0">
            <h2 className="font-display text-sm sm:text-base font-extrabold uppercase tracking-wide text-amber-300">
              1 Trillion Christmas Wager Race
            </h2>
            <p className="text-xs text-slate-300 mt-0.5">
              Wager in any 99flip PvP mode to climb the live leaderboard. Top players win the prize pool.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            playClick();
            onNavigate('wager-race');
          }}
          className="btn-gold inline-flex items-center gap-1.5 font-extrabold text-xs px-4 py-2 rounded-xl cursor-pointer whitespace-nowrap shrink-0"
        >
          <span>View leaderboard</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </section>

      {/* Combined Welcome + Real 99flip Banner Card matching screenshot layout */}
      <section className="vault-card rounded-2xl p-5 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
        <div className="lg:col-span-5 flex flex-col justify-between gap-4 min-w-0">
          {user ? (
            <>
              <div className="flex items-center gap-3.5 min-w-0">
                <AvatarImage src={avatarSrc} username={user.username} sizeClass="w-14 h-14 shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-slate-400">Welcome back,</p>
                  <div className="flex items-center gap-1.5 mt-0.5">
                    <h1 className="font-display text-lg font-extrabold text-white truncate">
                      {user.username}
                    </h1>
                    {isOwner && <Crown className="w-4 h-4 text-amber-400 shrink-0" />}
                    {user.isVerified && <UserCheck className="w-4 h-4 text-sky-400 shrink-0" />}
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="h-2.5 w-full rounded-full bg-slate-800/90 overflow-hidden border border-white/[0.05]">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-rose-500 to-rose-400 transition-all duration-300"
                    style={{ width: `${Math.max(4, Math.min(100, levelInfo.xpPercent))}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span className={roleTextColor}>{effectiveRole}</span>
                  <span className="font-mono-num text-slate-200">Lvl {levelInfo.level}</span>
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-400 font-mono-num">
                  <span>
                    {levelInfo.xpPercent}% to Lvl {levelInfo.level + 1}
                  </span>
                  <span className="inline-flex items-center gap-1 text-emerald-300">
                    <GemIcon className="w-3 h-3" />
                    {formatGems(user.gems + petRapTotal)}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    playClick();
                    onOpenProfile();
                  }}
                  className="btn-surface text-xs font-bold px-4 py-2.5 rounded-xl cursor-pointer whitespace-nowrap"
                >
                  View profile
                </button>
                <button
                  type="button"
                  onClick={() => {
                    playClick();
                    onOpenDeposit();
                  }}
                  className="btn-emerald inline-flex items-center gap-1.5 text-xs font-extrabold px-4 py-2.5 rounded-xl cursor-pointer whitespace-nowrap"
                >
                  <Zap className="w-3.5 h-3.5" />
                  <span>Deposit</span>
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold uppercase tracking-widest text-emerald-400 font-mono-num">
                  {rapSource === 'biggames' ? 'Big Games RAP Live' : 'PS99 RAP Index'} · 100% PvP
                </p>
                <h1 className="font-display text-2xl font-extrabold text-white tracking-tight">
                  Welcome to 99flip
                </h1>
                <p className="text-xs text-slate-400 leading-relaxed max-w-sm">
                  Battle real players in Color Dice, Classic Dice Duels, Heads vs Tails Coinflip, and Jackpot Vault with PS99 pets &amp; Gems.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    playClick();
                    onOpenAuth();
                  }}
                  className="btn-crimson inline-flex items-center gap-2 text-xs font-extrabold px-5 py-2.5 rounded-xl cursor-pointer whitespace-nowrap"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>Sign In &amp; Play</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    playClick();
                    scrollToRapCatalog();
                  }}
                  className="btn-surface inline-flex items-center gap-2 text-xs font-bold px-4 py-2.5 rounded-xl cursor-pointer whitespace-nowrap"
                >
                  <ShoppingBag className="w-3.5 h-3.5" />
                  <span>RAP Index</span>
                </button>
              </div>
            </>
          )}
        </div>

        {/* Real 99flip Banner Showcase */}
        <div className="lg:col-span-7 relative rounded-2xl overflow-hidden border border-white/[0.08] bg-[#0d1117] min-h-[168px] sm:min-h-[192px] flex items-center justify-end p-5 shadow-xl">
          <img
            src={HERO_BANNER_IMG}
            alt="99flip Community Events & Giveaways"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover object-left opacity-100"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-l from-[#0b1017]/95 via-[#0b1017]/80 sm:via-[#0b1017]/40 to-[#0b1017]/25 sm:to-transparent"
          />
          <div
            aria-hidden="true"
            className="absolute inset-y-0 w-40 bg-gradient-to-r from-transparent via-white/10 to-transparent animate-hero-sheen pointer-events-none"
          />
          <div className="relative z-10 max-w-[380px] text-right space-y-2.5">
            <h2 className="font-display text-lg font-extrabold text-white leading-tight uppercase drop-shadow">
              <span className="text-sky-400">Free</span> Codes, Events,
              <br />
              Prizes &amp; Giveaways
            </h2>
            <p className="text-[11px] sm:text-xs text-slate-200/90 leading-snug">
              Join our official 99flip Discord for live drops &amp; events.
            </p>
            <div className="flex items-center justify-end gap-2 pt-0.5">
              <span className="hidden sm:inline-flex items-center gap-1 font-mono-num text-[11px] font-bold text-emerald-300 bg-[#0b1118]/80 border border-emerald-500/30 px-2.5 py-1.5 rounded-lg">
                {activeDuelsCount + activeFlipsCount + (potPlayers > 0 ? 1 : 0)} Live · {formatGems(activeDuelsValue + activeFlipsValue + potValue)}
              </span>
              <button
                type="button"
                onClick={() => {
                  playClick();
                  onOpenDiscordInfo();
                }}
                className="btn-discord inline-flex items-center gap-1.5 font-bold text-xs px-4 py-2 rounded-xl cursor-pointer whitespace-nowrap"
              >
                <span>Join Discord</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Live PS99 Big Games RAP Ticker Strip */}
      {tickerPets.length > 0 && (
        <div className="vault-card rounded-xl py-2.5 overflow-hidden">
          <div className="flex items-center w-max animate-marquee">
            {[...tickerPets, ...tickerPets].map((pet, idx) => (
              <div
                key={`mq-${pet.id}-${idx}`}
                className="flex items-center gap-2.5 px-4 border-r border-white/[0.06] shrink-0"
              >
                <PetThumbnail pet={pet} sizeClass="w-7 h-7" />
                <span className="text-xs font-semibold text-slate-200 whitespace-nowrap">
                  {pet.name}
                </span>
                <span className="font-mono-num text-xs font-bold text-amber-300 whitespace-nowrap">
                  {formatGems(pet.value)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Top Games Grid: Signature dark-emerald radial-glow cards matching 99flip games */}
      <section className="space-y-3.5" aria-labelledby="top-games-heading">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Gamepad2 className="w-5 h-5 text-slate-200" />
            <h2 id="top-games-heading" className="font-display text-lg font-extrabold text-white">
              Top Games
            </h2>
          </div>
          <span className="text-[11px] font-medium text-slate-400">
            Color Dice · Coinflip · Jackpot · Dice Duels
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
          <button
            type="button"
            data-testid="top-game-color-dice"
            onClick={() => {
              playClick();
              onNavigate('dice-duels', 'color');
            }}
            className="group game-card-emerald rounded-2xl h-[230px] sm:h-[248px] text-center cursor-pointer flex flex-col justify-end focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
          >
            <div className="absolute inset-0">
              <ColorDiceCardArt />
            </div>
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 game-card-seasonal-tint" />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 h-28 game-card-scrim"
            />
            <div className="relative z-10 px-3 pb-4 pt-6 w-full">
              <h3 className="font-display text-lg font-extrabold uppercase tracking-tight text-white drop-shadow">
                Color Dice
              </h3>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-300/90 mt-0.5 truncate">
                {activeColorDuelsCount > 0
                  ? `${activeColorDuelsCount} Live · ${formatGems(activeColorDuelsValue)}`
                  : 'Pick Your Colors'}
              </p>
            </div>
          </button>

          <button
            type="button"
            data-testid="top-game-coinflip"
            onClick={() => {
              playClick();
              onNavigate('coinflip');
            }}
            className="group game-card-emerald rounded-2xl h-[230px] sm:h-[248px] text-center cursor-pointer flex flex-col justify-end focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
          >
            <div className="absolute inset-0">
              <CoinflipCardArt />
            </div>
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 game-card-seasonal-tint" />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 h-28 game-card-scrim"
            />
            <div className="relative z-10 px-3 pb-4 pt-6 w-full">
              <h3 className="font-display text-lg font-extrabold uppercase tracking-tight text-white drop-shadow">
                Coinflip
              </h3>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-300/90 mt-0.5 truncate">
                {activeFlipsCount > 0
                  ? `${activeFlipsCount} Open · ${formatGems(activeFlipsValue)}`
                  : 'Flip A Coin'}
              </p>
            </div>
          </button>

          <button
            type="button"
            data-testid="top-game-jackpot"
            onClick={() => {
              playClick();
              onNavigate('jackpot');
            }}
            className="group game-card-emerald rounded-2xl h-[230px] sm:h-[248px] text-center cursor-pointer flex flex-col justify-end focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
          >
            <div className="absolute inset-0">
              <JackpotCardArt />
            </div>
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 game-card-seasonal-tint" />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 h-28 game-card-scrim"
            />
            <div className="relative z-10 px-3 pb-4 pt-6 w-full">
              <h3 className="font-display text-lg font-extrabold uppercase tracking-tight text-white drop-shadow">
                Jackpot
              </h3>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-300/90 mt-0.5 truncate">
                {potValue > 0
                  ? `${potPlayers} Players · ${formatGems(potValue)}`
                  : 'Win The Pot'}
              </p>
            </div>
          </button>

          <button
            type="button"
            data-testid="top-game-dice-duels"
            onClick={() => {
              playClick();
              onNavigate('dice-duels', 'classic');
            }}
            className="group game-card-emerald rounded-2xl h-[230px] sm:h-[248px] text-center cursor-pointer flex flex-col justify-end focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
          >
            <div className="absolute inset-0">
              <DiceCardArt />
            </div>
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 game-card-seasonal-tint" />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 h-28 game-card-scrim"
            />
            <div className="relative z-10 px-3 pb-4 pt-6 w-full">
              <h3 className="font-display text-lg font-extrabold uppercase tracking-tight text-white drop-shadow">
                Dice Duels
              </h3>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-300/90 mt-0.5 truncate">
                {activeClassicDuelsCount > 0
                  ? `${activeClassicDuelsCount} Live · ${formatGems(activeClassicDuelsValue)}`
                  : 'Classic 1v1 Roll'}
              </p>
            </div>
          </button>
        </div>
      </section>

      {/* Real Recent Wins Table matching screenshot design */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <Zap className="w-4 h-4 text-emerald-400" />
          <h2 className="font-display text-base font-extrabold text-white">Recent Wins</h2>
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
        </div>
        <div className="vault-card rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--vault-border)] text-[11px] font-semibold uppercase tracking-wider text-slate-400 bg-[var(--header-top-bg)]/80">
                  <th className="py-3 px-4">User</th>
                  <th className="py-3 px-4">Game</th>
                  <th className="py-3 px-4">Bet</th>
                  <th className="py-3 px-4">Multiplier</th>
                  <th className="py-3 px-4 text-right">Payout</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {recentWins.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 px-4 text-center text-slate-400">
                      No completed matches yet — start a Dice Duel or Coinflip to appear on the live feed.
                    </td>
                  </tr>
                ) : (
                  recentWins.map((win) => (
                    <tr key={win.id} className="hover:bg-white/[0.02] transition-colors">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <AvatarImage
                            src={win.avatarUrl || avatars[win.userId]}
                            username={win.username}
                            sizeClass="w-7 h-7 shrink-0"
                          />
                          <span className="font-bold text-slate-100 truncate">{win.username}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-300 font-medium whitespace-nowrap">
                        {win.game}
                      </td>
                      <td className="py-3 px-4 font-mono-num font-semibold text-white whitespace-nowrap">
                        <span className="inline-flex items-center gap-1">
                          <GemIcon className="w-3.5 h-3.5" />
                          {formatGems(win.bet)}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono-num font-bold text-sky-400 whitespace-nowrap">
                        {win.multiplier}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num font-extrabold text-emerald-400 whitespace-nowrap">
                        <span className="inline-flex items-center justify-end gap-1">
                          <GemIcon className="w-3.5 h-3.5" />
                          {formatGems(win.payout)}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Searchable Live Big Games RAP Catalog */}
      {liveRapPets.length > 0 && (
        <section id="rap-catalog" className="space-y-3.5 pt-1">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-400" />
              <h2 className="font-display text-base font-bold text-white">
                Live Big Games RAP Index
              </h2>
              <span className="text-[11px] font-mono-num text-slate-400">
                ({liveRapPets.length.toLocaleString()} pets)
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              <div className="relative flex-1 min-w-[140px] sm:flex-none">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={rapSearch}
                  onChange={(e) => setRapSearch(e.target.value)}
                  placeholder="Search all PS99 pets..."
                  className="bg-[#131c20] border border-[#24343c] focus:border-rose-500 rounded-lg pl-8 pr-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none w-full sm:w-52"
                />
              </div>

              <div className="flex flex-wrap items-center bg-[#131c20] border border-[#24343c] rounded-lg p-0.5 text-[11px] font-semibold">
                {(['All', 'Gargantuan', 'Titanic', 'Huge', 'Exclusive'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => {
                      playClick();
                      setRapRarity(tab);
                    }}
                    className={`px-2 py-1 rounded-md transition-colors cursor-pointer ${
                      rapRarity === tab
                        ? 'bg-rose-500/20 text-rose-300'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {tab}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => {
                  playClick();
                  user ? onOpenDeposit() : onOpenAuth();
                }}
                className="text-xs font-semibold text-emerald-400 hover:text-emerald-300 cursor-pointer ml-1"
              >
                Deposit Pets →
              </button>
            </div>
          </div>

          {filteredRapPets.length === 0 ? (
            <div className="vault-card rounded-xl p-8 text-center text-xs text-slate-400">
              No PS99 pets match &quot;{rapSearch}&quot;.
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {filteredRapPets.map((pet) => (
                <div
                  key={`showcase-${pet.id}`}
                  className="vault-card rounded-xl p-3 flex flex-col items-center text-center gap-2 hover:border-white/15 transition-colors"
                >
                  <PetThumbnail pet={pet} sizeClass="w-12 h-12" />
                  <div className="w-full min-w-0">
                    <p className="text-xs font-bold text-white truncate">{pet.name}</p>
                    <p className="text-[10px] text-slate-400">{pet.rarity}</p>
                  </div>
                  <div className="inline-flex items-center gap-1 font-mono-num text-xs font-bold text-amber-300">
                    <GemIcon className="w-3 h-3 shrink-0" />
                    <span>{formatGems(pet.value)}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Multi-Column Site Footer matching Video */}
      <footer className="mt-8 rounded-2xl vault-card p-6 sm:p-7 space-y-6">
        <div className="grid grid-cols-2 md:grid-cols-5 gap-6">
          <div className="col-span-2 md:col-span-2 space-y-2.5">
            <div className="flex items-center gap-2">
              <Swords className="w-5 h-5 text-sky-400" />
              <span className="font-display text-lg font-extrabold text-white">
                99<span className="text-sky-400">flip</span>
              </span>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed max-w-sm">
              99flip is a 100% PvP Pet Simulator 99 arena for Dice Duels, Color Dice, Coinflip, and Jackpot Vault. Independently operated and not affiliated with BIG Games or Roblox Corporation.
            </p>
            <p className="text-[11px] text-slate-500">
              Tickets &amp; support: <span className="text-slate-300 font-medium">99flip Discord</span>
            </p>
          </div>

          <div className="space-y-2.5">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-300">Games</h3>
            <ul className="space-y-1.5 text-xs text-slate-400">
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('dice-duels', 'classic')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  Dice Duels
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('dice-duels', 'color')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  Color Dice
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('coinflip')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  Coinflip
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('jackpot')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  Jackpot Vault
                </button>
              </li>
            </ul>
          </div>

          <div className="space-y-2.5">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-300">Platform</h3>
            <ul className="space-y-1.5 text-xs text-slate-400">
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('rewards')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  Promo Codes
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('wager-race')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  1T Wager Race
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('fairness')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  Provably Fair
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={scrollToRapCatalog}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  PS99 RAP Index
                </button>
              </li>
            </ul>
          </div>

          <div className="space-y-2.5">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-300">Community</h3>
            <ul className="space-y-1.5 text-xs text-slate-400">
              <li>
                <button
                  type="button"
                  onClick={onOpenDiscordInfo}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  Discord Server
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={onOpenRules}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  Chat Rules
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  Preferences
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => (user ? onOpenProfile() : onOpenAuth())}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  {user ? 'Your Profile' : 'Sign In'}
                </button>
              </li>
            </ul>
          </div>
        </div>

        <div className="pt-4 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
          <span>© {new Date().getFullYear()} 99flip. All rights reserved.</span>
          <span>PS99 Pets &amp; Gems · 100% Player vs Player</span>
        </div>
      </footer>
    </div>
  );
}
