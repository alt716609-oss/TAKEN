export interface WheelParticipant {
  uid: string;
  username: string;
  color: string;
  totalValue: number;
}

export interface WheelSegment {
  uid: string;
  username: string;
  color: string;
  totalValue: number;
  pct: number;
  startDeg: number;
  endDeg: number;
  midDeg: number;
}

export const DEFAULT_WHEEL_COLORS = [
  '#38bdf8',
  '#34d399',
  '#fb7185',
  '#c084fc',
  '#fbbf24',
];

/**
 * Converts aggregated jackpot participants into contiguous 0..360 degree arcs.
 */
export function buildWheelSegments(participants: WheelParticipant[]): WheelSegment[] {
  const positive = participants.filter((p) => p.totalValue > 0);
  if (positive.length === 0) return [];

  const total = positive.reduce((sum, p) => sum + p.totalValue, 0);
  if (total <= 0) return [];

  let cursor = 0;
  return positive.map((p, idx) => {
    const share = p.totalValue / total;
    const rawSpan = share * 360;
    const startDeg = cursor;
    const endDeg = idx === positive.length - 1 ? 360 : cursor + rawSpan;
    cursor = endDeg;
    return {
      uid: p.uid,
      username: p.username,
      color: p.color || DEFAULT_WHEEL_COLORS[idx % DEFAULT_WHEEL_COLORS.length],
      totalValue: p.totalValue,
      pct: share * 100,
      startDeg,
      endDeg,
      midDeg: (startDeg + endDeg) / 2,
    };
  });
}

/**
 * Computes the SVG clockwise rotation angle (in degrees) needed so that the
 * winning participant's slice lands underneath the fixed top pointer (0 deg).
 */
export function computeWinningWheelRotation(
  segments: WheelSegment[],
  winnerUid: string | null,
  extraSpins = 5
): number {
  if (segments.length === 0) return 0;
  const target = segments.find((s) => s.uid === winnerUid) || segments[0];
  const normalizedTarget = ((360 - target.midDeg) % 360 + 360) % 360;
  const spins = Math.max(0, Math.floor(extraSpins));
  return spins * 360 + normalizedTarget;
}

/**
 * Builds an SVG arc stroke-dasharray / offset descriptor for a donut ring.
 */
export function computeDonutArcPath(
  cx: number,
  cy: number,
  radius: number,
  startDeg: number,
  endDeg: number
): string {
  const span = endDeg - startDeg;
  if (span <= 0) return '';
  if (span >= 359.99) {
    const startRad = ((startDeg - 90) * Math.PI) / 180;
    const midRad = ((startDeg + 90) * Math.PI) / 180;
    const sx = cx + radius * Math.cos(startRad);
    const sy = cy + radius * Math.sin(startRad);
    const mx = cx + radius * Math.cos(midRad);
    const my = cy + radius * Math.sin(midRad);
    return `M ${sx} ${sy} A ${radius} ${radius} 0 1 1 ${mx} ${my} A ${radius} ${radius} 0 1 1 ${sx} ${sy}`;
  }
  const startRad = ((startDeg - 90) * Math.PI) / 180;
  const endRad = ((endDeg - 90) * Math.PI) / 180;
  const sx = cx + radius * Math.cos(startRad);
  const sy = cy + radius * Math.sin(startRad);
  const ex = cx + radius * Math.cos(endRad);
  const ey = cy + radius * Math.sin(endRad);
  const largeArc = span > 180 ? 1 : 0;
  return `M ${sx} ${sy} A ${radius} ${radius} 0 ${largeArc} 1 ${ex} ${ey}`;
}
