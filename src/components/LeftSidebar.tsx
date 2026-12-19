import React from 'react';
import {
  Coins,
  Crown,
  Gift,
  Home,
  MessageSquare,
  Palette,
  ShieldAlert,
  ShieldCheck,
  TrendingUp,
  Trophy,
} from 'lucide-react';
import type { ActivePage } from '../types';
import { playClick } from '../lib/soundFx';

interface LeftSidebarProps {
  activePage: ActivePage;
  isOwner: boolean;
  onSelectPage: (page: ActivePage) => void;
  chatOpen: boolean;
  onToggleChat: () => void;
}

export const NAV_ITEMS: Array<{
  id: ActivePage;
  label: string;
  shortLabel: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'home', label: 'Home', shortLabel: 'Home', icon: Home },
  { id: 'dice-duels', label: 'Color Dice', shortLabel: 'Colors', icon: Palette },
  { id: 'coinflip', label: 'Coinflip', shortLabel: 'Flip', icon: Coins },
  { id: 'jackpot', label: 'Jackpot Vault', shortLabel: 'Pot', icon: Crown },
  { id: 'upgrader', label: 'Upgrader', shortLabel: 'Upgrade', icon: TrendingUp },
  { id: 'wager-race', label: 'Wager Race', shortLabel: 'Race', icon: Trophy },
  { id: 'fairness', label: 'Provably Fair', shortLabel: 'Fair', icon: ShieldCheck },
  { id: 'rewards', label: 'Promo & Rewards', shortLabel: 'Promo', icon: Gift },
];

export function LeftSidebar({
  activePage,
  isOwner,
  onSelectPage,
  chatOpen,
  onToggleChat,
}: LeftSidebarProps) {
  return (
    <aside className="hidden md:flex w-16 shrink-0 site-header-strip border-r flex-col items-center py-3 justify-between z-20">
      <nav className="flex flex-col items-center gap-2 w-full px-2" aria-label="Main navigation">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activePage === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                playClick();
                onSelectPage(item.id);
              }}
              title={item.label}
              aria-label={item.label}
              className={`group relative w-11 h-11 rounded-xl flex items-center justify-center transition-all cursor-pointer ${
                active
                  ? 'bg-rose-500/15 text-rose-400 border border-rose-500/45 shadow-md shadow-rose-950/40'
                  : 'text-slate-400 hover:text-slate-100 hover:bg-white/[0.06] border border-transparent'
              }`}
            >
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute -left-2 w-1 h-5 rounded-r-full bg-rose-500"
                />
              )}
              <Icon className="w-5 h-5 group-hover:scale-105 transition-transform" />
              <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute left-14 z-50 px-2.5 py-1 rounded-md bg-[#161c26] border border-white/[0.1] text-xs font-medium text-white whitespace-nowrap shadow-xl">
                {item.label}
              </span>
            </button>
          );
        })}

        {isOwner && (
          <button
            type="button"
            onClick={() => {
              playClick();
              onSelectPage('owner-panel');
            }}
            title="Owner Panel"
            aria-label="Owner Panel"
            className={`group relative w-11 h-11 rounded-xl flex items-center justify-center transition-all cursor-pointer mt-1 ${
              activePage === 'owner-panel'
                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/50 shadow-sm'
                : 'text-amber-400/80 hover:text-amber-300 hover:bg-amber-500/10 border border-amber-500/20'
            }`}
          >
            <ShieldAlert className="w-5 h-5 group-hover:scale-105 transition-transform" />
            <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute left-14 z-50 px-2.5 py-1 rounded-md bg-slate-900 border border-amber-500/40 text-xs font-semibold text-amber-300 whitespace-nowrap shadow-xl">
              Owner Panel
            </span>
          </button>
        )}
      </nav>

      <div className="flex flex-col items-center gap-2 w-full px-2">
        <button
          type="button"
          onClick={() => {
            playClick();
            onToggleChat();
          }}
          title={chatOpen ? 'Hide Live Chat' : 'Show Live Chat'}
          aria-label="Toggle Live Chat"
          className={`group relative w-11 h-11 rounded-xl flex items-center justify-center transition-all cursor-pointer ${
            chatOpen
              ? 'bg-slate-800/80 text-sky-400 border border-slate-700'
              : 'text-slate-400 hover:text-white hover:bg-slate-800/60 border border-transparent'
          }`}
        >
          <MessageSquare className="w-5 h-5" />
          <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute left-14 z-50 px-2.5 py-1 rounded-md bg-slate-900 border border-slate-700 text-xs font-medium text-white whitespace-nowrap shadow-xl">
            {chatOpen ? 'Hide Chat' : 'Open Chat'}
          </span>
        </button>
      </div>
    </aside>
  );
}
