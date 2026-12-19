import React from 'react';
import {
  DEFAULT_WHEEL_COLORS,
  buildWheelSegments,
  computeDonutArcPath,
  type WheelParticipant,
} from '../lib/jackpotWheel';
import { formatGems } from '../data/mockData';
import { GemIcon } from './Icons';

interface JackpotWheelProps {
  participants: WheelParticipant[];
  totalPot: number;
  rotationDeg: number;
  spinning: boolean;
  labelTop: string;
  labelSub: string;
}

const PREVIEW_SLICES: WheelParticipant[] = [
  { uid: 'preview-1', username: 'Slot 1', color: '#38bdf8', totalValue: 26 },
  { uid: 'preview-2', username: 'Slot 2', color: '#34d399', totalValue: 22 },
  { uid: 'preview-3', username: 'Slot 3', color: '#fb7185', totalValue: 20 },
  { uid: 'preview-4', username: 'Slot 4', color: '#c084fc', totalValue: 18 },
  { uid: 'preview-5', username: 'Slot 5', color: '#fbbf24', totalValue: 14 },
];

export function JackpotWheel({
  participants,
  totalPot,
  rotationDeg,
  spinning,
  labelTop,
  labelSub,
}: JackpotWheelProps) {
  const isEmpty = participants.length === 0 || totalPot <= 0;
  const activeSegments = buildWheelSegments(isEmpty ? PREVIEW_SLICES : participants);
  const cx = 110;
  const cy = 110;
  const radius = 80;
  const strokeWidth = 28;

  const pegAngles = Array.from({ length: 24 }, (_, i) => i * 15);
  const pegRadius = radius + strokeWidth / 2 + 6;

  return (
    <div
      data-testid="jackpot-wheel"
      className="relative flex items-center justify-center w-52 h-52 sm:w-56 sm:h-56 mx-auto select-none shrink-0"
    >
      {/* Subtle emerald studio glow behind the wheel */}
      <div
        aria-hidden="true"
        className={`absolute inset-3 rounded-full pointer-events-none transition-opacity duration-500 ${
          spinning ? 'opacity-100' : 'opacity-75'
        }`}
        style={{
          background:
            'radial-gradient(circle, rgba(16,185,129,0.34) 0%, rgba(16,185,129,0.06) 64%, transparent 78%)',
        }}
      />

      {/* Spring-deflecting pearl-white triangular top flapper pin */}
      <svg
        viewBox="0 0 36 28"
        aria-hidden="true"
        className={`absolute -top-1 left-1/2 -translate-x-1/2 w-8 h-6 z-20 drop-shadow-[0_4px_10px_rgba(0,0,0,0.85)] ${
          spinning ? 'animate-flapper-tick' : ''
        }`}
      >
        <path
          d="M 4 4 L 32 4 L 18 24 Z"
          fill="#f8fafc"
          stroke="#cbd5e1"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <circle cx="18" cy="7" r="2.2" fill="#0f172a" />
      </svg>

      {/* Outer dark bezel + machined pegs + spinning segmented donut ring */}
      <svg
        viewBox="0 0 220 220"
        aria-label={isEmpty ? 'Open Jackpot Wheel preview' : `Jackpot Wheel with ${participants.length} players`}
        className="w-full h-full drop-shadow-[0_16px_32px_rgba(0,0,0,0.8)]"
      >
        <circle
          cx={cx}
          cy={cy}
          r={radius + strokeWidth / 2 + 10}
          fill="#05110d"
          stroke="rgba(148, 163, 184, 0.25)"
          strokeWidth="2"
        />
        <circle
          cx={cx}
          cy={cy}
          r={radius + strokeWidth / 2 + 4}
          fill="#06140f"
          stroke="rgba(74, 222, 128, 0.22)"
          strokeWidth="2"
        />
        <circle
          cx={cx}
          cy={cy}
          r={radius}
          fill="none"
          stroke="#0a1f17"
          strokeWidth={strokeWidth + 4}
        />

        <g
          style={{
            transform: `rotate(${rotationDeg}deg)`,
            transformOrigin: `${cx}px ${cy}px`,
            transition: spinning
              ? 'transform 3.2s cubic-bezier(0.08, 0.92, 0.14, 1)'
              : 'transform 380ms cubic-bezier(0.16, 1, 0.3, 1)',
          }}
        >
          {activeSegments.map((seg, idx) => {
            const path = computeDonutArcPath(cx, cy, radius, seg.startDeg, seg.endDeg);
            const sliceColor = seg.color || DEFAULT_WHEEL_COLORS[idx % DEFAULT_WHEEL_COLORS.length];
            return (
              <path
                key={seg.uid}
                d={path}
                fill="none"
                stroke={sliceColor}
                strokeWidth={strokeWidth}
                strokeOpacity={isEmpty ? 0.45 : 0.96}
                strokeLinecap="butt"
              >
                <title>
                  {isEmpty ? 'Open slot' : `${seg.username}: ${seg.pct.toFixed(1)}%`}
                </title>
              </path>
            );
          })}

          {/* Crisp dark separator lines between segments */}
          {activeSegments.length > 1 &&
            activeSegments.map((seg) => {
              const rad = ((seg.startDeg - 90) * Math.PI) / 180;
              const innerR = radius - strokeWidth / 2 - 1;
              const outerR = radius + strokeWidth / 2 + 1;
              return (
                <line
                  key={`sep-${seg.uid}`}
                  x1={cx + innerR * Math.cos(rad)}
                  y1={cy + innerR * Math.sin(rad)}
                  x2={cx + outerR * Math.cos(rad)}
                  y2={cy + outerR * Math.sin(rad)}
                  stroke="#06140f"
                  strokeWidth="3"
                />
              );
            })}

          {/* 24 machined metallic rim pegs */}
          {pegAngles.map((deg, idx) => {
            const rad = ((deg - 90) * Math.PI) / 180;
            const px = cx + pegRadius * Math.cos(rad);
            const py = cy + pegRadius * Math.sin(rad);
            return (
              <circle
                key={`peg-${deg}`}
                cx={px}
                cy={py}
                r={idx % 2 === 0 ? 2.4 : 1.7}
                fill={idx % 2 === 0 ? '#fde68a' : '#e2e8f0'}
                fillOpacity={idx % 2 === 0 ? 0.95 : 0.65}
              />
            );
          })}
        </g>

        {/* Inner recessed ring bevel */}
        <circle
          cx={cx}
          cy={cy}
          r={radius - strokeWidth / 2 - 2}
          fill="#071610"
          stroke="rgba(255,255,255,0.12)"
          strokeWidth="1.5"
        />
        <circle
          cx={cx}
          cy={cy}
          r={radius - strokeWidth / 2 - 7}
          fill="none"
          stroke="rgba(74, 222, 128, 0.14)"
          strokeWidth="1"
        />
      </svg>

      {/* Center readout inside the hollow wheel */}
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-6 pointer-events-none">
        <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-300/85">
          {labelTop}
        </span>
        <div className="flex items-center justify-center gap-1 mt-0.5 font-mono-num text-base sm:text-lg font-extrabold text-white leading-tight">
          <GemIcon className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">{formatGems(totalPot)}</span>
        </div>
        <span className="text-[10px] font-semibold text-slate-400 mt-0.5 truncate max-w-[110px]">
          {labelSub}
        </span>
      </div>
    </div>
  );
}
