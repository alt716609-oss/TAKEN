import React, { useEffect, useRef } from 'react';
import type { DiceColor } from '../types';

export interface DieColorStyle {
  hex: string;
  lightHex: string;
  darkHex: string;
  glow: string;
  text: string;
  badgeCls: string;
}

export const DICE_COLOR_STYLES: Record<DiceColor, DieColorStyle> = {
  Red: {
    hex: '#e11d48',
    lightHex: '#fb7185',
    darkHex: '#881337',
    glow: 'rgba(244, 63, 94, 0.58)',
    text: 'text-rose-300',
    badgeCls: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
  },
  Green: {
    hex: '#10b981',
    lightHex: '#6ee7b7',
    darkHex: '#065f46',
    glow: 'rgba(16, 185, 129, 0.58)',
    text: 'text-emerald-300',
    badgeCls: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
  },
  Purple: {
    hex: '#9333ea',
    lightHex: '#c084fc',
    darkHex: '#4c1d95',
    glow: 'rgba(168, 85, 247, 0.58)',
    text: 'text-purple-300',
    badgeCls: 'bg-purple-500/20 text-purple-300 border-purple-500/40',
  },
  Blue: {
    hex: '#0284c7',
    lightHex: '#7dd3fc',
    darkHex: '#1e3a8a',
    glow: 'rgba(56, 189, 248, 0.58)',
    text: 'text-sky-300',
    badgeCls: 'bg-sky-500/20 text-sky-300 border-sky-500/40',
  },
  Gold: {
    hex: '#f59e0b',
    lightHex: '#fde68a',
    darkHex: '#92400e',
    glow: 'rgba(251, 191, 36, 0.65)',
    text: 'text-amber-300',
    badgeCls: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
  },
  Cyan: {
    hex: '#06b6d4',
    lightHex: '#67e8f9',
    darkHex: '#115e59',
    glow: 'rgba(34, 211, 238, 0.58)',
    text: 'text-cyan-300',
    badgeCls: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40',
  },
};

/** Target cube rotations (deg) bringing each face (1..6) forward to the viewer */
const FACE_ROTATIONS: Record<number, { rx: number; ry: number }> = {
  1: { rx: 0, ry: 0 },
  2: { rx: 0, ry: -90 },
  3: { rx: -90, ry: 0 },
  4: { rx: 90, ry: 0 },
  5: { rx: 0, ry: 90 },
  6: { rx: 180, ry: 0 },
};

/** 3x3 grid dot layout for pips 1..6 */
const PIP_MAP: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

function PipGrid({ value }: { value: number }) {
  const active = PIP_MAP[value] || PIP_MAP[1];
  return (
    <>
      {Array.from({ length: 9 }, (_, i) => {
        const on = active.includes(i);
        return (
          <span
            key={i}
            className={`block w-full h-full rounded-full ${
              on
                ? 'bg-white shadow-[inset_0_1px_2px_rgba(0,0,0,0.38),0_1px_3px_rgba(0,0,0,0.5),0_0_6px_rgba(255,255,255,0.65)]'
                : 'opacity-0'
            }`}
          />
        );
      })}
    </>
  );
}

interface DieCube3DProps {
  value: number | null;
  color: DiceColor;
  rolling: boolean;
  size?: number;
  delayMs?: number;
  rollSeedKey?: string;
  label?: string;
  hitLabel?: string;
  highlighted?: boolean;
}

/**
 * True 6-sided 3D die cube with rAF parabolic bounce physics,
 * dynamic floor shadow scaling, impact shockwave ring, and exact face settling.
 */
export function DieCube3D({
  value,
  color,
  rolling,
  size = 72,
  delayMs = 0,
  rollSeedKey,
  label,
  hitLabel,
  highlighted = false,
}: DieCube3DProps) {
  const cubeRef = useRef<HTMLDivElement>(null);
  const shadowRef = useRef<HTMLDivElement>(null);
  const ringRef = useRef<HTMLDivElement>(null);

  const style = DICE_COLOR_STYLES[color] || DICE_COLOR_STYLES.Blue;
  const half = size / 2;

  useEffect(() => {
    const cubeEl = cubeRef.current;
    const shadowEl = shadowRef.current;
    if (!cubeEl) return;

    const targetFace = value && value >= 1 && value <= 6 ? value : 1;
    const target = FACE_ROTATIONS[targetFace];

    if (!rolling) {
      const start = performance.now();
      let raf = 0;
      const startRx = target.rx + (delayMs % 2 === 0 ? -22 : 18);
      const startRy = target.ry + 16;

      if (ringRef.current && value !== null) {
        ringRef.current.classList.remove('animate-impact-ring');
        void ringRef.current.offsetWidth;
        ringRef.current.classList.add('animate-impact-ring');
      }

      const tick = (now: number) => {
        const t = Math.min(1, (now - start) / 380);
        const ease = 1 - Math.pow(1 - t, 3);
        const hop = Math.sin(t * Math.PI) * (1 - t) * 20;
        const rx = startRx + (target.rx - startRx) * ease;
        const ry = startRy + (target.ry - startRy) * ease;

        cubeEl.style.transform = `translate3d(0, ${-hop}px, 0) rotateX(${rx}deg) rotateY(${ry}deg) rotateZ(0deg)`;

        if (shadowEl) {
          const s = 1 - hop / 62;
          shadowEl.style.transform = `scale(${s})`;
          shadowEl.style.opacity = `${0.6 - hop / 95}`;
        }

        if (t < 1) {
          raf = requestAnimationFrame(tick);
        } else {
          cubeEl.style.transform = `translate3d(0, 0, 0) rotateX(${target.rx}deg) rotateY(${target.ry}deg) rotateZ(0deg)`;
        }
      };

      raf = requestAnimationFrame(tick);
      return () => cancelAnimationFrame(raf);
    }

    // High-velocity multi-axis physics tumble while rolling
    let raf = 0;
    const startTime = performance.now() + delayMs * 0.45;
    const dirX = delayMs % 100 === 0 ? 1 : -1;
    const dirY = delayMs % 140 === 0 ? -1 : 1;

    const tumble = (now: number) => {
      const elapsed = Math.max(0, (now - startTime) / 1000);
      const rx = dirX * elapsed * 780 + Math.sin(elapsed * 14) * 34;
      const ry = dirY * elapsed * 940 + Math.cos(elapsed * 11) * 28;
      const rz = Math.sin(elapsed * 9) * 36;
      const bounceY = Math.abs(Math.sin(elapsed * 8.2)) * 36;
      const scale = 1 + bounceY / 240;

      cubeEl.style.transform = `translate3d(0, ${-bounceY}px, 0) scale(${scale}) rotateX(${rx}deg) rotateY(${ry}deg) rotateZ(${rz}deg)`;

      if (shadowEl) {
        const sc = Math.max(0.42, 1 - bounceY / 72);
        shadowEl.style.transform = `scaleX(${sc}) scaleY(${sc * 0.9})`;
        shadowEl.style.opacity = `${Math.max(0.18, 0.56 - bounceY / 80)}`;
      }

      raf = requestAnimationFrame(tumble);
    };

    raf = requestAnimationFrame(tumble);
    return () => cancelAnimationFrame(raf);
  }, [rolling, value, delayMs, rollSeedKey]);

  const faceBg = `linear-gradient(145deg, ${style.lightHex} 0%, ${style.hex} 34%, ${style.darkHex} 100%)`;

  return (
    <div className="flex flex-col items-center gap-1.5 select-none">
      <div
        className="die-scene relative flex items-center justify-center"
        style={{ width: `${size + 26}px`, height: `${size + 34}px` }}
      >
        {/* Impact shockwave ring on landing */}
        <div
          ref={ringRef}
          aria-hidden="true"
          className="pointer-events-none absolute rounded-full border-2 opacity-0"
          style={{
            width: `${size * 0.95}px`,
            height: `${size * 0.36}px`,
            bottom: '4px',
            borderColor: highlighted ? '#fcd34d' : style.hex,
            boxShadow: `0 0 18px ${highlighted ? 'rgba(252,211,77,0.75)' : style.glow}`,
          }}
        />

        {/* Dynamic floor shadow */}
        <div
          ref={shadowRef}
          aria-hidden="true"
          className="pointer-events-none absolute rounded-full blur-[6px]"
          style={{
            width: `${size * 0.92}px`,
            height: `${size * 0.28}px`,
            bottom: '4px',
            backgroundColor: 'rgba(0, 0, 0, 0.72)',
          }}
        />

        {/* True 6-face 3D Cube */}
        <div
          ref={cubeRef}
          className="die-cube"
          style={{
            width: `${size}px`,
            height: `${size}px`,
            filter: highlighted
              ? 'drop-shadow(0 0 14px rgba(251, 191, 36, 0.78))'
              : `drop-shadow(0 6px 14px rgba(0, 0, 0, 0.55))`,
          }}
        >
          {/* Face 1 (Front) */}
          <div
            className={`die-face border ${highlighted ? 'border-amber-200/80' : 'border-white/30'}`}
            style={{ background: faceBg, transform: `translateZ(${half}px)` }}
          >
            <PipGrid value={1} />
          </div>
          {/* Face 6 (Back) */}
          <div
            className={`die-face border ${highlighted ? 'border-amber-200/80' : 'border-white/25'}`}
            style={{ background: faceBg, transform: `rotateY(180deg) translateZ(${half}px)` }}
          >
            <PipGrid value={6} />
          </div>
          {/* Face 2 (Right) */}
          <div
            className={`die-face border ${highlighted ? 'border-amber-200/80' : 'border-white/25'}`}
            style={{ background: faceBg, transform: `rotateY(90deg) translateZ(${half}px)` }}
          >
            <PipGrid value={2} />
          </div>
          {/* Face 5 (Left) */}
          <div
            className={`die-face border ${highlighted ? 'border-amber-200/80' : 'border-white/25'}`}
            style={{ background: faceBg, transform: `rotateY(-90deg) translateZ(${half}px)` }}
          >
            <PipGrid value={5} />
          </div>
          {/* Face 3 (Top) */}
          <div
            className={`die-face border ${highlighted ? 'border-amber-200/80' : 'border-white/35'}`}
            style={{ background: faceBg, transform: `rotateX(90deg) translateZ(${half}px)` }}
          >
            <PipGrid value={3} />
          </div>
          {/* Face 4 (Bottom) */}
          <div
            className={`die-face border ${highlighted ? 'border-amber-200/80' : 'border-white/20'}`}
            style={{ background: faceBg, transform: `rotateX(-90deg) translateZ(${half}px)` }}
          >
            <PipGrid value={4} />
          </div>
        </div>
      </div>

      {(label || hitLabel) && (
        <div className="flex flex-col items-center gap-0.5 leading-tight min-h-[30px]">
          {label && (
            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${style.badgeCls}`}>
              {label}
            </span>
          )}
          {hitLabel && (
            <span className="animate-hit-pulse text-[9px] font-extrabold uppercase tracking-wider px-1.5 py-0.5 rounded bg-amber-400/20 border border-amber-300/50 text-amber-200">
              {hitLabel}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
