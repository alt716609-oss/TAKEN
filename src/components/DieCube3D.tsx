import React, { useEffect, useRef } from 'react';
import type { DiceColor } from '../types';

export interface DieColorStyle {
  hex: string;
  lightHex: string;
  darkHex: string;
  edgeHex: string;
  glow: string;
  text: string;
  badgeCls: string;
}

export const DICE_COLOR_STYLES: Record<DiceColor, DieColorStyle> = {
  Red: {
    hex: '#e11d48',
    lightHex: '#ff8da1',
    darkHex: '#881337',
    edgeHex: '#fda4af',
    glow: 'rgba(244, 63, 94, 0.72)',
    text: 'text-rose-300',
    badgeCls: 'bg-rose-500/20 text-rose-200 border-rose-400/50',
  },
  Green: {
    hex: '#10b981',
    lightHex: '#6ee7b7',
    darkHex: '#065f46',
    edgeHex: '#a7f3d0',
    glow: 'rgba(16, 185, 129, 0.72)',
    text: 'text-emerald-300',
    badgeCls: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/50',
  },
  Purple: {
    hex: '#9333ea',
    lightHex: '#d8b4fe',
    darkHex: '#4c1d95',
    edgeHex: '#e9d5ff',
    glow: 'rgba(168, 85, 247, 0.72)',
    text: 'text-purple-300',
    badgeCls: 'bg-purple-500/20 text-purple-200 border-purple-400/50',
  },
  Blue: {
    hex: '#0284c7',
    lightHex: '#7dd3fc',
    darkHex: '#1e3a8a',
    edgeHex: '#bae6fd',
    glow: 'rgba(56, 189, 248, 0.72)',
    text: 'text-sky-300',
    badgeCls: 'bg-sky-500/20 text-sky-200 border-sky-400/50',
  },
  Gold: {
    hex: '#f59e0b',
    lightHex: '#fef08a',
    darkHex: '#92400e',
    edgeHex: '#fef9c3',
    glow: 'rgba(251, 191, 36, 0.78)',
    text: 'text-amber-300',
    badgeCls: 'bg-amber-500/20 text-amber-200 border-amber-300/60',
  },
  Cyan: {
    hex: '#06b6d4',
    lightHex: '#a5f3fc',
    darkHex: '#115e59',
    edgeHex: '#cffafe',
    glow: 'rgba(34, 211, 238, 0.72)',
    text: 'text-cyan-300',
    badgeCls: 'bg-cyan-500/20 text-cyan-200 border-cyan-400/50',
  },
};

const ALL_FACE_COLORS: DiceColor[] = ['Red', 'Green', 'Purple', 'Blue', 'Gold', 'Cyan'];

/** Target cube rotations (deg) bringing each face (0..5) forward to the viewer */
const COLOR_FACE_ROTATIONS: Array<{ rx: number; ry: number }> = [
  { rx: 0, ry: 0 },     // Front (index 0)
  { rx: 0, ry: -90 },   // Right (index 1)
  { rx: -90, ry: 0 },   // Top (index 2)
  { rx: 90, ry: 0 },    // Bottom (index 3)
  { rx: 0, ry: 90 },    // Left (index 4)
  { rx: 180, ry: 0 },   // Back (index 5)
];

function getFacePalette(color: DiceColor): DiceColor[] {
  // Always put the resolved winning color on face 0 (front), and fill remaining 5 sides
  // with the other 5 distinct colors so rolling truly flashes through ALL 6 colors in 3D!
  const rest = ALL_FACE_COLORS.filter((c) => c !== color);
  return [color, ...rest];
}

function SolidGemFace({
  faceColor,
  highlighted,
}: {
  faceColor: DiceColor;
  highlighted: boolean;
}) {
  const st = DICE_COLOR_STYLES[faceColor];
  return (
    <div
      className="relative w-full h-full rounded-[19%] overflow-hidden"
      style={{
        background: `radial-gradient(circle at 28% 24%, ${st.lightHex} 0%, ${st.hex} 46%, ${st.darkHex} 100%)`,
        boxShadow: highlighted
          ? `inset 0 2px 6px rgba(255,255,255,0.65), inset 0 -4px 10px rgba(0,0,0,0.45), inset 0 0 0 2px rgba(254,240,138,0.82)`
          : `inset 0 2px 6px rgba(255,255,255,0.46), inset 0 -4px 10px rgba(0,0,0,0.48), inset 0 0 0 1.5px rgba(255,255,255,0.28)`,
      }}
    >
      {/* Inner beveled acrylic tablet facet (pure color, ZERO dots) */}
      <div
        aria-hidden="true"
        className="absolute inset-[13%] rounded-[18%] pointer-events-none"
        style={{
          background: `linear-gradient(155deg, rgba(255,255,255,0.28) 0%, transparent 48%, rgba(0,0,0,0.18) 100%)`,
          border: '1px solid rgba(255,255,255,0.22)',
        }}
      />
      {/* Diagonal luxury glass reflection */}
      <div
        aria-hidden="true"
        className="absolute -inset-[20%] pointer-events-none"
        style={{
          background:
            'linear-gradient(128deg, rgba(255,255,255,0.46) 0%, rgba(255,255,255,0.08) 28%, transparent 32%, transparent 100%)',
        }}
      />
      {/* Subtle bottom-right specular rim */}
      <div
        aria-hidden="true"
        className="absolute right-[10%] bottom-[10%] w-[26%] h-[26%] rounded-full pointer-events-none opacity-45 blur-[4px]"
        style={{ backgroundColor: st.lightHex }}
      />
    </div>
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
  /** Pure color mode defaults to true (no dots/pips) */
  showPips?: boolean;
}

/**
 * True 6-sided glossy solid-color 3D cube with all 6 distinct colors on its faces
 * so rolling flashes vividly through Red, Green, Purple, Blue, Gold & Cyan —
 * ZERO dots/pips — with multi-axis launch, bounce, skid, shadow scaling, and impact shockwave.
 */
export function DieCube3D({
  value,
  color,
  rolling,
  size = 76,
  delayMs = 0,
  rollSeedKey,
  label,
  hitLabel,
  highlighted = false,
}: DieCube3DProps) {
  const cubeRef = useRef<HTMLDivElement>(null);
  const shadowRef = useRef<HTMLDivElement>(null);
  const ringRef = useRef<HTMLDivElement>(null);
  const haloRef = useRef<HTMLDivElement>(null);

  const style = DICE_COLOR_STYLES[color] || DICE_COLOR_STYLES.Blue;
  const faceColors = getFacePalette(color);
  const half = size / 2;

  useEffect(() => {
    const cubeEl = cubeRef.current;
    const shadowEl = shadowRef.current;
    if (!cubeEl) return;

    // Face 0 always displays the resolved winning color with a tiny heroic angle tilt
    const target = COLOR_FACE_ROTATIONS[0];

    if (!rolling) {
      const start = performance.now();
      let raf = 0;
      const fromSign = delayMs % 2 === 0 ? 1 : -1;
      // Start slightly rolled past so landing performs a tactile spring snap + bounce skid
      const startRx = target.rx + fromSign * 145;
      const startRy = target.ry - fromSign * 165;
      const startRz = fromSign * 26;

      if (ringRef.current && value !== null) {
        ringRef.current.classList.remove('animate-impact-ring');
        void ringRef.current.offsetWidth;
        ringRef.current.classList.add('animate-impact-ring');
      }
      if (haloRef.current && highlighted) {
        haloRef.current.classList.remove('animate-coin-impact');
        void haloRef.current.offsetWidth;
        haloRef.current.classList.add('animate-coin-impact');
      }

      const tick = (now: number) => {
        const t = Math.min(1, (now - start) / 560);
        // Overshoot elastic ease-out for punchy table settle
        const ease =
          t < 0.72
            ? 1 - Math.pow(1 - t / 0.72, 3)
            : 1 + Math.sin(((t - 0.72) / 0.28) * Math.PI) * 0.045;
        // Double bounce arc (big drop -> mini hop -> rest)
        const hop =
          t < 0.55
            ? Math.sin((t / 0.55) * Math.PI) * 42
            : t < 0.85
              ? Math.sin(((t - 0.55) / 0.3) * Math.PI) * 14
              : Math.sin(((t - 0.85) / 0.15) * Math.PI) * 4;
        const rx = startRx + (target.rx - startRx) * ease;
        const ry = startRy + (target.ry - startRy) * ease;
        const rz = startRz * (1 - Math.min(1, t * 1.15));
        // Slight heroic scale pop on settle
        const scale = highlighted
          ? 1.04 + Math.sin(t * Math.PI) * 0.09
          : 1 + Math.sin(t * Math.PI) * 0.06;

        cubeEl.style.transform = `translate3d(0, ${-hop}px, 0) scale(${scale}) rotateX(${rx}deg) rotateY(${ry}deg) rotateZ(${rz}deg)`;

        if (shadowEl) {
          const s = Math.max(0.45, 1 - hop / 76);
          shadowEl.style.transform = `scaleX(${s}) scaleY(${s * 0.9})`;
          shadowEl.style.opacity = `${Math.max(0.22, 0.72 - hop / 88)}`;
        }

        if (t < 1) {
          raf = requestAnimationFrame(tick);
        } else {
          cubeEl.style.transform = `translate3d(0, 0, 0) scale(${highlighted ? 1.04 : 1}) rotateX(0deg) rotateY(0deg) rotateZ(0deg)`;
        }
      };

      raf = requestAnimationFrame(tick);
      return () => cancelAnimationFrame(raf);
    }

    // Dramatic high-velocity multi-axis physics tumble through ALL 6 colors
    let raf = 0;
    const startTime = performance.now() - delayMs * 0.6;
    const dirX = delayMs % 150 === 0 ? 1 : -1;
    const dirY = delayMs % 100 === 0 ? -1 : 1;
    const speedMul = 1 + ((delayMs % 180) / 500);

    const tumble = (now: number) => {
      const elapsed = Math.max(0, (now - startTime) / 1000);
      const rx = dirX * elapsed * 980 * speedMul + Math.sin(elapsed * 13) * 42;
      const ry = dirY * elapsed * 1160 * speedMul + Math.cos(elapsed * 10) * 38;
      const rz = Math.sin(elapsed * 11) * 48;
      const bounceY = Math.abs(Math.sin(elapsed * 7.8)) * 54 + 6;
      const swayX = Math.sin(elapsed * 6.5 + delayMs) * 10;
      const scale = 0.98 + bounceY / 210;

      cubeEl.style.transform = `translate3d(${swayX}px, ${-bounceY}px, 0) scale(${scale}) rotateX(${rx}deg) rotateY(${ry}deg) rotateZ(${rz}deg)`;

      if (shadowEl) {
        const sc = Math.max(0.32, 1 - bounceY / 82);
        shadowEl.style.transform = `translateX(${swayX * 0.7}px) scaleX(${sc}) scaleY(${sc * 0.85})`;
        shadowEl.style.opacity = `${Math.max(0.14, 0.64 - bounceY / 86)}`;
      }

      raf = requestAnimationFrame(tumble);
    };

    raf = requestAnimationFrame(tumble);
    return () => cancelAnimationFrame(raf);
  }, [rolling, value, delayMs, rollSeedKey, highlighted]);

  const faceTransforms = [
    `translateZ(${half}px)`,
    `rotateY(90deg) translateZ(${half}px)`,
    `rotateX(90deg) translateZ(${half}px)`,
    `rotateX(-90deg) translateZ(${half}px)`,
    `rotateY(-90deg) translateZ(${half}px)`,
    `rotateY(180deg) translateZ(${half}px)`,
  ];

  return (
    <div className="flex flex-col items-center gap-1.5 select-none">
      <div
        className="die-scene relative flex items-center justify-center"
        style={{ width: `${size + 36}px`, height: `${size + 52}px` }}
      >
        {/* Celebratory color halo pulse for matched winning dice */}
        {highlighted && !rolling && (
          <div
            ref={haloRef}
            aria-hidden="true"
            className="pointer-events-none absolute rounded-full border-2"
            style={{
              width: `${size * 1.15}px`,
              height: `${size * 1.15}px`,
              borderColor: style.edgeHex,
              boxShadow: `0 0 28px ${style.glow}, inset 0 0 18px ${style.glow}`,
            }}
          />
        )}

        {/* Color-matched radial shockwave ring on landing */}
        <div
          ref={ringRef}
          aria-hidden="true"
          className="pointer-events-none absolute rounded-full border-[2.5px] opacity-0"
          style={{
            width: `${size * 1.05}px`,
            height: `${size * 0.38}px`,
            bottom: '4px',
            borderColor: highlighted ? '#fde68a' : style.edgeHex,
            boxShadow: `0 0 22px ${highlighted ? 'rgba(253,230,138,0.85)' : style.glow}`,
          }}
        />

        {/* Dynamic floor shadow */}
        <div
          ref={shadowRef}
          aria-hidden="true"
          className="pointer-events-none absolute rounded-full blur-[7px]"
          style={{
            width: `${size * 0.96}px`,
            height: `${size * 0.3}px`,
            bottom: '4px',
            backgroundColor: 'rgba(0, 0, 0, 0.78)',
          }}
        />

        {/* True 6-face Solid-Color Gem Cube (NO DOTS!) */}
        <div
          ref={cubeRef}
          className="die-cube"
          style={{
            width: `${size}px`,
            height: `${size}px`,
            filter: highlighted && !rolling
              ? `drop-shadow(0 0 18px ${style.glow}) drop-shadow(0 0 6px rgba(254,240,138,0.65))`
              : `drop-shadow(0 10px 18px rgba(0, 0, 0, 0.65))`,
          }}
        >
          {faceColors.map((fc, idx) => (
            <div
              key={`${idx}-${fc}`}
              className="absolute inset-0 backface-hidden"
              style={{ transform: faceTransforms[idx] }}
            >
              <SolidGemFace faceColor={fc} highlighted={highlighted && idx === 0 && !rolling} />
            </div>
          ))}
        </div>
      </div>

      {(label || hitLabel) && (
        <div className="flex flex-col items-center gap-0.5 leading-tight min-h-[34px]">
          {label && (
            <span
              className={`inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wide px-2.5 py-0.5 rounded-md border ${style.badgeCls}`}
            >
              <span
                className="w-2 h-2 rounded-[2px] shrink-0"
                style={{ backgroundColor: style.hex, boxShadow: `0 0 6px ${style.glow}` }}
              />
              {label}
            </span>
          )}
          {hitLabel && (
            <span className="animate-hit-pulse text-[9px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded bg-amber-400/20 border border-amber-300/60 text-amber-200 shadow-[0_0_12px_rgba(251,191,36,0.35)]">
              {hitLabel}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
