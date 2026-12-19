import React, { useMemo, useState } from 'react';
import {
  ArrowDownUp,
  Bot,
  Crown,
  Eye,
  Filter,
  History,
  Palette,
  Plus,
  ShieldCheck,
  Trophy,
} from 'lucide-react';
import type { DiceColor, DiceDuelMode, DiceRoom } from '../types';
import { formatGems } from '../data/mockData';
import { playClick } from '../lib/soundFx';
import { isBotMatch } from '../lib/testBot';
import { ColorDiceCardArt } from './CoinChip';
import { AvatarImage, GemIcon, PetThumbnail } from './Icons';

interface DiceDuelsViewProps {
  rooms: DiceRoom[];
  currentUid?: string;
  canForceWin?: boolean;
  canCallBot?: boolean;
  isCallingBot?: boolean;
  avatars: Record<number, string>;
  initialModeFilter?: 'all' | DiceDuelMode;
  onCreateRoom: (mode?: DiceDuelMode) => void;
  onCallBot?: (mode: DiceDuelMode) => void;
  onJoinRoom: (room: DiceRoom) => void;
  onForceWinRoom?: (room: DiceRoom) => void;
  onCancelRoom: (room: DiceRoom) => void;
  onViewRoom: (room: DiceRoom) => void;
  onOpenFairness?: () => void;
}

const COLOR_DOT_BG: Record<DiceColor, string> = {
  Red: 'bg-rose-500',
  Green: 'bg-emerald-500',
  Purple: 'bg-purple-500',
  Blue: 'bg-sky-500',
  Gold: 'bg-amber-400',
  Cyan: 'bg-cyan-400',
};

export function DiceDuelsView({
  rooms,
  currentUid,
  canForceWin = false,
  canCallBot = false,
  isCallingBot = false,
  avatars,
  onCreateRoom,
  onCallBot,
  onJoinRoom,
  onForceWinRoom,
  onCancelRoom,
  onViewRoom,
  onOpenFairness,
}: DiceDuelsViewProps) {
  const [tab, setTab] = useState<'active' | 'history' | 'top-wins'>('active');
  const [waitingOnly, setWaitingOnly] = useState(false);
  const [sortDesc, setSortDesc] = useState(true);

  const colorRooms = useMemo(
    () => rooms.filter((r) => (r.mode || 'color') === 'color'),
    [rooms]
  );

  const displayedRooms = useMemo(() => {
    let list = [...colorRooms];

    if (tab === 'active') {
      list = list.filter((r) => r.status !== 'completed');
      if (waitingOnly) {
        list = list.filter((r) => r.status === 'waiting');
      }
    } else if (tab === 'history') {
      list = list.filter((r) => r.status === 'completed');
    } else if (tab === 'top-wins') {
      list = list.filter((r) => r.status === 'completed').sort((a, b) => b.totalValue - a.totalValue);
      return list;
    }

    list.sort((a, b) => (sortDesc ? b.totalValue - a.totalValue : a.totalValue - b.totalValue));
    return list;
  }, [colorRooms, tab, waitingOnly, sortDesc]);

  const openRooms = useMemo(
    () => displayedRooms.filter((r) => r.status !== 'completed'),
    [displayedRooms]
  );
  const recentRooms = useMemo(
    () =>
      tab === 'active'
        ? colorRooms.filter((r) => r.status === 'completed').slice(0, 10)
        : displayedRooms,
    [colorRooms, displayedRooms, tab]
  );

  const activeRoomsCount = colorRooms.filter((r) => r.status !== 'completed').length;
  const totalActiveValue = colorRooms
    .filter((r) => r.status !== 'completed')
    .reduce((acc, r) => acc + r.totalValue, 0);

  const renderRoomRow = (room: DiceRoom) => {
    const botMatch = isBotMatch(room);
    const isCreator = Boolean(currentUid && room.createdByUid === currentUid && !botMatch);
    const isColorMode = (room.mode || 'classic') === 'color';
    const leftGems =
      room.leftPlayer.gemAmount ??
      (room.leftPlayer.pets.length === 0 ? room.leftPlayer.wagerValue : 0);

    return (
      <div
        key={room.id}
        className={`vault-card vault-card-interactive animate-card-enter rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 ${
          isColorMode ? 'hover:border-purple-500/45' : 'hover:border-sky-500/45'
        }`}
      >
        <div className="flex items-center gap-4 min-w-0">
          <div className="flex items-center gap-2 shrink-0">
            <AvatarImage
              src={room.leftPlayer.avatarUrl || avatars[room.leftPlayer.userId]}
              username={room.leftPlayer.username}
              sizeClass="w-11 h-11"
            />
            <span className="text-xs font-bold text-slate-500">VS</span>
            {room.rightPlayer ? (
              <AvatarImage
                src={room.rightPlayer.avatarUrl || avatars[room.rightPlayer.userId]}
                username={room.rightPlayer.username}
                sizeClass="w-11 h-11"
              />
            ) : (
              <div className="w-11 h-11 rounded-lg bg-[#0f1619] border border-dashed border-[#2c414b] flex items-center justify-center text-sm font-bold text-slate-500">
                ?
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto">
            {room.leftPlayer.pets.slice(0, 3).map((pet, i) => (
              <PetThumbnail key={`${room.id}-lp-${i}`} pet={pet} sizeClass="w-10 h-10" />
            ))}
            {leftGems > 0 && (
              <div className="h-10 px-2.5 rounded-lg bg-[#0f1619] border border-[#24343c] flex items-center gap-1 shrink-0">
                <GemIcon className="w-3.5 h-3.5" />
                <span className="font-mono-num text-[11px] font-bold text-sky-300">
                  {formatGems(leftGems)}
                </span>
              </div>
            )}
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <div className="flex items-center gap-1.5">
                <GemIcon className="w-4 h-4 shrink-0" />
                <span className="font-mono-num text-base font-bold text-white">
                  {formatGems(room.leftPlayer.wagerValue)}
                </span>
              </div>
              <span
                className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded border ${
                  isColorMode
                    ? 'bg-purple-500/15 border-purple-500/40 text-purple-300'
                    : 'bg-sky-500/15 border-sky-500/40 text-sky-300'
                }`}
              >
                {isColorMode ? 'Color Dice' : 'Classic'}
              </span>
              {botMatch && (
                <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded border bg-amber-500/15 border-amber-400/40 text-amber-300">
                  Test Bot
                </span>
              )}
            </div>
            <div className="flex items-center gap-2 text-xs text-slate-400 truncate mt-0.5">
              <span className="truncate">
                {room.leftPlayer.username}
                {room.rightPlayer ? ` vs ${room.rightPlayer.username}` : ' · Waiting'}
              </span>
              {isColorMode && room.leftPlayer.colors && (
                <span className="inline-flex items-center gap-1 shrink-0">
                  {room.leftPlayer.colors.map((c) => (
                    <span
                      key={`lc-${c}`}
                      title={c}
                      className={`w-3 h-3 rounded-[3px] border border-white/25 shadow-sm ${COLOR_DOT_BG[c]}`}
                    />
                  ))}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between md:justify-end gap-4 shrink-0">
          <div className="text-left md:text-right">
            <p className="text-xs font-bold text-slate-300 tracking-wide">
              FIRST TO {room.firstTo}
            </p>
            <p className="font-mono-num text-xs text-slate-400 mt-0.5">
              {room.status === 'waiting'
                ? 'Open Slot (±10%)'
                : room.status === 'live'
                  ? `Auto-Rolling · ${room.leftScore}-${room.rightScore}`
                  : `Score ${room.leftScore} - ${room.rightScore}`}
            </p>
          </div>

          <div className="flex items-center gap-2">
            {room.status === 'waiting' && !isCreator && (
              <button
                type="button"
                onClick={() => {
                  playClick();
                  onJoinRoom(room);
                }}
                className="btn-crimson text-xs font-extrabold uppercase tracking-wide px-5 py-2.5 rounded-xl cursor-pointer whitespace-nowrap"
              >
                Join
              </button>
            )}
            {room.status === 'waiting' && !isCreator && canForceWin && onForceWinRoom && (
              <button
                type="button"
                onClick={() => {
                  playClick();
                  onForceWinRoom(room);
                }}
                className="btn-gold inline-flex items-center gap-1.5 text-slate-950 text-xs font-extrabold uppercase tracking-wide px-3.5 py-2.5 rounded-xl cursor-pointer whitespace-nowrap"
              >
                <Crown className="w-3.5 h-3.5" />
                <span>Force Win</span>
              </button>
            )}
            {room.status === 'waiting' && isCreator && (
              <button
                type="button"
                onClick={() => {
                  playClick();
                  onCancelRoom(room);
                }}
                className="bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-300 text-xs font-semibold px-3.5 py-2.5 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
              >
                Cancel
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                playClick();
                onViewRoom(room);
              }}
              className="btn-surface inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide px-3.5 py-2.5 rounded-xl cursor-pointer whitespace-nowrap"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>View</span>
            </button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="max-w-5xl mx-auto p-4 sm:p-5 lg:p-6 space-y-5 pb-20 md:pb-8">
      {/* Header matching new 3D emerald game look */}
      <section className="game-banner-emerald rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <div className="group w-20 h-16 sm:w-24 sm:h-[72px] shrink-0 rounded-xl overflow-hidden border border-emerald-400/25 bg-[#04100b] shadow-lg flex items-center justify-center">
            <ColorDiceCardArt />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="font-display text-xl sm:text-2xl font-extrabold text-white tracking-tight">
                Color Dice
              </h1>
              <span className="text-[11px] font-semibold text-emerald-300/90">
                100% PvP · 5% Tax
              </span>
            </div>
            <p className="text-xs text-slate-300/85 mt-0.5">
              Pick 2 colors — 4 glossy solid-color dice auto-roll! Most color hits wins (5% tax).
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {onOpenFairness && (
            <button
              type="button"
              onClick={() => {
                playClick();
                onOpenFairness();
              }}
              className="btn-surface inline-flex items-center gap-1.5 text-slate-200 text-xs font-bold uppercase tracking-wide px-3.5 py-2.5 rounded-xl transition-colors cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              <span>Fairness</span>
            </button>
          )}

          {canCallBot && onCallBot && (
            <button
              type="button"
              disabled={isCallingBot}
              onClick={() => {
                playClick();
                onCallBot('color');
              }}
              className="btn-surface !border-amber-400/45 !text-amber-200 hover:!bg-amber-500/15 inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide px-4 py-2.5 rounded-xl cursor-pointer whitespace-nowrap disabled:opacity-60"
            >
              <Bot className="w-4 h-4 text-amber-400" />
              <span>{isCallingBot ? 'Calling...' : 'Call Bot'}</span>
            </button>
          )}

          <button
            type="button"
            data-testid="create-color-dice-btn"
            onClick={() => {
              playClick();
              onCreateRoom('color');
            }}
            className="btn-crimson inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide px-5 py-2.5 rounded-xl cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Create Color Dice</span>
          </button>
        </div>
      </section>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div className="flex flex-wrap items-center gap-2">

          <button
            type="button"
            onClick={() => {
              playClick();
              setTab(tab === 'history' ? 'active' : 'history');
            }}
            className={`inline-flex items-center gap-1.5 text-xs font-semibold px-3.5 py-2.5 rounded-xl border transition-colors cursor-pointer whitespace-nowrap ${
              tab === 'history'
                ? 'bg-sky-500/15 border-sky-500/40 text-sky-400'
                : 'bg-[#131c20] border-[#24343c] text-slate-300 hover:text-white'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>History</span>
          </button>
          <button
            type="button"
            onClick={() => {
              playClick();
              setTab(tab === 'top-wins' ? 'active' : 'top-wins');
            }}
            className={`inline-flex items-center gap-1.5 text-xs font-semibold px-3.5 py-2.5 rounded-xl border transition-colors cursor-pointer whitespace-nowrap ${
              tab === 'top-wins'
                ? 'bg-amber-500/15 border-amber-500/40 text-amber-400'
                : 'bg-[#131c20] border-[#24343c] text-slate-300 hover:text-white'
            }`}
          >
            <Trophy className="w-3.5 h-3.5" />
            <span>Top Wins</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              playClick();
              setTab('active');
              setWaitingOnly((w) => !w);
            }}
            className={`inline-flex items-center gap-1.5 text-xs font-semibold px-3.5 py-2.5 rounded-xl border transition-colors cursor-pointer whitespace-nowrap ${
              waitingOnly
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-400'
                : 'bg-[#131c20] border-[#24343c] text-slate-300 hover:text-white'
            }`}
          >
            <Filter className="w-3.5 h-3.5" />
            <span>Waiting Only</span>
          </button>
          <button
            type="button"
            onClick={() => {
              playClick();
              setSortDesc((s) => !s);
            }}
            className="inline-flex items-center gap-1.5 bg-[#131c20] border border-[#24343c] hover:border-[#36505c] text-slate-200 text-xs font-semibold px-3.5 py-2.5 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
          >
            <ArrowDownUp className="w-3.5 h-3.5 text-slate-400" />
            <span>{sortDesc ? 'Highest to Lowest' : 'Lowest to Highest'}</span>
          </button>
        </div>
      </div>

      {/* OPEN GAMES Section */}
      {tab === 'active' && (
        <section className="space-y-3">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Open Games ({openRooms.length})
            </h2>
            <span className="font-mono-num text-xs text-slate-400">
              {activeRoomsCount} Active · {formatGems(totalActiveValue)} Pot
            </span>
          </div>

          {openRooms.length === 0 ? (
            <div className="vault-card rounded-2xl p-8 text-center space-y-2">
              <Palette className="w-7 h-7 text-purple-400/70 mx-auto" />
              <p className="text-sm font-bold text-white">No open Color Dice games</p>
              <p className="text-xs text-slate-400">
                Create a Color Dice match and pick 2 colors — 4 glossy solid-color dice auto-roll live.
              </p>
            </div>
          ) : (
            <div className="space-y-3">{openRooms.map(renderRoomRow)}</div>
          )}
        </section>
      )}

      {/* RECENT GAMES Section */}
      <section className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">
            {tab === 'top-wins' ? 'Top Wins' : 'Recent Games'} ({recentRooms.length})
          </h2>
        </div>

        {recentRooms.length === 0 ? (
          <div className="vault-card rounded-2xl p-6 text-center text-xs text-slate-400">
            No completed games recorded yet.
          </div>
        ) : (
          <div className="space-y-3">{recentRooms.map(renderRoomRow)}</div>
        )}
      </section>
    </div>
  );
}
