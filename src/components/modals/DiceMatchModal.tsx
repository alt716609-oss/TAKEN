import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Dices, Lock, Palette, Sparkles, X } from 'lucide-react';
import type { DiceColor, DiceRoom } from '../../types';
import { formatGems } from '../../data/mockData';
import { computeMatchPayoutSummary } from '../../lib/arenaMath';
import { playDiceClatter, playLossThud, playWinFanfare } from '../../lib/soundFx';
import { isBotUid } from '../../lib/testBot';
import { AvatarImage, GemIcon, PetThumbnail } from '../Icons';
import { DieCube3D } from '../DieCube3D';
import { ParticleBurst } from '../ParticleBurst';
import { ModalShell } from './ModalShell';

interface DiceMatchModalProps {
  open: boolean;
  onClose: () => void;
  room: DiceRoom | null;
  currentUid?: string;
  isOwner: boolean;
  avatars: Record<number, string>;
  onAdvanceAutoRound: (room: DiceRoom) => Promise<void>;
  onCelebrate?: () => void;
}

const COLOR_STYLES: Record<DiceColor, string> = {
  Red: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
  Green: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
  Purple: 'bg-purple-500/20 text-purple-300 border-purple-500/40',
  Blue: 'bg-sky-500/20 text-sky-300 border-sky-500/40',
  Gold: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
  Cyan: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40',
};

export function DiceMatchModal({
  open,
  onClose,
  room,
  currentUid,
  isOwner,
  avatars,
  onAdvanceAutoRound,
  onCelebrate,
}: DiceMatchModalProps) {
  const [rolling, setRolling] = useState(false);
  const [tableShakeKey, setTableShakeKey] = useState(0);
  const [historyExpanded, setHistoryExpanded] = useState(false);
  const [burstKey, setBurstKey] = useState(0);
  const [roundBurstKey, setRoundBurstKey] = useState(0);
  const lastBurstRoundRef = useRef<string>('');
  const lastImpactRoundRef = useRef<string>('');
  const celebratedRoomIdRef = useRef<string | null>(null);
  const advanceRef = useRef(onAdvanceAutoRound);
  advanceRef.current = onAdvanceAutoRound;

  const isColorMode = (room?.mode || 'color') === 'color';
  const canDriveAutoRoll = Boolean(
    room &&
      currentUid &&
      (room.leftPlayer.uid === currentUid || room.rightPlayer?.uid === currentUid || isOwner)
  );

  // Automatic round roller — resets rolling cleanly whenever a new round lands
  useEffect(() => {
    if (!open || !room) {
      setRolling(false);
      return;
    }

    if (
      room.status !== 'live' ||
      !room.rightPlayer ||
      room.leftScore >= room.firstTo ||
      room.rightScore >= room.firstTo
    ) {
      setRolling(false);
      return;
    }

    // Always drop back to landed/settle state when a new round arrives so
    // staggered physics landings fire reliably every single round!
    setRolling(false);

    if (!canDriveAutoRoll) {
      return;
    }

    const isBotHosted = isBotUid(room.leftPlayer.uid);
    const isPrimaryRoller = currentUid === room.leftPlayer.uid || (isOwner && isBotHosted);
    // Give completed landing enough breathing room to savor the bounce, sparks & hit badges
    const hasPriorRoll = room.rounds.length > 0;
    const preDelayMs = isPrimaryRoller ? (hasPriorRoll ? 1350 : 620) : 2100;
    const animDurationMs = isColorMode ? 1480 : 1080;

    let cancelled = false;
    let rollTimerId: number | undefined;

    const startTimerId = window.setTimeout(() => {
      if (cancelled) return;
      setRolling(true);
      playDiceClatter();

      rollTimerId = window.setTimeout(async () => {
        if (cancelled) return;
        try {
          await advanceRef.current(room);
        } finally {
          // Even if the round update triggers cleanup slightly later, safely settle
          setRolling(false);
        }
      }, animDurationMs);
    }, preDelayMs);

    return () => {
      cancelled = true;
      window.clearTimeout(startTimerId);
      if (rollTimerId !== undefined) window.clearTimeout(rollTimerId);
    };
  }, [
    open,
    room?.id,
    room?.status,
    room?.rounds.length,
    room?.leftScore,
    room?.rightScore,
    room?.rightPlayer?.uid,
    canDriveAutoRoll,
    currentUid,
    isColorMode,
    isOwner,
  ]);

  // Trigger celebratory micro-burst on every Color Dice round that lands a color hit
  useEffect(() => {
    if (!open || !room || rolling || !isColorMode) return;
    const lr = room.rounds[room.rounds.length - 1];
    const lRoll = lr?.rolls[lr.rolls.length - 1];
    if (!lr || !lRoll) return;
    const roundSig = `${room.id}:${lr.roundNumber}:${lr.rolls.length}`;
    if (lastBurstRoundRef.current === roundSig) return;
    if ((lRoll.leftHits ?? 0) > 0 || (lRoll.rightHits ?? 0) > 0) {
      lastBurstRoundRef.current = roundSig;
      setRoundBurstKey((k) => k + 1);
    }
  }, [open, room, rolling, isColorMode]);

  const handleDieImpact = (roundSig: string | undefined) => {
    if (!roundSig || lastImpactRoundRef.current === roundSig) return;
    lastImpactRoundRef.current = roundSig;
    setTableShakeKey((k) => k + 1);
  };

  // Play win/loss sound once when match completes while modal is open
  useEffect(() => {
    if (!open || !room || room.status !== 'completed') return;
    if (celebratedRoomIdRef.current === room.id) return;
    celebratedRoomIdRef.current = room.id;

    const isParticipant =
      Boolean(currentUid) &&
      (room.leftPlayer.uid === currentUid || room.rightPlayer?.uid === currentUid);
    const userWon =
      (room.leftScore > room.rightScore && room.leftPlayer.uid === currentUid) ||
      (room.rightScore > room.leftScore && room.rightPlayer?.uid === currentUid);

    if (isParticipant && !userWon) {
      playLossThud();
    } else if (userWon) {
      setBurstKey((k) => k + 1);
      playWinFanfare();
      onCelebrate?.();
    } else {
      setBurstKey((k) => k + 1);
    }
  }, [open, room?.id, room?.status, room?.leftScore, room?.rightScore, currentUid, onCelebrate]);

  if (!room) return null;

  const latestRound = room.rounds[room.rounds.length - 1];
  const latestRoll = latestRound?.rolls[latestRound.rolls.length - 1];

  const totalRolls = room.rounds.reduce((acc, r) => acc + r.rolls.length, 0);
  const currentRoundNumber =
    room.status === 'completed'
      ? room.rounds.length
      : Math.min(room.firstTo * 2, room.rounds.length + 1);

  const leftColors = room.leftPlayer.colors;
  const rightColors: [DiceColor, DiceColor] = room.rightPlayer?.colors || ['Purple', 'Blue'];
  const arenaColors: [DiceColor, DiceColor, DiceColor, DiceColor] =
    latestRoll?.rolledColors && latestRoll.rolledColors.length >= 4
      ? [
          latestRoll.rolledColors[0],
          latestRoll.rolledColors[1],
          latestRoll.rolledColors[2],
          latestRoll.rolledColors[3],
        ]
      : latestRoll?.rolledColors && latestRoll.rolledColors.length === 3
        ? [
            latestRoll.rolledColors[0],
            latestRoll.rolledColors[1],
            latestRoll.rolledColors[2],
            rightColors[1] || 'Cyan',
          ]
        : [
            leftColors[0],
            rightColors[0],
            leftColors[1] || 'Gold',
            rightColors[1] || 'Cyan',
          ];

  const totalGemPot =
    Math.round(room.leftPlayer.gemAmount ?? (room.leftPlayer.pets.length === 0 ? room.leftPlayer.wagerValue : 0)) +
    Math.round(room.rightPlayer?.gemAmount ?? (room.rightPlayer && room.rightPlayer.pets.length === 0 ? room.rightPlayer.wagerValue : 0));
  const allPetPot = [...room.leftPlayer.pets, ...(room.rightPlayer?.pets || [])];
  const payout = computeMatchPayoutSummary(totalGemPot, allPetPot);
  const landKey = latestRoll ? `${room.rounds.length}-${latestRound?.rolls.length || 0}` : undefined;

  const getColorDieHitLabel = (c: DiceColor): string | undefined => {
    if (!latestRoll) return undefined;
    const hitLeft = leftColors.includes(c);
    const hitRight = rightColors.includes(c);
    if (hitLeft && hitRight) return 'Both Hit';
    if (hitLeft) return `✓ ${room.leftPlayer.username.slice(0, 8)}`;
    if (hitRight && room.rightPlayer) return `✓ ${room.rightPlayer.username.slice(0, 8)}`;
    return undefined;
  };

  const colorDieValues: [number | null, number | null, number | null, number | null] = latestRoll
    ? [
        latestRoll.leftValues[0] ?? null,
        latestRoll.leftValues[1] ?? null,
        latestRoll.rightValues[0] ?? null,
        latestRoll.rightValues[1] ?? null,
      ]
    : [null, null, null, null];

  return (
    <ModalShell open={open} onClose={onClose} maxWidthClass="max-w-3xl">
      <div className="p-4 sm:p-6 space-y-5 relative">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close match modal"
          className="btn-surface absolute right-4 top-4 w-8 h-8 rounded-lg text-slate-300 hover:text-white flex items-center justify-center cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Mode Badge */}
        <div className="flex items-center justify-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-lg border ${
              isColorMode
                ? 'bg-purple-500/15 border-purple-500/40 text-purple-300'
                : 'bg-rose-500/15 border-rose-500/40 text-rose-300'
            }`}
          >
            {isColorMode ? <Palette className="w-3.5 h-3.5" /> : <Dices className="w-3.5 h-3.5" />}
            <span>{isColorMode ? 'Color Dice · 4-Cube Auto-Roll' : 'Match Replay'}</span>
          </span>
        </div>

        {/* Center True 3D Dice Stage */}
        <div
          key={`stage-${tableShakeKey}`}
          className={`pt-6 pb-4 px-3 sm:px-5 rounded-2xl border border-white/[0.08] flex flex-col items-center relative overflow-hidden bg-[radial-gradient(ellipse_78%_78%_at_50%_42%,rgba(168,85,247,0.2)_0%,rgba(16,185,129,0.12)_44%,rgba(6,10,16,0.94)_100%)] shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_20px_40px_-24px_rgba(0,0,0,0.95)] ${
            tableShakeKey > 0 ? 'animate-table-shake' : ''
          }`}
        >
          {/* Overhead studio spotlight cone */}
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute inset-0 transition-opacity duration-300 ${
              rolling ? 'opacity-100' : 'opacity-50'
            }`}
            style={{
              background:
                'radial-gradient(circle at 50% 34%, rgba(255,255,255,0.16) 0%, rgba(168,85,247,0.14) 30%, transparent 66%)',
            }}
          />
          {/* Traveling glass light sheen while dice tumble */}
          {rolling && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 w-1/2 animate-stage-sheen"
              style={{
                background:
                  'linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.12) 50%, transparent 100%)',
              }}
            />
          )}
          {/* Velvet studio table horizon surface */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-4 bottom-[96px] h-[54px] rounded-[50%] opacity-65"
            style={{
              background:
                'radial-gradient(ellipse at center, rgba(52,211,153,0.18) 0%, rgba(16,185,129,0.06) 45%, transparent 72%)',
              borderTop: '1px solid rgba(255,255,255,0.07)',
            }}
          />
          <ParticleBurst
            triggerKey={room.status === 'completed' ? burstKey : roundBurstKey}
            palette={room.status === 'completed' ? 'emerald' : 'gold'}
            count={room.status === 'completed' ? 32 : 18}
            spread={room.status === 'completed' ? 190 : 130}
          />
          {isColorMode ? (
            <>
              <div
                data-testid="color-dice-stage"
                className="relative z-10 grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-5 justify-items-center"
              >
                {arenaColors.map((dieColor, idx) => {
                  const hit = latestRoll ? getColorDieHitLabel(dieColor) : undefined;
                  return (
                    <DieCube3D
                      key={`cdie-${idx}`}
                      index={idx}
                      value={colorDieValues[idx]}
                      color={dieColor}
                      rolling={rolling}
                      size={78}
                      delayMs={idx * 95}
                      label={latestRoll ? dieColor : undefined}
                      hitLabel={hit}
                      highlighted={Boolean(hit)}
                      rollSeedKey={landKey ? `c${idx}-${landKey}` : undefined}
                      onImpact={idx === 0 ? () => handleDieImpact(landKey) : undefined}
                    />
                  );
                })}
              </div>
              {latestRoll && (
                <div className="relative z-10 flex items-center gap-6 mt-3 text-xs font-mono-num text-slate-300">
                  <span>
                    {room.leftPlayer.username} Hits:{' '}
                    <strong className="text-emerald-300">{latestRoll.leftHits ?? 0}/4</strong>
                  </span>
                  <span>
                    {room.rightPlayer?.username || 'Opponent'} Hits:{' '}
                    <strong className="text-sky-300">{latestRoll.rightHits ?? 0}/4</strong>
                  </span>
                </div>
              )}
            </>
          ) : (
            <>
              <div className="relative z-10 flex flex-wrap items-center justify-center gap-1 sm:gap-3">
                <DieCube3D
                  index={0}
                  value={latestRoll ? latestRoll.leftValues[0] : null}
                  color={leftColors[0]}
                  rolling={rolling}
                  size={66}
                  delayMs={0}
                  rollSeedKey={landKey ? `l0-${landKey}` : undefined}
                  onImpact={() => handleDieImpact(landKey)}
                />
                <DieCube3D
                  index={1}
                  value={latestRoll ? latestRoll.leftValues[1] : null}
                  color={leftColors[1]}
                  rolling={rolling}
                  size={66}
                  delayMs={85}
                  rollSeedKey={landKey ? `l1-${landKey}` : undefined}
                />
                <div className="px-1 sm:px-2 text-xs font-extrabold text-slate-500 font-display">VS</div>
                <DieCube3D
                  index={2}
                  value={latestRoll ? latestRoll.rightValues[0] : null}
                  color={rightColors[0]}
                  rolling={rolling}
                  size={66}
                  delayMs={150}
                  rollSeedKey={landKey ? `r0-${landKey}` : undefined}
                />
                <DieCube3D
                  index={3}
                  value={latestRoll ? latestRoll.rightValues[1] : null}
                  color={rightColors[1]}
                  rolling={rolling}
                  size={66}
                  delayMs={220}
                  rollSeedKey={landKey ? `r1-${landKey}` : undefined}
                />
              </div>

              {latestRoll && (
                <div className="w-full max-w-sm mt-3 space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-mono-num text-slate-300">
                    <span>
                      {room.leftPlayer.username}:{' '}
                      <strong className="text-white">
                        {latestRoll.leftValues[0] + latestRoll.leftValues[1]}
                      </strong>
                    </span>
                    <span>
                      {room.rightPlayer?.username || 'Opponent'}:{' '}
                      <strong className="text-white">
                        {latestRoll.rightValues[0] + latestRoll.rightValues[1]}
                      </strong>
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-[#151b2a] overflow-hidden flex">
                    {(() => {
                      const ls = latestRoll.leftValues[0] + latestRoll.leftValues[1];
                      const rs = latestRoll.rightValues[0] + latestRoll.rightValues[1];
                      const total = Math.max(1, ls + rs);
                      return (
                        <>
                          <div
                            className="h-full bg-rose-500 transition-all duration-300"
                            style={{ width: `${Math.round((ls / total) * 100)}%` }}
                          />
                          <div
                            className="h-full bg-sky-500 transition-all duration-300"
                            style={{ width: `${Math.round((rs / total) * 100)}%` }}
                          />
                        </>
                      );
                    })()}
                  </div>
                </div>
              )}
            </>
          )}

          <p className="text-[11px] font-bold tracking-wider text-slate-400 mt-3">
            FIRST TO {room.firstTo} · ROUND {currentRoundNumber}
          </p>

          <div className="flex items-center gap-4 mt-1 font-mono-num text-3xl font-extrabold text-white">
            <span className={room.leftScore > room.rightScore ? 'text-emerald-400' : ''}>
              {room.leftScore}
            </span>
            <span className="text-slate-600">-</span>
            <span className={room.rightScore > room.leftScore ? 'text-emerald-400' : ''}>
              {room.rightScore}
            </span>
          </div>
        </div>

        {/* Left & Right Players Banner */}
        <div className="grid grid-cols-1 sm:grid-cols-3 items-center gap-4 bg-[#0f1619] border border-[#24343c] rounded-2xl p-4">
          <div className="flex items-center gap-3">
            <AvatarImage
              src={room.leftPlayer.avatarUrl || avatars[room.leftPlayer.userId]}
              username={room.leftPlayer.username}
              sizeClass="w-12 h-12"
            />
            <div className="min-w-0">
              <p className="text-sm font-bold text-white truncate">{room.leftPlayer.username}</p>
              <div className="flex items-center gap-1.5 mt-1">
                {leftColors.map((c) => (
                  <span
                    key={c}
                    className={`text-[10px] font-semibold px-2 py-0.5 rounded border ${COLOR_STYLES[c]}`}
                  >
                    {c}
                  </span>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-col items-center justify-center text-center">
            {room.status === 'completed' ? (
              <div className="inline-flex flex-col items-center gap-1 px-4 py-2 rounded-xl bg-emerald-500/15 border border-emerald-500/35">
                <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-emerald-300 uppercase tracking-wider">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>
                    {room.leftScore >= room.firstTo
                      ? `${room.leftPlayer.username} Wins`
                      : `${room.rightPlayer?.username} Wins`}
                  </span>
                </span>
                <p className="text-[10px] text-emerald-200/85 font-mono-num">
                  {formatGems(payout.netWinnerTotal)} Net · 5% Tax ({formatGems(payout.taxValue)})
                </p>
              </div>
            ) : room.rightPlayer ? (
              <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-sky-500/10 border border-sky-500/30 text-xs font-bold text-sky-300">
                <Dices className="w-3.5 h-3.5 animate-spin text-sky-400" />
                <span>
                  {rolling
                    ? `Rolling Round ${currentRoundNumber}...`
                    : `Auto-Rolling Round ${currentRoundNumber}...`}
                </span>
              </div>
            ) : (
              <span className="text-xs text-slate-400">Waiting for opponent to join...</span>
            )}
          </div>

          <div className="flex items-center sm:justify-end gap-3">
            <div className="min-w-0 sm:text-right">
              <p className="text-sm font-bold text-white truncate">
                {room.rightPlayer ? room.rightPlayer.username : 'Open Seat'}
              </p>
              <div className="flex items-center sm:justify-end gap-1.5 mt-1">
                {rightColors.map((c) => (
                  <span
                    key={c}
                    className={`text-[10px] font-semibold px-2 py-0.5 rounded border ${COLOR_STYLES[c]}`}
                  >
                    {c}
                  </span>
                ))}
              </div>
            </div>
            {room.rightPlayer ? (
              <AvatarImage
                src={room.rightPlayer.avatarUrl || avatars[room.rightPlayer.userId]}
                username={room.rightPlayer.username}
                sizeClass="w-12 h-12"
              />
            ) : (
              <div className="w-12 h-12 rounded-lg bg-[#161b26] border border-dashed border-white/15 flex items-center justify-center text-slate-500 font-bold">
                ?
              </div>
            )}
          </div>
        </div>

        {/* Round History */}
        <div className="rounded-xl bg-[#0f1619] border border-[#24343c] overflow-hidden">
          <button
            type="button"
            onClick={() => setHistoryExpanded((s) => !s)}
            className="w-full px-4 py-2.5 flex items-center justify-between text-xs font-semibold text-slate-300 hover:bg-white/[0.03] cursor-pointer"
          >
            <span className="font-mono-num">
              ROUND HISTORY · {room.rounds.length} ROUNDS · {totalRolls} ROLLS
            </span>
            {historyExpanded ? (
              <ChevronUp className="w-4 h-4 text-slate-400" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-400" />
            )}
          </button>

          <div className="px-4 py-2.5 border-t border-white/[0.06] text-xs text-slate-400">
            {room.rounds.length === 0 ? (
              <p className="text-center py-1">
                {room.status === 'live' ? 'Auto-rolling Round 1...' : 'Waiting for opponent'}
              </p>
            ) : historyExpanded ? (
              <div className="space-y-1.5">
                {room.rounds.map((rd) => {
                  const r = rd.rolls[rd.rolls.length - 1];
                  return (
                    <div
                      key={rd.roundNumber}
                      className="flex items-center justify-between font-mono-num text-[11px] py-1 border-b border-white/[0.05] last:border-0"
                    >
                      <span>
                        Round {rd.roundNumber}
                        {rd.rolls.length > 1 ? ` (${rd.rolls.length} rolls)` : ''}
                      </span>
                      <span>
                        {isColorMode && r.rolledColors
                          ? `${r.rolledColors.join(' · ')} (${r.leftHits ?? 0}-${r.rightHits ?? 0})`
                          : `[${r.leftValues.join('+')}] vs [${r.rightValues.join('+')}]`}
                      </span>
                      <span
                        className={
                          rd.roundWinner === 'left' ? 'text-rose-400' : 'text-sky-400'
                        }
                      >
                        {rd.roundWinner === 'left'
                          ? room.leftPlayer.username
                          : room.rightPlayer?.username}
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-center font-mono-num">
                {isColorMode && latestRoll?.rolledColors
                  ? `Last roll: ${latestRoll.rolledColors.join(' · ')} (${latestRoll.leftHits ?? 0} vs ${latestRoll.rightHits ?? 0})`
                  : `Last roll: [${latestRoll?.leftValues.join('+')}] vs [${latestRoll?.rightValues.join('+')}]`}
              </p>
            )}
          </div>
        </div>

        {/* Seed Commitment Bar */}
        <div className="px-3.5 py-2.5 rounded-xl bg-[#0f1619] border border-[#24343c] flex items-center justify-between gap-3 text-[11px]">
          <div className="flex items-center gap-2 min-w-0">
            <Lock className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span className="text-slate-400 shrink-0">Seed commitment:</span>
            <span className="font-mono-num text-slate-300 truncate">{room.seedCommitment}</span>
          </div>
          <span className="text-emerald-400 font-semibold shrink-0">Auto-Roll Locked</span>
        </div>

        {/* Bottom 2-Column Wager Showcase */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-xl bg-[#0f1619] border border-[#24343c] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-300">
                {room.leftPlayer.username}&apos;s wager
              </span>
              <div className="flex items-center gap-1 font-mono-num text-xs font-bold text-white">
                <GemIcon className="w-3.5 h-3.5" />
                <span>{formatGems(room.leftPlayer.wagerValue)}</span>
              </div>
            </div>
            <div className="space-y-2">
              {room.leftPlayer.pets.map((pet, i) => (
                <div
                  key={`lw-${i}`}
                  className="flex items-center justify-between bg-[#162126] rounded-lg px-2.5 py-2 border border-[#24343c]"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <PetThumbnail pet={pet} sizeClass="w-8 h-8" />
                    <span className="text-xs font-semibold text-white truncate">{pet.name}</span>
                  </div>
                  <span className="font-mono-num text-xs font-bold text-sky-400 shrink-0">
                    {formatGems(pet.value)}
                  </span>
                </div>
              ))}
              {(room.leftPlayer.gemAmount ?? (room.leftPlayer.pets.length === 0 ? room.leftPlayer.wagerValue : 0)) > 0 && (
                <div className="flex items-center justify-between bg-[#162126] rounded-lg px-2.5 py-2 border border-[#24343c] text-xs text-slate-300">
                  <span>Gems Wager</span>
                  <span className="font-mono-num font-bold text-sky-400">
                    {formatGems(
                      room.leftPlayer.gemAmount ??
                        (room.leftPlayer.pets.length === 0 ? room.leftPlayer.wagerValue : 0)
                    )}
                  </span>
                </div>
              )}
            </div>
          </div>

          <div className="rounded-xl bg-[#0f1619] border border-[#24343c] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-300">
                {room.rightPlayer ? `${room.rightPlayer.username}'s wager` : 'Opponent wager'}
              </span>
              <div className="flex items-center gap-1 font-mono-num text-xs font-bold text-white">
                <GemIcon className="w-3.5 h-3.5" />
                <span>{formatGems(room.rightPlayer?.wagerValue || 0)}</span>
              </div>
            </div>
            {room.rightPlayer ? (
              <div className="space-y-2">
                {room.rightPlayer.pets.map((pet, i) => (
                  <div
                    key={`rw-${i}`}
                    className="flex items-center justify-between bg-[#162126] rounded-lg px-2.5 py-2 border border-[#24343c]"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <PetThumbnail pet={pet} sizeClass="w-8 h-8" />
                      <span className="text-xs font-semibold text-white truncate">{pet.name}</span>
                    </div>
                    <span className="font-mono-num text-xs font-bold text-sky-400 shrink-0">
                      {formatGems(pet.value)}
                    </span>
                  </div>
                ))}
                {(room.rightPlayer.gemAmount ?? (room.rightPlayer.pets.length === 0 ? room.rightPlayer.wagerValue : 0)) > 0 && (
                  <div className="flex items-center justify-between bg-[#162126] rounded-lg px-2.5 py-2 border border-[#24343c] text-xs text-slate-300">
                    <span>Gems Wager</span>
                    <span className="font-mono-num font-bold text-sky-400">
                      {formatGems(
                        room.rightPlayer.gemAmount ??
                          (room.rightPlayer.pets.length === 0 ? room.rightPlayer.wagerValue : 0)
                      )}
                    </span>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-xs text-slate-500 py-3 text-center">Waiting for challenger</p>
            )}
          </div>
        </div>
      </div>
    </ModalShell>
  );
}
