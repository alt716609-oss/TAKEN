import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  Bell,
  Check,
  ChevronDown,
  Contrast,
  Coins,
  Crown,
  Flame,
  Gamepad2,
  Gift,
  History,
  Leaf,
  LogIn,
  LogOut,
  MessageSquare,
  Send,
  Settings,
  ShieldCheck,
  Snowflake,
  Tag,
  Trees,
  Trophy,
  User,
  Users,
  Volume2,
  VolumeX,
  Wallet,
} from 'lucide-react';
import type {
  ActivePage,
  DiceDuelMode,
  NotificationItem,
  OnlinePlayerSummary,
  UserProfile,
} from '../types';
import { formatGems } from '../data/mockData';
import { computeLevelProgress } from '../lib/arenaMath';
import { playClick } from '../lib/soundFx';
import {
  GAME_COINFLIP_IMG,
  GAME_COLOR_DICE_IMG,
  GAME_JACKPOT_IMG,
} from '../data/mediaAssets';
import { UpgraderCardArt } from './CoinChip';
import { AvatarImage, GemIcon, PS99FlipLogo } from './Icons';

interface NavbarProps {
  activePage: ActivePage;
  user: UserProfile | null;
  isOwner: boolean;
  staffPanelLabel?: string;
  petRapTotal: number;
  petCount: number;
  avatars: Record<number, string>;
  notifications: NotificationItem[];
  showHolidayLights: boolean;
  sfxMuted: boolean;
  chatOpen: boolean;
  onToggleSfx: () => void;
  onToggleDesktopChat: () => void;
  onToggleMobileChat: () => void;
  onNavigate: (page: ActivePage, duelMode?: DiceDuelMode) => void;
  onOpenWallet: () => void;
  onOpenProfileModal: () => void;
  onOpenFullProfile: () => void;
  onOpenTransactions: () => void;
  onOpenSettings: () => void;
  onOpenOwnerPanel: () => void;
  onOpenDiscordInfo: () => void;
  onOpenAuth: () => void;
  onLogout: () => void;
  onMarkAllRead: () => void;
  onOpenTip?: (recipient?: { uid?: string; username?: string }) => void;
  onlineCount?: number;
  signedInCount?: number;
  guestCount?: number;
  onlinePlayers?: OnlinePlayerSummary[];
}

export function Navbar({
  activePage,
  user,
  isOwner,
  staffPanelLabel = 'Owner Panel',
  petRapTotal,
  petCount,
  avatars,
  notifications,
  showHolidayLights,
  sfxMuted,
  chatOpen,
  onToggleSfx,
  onToggleDesktopChat,
  onToggleMobileChat,
  onNavigate,
  onOpenWallet,
  onOpenProfileModal,
  onOpenFullProfile,
  onOpenTransactions,
  onOpenSettings,
  onOpenOwnerPanel,
  onOpenDiscordInfo,
  onOpenAuth,
  onLogout,
  onMarkAllRead,
  onOpenTip,
  onlineCount = 1,
  signedInCount = 0,
  guestCount = 0,
  onlinePlayers = [],
}: NavbarProps) {
  const [gamesOpen, setGamesOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [onlineOpen, setOnlineOpen] = useState(false);
  const [themeOpen, setThemeOpen] = useState(false);
  const [season, setSeason] = useState<'christmas' | 'autumn' | 'halloween' | 'normal'>(() => {
    if (typeof window === 'undefined') return 'christmas';
    const saved = window.localStorage.getItem('99flip-season');
    if (saved === 'christmas' || saved === 'autumn' || saved === 'halloween' || saved === 'normal') {
      return saved;
    }
    return showHolidayLights ? 'christmas' : 'normal';
  });
  const gamesRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);
  const onlineRef = useRef<HTMLDivElement>(null);
  const themeRef = useRef<HTMLDivElement>(null);

  const unreadCount = notifications.filter((n) => !n.read).length;

  useEffect(() => {
    document.documentElement.setAttribute('data-season', season);
    try {
      window.localStorage.setItem('99flip-season', season);
    } catch {
      // ignore storage errors
    }
  }, [season]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (gamesRef.current && !gamesRef.current.contains(e.target as Node)) {
        setGamesOpen(false);
      }
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
      if (onlineRef.current && !onlineRef.current.contains(e.target as Node)) {
        setOnlineOpen(false);
      }
      if (themeRef.current && !themeRef.current.contains(e.target as Node)) {
        setThemeOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const avatarSrc = user ? user.avatarUrl || avatars[user.id] : undefined;
  const levelInfo = computeLevelProgress(user?.totalWagered || 0);

  return (
    <header className="relative z-40 shrink-0 site-header-surface backdrop-blur-xl border-b shadow-[0_12px_30px_rgba(0,0,0,0.65)]">
      {/* Slim Top Utility Strip */}
      <div className="h-8 px-2.5 sm:px-5 site-header-strip border-b flex items-center justify-between gap-2 sm:gap-3 text-[11px]">
        <div className="min-w-0 flex-1 flex items-center gap-3 sm:gap-5 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => {
              playClick();
              onNavigate('wager-race');
            }}
            className={`inline-flex items-center gap-1.5 font-bold uppercase tracking-wide whitespace-nowrap transition-colors cursor-pointer ${
              activePage === 'wager-race'
                ? 'text-amber-300'
                : 'text-amber-400 hover:text-amber-300'
            }`}
          >
            <Trophy className="w-3.5 h-3.5" />
            <span>1T Christmas</span>
          </button>

          <button
            type="button"
            onClick={() => {
              playClick();
              onNavigate('rewards');
            }}
            className={`inline-flex items-center gap-1.5 font-medium whitespace-nowrap transition-colors cursor-pointer ${
              activePage === 'rewards' ? 'text-white' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Tag className="w-3.5 h-3.5 text-sky-400" />
            <span>Promo codes</span>
          </button>

          <button
            type="button"
            onClick={() => {
              playClick();
              onNavigate('fairness');
            }}
            className={`inline-flex items-center gap-1.5 font-medium whitespace-nowrap transition-colors cursor-pointer ${
              activePage === 'fairness' ? 'text-white' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
            <span>Fairness</span>
          </button>

          <button
            type="button"
            onClick={() => {
              playClick();
              setOnlineOpen(false);
              setGamesOpen(false);
              setMenuOpen(false);
              setNotifOpen(false);
              onOpenDiscordInfo();
            }}
            className="inline-flex items-center gap-1.5 font-medium text-indigo-300 hover:text-indigo-200 whitespace-nowrap transition-colors cursor-pointer"
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span>Discord</span>
          </button>

          {onOpenTip && (
            <button
              type="button"
              data-testid="navbar-tip-btn"
              onClick={() => {
                playClick();
                setOnlineOpen(false);
                setGamesOpen(false);
                setMenuOpen(false);
                setNotifOpen(false);
                onOpenTip();
              }}
              className="inline-flex items-center gap-1.5 font-bold text-emerald-300 hover:text-emerald-200 whitespace-nowrap transition-colors cursor-pointer"
            >
              <Send className="w-3 h-3" />
              <span>Tip</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-2.5 sm:gap-3 shrink-0 text-slate-400 font-medium">
          <div className="relative" ref={onlineRef}>
            <button
              type="button"
              data-testid="navbar-online-indicator"
              aria-expanded={onlineOpen}
              onClick={() => {
                playClick();
                setOnlineOpen((prev) => !prev);
                setGamesOpen(false);
                setMenuOpen(false);
                setNotifOpen(false);
              }}
              title={
                signedInCount > 0
                  ? `${onlineCount} online now (${signedInCount} signed in · ${Math.max(0, guestCount)} guest)`
                  : `${onlineCount} player${onlineCount === 1 ? '' : 's'} online now`
              }
              className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/25 text-emerald-300 font-mono-num text-[11px] font-bold whitespace-nowrap transition-colors cursor-pointer"
            >
              <span className="relative flex h-2 w-2 shrink-0">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400" />
              </span>
              <span data-testid="online-players-count">{Math.max(1, onlineCount)}</span>
              <span className="text-[10px] font-semibold text-emerald-200/90">Online</span>
            </button>

            {onlineOpen && (
              <div
                data-testid="online-players-popover"
                className="fixed sm:absolute right-3 sm:right-0 top-9 sm:top-full sm:mt-2 w-[min(92vw,18rem)] bg-[#141a27] border border-white/[0.1] rounded-xl shadow-2xl overflow-hidden animate-modal-enter z-50 text-left"
              >
                <div className="px-3.5 py-2.5 border-b border-white/[0.07] bg-[#0e131e] flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Users className="w-3.5 h-3.5 text-emerald-400" />
                    <span className="text-xs font-bold text-white">Live Players</span>
                  </div>
                  <span className="font-mono-num text-[10px] font-bold text-emerald-300">
                    {Math.max(1, onlineCount)} total
                  </span>
                </div>
                <div className="px-3.5 py-2 border-b border-white/[0.06] flex items-center justify-between text-[11px] text-slate-400 font-mono-num">
                  <span>{signedInCount} signed in</span>
                  <span>{Math.max(0, guestCount)} guest{guestCount === 1 ? '' : 's'}</span>
                </div>
                <div className="max-h-60 overflow-y-auto divide-y divide-white/[0.05]">
                  {onlinePlayers.length === 0 ? (
                    <div className="px-3.5 py-4 text-center text-[11px] text-slate-400">
                      No signed-in players active right now.
                    </div>
                  ) : (
                    onlinePlayers.map((pl) => {
                      const isSelf = Boolean(user && user.uid === pl.uid);
                      return (
                        <div
                          key={pl.uid}
                          className="px-3.5 py-2 flex items-center justify-between gap-2 hover:bg-white/[0.03]"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <AvatarImage
                              src={pl.avatarUrl}
                              username={pl.username}
                              sizeClass="w-6 h-6"
                            />
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-white truncate">
                                @{pl.username}
                                {isSelf && (
                                  <span className="ml-1 text-[10px] text-sky-400">(You)</span>
                                )}
                              </p>
                              <p className="text-[10px] font-mono-num text-slate-400">
                                Lvl {pl.level || 1} · {pl.rank || 'Player'}
                              </p>
                            </div>
                          </div>
                          {!isSelf && onOpenTip && (
                            <button
                              type="button"
                              onClick={() => {
                                playClick();
                                setOnlineOpen(false);
                                onOpenTip({ uid: pl.uid, username: pl.username });
                              }}
                              className="px-2 py-1 rounded-md bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-[10px] font-bold text-emerald-300 cursor-pointer shrink-0"
                            >
                              Tip
                            </button>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>
          <span className="hidden md:inline font-mono-num text-[10px] text-slate-500">
            100% PvP · PS99 RAP Synced
          </span>
          {isOwner && (
            <button
              type="button"
              onClick={() => {
                playClick();
                onOpenOwnerPanel();
              }}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                activePage === 'owner-panel'
                  ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                  : 'bg-amber-500/10 border-amber-500/30 text-amber-300 hover:bg-amber-500/20 hover:text-amber-200'
              }`}
            >
              <Crown className="w-3 h-3 shrink-0" />
              <span>{staffPanelLabel}</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Header Bar */}
      <div className="h-14 sm:h-16 px-2 sm:px-5 flex items-center justify-between gap-1.5 sm:gap-4">
        {/* Left: Brand + GAMES Dropdown + REWARDS */}
        <div className="min-w-0 flex items-center gap-1.5 sm:gap-4 shrink-0">
          <button
            type="button"
            onClick={() => {
              playClick();
              onNavigate('home');
            }}
            aria-label="99flip Home"
            className="cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 rounded-lg shrink-0"
          >
            <PS99FlipLogo />
          </button>

          {/* GAMES Mega Dropdown */}
          <div className="relative" ref={gamesRef}>
            <button
              type="button"
              onClick={() => {
                playClick();
                setGamesOpen((prev) => !prev);
                setMenuOpen(false);
                setNotifOpen(false);
              }}
              aria-expanded={gamesOpen}
              className={`inline-flex items-center gap-1 sm:gap-2 px-2 sm:px-3 py-1.5 sm:py-2 rounded-xl text-[11px] sm:text-xs font-bold uppercase tracking-wider transition-all cursor-pointer whitespace-nowrap btn-surface ${
                gamesOpen || activePage === 'dice-duels' || activePage === 'coinflip' || activePage === 'jackpot' || activePage === 'upgrader'
                  ? '!border-sky-400/50 !text-white'
                  : 'text-slate-200'
              }`}
            >
              <Gamepad2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-rose-400 shrink-0" />
              <span>Games</span>
              <ChevronDown
                className={`w-3 h-3 sm:w-3.5 sm:h-3.5 text-slate-400 transition-transform duration-150 shrink-0 ${
                  gamesOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {gamesOpen && (
              <div className="fixed sm:absolute left-3 right-3 sm:left-0 sm:right-auto mt-2.5 sm:w-[420px] vault-card rounded-2xl p-3 grid grid-cols-2 gap-2.5 animate-modal-enter z-50">
                <button
                  type="button"
                  onClick={() => {
                    playClick();
                    setGamesOpen(false);
                    onNavigate('dice-duels', 'color');
                  }}
                  className="group rounded-xl bg-[#0b261a] hover:bg-[#103624] border border-emerald-500/20 hover:border-emerald-400/50 p-2.5 text-left transition-all cursor-pointer flex items-center gap-3"
                >
                  <div className="w-12 h-11 rounded-lg bg-[#05120c] overflow-hidden shrink-0 flex items-center justify-center">
                    <img
                      src={GAME_COLOR_DICE_IMG}
                      alt="Color Dice"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-110 transition-transform"
                    />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-extrabold text-white truncate">Color Dice</p>
                    <p className="text-[11px] text-slate-300/80 truncate">Pick your colors</p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    playClick();
                    setGamesOpen(false);
                    onNavigate('coinflip');
                  }}
                  className="group rounded-xl bg-[#0b261a] hover:bg-[#103624] border border-emerald-500/20 hover:border-emerald-400/50 p-2.5 text-left transition-all cursor-pointer flex items-center gap-3"
                >
                  <div className="w-12 h-11 rounded-lg bg-[#05120c] overflow-hidden shrink-0 flex items-center justify-center">
                    <img
                      src={GAME_COINFLIP_IMG}
                      alt="Coinflip"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-110 transition-transform"
                    />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-extrabold text-white truncate">Coinflip</p>
                    <p className="text-[11px] text-slate-300/80 truncate">Flip a coin</p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    playClick();
                    setGamesOpen(false);
                    onNavigate('jackpot');
                  }}
                  className="group rounded-xl bg-[#0b261a] hover:bg-[#103624] border border-emerald-500/20 hover:border-emerald-400/50 p-2.5 text-left transition-all cursor-pointer flex items-center gap-3"
                >
                  <div className="w-12 h-11 rounded-lg bg-[#05120c] overflow-hidden shrink-0 flex items-center justify-center">
                    <img
                      src={GAME_JACKPOT_IMG}
                      alt="Jackpot"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-110 transition-transform"
                    />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-extrabold text-white truncate">Jackpot</p>
                    <p className="text-[11px] text-slate-300/80 truncate">Win the pot</p>
                  </div>
                </button>

                <button
                  type="button"
                  data-testid="nav-game-upgrader"
                  onClick={() => {
                    playClick();
                    setGamesOpen(false);
                    onNavigate('upgrader');
                  }}
                  className="group rounded-xl bg-[#0b261a] hover:bg-[#103624] border border-emerald-500/20 hover:border-emerald-400/50 p-2.5 text-left transition-all cursor-pointer flex items-center gap-3"
                >
                  <div className="w-12 h-11 rounded-lg bg-[#05120c] overflow-hidden shrink-0 flex items-center justify-center">
                    <UpgraderCardArt />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-extrabold text-white truncate">Upgrader</p>
                    <p className="text-[11px] text-slate-300/80 truncate">Upgrade your loot</p>
                  </div>
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              playClick();
              onNavigate('rewards');
            }}
            className={`hidden md:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer whitespace-nowrap ${
              activePage === 'rewards'
                ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/35'
                : 'text-slate-300 hover:text-white hover:bg-white/[0.04]'
            }`}
          >
            <Gift className="w-4 h-4 text-emerald-400" />
            <span>Rewards</span>
          </button>
        </div>

        {/* Center/Right: Unified Balance (Gems + Pet RAP) + Green WALLET + Account */}
        <div className="flex items-center gap-1 sm:gap-2.5 shrink-0">
          <div
            title={
              user
                ? `${formatGems(user.gems)} Gems + ${formatGems(petRapTotal)} Pet RAP (${petCount} pets)`
                : 'Sign in to view your Gems + Pet RAP balance'
            }
            className={`${
              user ? 'flex' : 'hidden sm:flex'
            } items-center bg-[var(--header-top-bg)] border border-[var(--header-border)] rounded-xl p-0.5 sm:p-1 gap-0.5 sm:gap-1 shadow-inner`}
          >
            <button
              type="button"
              onClick={() => {
                playClick();
                user ? onOpenWallet() : onOpenAuth();
              }}
              className="flex items-center gap-1 sm:gap-1.5 px-1.5 sm:px-2.5 py-1 rounded-lg hover:bg-white/[0.04] transition-colors cursor-pointer"
            >
              <GemIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              <span className="font-mono-num text-[11px] sm:text-sm font-bold text-white whitespace-nowrap max-w-[74px] sm:max-w-none truncate">
                {user ? formatGems(user.gems + petRapTotal) : '0'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                playClick();
                user ? onOpenWallet() : onOpenAuth();
              }}
              aria-label="Wallet"
              className="btn-crimson flex items-center gap-1 sm:gap-1.5 text-[11px] sm:text-xs font-extrabold uppercase tracking-wide px-2 sm:px-3.5 py-1.5 sm:py-2 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
            >
              <Wallet className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Wallet</span>
            </button>

            {/* Seasonal Theme Switcher (Christmas / Autumn / Halloween / Normal look) */}
            <div className="relative" ref={themeRef}>
              <button
                type="button"
                data-testid="season-theme-btn"
                aria-expanded={themeOpen}
                aria-label="Switch seasonal theme"
                onClick={() => {
                  playClick();
                  setThemeOpen((prev) => !prev);
                  setGamesOpen(false);
                  setMenuOpen(false);
                  setNotifOpen(false);
                  setOnlineOpen(false);
                }}
                className="flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 sm:py-2 rounded-lg bg-[var(--vault-elevated)] hover:brightness-115 border border-[var(--vault-border)] text-[11px] sm:text-xs font-bold transition-all cursor-pointer whitespace-nowrap"
              >
                {season === 'christmas' && (
                  <>
                    <Trees className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span className="hidden md:inline text-amber-300">Christmas</span>
                  </>
                )}
                {season === 'autumn' && (
                  <>
                    <Leaf className="w-3.5 h-3.5 text-orange-400 shrink-0" />
                    <span className="hidden md:inline text-orange-200">Autumn</span>
                  </>
                )}
                {season === 'halloween' && (
                  <>
                    <Flame className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <span className="hidden md:inline text-purple-200">Halloween</span>
                  </>
                )}
                {season === 'normal' && (
                  <>
                    <Contrast className="w-3.5 h-3.5 text-slate-300 shrink-0" />
                    <span className="hidden md:inline text-slate-200">Normal look</span>
                  </>
                )}
              </button>

              {themeOpen && (
                <div
                  data-testid="season-theme-menu"
                  className="absolute right-0 top-full mt-2 w-44 rounded-xl bg-[var(--vault-surface)] border border-[var(--vault-border)] shadow-[0_18px_40px_rgba(0,0,0,0.8)] p-1.5 animate-modal-enter z-50"
                >
                  {(
                    [
                      { id: 'christmas', label: 'Christmas', icon: Trees, iconCls: 'text-emerald-400' },
                      { id: 'autumn', label: 'Autumn', icon: Leaf, iconCls: 'text-orange-400' },
                      { id: 'halloween', label: 'Halloween', icon: Flame, iconCls: 'text-amber-400' },
                      { id: 'normal', label: 'Normal look', icon: Contrast, iconCls: 'text-slate-300' },
                    ] as const
                  ).map((opt) => {
                    const Icon = opt.icon;
                    const active = season === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          playClick();
                          setSeason(opt.id);
                          setThemeOpen(false);
                        }}
                        className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                          active
                            ? 'bg-white/[0.08] text-white'
                            : 'text-slate-300 hover:bg-white/[0.05] hover:text-white'
                        }`}
                      >
                        <span className="flex items-center gap-2.5">
                          <Icon className={`w-4 h-4 shrink-0 ${opt.iconCls}`} />
                          <span>{opt.label}</span>
                        </span>
                        {active && <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {user ? (
            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => {
                  playClick();
                  setMenuOpen((prev) => !prev);
                  setNotifOpen(false);
                  setGamesOpen(false);
                }}
                aria-label="Account menu"
                className="flex items-center gap-1 sm:gap-2 bg-[var(--vault-elevated)] hover:brightness-110 border border-[var(--vault-border)] rounded-xl px-1.5 sm:px-2.5 py-1 sm:py-1.5 transition-all cursor-pointer"
              >
                <span className="hidden sm:inline-flex items-center justify-center min-w-[24px] h-5 px-1.5 rounded-md bg-[var(--header-top-bg)] text-[10px] font-bold font-mono-num text-amber-300 border border-amber-400/25">
                  {levelInfo.level}
                </span>
                <AvatarImage src={avatarSrc} username={user.username} sizeClass="w-6 h-6 sm:w-7 sm:h-7" />
                <span className="hidden sm:inline text-xs sm:text-sm font-semibold text-slate-100 max-w-[120px] truncate">
                  {user.username}
                </span>
                <ChevronDown
                  className={`w-3.5 h-3.5 sm:w-4 sm:h-4 text-slate-400 transition-transform duration-150 ${
                    menuOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {menuOpen && (
                <div className="absolute right-0 mt-2 w-[min(85vw,14rem)] bg-[var(--vault-surface)] border border-[var(--vault-border)] rounded-xl shadow-2xl py-1.5 animate-modal-enter z-50">
                  {isOwner && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          onOpenOwnerPanel();
                        }}
                        className="w-full px-3.5 py-2.5 text-left text-sm text-amber-300 hover:bg-amber-500/10 flex items-center gap-3 font-semibold transition-colors cursor-pointer"
                      >
                        <Crown className="w-4 h-4 text-amber-400" />
                        <span>{staffPanelLabel}</span>
                      </button>
                      <div className="my-1 border-t border-white/[0.06]" />
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onOpenFullProfile();
                    }}
                    className="w-full px-3.5 py-2.5 text-left text-sm text-slate-200 hover:bg-white/[0.05] hover:text-white flex items-center gap-3 transition-colors cursor-pointer"
                  >
                    <User className="w-4 h-4 text-slate-400" />
                    <span>Account</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onOpenTransactions();
                    }}
                    className="w-full px-3.5 py-2.5 text-left text-sm text-slate-200 hover:bg-white/[0.05] hover:text-white flex items-center gap-3 transition-colors cursor-pointer"
                  >
                    <Wallet className="w-4 h-4 text-slate-400" />
                    <span>Transactions</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onOpenProfileModal();
                    }}
                    className="w-full px-3.5 py-2.5 text-left text-sm text-slate-200 hover:bg-white/[0.05] hover:text-white flex items-center gap-3 transition-colors cursor-pointer"
                  >
                    <Activity className="w-4 h-4 text-slate-400" />
                    <span>Activity</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onOpenFullProfile();
                    }}
                    className="w-full px-3.5 py-2.5 text-left text-sm text-slate-200 hover:bg-white/[0.05] hover:text-white flex items-center gap-3 transition-colors cursor-pointer"
                  >
                    <History className="w-4 h-4 text-slate-400" />
                    <span>Game History</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      setNotifOpen(true);
                    }}
                    className="sm:hidden w-full px-3.5 py-2.5 text-left text-sm text-slate-200 hover:bg-white/[0.05] hover:text-white flex items-center justify-between gap-3 transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-3">
                      <Bell className="w-4 h-4 text-slate-400" />
                      <span>Notifications</span>
                    </span>
                    {unreadCount > 0 && (
                      <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-[10px] font-bold text-white flex items-center justify-center font-mono-num">
                        {unreadCount}
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onToggleSfx();
                    }}
                    className="sm:hidden w-full px-3.5 py-2.5 text-left text-sm text-slate-200 hover:bg-white/[0.05] hover:text-white flex items-center gap-3 transition-colors cursor-pointer"
                  >
                    {sfxMuted ? (
                      <VolumeX className="w-4 h-4 text-slate-500" />
                    ) : (
                      <Volume2 className="w-4 h-4 text-sky-400" />
                    )}
                    <span>{sfxMuted ? 'Sound: Muted' : 'Sound: On'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onOpenSettings();
                    }}
                    className="w-full px-3.5 py-2.5 text-left text-sm text-slate-200 hover:bg-white/[0.05] hover:text-white flex items-center gap-3 transition-colors cursor-pointer"
                  >
                    <Settings className="w-4 h-4 text-slate-400" />
                    <span>Settings</span>
                  </button>
                  <div className="my-1 border-t border-white/[0.06]" />
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onLogout();
                    }}
                    className="w-full px-3.5 py-2.5 text-left text-sm text-rose-400 hover:bg-rose-500/10 hover:text-rose-300 flex items-center gap-3 transition-colors cursor-pointer"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>Sign Out</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                playClick();
                onOpenAuth();
              }}
              className="btn-crimson flex items-center gap-1.5 text-[11px] sm:text-xs font-extrabold uppercase tracking-wide px-3 sm:px-4 py-1.5 sm:py-2 rounded-xl cursor-pointer whitespace-nowrap"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Sign In</span>
            </button>
          )}

          {/* Audio SFX */}
          <button
            type="button"
            onClick={onToggleSfx}
            title={sfxMuted ? 'Unmute Arena Sound Effects' : 'Mute Arena Sound Effects'}
            aria-label={sfxMuted ? 'Unmute sound effects' : 'Mute sound effects'}
            className="hidden sm:flex w-9 h-9 rounded-xl bg-[#171d2c] hover:bg-[#1e2638] border border-white/[0.07] items-center justify-center text-slate-300 hover:text-white transition-colors cursor-pointer"
          >
            {sfxMuted ? (
              <VolumeX className="w-4 h-4 text-slate-500" />
            ) : (
              <Volume2 className="w-4 h-4 text-sky-400" />
            )}
          </button>

          {/* Notifications */}
          <div className="relative" ref={notifRef}>
            <button
              type="button"
              onClick={() => {
                setNotifOpen((prev) => !prev);
                setMenuOpen(false);
                setGamesOpen(false);
              }}
              aria-label="Notifications"
              className="hidden sm:flex relative w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-[#171d2c] hover:bg-[#1e2638] border border-white/[0.07] items-center justify-center text-slate-300 hover:text-white transition-colors cursor-pointer"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[16px] h-[16px] px-1 rounded-full bg-rose-500 text-[10px] font-bold text-white flex items-center justify-center font-mono-num">
                  {unreadCount}
                </span>
              )}
            </button>

            {notifOpen && (
              <div className="fixed sm:absolute left-3 right-3 sm:left-auto sm:right-0 top-[5.75rem] sm:top-full sm:mt-2 sm:w-80 bg-[#161b26] border border-white/[0.08] rounded-xl shadow-2xl overflow-hidden animate-modal-enter z-50">
                <div className="px-4 py-3 border-b border-white/[0.06] flex items-center justify-between">
                  <span className="text-sm font-semibold text-white">Notifications</span>
                  {notifications.length > 0 && (
                    <button
                      type="button"
                      onClick={onMarkAllRead}
                      className="text-xs text-sky-400 hover:text-sky-300 font-medium cursor-pointer"
                    >
                      Mark all read
                    </button>
                  )}
                </div>
                <div className="max-h-72 overflow-y-auto divide-y divide-white/[0.05]">
                  {notifications.length === 0 ? (
                    <div className="px-4 py-8 text-center text-xs text-slate-400">
                      No notifications yet.
                    </div>
                  ) : (
                    notifications.map((n) => (
                      <div
                        key={n.id}
                        className={`px-4 py-3 transition-colors ${
                          n.read ? 'opacity-65' : 'bg-white/[0.03]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-white">{n.title}</span>
                          <span className="text-[11px] text-slate-400 shrink-0">{n.time}</span>
                        </div>
                        <p className="text-xs text-slate-400 mt-1 leading-relaxed">{n.detail}</p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Chat Toggle (Mobile + Desktop) */}
          <button
            type="button"
            onClick={() => {
              playClick();
              onToggleDesktopChat();
            }}
            title={chatOpen ? 'Hide Live Chat' : 'Open Live Chat'}
            aria-label="Toggle Desktop Live Chat"
            className={`hidden lg:flex w-9 h-9 rounded-xl border items-center justify-center transition-colors cursor-pointer ${
              chatOpen
                ? 'bg-blue-500/20 border-blue-500/45 text-blue-300'
                : 'bg-[#171d2c] hover:bg-[#1e2638] border-white/[0.07] text-slate-300 hover:text-white'
            }`}
          >
            <MessageSquare className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => {
              playClick();
              onToggleMobileChat();
            }}
            title="Toggle Live Chat"
            aria-label="Toggle Live Chat"
            className="lg:hidden w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-[#171d2c] hover:bg-[#1e2638] border border-white/[0.07] flex items-center justify-center text-slate-300 hover:text-white transition-colors cursor-pointer"
          >
            <MessageSquare className="w-4 h-4" />
          </button>
        </div>
      </div>

      {season === 'christmas' ? (
        <div
          aria-hidden="true"
          data-testid="christmas-lights-bar"
          className="relative h-8 w-full overflow-hidden pointer-events-none select-none bg-[var(--header-top-bg)]/95 border-t border-sky-200/15"
        >
          {/* Festive candy-cane top micro-stripe */}
          <div
            className="absolute inset-x-0 top-0 h-[3px] opacity-95"
            style={{
              background:
                'repeating-linear-gradient(135deg, #ef4444 0 8px, #f8fafc 8px 16px, #10b981 16px 24px, #f8fafc 24px 32px)',
            }}
          />
          {/* Frosted snowcap glow lip */}
          <div
            className="absolute inset-x-0 top-[3px] h-2 opacity-90"
            style={{
              background:
                'linear-gradient(180deg, rgba(224,247,255,0.45) 0%, rgba(186,230,253,0.08) 70%, transparent 100%)',
            }}
          />
          {/* Braided pine garland swoop */}
          <svg
            viewBox="0 0 1200 28"
            preserveAspectRatio="none"
            className="absolute inset-x-0 top-[3px] w-full h-6"
          >
            <path
              d="M0,4 Q75,23 150,4 T300,4 T450,4 T600,4 T750,4 T900,4 T1050,4 T1200,4"
              fill="none"
              stroke="#0c3b28"
              strokeWidth="5.5"
              strokeLinecap="round"
            />
            <path
              d="M0,4 Q75,23 150,4 T300,4 T450,4 T600,4 T750,4 T900,4 T1050,4 T1200,4"
              fill="none"
              stroke="#14532d"
              strokeWidth="2.4"
              strokeDasharray="4 5"
              strokeLinecap="round"
            />
            <path
              d="M0,4 Q75,23 150,4 T300,4 T450,4 T600,4 T750,4 T900,4 T1050,4 T1200,4"
              fill="none"
              stroke="#1e293b"
              strokeWidth="1.2"
            />
          </svg>
          {/* Alternating fairy bulbs, mini baubles & snowflakes */}
          <div className="relative flex items-start justify-around px-1 pt-[2px] w-full">
            {Array.from({ length: 30 }).map((_, idx) => {
              const colors = ['#f43f5e', '#34d399', '#facc15', '#38bdf8', '#fb7185', '#e0f2fe'];
              const c = colors[idx % colors.length];
              const isFlake = idx % 6 === 3;
              const isBauble = idx % 6 === 0;
              const drop = idx % 2 === 0 ? 'mt-3' : 'mt-1.5';
              if (isFlake) {
                return (
                  <div key={idx} className={`flex flex-col items-center ${drop}`}>
                    <Snowflake
                      className="w-3.5 h-3.5 text-sky-100 animate-bulb-twinkle drop-shadow-[0_0_6px_rgba(186,230,253,0.9)]"
                      style={{ animationDelay: `${(idx % 5) * 0.35}s` }}
                    />
                  </div>
                );
              }
              if (isBauble) {
                const baubleColor = idx % 12 === 0 ? '#ef4444' : '#f59e0b';
                return (
                  <div key={idx} className={`flex flex-col items-center ${drop}`}>
                    <span className="w-1.5 h-1 rounded-t-[1px] bg-amber-300/90" />
                    <span
                      className="w-3 h-3 rounded-full border border-white/30"
                      style={{
                        background: `radial-gradient(circle at 32% 28%, #ffffff 0%, ${baubleColor} 45%, #111827 120%)`,
                        boxShadow: `0 2px 10px 1px ${baubleColor}`,
                      }}
                    />
                  </div>
                );
              }
              return (
                <div key={idx} className={`flex flex-col items-center ${drop}`}>
                  <span className="w-1.5 h-1.5 rounded-t-[2px] bg-emerald-950 border border-slate-700/70" />
                  <span
                    className="relative w-2.5 h-3.5 rounded-full animate-bulb-twinkle"
                    style={{
                      background: `radial-gradient(circle at 35% 30%, #ffffff 0%, ${c} 42%, ${c} 100%)`,
                      boxShadow: `0 2px 12px 2px ${c}`,
                      animationDelay: `${(idx % 6) * 0.28}s`,
                    }}
                  />
                </div>
              );
            })}
          </div>
        </div>
      ) : season === 'autumn' ? (
        <div
          aria-hidden="true"
          data-testid="autumn-garland-bar"
          className="relative h-7 w-full overflow-hidden pointer-events-none select-none bg-[var(--header-top-bg)]/90 border-t border-amber-500/15"
        >
          {/* Warm copper top highlight */}
          <div className="h-[2px] w-full bg-gradient-to-r from-red-700/80 via-amber-400/90 to-orange-600/80" />
          {/* Rustic twine festoon wire */}
          <svg
            viewBox="0 0 1200 26"
            preserveAspectRatio="none"
            className="absolute inset-x-0 top-0 w-full h-5"
          >
            <path
              d="M0,4 Q80,22 160,4 T320,4 T480,4 T640,4 T800,4 T960,4 T1120,4 T1200,4"
              fill="none"
              stroke="#5c3317"
              strokeWidth="2.4"
            />
          </svg>
          {/* Alternating warm Edison bulbs & tiny crimson/amber leaves */}
          <div className="relative flex items-start justify-around px-2 w-full">
            {Array.from({ length: 24 }).map((_, idx) => {
              const isLeaf = idx % 2 === 1;
              const drop = idx % 2 === 0 ? 'mt-2' : 'mt-1.5';
              if (isLeaf) {
                const leafColor = idx % 4 === 1 ? '#ea580c' : '#dc2626';
                return (
                  <svg
                    key={idx}
                    viewBox="0 0 16 18"
                    className={`w-3.5 h-4 ${drop} opacity-90 drop-shadow-[0_2px_4px_rgba(0,0,0,0.65)]`}
                  >
                    <path
                      d="M8,1 L10,5 L14,4 L12,8 L15,10 L10,11 L10,14 L8,13 L6,14 L6,11 L1,10 L4,8 L2,4 L6,5 Z"
                      fill={leafColor}
                    />
                  </svg>
                );
              }
              return (
                <div key={idx} className={`flex flex-col items-center ${drop}`}>
                  <span className="w-1.5 h-1.5 rounded-t-[2px] bg-[#3b2110]" />
                  <span
                    className="w-2.5 h-3.5 rounded-full animate-bulb-twinkle"
                    style={{
                      background:
                        'radial-gradient(circle at 38% 30%, #fffbeb 0%, #fde68a 38%, #f59e0b 100%)',
                      boxShadow: '0 2px 14px 3px rgba(245, 158, 11, 0.78)',
                      animationDelay: `${(idx % 5) * 0.45}s`,
                    }}
                  />
                </div>
              );
            })}
          </div>
        </div>
      ) : season === 'halloween' ? (
        <div
          aria-hidden="true"
          data-testid="halloween-garland-bar"
          className="relative h-7 w-full overflow-hidden pointer-events-none select-none bg-[var(--header-top-bg)]/90 border-t border-purple-500/20"
        >
          {/* Enchanted purple-to-orange rim */}
          <div className="h-[2px] w-full bg-gradient-to-r from-purple-600/90 via-orange-500/90 to-fuchsia-600/85" />
          {/* Haunted iron festoon wire */}
          <svg
            viewBox="0 0 1200 26"
            preserveAspectRatio="none"
            className="absolute inset-x-0 top-0 w-full h-5"
          >
            <path
              d="M0,4 Q65,24 130,5 T260,5 T390,5 T520,5 T650,5 T780,5 T910,5 T1040,5 T1170,5 L1200,4"
              fill="none"
              stroke="#2e1a47"
              strokeWidth="2.4"
            />
          </svg>
          {/* Flickering haunted bulbs + miniature bat silhouettes */}
          <div className="relative flex items-start justify-around px-1.5 w-full">
            {Array.from({ length: 26 }).map((_, idx) => {
              const isBat = idx % 5 === 2;
              if (isBat) {
                return (
                  <svg
                    key={idx}
                    viewBox="0 0 28 14"
                    className="w-6 h-3.5 mt-2.5 text-[#13091f] drop-shadow-[0_0_5px_rgba(168,85,247,0.65)]"
                    fill="currentColor"
                  >
                    <path d="M14,4 C16,2 19,2 21,5 C23,3 26,3 28,6 C24,6 22,9 19,10 C17,8 15,8 14,10 C13,8 11,8 9,10 C6,9 4,6 0,6 C2,3 5,3 7,5 C9,2 12,2 14,4 Z" />
                  </svg>
                );
              }
              const palette = ['#f97316', '#a855f7', '#84cc16', '#fb923c', '#c084fc'];
              const c = palette[idx % palette.length];
              const drop = idx % 2 === 0 ? 'mt-2' : 'mt-1';
              return (
                <div key={idx} className={`flex flex-col items-center ${drop}`}>
                  <span className="w-1.5 h-1.5 rounded-t-[2px] bg-[#1a0f29]" />
                  <span
                    className="w-2.5 h-3.5 rounded-full animate-bulb-flicker"
                    style={{
                      background: `radial-gradient(circle at 38% 28%, #ffffff 0%, ${c} 42%, ${c} 100%)`,
                      boxShadow: `0 2px 14px 2px ${c}`,
                      animationDelay: `${(idx % 7) * 0.34}s`,
                    }}
                  />
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div
          aria-hidden="true"
          data-testid="normal-trim-bar"
          className="h-[1px] w-full arena-prism-line opacity-80 pointer-events-none"
        />
      )}
    </header>
  );
}
