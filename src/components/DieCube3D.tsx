import React, { useEffect, useRef, useState } from 'react';
import type { DiceColor } from '../types';
import {
  computeDieSettlePose,
  computeDieTumblePose,
  snapAngleToNextFullTurn,
  type DiePose,
} from '../lib/dicePhysics';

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
    lightHex: '#ff96ab',
    darkHex: '#881337',
    edgeHex: '#fda4af',
    glow: 'rgba(244, 63, 94, 0.78)',
    text: 'text-rose-300',
    badgeCls: 'bg-rose-500/20 text-rose-200 border-rose-400/50',
  },
  Green: {
    hex: '#10b981',
    lightHex: '#6ee7b7',
    darkHex: '#065f46',
    edgeHex: '#a7f3d0',
    glow: 'rgba(16, 185, 129, 0.78)',
    text: 'text-emerald-300',
    badgeCls: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/50',
  },
  Purple: {
    hex: '#9333ea',
    lightHex: '#d8b4fe',
    darkHex: '#4c1d95',
    edgeHex: '#e9d5ff',
    glow: 'rgba(168, 85, 247, 0.78)',
    text: 'text-purple-300',
    badgeCls: 'bg-purple-500/20 text-purple-200 border-purple-400/50',
  },
  Blue: {
    hex: '#0284c7',
    lightHex: '#7dd3fc',
    darkHex: '#1e3a8a',
    edgeHex: '#bae6fd',
    glow: 'rgba(56, 189, 248, 0.78)',
    text: 'text-sky-300',
    badgeCls: 'bg-sky-500/20 text-sky-200 border-sky-400/50',
  },
  Gold: {
    hex: '#f59e0b',
    lightHex: '#fef08a',
    darkHex: '#92400e',
    edgeHex: '#fef9c3',
    glow: 'rgba(251, 191, 36, 0.84)',
    text: 'text-amber-300',
    badgeCls: 'bg-amber-500/20 text-amber-200 border-amber-300/60',
  },
  Cyan: {
    hex: '#06b6d4',
    lightHex: '#a5f3fc',
    darkHex: '#115e59',
    edgeHex: '#cffafe',
    glow: 'rgba(34, 211, 238, 0.78)',
    text: 'text-cyan-300',
    badgeCls: 'bg-cyan-500/20 text-cyan-200 border-cyan-400/50',
  },
};

const ALL_FACE_COLORS: DiceColor[] = ['Red', 'Green', 'Purple', 'Blue', 'Gold', 'Cyan'];

function getFacePalette(color: DiceColor): DiceColor[] {
  // Put the resolved color on face 0 (front), and fill remaining 5 sides with distinct colors
  // so 3D tumbling flashes vividly across all 6 jewel tones.
  const rest = ALL_FACE_COLORS.filter((c) => c !== color);
  return [color, ...rest];
}

const SPARK_VECTORS: Array<{ x: number; y: number; size: number }> = [
  { x: -46, y: -20, size: 5 },
  { x: -34, y: -38, size: 4 },
  { x: -16, y: -44, size: 5 },
  { x: 14, y: -46, size: 4 },
  { x: 34, y: -36, size: 5 },
  { x: 48, y: -18, size: 4 },
  { x: -40, y: 6, size: 3.5 },
  { x: 40, y: 6, size: 3.5 },
];

const INITIAL_POSE: DiePose = {
  x: 0,
  y: 0,
  z: 0,
  rx: 0,
  ry: 0,
  rz: 0,
  scale: 1,
  shadowScale: 1,
  shadowOpacity: 0.65,
  settleProgress: 1,
  squashY: 1,
  squashXZ: 1,
};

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
        background: `radial-gradient(circle at 26% 22%, ${st.lightHex} 0%, ${st.hex} 46%, ${st.darkHex} 100%)`,
        boxShadow: highlighted
          ? `inset 0 2px 7px rgba(255,255,255,0.72), inset 0 -5px 12px rgba(0,0,0,0.45), inset 0 0 0 2.5px rgba(254,240,138,0.88)`
          : `inset 0 2px 6px rgba(255,255,255,0.5), inset 0 -4px 10px rgba(0,0,0,0.48), inset 0 0 0 1.5px rgba(255,255,255,0.3)`,
      }}
    >
      {/* Inner cut-crystal bevel facet */}
      <div
        aria-hidden="true"
        className="absolute inset-[12%] rounded-[18%] pointer-events-none"
        style={{
          background:
            'linear-gradient(150deg, rgba(255,255,255,0.34) 0%, transparent 44%, rgba(0,0,0,0.22) 100%)',
          border: '1px solid rgba(255,255,255,0.26)',
        }}
      />
      {/* Crisp studio glass streak */}
      <div
        aria-hidden="true"
        className="absolute -inset-[20%] pointer-events-none"
        style={{
          background:
            'linear-gradient(126deg, rgba(255,255,255,0.55) 0%, rgba(255,255,255,0.1) 26%, transparent 31%, transparent 100%)',
        }}
      />
      {/* Bottom-right jewel caustic reflection */}
      <div
        aria-hidden="true"
        className="absolute right-[8%] bottom-[8%] w-[28%] h-[28%] rounded-full pointer-events-none opacity-55 blur-[4px]"
        style={{ backgroundColor: st.lightHex }}
      />
    </div>
  );
}

interface DieCube3DProps {
  value: number | null;
  color: DiceColor;
  rolling: boolean;
  index?: number;
  size?: number;
  delayMs?: number;
  rollSeedKey?: string;
  label?: string;
  hitLabel?: string;
  highlighted?: boolean;
  showPips?: boolean;
  onImpact?: () => void;
}

/**
 * True 6-sided glossy solid-color 3D cube with continuous momentum physics,
 * launch anticipation, staggered multi-bounce gravity landings, squash-and-stretch,
 * double shockwave rings, and radial spark bursts on impact.
 */
export function DieCube3D({
  value,
  color,
  rolling,
  index = 0,
  size = 76,
  delayMs = 0,
  rollSeedKey,
  label,
  hitLabel,
  highlighted = false,
  onImpact,
}: DieCube3DProps) {
  const cubeRef = useRef<HTMLDivElement>(null);
  const shadowRef = useRef<HTMLDivElement>(null);
  const floorGlowRef = useRef<HTMLDivElement>(null);
  const ringRef = useRef<HTMLDivElement>(null);
  const ringOuterRef = useRef<HTMLDivElement>(null);
  const haloRef = useRef<HTMLDivElement>(null);
  const lastPoseRef = useRef<DiePose>(INITIAL_POSE);
  const wasRollingRef = useRef(false);
  const onImpactRef = useRef(onImpact);
  onImpactRef.current = onImpact;

  const [dieState, setDieState] = useState<'idle' | 'rolling' | 'settling' | 'landed'>('idle');
  const [sparkKey, setSparkKey] = useState(0);

  const style = DICE_COLOR_STYLES[color] || DICE_COLOR_STYLES.Blue;
  const faceColors = getFacePalette(color);
  const half = size / 2;

  useEffect(() => {
    const cubeEl = cubeRef.current;
    const shadowEl = shadowRef.current;
    const glowEl = floorGlowRef.current;
    if (!cubeEl) return;

    const applyPose = (pose: DiePose, boostGlow = 0) => {
      cubeEl.style.transform = `translate3d(${pose.x}px, ${-pose.y}px, ${pose.z}px) scale(${pose.scale}) scaleX(${pose.squashXZ}) scaleY(${pose.squashY}) rotateX(${pose.rx}deg) rotateY(${pose.ry}deg) rotateZ(${pose.rz}deg)`;
      if (shadowEl) {
        shadowEl.style.transform = `translateX(${pose.x * 0.72}px) scaleX(${pose.shadowScale}) scaleY(${pose.shadowScale * 0.85})`;
        shadowEl.style.opacity = `${pose.shadowOpacity}`;
      }
      if (glowEl) {
        glowEl.style.transform = `translateX(${pose.x * 0.65}px) scale(${0.92 + boostGlow * 0.45})`;
        glowEl.style.opacity = `${Math.min(1, (highlighted ? 0.55 : 0.25) + boostGlow * 0.6)}`;
      }
      lastPoseRef.current = pose;
    };

    const fireImpactFx = () => {
      if (ringRef.current) {
        ringRef.current.classList.remove('animate-impact-ring');
        void ringRef.current.offsetWidth;
        ringRef.current.classList.add('animate-impact-ring');
      }
      if (ringOuterRef.current) {
        ringOuterRef.current.classList.remove('animate-dial-impact');
        void ringOuterRef.current.offsetWidth;
        ringOuterRef.current.classList.add('animate-dial-impact');
      }
      if (haloRef.current && highlighted) {
        haloRef.current.classList.remove('animate-coin-impact');
        void haloRef.current.offsetWidth;
        haloRef.current.classList.add('animate-coin-impact');
      }
      setSparkKey((k) => k + 1);
      onImpactRef.current?.();
    };

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (rolling) {
      wasRollingRef.current = true;
      setDieState('rolling');
      if (prefersReduced) {
        applyPose({ ...INITIAL_POSE, y: 12, rx: 14, ry: -16 }, 0.35);
        return;
      }

      let raf = 0;
      const startTime = performance.now();
      const physicsCfg = {
        index,
        delayMs,
        peakHeight: 62 + (index % 2) * 14,
        lateralAmp: 12 + (index % 3) * 4,
      };

      const tumble = (now: number) => {
        const elapsedSec = Math.max(0, (now - startTime) / 1000);
        const pose = computeDieTumblePose(elapsedSec, physicsCfg);
        applyPose(pose, 0.35 + (pose.y / 90) * 0.3);
        raf = requestAnimationFrame(tumble);
      };

      raf = requestAnimationFrame(tumble);
      return () => cancelAnimationFrame(raf);
    }

    // Not rolling: if transitioning from a tumble OR new roll landed, run continuous settle!
    const shouldAnimateSettle = wasRollingRef.current || (value !== null && rollSeedKey !== undefined);
    wasRollingRef.current = false;

    if (!shouldAnimateSettle || prefersReduced) {
      applyPose({ ...INITIAL_POSE, scale: highlighted ? 1.06 : 1 }, highlighted ? 0.3 : 0);
      setDieState(value !== null ? 'landed' : 'idle');
      return;
    }

    setDieState('settling');

    // Carry over ACTUAL tumble angle/position so ZERO teleport snap occurs!
    const prev = lastPoseRef.current;
    const fromPose: DiePose =
      prev.y > 4 || Math.abs(prev.rx) > 5 || Math.abs(prev.ry) > 5
        ? { ...prev }
        : {
            ...INITIAL_POSE,
            y: 52,
            rx: (index % 2 === 0 ? 1 : -1) * 195,
            ry: (index < 2 ? -1 : 1) * 210,
            rz: (index % 2 === 0 ? 1 : -1) * 22,
            scale: 1.08,
          };

    const targetRx = snapAngleToNextFullTurn(fromPose.rx, 1);
    const targetRy = snapAngleToNextFullTurn(fromPose.ry, 1);
    const targetRz = 0;

    // Stagger each die's table drop so they land in a thrilling 1-2-3-4 cascade!
    const staggerMs = Math.min(340, index * 95);
    const settleDurationMs = 760;
    const startTime = performance.now();
    let impactFired = false;
    let raf = 0;

    const settle = (now: number) => {
      const elapsed = now - startTime - staggerMs;
      if (elapsed < 0) {
        // Keep spinning seamlessly in mid-air during stagger window before its drop!
        const extraSec = (now - startTime) / 1000;
        const holdPose: DiePose = {
          ...fromPose,
          rx: fromPose.rx + (index % 2 === 0 ? 1 : -1) * extraSec * 360,
          ry: fromPose.ry + (index < 2 ? 1 : -1) * extraSec * 420,
          y: Math.max(fromPose.y, 44) + Math.sin(extraSec * 14) * 6,
        };
        applyPose(holdPose, 0.45);
        raf = requestAnimationFrame(settle);
        return;
      }

      const pose = computeDieSettlePose(
        elapsed,
        settleDurationMs,
        fromPose,
        targetRx,
        targetRy,
        targetRz,
        highlighted
      );

      // Fire shockwave + sparks + micro-shake on exact first table slam!
      if (!impactFired && pose.settleProgress >= 0.44) {
        impactFired = true;
        fireImpactFx();
      }

      const impactGlow =
        pose.settleProgress >= 0.42 && pose.settleProgress < 0.72
          ? (1 - (pose.settleProgress - 0.42) / 0.3) * 0.9
          : highlighted
            ? 0.25
            : 0;
      applyPose(pose, impactGlow);

      if (pose.settleProgress < 1) {
        raf = requestAnimationFrame(settle);
      } else {
        // Normalize exact final resting transform cleanly to mod 0
        applyPose(
          {
            ...INITIAL_POSE,
            scale: highlighted ? 1.07 : 1,
          },
          highlighted ? 0.28 : 0
        );
        setDieState('landed');
      }
    };

    raf = requestAnimationFrame(settle);
    return () => cancelAnimationFrame(raf);
  }, [rolling, value, delayMs, rollSeedKey, highlighted, index]);

  const faceTransforms = [
    `translateZ(${half}px)`,
    `rotateY(90deg) translateZ(${half}px)`,
    `rotateX(90deg) translateZ(${half}px)`,
    `rotateX(-90deg) translateZ(${half}px)`,
    `rotateY(-90deg) translateZ(${half}px)`,
    `rotateY(180deg) translateZ(${half}px)`,
  ];

  return (
    <div
      data-die-state={dieState}
      data-die-color={color}
      className="flex flex-col items-center gap-1.5 select-none"
    >
      <div
        className="die-scene relative flex items-center justify-center"
        style={{ width: `${size + 42}px`, height: `${size + 68}px` }}
      >
        {/* Table surface ambient jewel reflection */}
        <div
          ref={floorGlowRef}
          aria-hidden="true"
          className="pointer-events-none absolute rounded-full blur-[16px] transition-colors duration-300"
          style={{
            width: `${size * 1.35}px`,
            height: `${size * 0.5}px`,
            bottom: '2px',
            opacity: highlighted ? 0.55 : 0.22,
            background: `radial-gradient(ellipse at center, ${style.glow} 0%, transparent 72%)`,
          }}
        />

        {/* Celebratory halo ring for matched winning dice */}
        {highlighted && !rolling && (
          <div
            ref={haloRef}
            aria-hidden="true"
            className="pointer-events-none absolute rounded-full border-2"
            style={{
              width: `${size * 1.2}px`,
              height: `${size * 1.2}px`,
              borderColor: style.edgeHex,
              boxShadow: `0 0 32px ${style.glow}, inset 0 0 20px ${style.glow}`,
            }}
          />
        )}

        {/* Primary sharp shockwave ring on slam */}
        <div
          ref={ringRef}
          aria-hidden="true"
          className="pointer-events-none absolute rounded-full border-[2.5px] opacity-0"
          style={{
            width: `${size * 1.1}px`,
            height: `${size * 0.4}px`,
            bottom: '6px',
            borderColor: highlighted ? '#fde68a' : style.edgeHex,
            boxShadow: `0 0 24px ${highlighted ? 'rgba(253,230,138,0.9)' : style.glow}`,
          }}
        />

        {/* Secondary outer ripple ring */}
        <div
          ref={ringOuterRef}
          aria-hidden="true"
          className="pointer-events-none absolute rounded-full border opacity-0"
          style={{
            width: `${size * 1.38}px`,
            height: `${size * 0.5}px`,
            bottom: '2px',
            borderColor: style.lightHex,
          }}
        />

        {/* Impact spark burst on landing */}
        {sparkKey > 0 && !rolling && (
          <div
            key={sparkKey}
            aria-hidden="true"
            className="pointer-events-none absolute bottom-[22px] left-1/2 -translate-x-1/2"
          >
            {SPARK_VECTORS.map((sv, i) => (
              <span
                key={i}
                className="animate-die-spark absolute rounded-full"
                style={
                  {
                    width: `${sv.size}px`,
                    height: `${sv.size}px`,
                    backgroundColor: i % 2 === 0 ? (highlighted ? '#fef08a' : style.lightHex) : '#ffffff',
                    boxShadow: `0 0 10px ${style.glow}`,
                    '--sx': `${sv.x}px`,
                    '--sy': `${sv.y}px`,
                  } as React.CSSProperties
                }
              />
            ))}
          </div>
        )}

        {/* Dynamic contact floor shadow */}
        <div
          ref={shadowRef}
          aria-hidden="true"
          className="pointer-events-none absolute rounded-full blur-[7px]"
          style={{
            width: `${size * 0.96}px`,
            height: `${size * 0.28}px`,
            bottom: '6px',
            backgroundColor: 'rgba(0, 0, 0, 0.84)',
          }}
        />

        {/* True 6-face Solid-Color Gem Cube */}
        <div
          ref={cubeRef}
          className="die-cube"
          style={{
            width: `${size}px`,
            height: `${size}px`,
            filter:
              highlighted && !rolling
                ? `drop-shadow(0 0 22px ${style.glow}) drop-shadow(0 0 8px rgba(254,240,138,0.75))`
                : `drop-shadow(0 12px 22px rgba(0, 0, 0, 0.72))`,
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
        <div className="flex flex-col items-center gap-0.5 leading-tight min-h-[38px]">
          {label && (
            <span
              className={`inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wide px-2.5 py-0.5 rounded-md border ${style.badgeCls}`}
            >
              <span
                className="w-2 h-2 rounded-[2px] shrink-0"
                style={{ backgroundColor: style.hex, boxShadow: `0 0 7px ${style.glow}` }}
              />
              {label}
            </span>
          )}
          {hitLabel && (
            <span className="animate-hit-pulse text-[9px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded bg-amber-400/20 border border-amber-300/60 text-amber-200 shadow-[0_0_12px_rgba(251,191,36,0.4)]">
              {hitLabel}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
