import React, { useEffect, useRef, useState } from 'react';

type SeasonTheme = 'christmas' | 'autumn' | 'halloween' | 'normal';

interface AmbientParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  swayOffset: number;
  swayAmp: number;
  rot: number;
  vrot: number;
  flip: number;
  vflip: number;
  depth: number; // 0.5 far .. 1.4 near
  colorIdx: number;
  kind: number;
}

interface BatEntity {
  x: number;
  y: number;
  vx: number;
  phase: number;
  size: number;
  alpha: number;
}

const AUTUMN_COLORS = ['#f59e0b', '#ea580c', '#dc2626', '#d97706', '#fbbf24', '#b45309'];
const HALLOWEEN_COLORS = ['#f97316', '#fb923c', '#a855f7', '#fbbf24', '#c084fc'];

function readSeasonAttr(): SeasonTheme {
  if (typeof document === 'undefined') return 'christmas';
  const attr = document.documentElement.getAttribute('data-season');
  if (attr === 'autumn' || attr === 'halloween' || attr === 'normal' || attr === 'christmas') {
    return attr;
  }
  return 'christmas';
}

function drawCrystalFlake(ctx: CanvasRenderingContext2D, r: number) {
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    ctx.moveTo(0, 0);
    ctx.lineTo(x, y);
    // Tiny side crystal barbs
    const bx = Math.cos(a) * (r * 0.62);
    const by = Math.sin(a) * (r * 0.62);
    ctx.moveTo(bx, by);
    ctx.lineTo(bx + Math.cos(a + 0.65) * (r * 0.28), by + Math.sin(a + 0.65) * (r * 0.28));
    ctx.moveTo(bx, by);
    ctx.lineTo(bx + Math.cos(a - 0.65) * (r * 0.28), by + Math.sin(a - 0.65) * (r * 0.28));
  }
  ctx.stroke();
}

function drawMapleLeaf(ctx: CanvasRenderingContext2D, r: number, color: string) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, -r * 1.15);
  ctx.quadraticCurveTo(r * 0.35, -r * 0.55, r * 0.95, -r * 0.65);
  ctx.quadraticCurveTo(r * 0.55, -r * 0.1, r * 1.15, r * 0.15);
  ctx.quadraticCurveTo(r * 0.45, r * 0.35, r * 0.5, r * 0.85);
  ctx.quadraticCurveTo(r * 0.1, r * 0.55, 0, r * 1.0);
  ctx.quadraticCurveTo(-r * 0.1, r * 0.55, -r * 0.5, r * 0.85);
  ctx.quadraticCurveTo(-r * 0.45, r * 0.35, -r * 1.15, r * 0.15);
  ctx.quadraticCurveTo(-r * 0.55, -r * 0.1, -r * 0.95, -r * 0.65);
  ctx.quadraticCurveTo(-r * 0.35, -r * 0.55, 0, -r * 1.15);
  ctx.closePath();
  ctx.fill();

  // Subtle leaf stem & midrib vein
  ctx.strokeStyle = 'rgba(42, 16, 4, 0.42)';
  ctx.lineWidth = Math.max(0.7, r * 0.09);
  ctx.beginPath();
  ctx.moveTo(0, r * 1.38);
  ctx.lineTo(0, -r * 0.55);
  ctx.stroke();
}

function drawOakLeaf(ctx: CanvasRenderingContext2D, r: number, color: string) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, -r * 1.2);
  ctx.bezierCurveTo(r * 0.72, -r * 0.85, r * 0.92, -r * 0.1, r * 0.55, r * 0.45);
  ctx.quadraticCurveTo(r * 0.25, r * 0.9, 0, r * 1.05);
  ctx.quadraticCurveTo(-r * 0.25, r * 0.9, -r * 0.55, r * 0.45);
  ctx.bezierCurveTo(-r * 0.92, -r * 0.1, -r * 0.72, -r * 0.85, 0, -r * 1.2);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = 'rgba(255, 224, 178, 0.25)';
  ctx.lineWidth = Math.max(0.6, r * 0.08);
  ctx.beginPath();
  ctx.moveTo(0, r * 1.25);
  ctx.lineTo(0, -r * 0.85);
  ctx.stroke();
}

function drawBat(ctx: CanvasRenderingContext2D, size: number, wingFlap: number) {
  const wingY = Math.sin(wingFlap) * size * 0.45;
  ctx.beginPath();
  // Head & body
  ctx.ellipse(0, 0, size * 0.2, size * 0.16, 0, 0, Math.PI * 2);
  // Left wing
  ctx.moveTo(-size * 0.1, 0);
  ctx.quadraticCurveTo(-size * 0.55, -size * 0.55 + wingY, -size, -size * 0.12 + wingY * 1.2);
  ctx.quadraticCurveTo(-size * 0.65, size * 0.12 + wingY * 0.4, -size * 0.42, size * 0.24);
  ctx.quadraticCurveTo(-size * 0.25, size * 0.08, -size * 0.1, size * 0.12);
  // Right wing
  ctx.moveTo(size * 0.1, 0);
  ctx.quadraticCurveTo(size * 0.55, -size * 0.55 + wingY, size, -size * 0.12 + wingY * 1.2);
  ctx.quadraticCurveTo(size * 0.65, size * 0.12 + wingY * 0.4, size * 0.42, size * 0.24);
  ctx.quadraticCurveTo(size * 0.25, size * 0.08, size * 0.1, size * 0.12);
  ctx.fill();
}

export function AmbientBackdrop() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [season, setSeason] = useState<SeasonTheme>(() => readSeasonAttr());

  useEffect(() => {
    const sync = () => setSeason(readSeasonAttr());
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-season'],
    });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let width = window.innerWidth;
    let height = window.innerHeight;
    let lastDraw = 0;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    if (season === 'normal') {
      ctx.clearRect(0, 0, width, height);
      return () => window.removeEventListener('resize', resize);
    }

    const mobile = width < 768;
    const count =
      season === 'christmas'
        ? mobile
          ? 72
          : 152
        : season === 'autumn'
          ? mobile
            ? 24
            : 44
          : mobile
            ? 32
            : 60;

    const particles: AmbientParticle[] = Array.from({ length: count }, (_, idx) => {
      const depth = 0.5 + Math.random() * 1.0;
      return {
        x: Math.random() * width,
        y: Math.random() * height,
        vx: (Math.random() - 0.5) * (season === 'autumn' ? 0.85 : season === 'christmas' ? 0.52 : 0.42) * depth,
        vy:
          season === 'halloween'
            ? -(0.4 + Math.random() * 0.9) * depth
            : season === 'autumn'
              ? (0.55 + Math.random() * 0.85) * depth
              : (0.48 + Math.random() * 1.08) * depth,
        size:
          season === 'autumn'
            ? (idx % 4 === 0 ? 1.8 : 5.2 + Math.random() * 5.2) * depth
            : season === 'halloween'
              ? (1.6 + Math.random() * 3.1) * depth
              : (idx % 5 === 0 ? 4.8 + Math.random() * 3.8 : 1.5 + Math.random() * 3.0) * depth,
        alpha:
          season === 'autumn'
            ? Math.min(0.88, (0.38 + Math.random() * 0.42) * depth)
            : season === 'christmas'
              ? Math.min(0.92, (0.32 + Math.random() * 0.48) * depth)
              : Math.min(0.85, (0.24 + Math.random() * 0.44) * depth),
        swayOffset: Math.random() * Math.PI * 2,
        swayAmp: season === 'autumn' ? 0.72 * depth : season === 'christmas' ? 0.42 * depth : 0.28 * depth,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * (season === 'autumn' ? 0.045 : 0.025),
        flip: Math.random() * Math.PI * 2,
        vflip: 0.015 + Math.random() * 0.025,
        depth,
        colorIdx: idx,
        kind: season === 'christmas' ? (idx % 5 === 0 ? 1 : idx % 4 === 0 ? 2 : 0) : idx % 7 === 0 ? 1 : idx % 4 === 0 ? 2 : 0,
      };
    });

    const stars =
      season === 'christmas'
        ? Array.from({ length: mobile ? 18 : 34 }, () => ({
            x: Math.random() * width,
            y: Math.random() * (height * 0.6),
            r: 0.8 + Math.random() * 1.4,
            phase: Math.random() * Math.PI * 2,
          }))
        : [];

    const bats: BatEntity[] =
      season === 'halloween'
        ? Array.from({ length: mobile ? 3 : 5 }, (_, idx) => ({
            x: (width / 5) * idx + Math.random() * 140,
            y: 75 + Math.random() * Math.min(260, height * 0.34),
            vx: (0.55 + Math.random() * 0.5) * (idx % 2 === 0 ? 1 : -1),
            phase: Math.random() * Math.PI * 2,
            size: 10 + Math.random() * 9,
            alpha: 0.26 + Math.random() * 0.22,
          }))
        : [];

    const render = (now: number) => {
      rafId = window.requestAnimationFrame(render);
      if (now - lastDraw < 33) return;
      lastDraw = now;

      ctx.clearRect(0, 0, width, height);
      const t = now * 0.0012;

      // Subtle twinkling winter starlight across upper sky in Christmas mode
      if (season === 'christmas') {
        for (const s of stars) {
          const twinkle = 0.2 + 0.55 * (0.5 + 0.5 * Math.sin(t * 2.4 + s.phase));
          ctx.beginPath();
          ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(224, 247, 255, ${twinkle})`;
          ctx.fill();
        }
      }

      // Subtle haunted bats gliding across top sky in Halloween mode
      if (season === 'halloween') {
        for (const b of bats) {
          b.x += b.vx;
          b.y += Math.sin(t * 2.2 + b.phase) * 0.4;
          b.phase += 0.22;
          if (b.x > width + 40) b.x = -40;
          if (b.x < -40) b.x = width + 40;

          ctx.save();
          ctx.translate(b.x, b.y);
          ctx.globalAlpha = b.alpha;
          ctx.fillStyle = '#07030c';
          drawBat(ctx, b.size, b.phase);
          ctx.restore();
        }
      }

      for (const p of particles) {
        p.x += p.vx + Math.sin(t + p.swayOffset) * p.swayAmp;
        p.y += p.vy;
        p.rot += p.vrot;
        p.flip += p.vflip;

        if (season === 'halloween') {
          if (p.y < -18) {
            p.y = height + 18;
            p.x = Math.random() * width;
          }
        } else if (p.y > height + 18) {
          p.y = -18;
          p.x = Math.random() * width;
        }
        if (p.x < -20) p.x = width + 20;
        if (p.x > width + 20) p.x = -20;

        if (season === 'christmas') {
          if (p.kind === 1) {
            // Rotating 6-point crystalline snowflake
            ctx.save();
            ctx.translate(p.x, p.y);
            ctx.rotate(p.rot);
            ctx.strokeStyle = `rgba(224, 247, 255, ${p.alpha})`;
            ctx.lineWidth = 1.05;
            drawCrystalFlake(ctx, p.size);
            ctx.restore();
          } else {
            // Crisp snow orb with lightweight icy halo for foreground flakes
            if (p.depth > 1.15) {
              ctx.beginPath();
              ctx.arc(p.x, p.y, p.size * 2.1, 0, Math.PI * 2);
              ctx.fillStyle = `rgba(186, 230, 253, ${p.alpha * 0.22})`;
              ctx.fill();
            }
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
            ctx.fillStyle =
              p.colorIdx % 3 === 0
                ? `rgba(186, 230, 253, ${p.alpha})`
                : `rgba(255, 255, 255, ${p.alpha})`;
            ctx.fill();
          }
        } else if (season === 'autumn') {
          if (p.kind === 2) {
            // Golden sunlit dust mote
            ctx.save();
            ctx.globalAlpha = p.alpha * 0.65;
            ctx.fillStyle = '#fde68a';
            ctx.shadowColor = '#f59e0b';
            ctx.shadowBlur = 8;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          } else {
            // Tumbling maple & oak leaf with 3D flip
            const color = AUTUMN_COLORS[p.colorIdx % AUTUMN_COLORS.length];
            const flipScale = 0.35 + Math.abs(Math.cos(p.flip)) * 0.65;
            ctx.save();
            ctx.translate(p.x, p.y);
            ctx.rotate(p.rot);
            ctx.scale(flipScale, 1);
            ctx.globalAlpha = p.alpha;
            if (p.colorIdx % 2 === 0) {
              drawMapleLeaf(ctx, p.size, color);
            } else {
              drawOakLeaf(ctx, p.size, color);
            }
            ctx.restore();
          }
        } else {
          // Halloween glowing rising embers & mystic violet motes
          const color = HALLOWEEN_COLORS[p.colorIdx % HALLOWEEN_COLORS.length];
          ctx.save();
          const pulse = 0.65 + 0.35 * Math.sin(t * 4.5 + p.swayOffset);
          ctx.globalAlpha = p.alpha * pulse;
          ctx.fillStyle = color;
          ctx.shadowColor = color;
          ctx.shadowBlur = p.depth > 1.0 ? 14 : 8;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }
    };

    rafId = window.requestAnimationFrame(render);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [season]);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 overflow-hidden z-0 transition-opacity duration-500"
    >
      {/* Christmas: Vivid Northern Aurora Borealis + frosted corners */}
      {season === 'christmas' && (
        <>
          <div
            className="absolute -top-36 left-[-8%] w-[860px] h-[390px] rounded-full blur-[88px] animate-aurora"
            style={{
              background:
                'linear-gradient(105deg, rgba(16,185,129,0.38) 0%, rgba(56,189,248,0.34) 48%, rgba(244,63,94,0.16) 100%)',
            }}
          />
          <div
            className="absolute -top-24 right-[-10%] w-[640px] h-[320px] rounded-full blur-[92px] opacity-40"
            style={{
              background:
                'linear-gradient(240deg, rgba(186,230,253,0.3) 0%, rgba(16,185,129,0.22) 55%, rgba(9,19,26,0) 100%)',
            }}
          />
          <div
            className="absolute top-1/4 -right-32 w-[560px] h-[440px] rounded-full opacity-40 blur-[85px]"
            style={{
              background:
                'radial-gradient(circle, rgba(186,230,253,0.26) 0%, rgba(9,19,26,0) 72%)',
            }}
          />
          <div
            className="absolute -bottom-32 left-1/4 w-[680px] h-[320px] rounded-full opacity-40 blur-[80px]"
            style={{
              background:
                'radial-gradient(circle, rgba(16,185,129,0.24) 0%, rgba(9,19,26,0) 72%)',
            }}
          />
        </>
      )}

      {/* Autumn: Sunlit golden-hour canopy rays + warm fireside floor glow */}
      {season === 'autumn' && (
        <>
          <div
            className="absolute -top-44 -left-24 w-[820px] h-[480px] rounded-full opacity-45 blur-[95px]"
            style={{
              background:
                'radial-gradient(circle, rgba(245,158,11,0.34) 0%, rgba(234,88,12,0.16) 45%, rgba(22,15,11,0) 75%)',
            }}
          />
          <div
            className="absolute top-1/3 -right-28 w-[600px] h-[460px] rounded-full opacity-35 blur-[90px]"
            style={{
              background:
                'radial-gradient(circle, rgba(220,38,38,0.20) 0%, rgba(234,88,12,0.14) 45%, rgba(22,15,11,0) 75%)',
            }}
          />
          <div
            className="absolute -bottom-32 left-1/3 w-[680px] h-[340px] rounded-full opacity-38 blur-[85px]"
            style={{
              background:
                'radial-gradient(circle, rgba(217,119,6,0.28) 0%, rgba(22,15,11,0) 74%)',
            }}
          />
        </>
      )}

      {/* Halloween: Harvest full-moon halo + arcane violet mist + corner spiderwebs */}
      {season === 'halloween' && (
        <>
          <div
            className="absolute -top-28 right-[14%] w-[420px] h-[420px] rounded-full opacity-35 blur-[80px]"
            style={{
              background:
                'radial-gradient(circle, rgba(251,146,60,0.38) 0%, rgba(249,115,22,0.12) 48%, rgba(14,9,22,0) 75%)',
            }}
          />
          <div
            className="absolute top-1/4 -left-28 w-[620px] h-[480px] rounded-full opacity-40 blur-[95px]"
            style={{
              background:
                'radial-gradient(circle, rgba(168,85,247,0.34) 0%, rgba(88,28,135,0.18) 50%, rgba(14,9,22,0) 75%)',
            }}
          />
          <div
            className="absolute -bottom-24 inset-x-0 h-[280px] opacity-40 blur-[70px]"
            style={{
              background:
                'linear-gradient(0deg, rgba(126,34,206,0.32) 0%, rgba(249,115,22,0.12) 45%, rgba(14,9,22,0) 100%)',
            }}
          />
          {/* Subtle corner spiderweb filigree */}
          <svg
            viewBox="0 0 180 180"
            className="absolute top-24 left-0 w-36 h-36 opacity-[0.14] text-purple-200"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.2"
          >
            <path d="M0,0 L165,0 M0,0 L150,55 M0,0 L125,112 M0,0 L70,155 M0,0 L0,175" />
            <path d="M40,0 Q36,22 25,35 Q14,42 0,46" />
            <path d="M80,0 Q74,40 54,66 Q32,82 0,90" />
            <path d="M122,0 Q112,58 84,96 Q50,118 0,132" />
            <path d="M160,0 Q145,76 112,126 Q66,154 0,170" />
          </svg>
        </>
      )}

      {/* Normal look: Architectural subtle dot grid & cool studio vignette */}
      {season === 'normal' && (
        <>
          <div
            className="absolute inset-0 opacity-[0.14]"
            style={{
              backgroundImage:
                'radial-gradient(rgba(148, 163, 184, 0.55) 1px, transparent 1px)',
              backgroundSize: '26px 26px',
              maskImage:
                'radial-gradient(ellipse 80% 65% at 50% 0%, #000 0%, transparent 100%)',
            }}
          />
          <div
            className="absolute -top-40 left-1/4 w-[680px] h-[360px] rounded-full opacity-22 blur-[90px]"
            style={{
              background:
                'radial-gradient(circle, rgba(56,189,248,0.22) 0%, rgba(9,12,17,0) 72%)',
            }}
          />
        </>
      )}

      <canvas ref={canvasRef} className="w-full h-full block opacity-90" />
    </div>
  );
}
