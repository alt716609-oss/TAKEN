import React, { useMemo } from 'react';

interface BurstParticle {
  id: number;
  dx: string;
  dy: string;
  size: number;
  color: string;
  dur: string;
  round: boolean;
}

const PALETTES: Record<string, string[]> = {
  gold: ['#fbbf24', '#fde68a', '#f59e0b', '#ffffff'],
  ruby: ['#fb7185', '#f43f5e', '#fbbf24', '#ffffff'],
  sapphire: ['#38bdf8', '#60a5fa', '#a5f3fc', '#ffffff'],
  emerald: ['#34d399', '#10b981', '#fde68a', '#ffffff'],
};

export function ParticleBurst({
  triggerKey,
  palette = 'emerald',
  count = 24,
  spread = 150,
}: {
  triggerKey: number;
  palette?: keyof typeof PALETTES;
  count?: number;
  spread?: number;
}) {
  const particles = useMemo<BurstParticle[]>(() => {
    if (triggerKey <= 0) return [];
    const colors = PALETTES[palette] || PALETTES.emerald;
    return Array.from({ length: count }, (_, i) => {
      const angle = (Math.PI * 2 * i) / count + ((i * 19) % 10) * 0.04;
      const dist = spread * (0.52 + ((i * 37) % 100) / 140);
      return {
        id: i,
        dx: `${Math.round(Math.cos(angle) * dist)}px`,
        dy: `${Math.round(Math.sin(angle) * dist - 18)}px`,
        size: 5 + (i % 4) * 2.5,
        color: colors[i % colors.length],
        dur: `${620 + (i % 5) * 90}ms`,
        round: i % 3 === 0,
      };
    });
  }, [triggerKey, palette, count, spread]);

  if (triggerKey <= 0) return null;

  return (
    <div
      key={`burst-${triggerKey}`}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-visible z-30"
    >
      {particles.map((p) => (
        <span
          key={p.id}
          className={`animate-particle-burst absolute ${p.round ? 'rounded-full' : 'rounded-[2px]'}`}
          style={
            {
              width: `${p.size}px`,
              height: `${p.size}px`,
              backgroundColor: p.color,
              boxShadow: `0 0 8px ${p.color}`,
              '--px': p.dx,
              '--py': p.dy,
              '--pdur': p.dur,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
}
