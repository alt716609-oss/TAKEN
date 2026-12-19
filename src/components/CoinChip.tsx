import React, { useState } from 'react';
import type { CoinSide } from '../types';
import {
  GAME_COINFLIP_IMG,
  GAME_COLOR_DICE_IMG,
  GAME_DICE_IMG,
  GAME_JACKPOT_IMG,
} from '../data/mediaAssets';

export function formatCoinSideLabel(side: CoinSide): 'Heads' | 'Tails' {
  return side === 'Ruby' ? 'Heads' : 'Tails';
}

export function formatCoinSideShort(side: CoinSide): 'H' | 'T' {
  return side === 'Ruby' ? 'H' : 'T';
}

interface CoinChipProps {
  side: CoinSide;
  sizeClass?: string;
  className?: string;
}

const NOTCH_ANGLES = [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330];

/**
 * Glossy machined casino chip vector for Coinflip matching the Top Games look:
 * Heads ('Ruby' internal key) = obsidian black chip with white rim notches and bold 'H'.
 * Tails ('Sapphire' internal key) = royal cobalt-blue chip with white rim notches and bold 'T'.
 */
export function CoinChip({
  side,
  sizeClass = 'w-11 h-11',
  className = '',
}: CoinChipProps) {
  const isHeads = side === 'Ruby';
  const baseGradId = isHeads ? 'chip-heads-obsidian' : 'chip-tails-cobalt';
  const innerGradId = isHeads ? 'chip-heads-recess' : 'chip-tails-recess';

  return (
    <svg
      viewBox="0 0 120 120"
      aria-label={isHeads ? 'Heads (H) coin' : 'Tails (T) coin'}
      className={`select-none shrink-0 ${sizeClass} ${className}`}
    >
      <defs>
        <linearGradient id={baseGradId} x1="12%" y1="6%" x2="88%" y2="94%">
          {isHeads ? (
            <>
              <stop offset="0%" stopColor="#353b45" />
              <stop offset="46%" stopColor="#12151a" />
              <stop offset="100%" stopColor="#050608" />
            </>
          ) : (
            <>
              <stop offset="0%" stopColor="#3b82f6" />
              <stop offset="48%" stopColor="#1d4ed8" />
              <stop offset="100%" stopColor="#1e3a8a" />
            </>
          )}
        </linearGradient>
        <linearGradient id={innerGradId} x1="0%" y1="0%" x2="0%" y2="100%">
          {isHeads ? (
            <>
              <stop offset="0%" stopColor="#20252d" />
              <stop offset="100%" stopColor="#0b0d11" />
            </>
          ) : (
            <>
              <stop offset="0%" stopColor="#2563eb" />
              <stop offset="100%" stopColor="#1e40af" />
            </>
          )}
        </linearGradient>
        <linearGradient id="chip-gloss-sheen" x1="18%" y1="4%" x2="82%" y2="92%">
          <stop offset="0%" stopColor="rgba(255,255,255,0.34)" />
          <stop offset="38%" stopColor="rgba(255,255,255,0.05)" />
          <stop offset="100%" stopColor="rgba(0,0,0,0.22)" />
        </linearGradient>
      </defs>

      {/* Outer disc */}
      <circle
        cx="60"
        cy="60"
        r="57"
        fill={`url(#${baseGradId})`}
        stroke={isHeads ? '#525c6b' : '#60a5fa'}
        strokeWidth="2.4"
      />

      {/* Crisp white casino chip edge stripes */}
      <g>
        {NOTCH_ANGLES.filter((_, i) => i % 2 === 0).map((angle) => (
          <rect
            key={angle}
            x="53.5"
            y="3.5"
            width="13"
            height="12"
            rx="2.2"
            fill="#f8fafc"
            transform={`rotate(${angle} 60 60)`}
          />
        ))}
      </g>

      {/* Recessed center face */}
      <circle
        cx="60"
        cy="60"
        r="43"
        fill={`url(#${innerGradId})`}
        stroke={isHeads ? 'rgba(248,250,252,0.72)' : 'rgba(248,250,252,0.78)'}
        strokeWidth="2.2"
      />
      <circle
        cx="60"
        cy="60"
        r="37"
        fill="none"
        stroke="rgba(255,255,255,0.45)"
        strokeWidth="1.8"
        strokeDasharray="6 4.5"
      />

      {/* Crisp white monogram */}
      <text
        x="60"
        y="76"
        textAnchor="middle"
        fontFamily="var(--font-display), system-ui, -apple-system, sans-serif"
        fontWeight="900"
        fontSize="50"
        letterSpacing="-1"
        fill="#ffffff"
      >
        {isHeads ? 'H' : 'T'}
      </text>

      {/* Top specular gloss sheen */}
      <circle cx="60" cy="60" r="56" fill="url(#chip-gloss-sheen)" />
    </svg>
  );
}

interface GameArtFrameProps {
  src: string;
  alt: string;
  fallbackLabel: string;
  imgClassName?: string;
}

function GameArtFrame({ src, alt, fallbackLabel, imgClassName = '' }: GameArtFrameProps) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-[#0e3f28] to-[#061810] text-emerald-200 font-display font-extrabold text-sm uppercase tracking-wider select-none">
        {fallbackLabel}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`w-full h-full object-cover object-center select-none pointer-events-none transition-transform duration-300 ease-out group-hover:scale-[1.06] ${imgClassName}`}
    />
  );
}

/**
 * Glossy 3D artwork for the Color Dice card.
 */
export function ColorDiceCardArt({ className = '' }: { className?: string }) {
  return (
    <div className={`w-full h-full overflow-hidden relative select-none ${className}`}>
      <GameArtFrame
        src={GAME_COLOR_DICE_IMG}
        alt="Color Dice 3D artwork"
        fallbackLabel="Color Dice"
      />
    </div>
  );
}

/**
 * Glossy 3D artwork for the Classic Dice Duels card.
 */
export function DiceCardArt({ className = '' }: { className?: string }) {
  return (
    <div className={`w-full h-full overflow-hidden relative select-none ${className}`}>
      <GameArtFrame
        src={GAME_DICE_IMG}
        alt="Dice Duels 3D artwork"
        fallbackLabel="Dice Duels"
      />
    </div>
  );
}

/**
 * Glossy 3D artwork for the Coinflip card (black H & blue T chips).
 */
export function CoinflipCardArt({ className = '' }: { className?: string }) {
  return (
    <div className={`w-full h-full overflow-hidden relative select-none ${className}`}>
      <GameArtFrame
        src={GAME_COINFLIP_IMG}
        alt="Coinflip 3D black Heads and blue Tails chips artwork"
        fallbackLabel="Coinflip"
      />
    </div>
  );
}

/**
 * Glossy 3D artwork for the Jackpot wheel card.
 */
export function JackpotCardArt({ className = '' }: { className?: string }) {
  return (
    <div className={`w-full h-full overflow-hidden relative select-none ${className}`}>
      <GameArtFrame
        src={GAME_JACKPOT_IMG}
        alt="Jackpot segmented prize wheel 3D artwork"
        fallbackLabel="Jackpot"
      />
    </div>
  );
}

/**
 * Custom machined 3D multiplier dial artwork for the Upgrader card.
 */
export function UpgraderCardArt({ className = '' }: { className?: string }) {
  return (
    <div className={`w-full h-full overflow-hidden relative select-none flex items-center justify-center ${className}`}>
      {/* Radial emerald spotlight matching sibling game cards */}
      <div
        aria-hidden="true"
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 78% 72% at 50% 42%, rgba(16, 185, 129, 0.38) 0%, rgba(5, 32, 22, 0.92) 56%, rgba(4, 15, 11, 1) 100%)',
        }}
      />
      {/* Subtle rotating starburst rays */}
      <div
        aria-hidden="true"
        className="absolute inset-0 opacity-20"
        style={{
          background:
            'repeating-conic-gradient(from 0deg at 50% 44%, rgba(52, 211, 153, 0.25) 0deg 8deg, transparent 8deg 24deg)',
        }}
      />

      {/* Precision machined Upgrader Dial */}
      <svg
        viewBox="0 0 180 180"
        className="relative w-[142px] h-[142px] -mt-5 drop-shadow-[0_14px_24px_rgba(0,0,0,0.75)] transition-transform duration-300 ease-out group-hover:scale-110 group-hover:rotate-[8deg]"
      >
        <defs>
          <linearGradient id="upg-ring-grad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#34d399" />
            <stop offset="50%" stopColor="#38bdf8" />
            <stop offset="100%" stopColor="#facc15" />
          </linearGradient>
          <linearGradient id="upg-bezel-grad" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#334155" />
            <stop offset="50%" stopColor="#0f172a" />
            <stop offset="100%" stopColor="#1e293b" />
          </linearGradient>
          <radialGradient id="upg-core-grad" cx="50%" cy="35%" r="65%">
            <stop offset="0%" stopColor="#132a24" />
            <stop offset="100%" stopColor="#050b0e" />
          </radialGradient>
        </defs>

        {/* Outer metallic bezel */}
        <circle cx="90" cy="90" r="72" fill="url(#upg-bezel-grad)" stroke="rgba(255,255,255,0.2)" strokeWidth="2" />
        {/* Recessed dial track */}
        <circle cx="90" cy="90" r="61" fill="url(#upg-core-grad)" stroke="rgba(255,255,255,0.08)" strokeWidth="1.5" />
        {/* Base track ring */}
        <circle cx="90" cy="90" r="54" fill="none" stroke="rgba(148,163,184,0.16)" strokeWidth="10" />
        {/* Glowing Win Arc (~44% = 158deg) */}
        <circle
          cx="90"
          cy="90"
          r="54"
          fill="none"
          stroke="url(#upg-ring-grad)"
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray="149 340"
          transform="rotate(-90 90 90)"
        />
        {/* Crisp radial tick marks */}
        {Array.from({ length: 24 }, (_, idx) => {
          const angle = idx * 15;
          const isMajor = idx % 6 === 0;
          return (
            <line
              key={idx}
              x1="90"
              y1={isMajor ? 24 : 27}
              x2="90"
              y2="32"
              stroke={isMajor ? 'rgba(255,255,255,0.75)' : 'rgba(148,163,184,0.35)'}
              strokeWidth={isMajor ? '2' : '1.2'}
              strokeLinecap="round"
              transform={`rotate(${angle} 90 90)`}
            />
          );
        })}

        {/* Floating upward upgrade chevron emblem */}
        <path
          d="M90 61 L108 81 H98 L90 72 L82 81 H72 Z"
          fill="#34d399"
          opacity="0.95"
        />
        <text
          x="90"
          y="108"
          textAnchor="middle"
          fontFamily="var(--font-display), system-ui, sans-serif"
          fontWeight="900"
          fontSize="24"
          fill="#ffffff"
          letterSpacing="-0.5"
        >
          2.00x
        </text>
        <text
          x="90"
          y="122"
          textAnchor="middle"
          fontFamily="var(--font-mono), monospace"
          fontWeight="700"
          fontSize="9"
          fill="#6ee7b7"
          letterSpacing="1.4"
        >
          UPGRADE
        </text>

        {/* Precision gold/white pointer needle at 12 o'clock */}
        <g transform="rotate(-14 90 90)">
          <polygon points="90,8 82,25 98,25" fill="#facc15" stroke="#ffffff" strokeWidth="1.2" strokeLinejoin="round" />
        </g>
      </svg>
    </div>
  );
}

