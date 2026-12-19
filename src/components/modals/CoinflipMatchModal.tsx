import React, { useEffect, useState } from 'react';
import { Lock, Sparkles, X } from 'lucide-react';
import type { CoinSide, CoinflipGame } from '../../types';
import { formatGems } from '../../data/mockData';
import { computeMatchPayoutSummary } from '../../lib/arenaMath';
import { playCoinTick, playLossThud, playWinFanfare } from '../../lib/soundFx';
import { CoinChip, formatCoinSideLabel } from '../CoinChip';
import { AvatarImage, GemIcon, PetThumbnail } from '../Icons';
import { ParticleBurst } from '../ParticleBurst';
import { ModalShell } from './ModalShell';

interface CoinflipMatchModalProps {
  open: boolean;
  onClose: () => void;
  game: CoinflipGame | null;
  currentUid?: string;
  avatars: Record<number, string>;
  onCelebrate?: () => void;
}

const COIN_EDGE_SLICES = [-6, -4.5, -3, -1.5, 0, 1.5, 3, 4.5, 6];

export function CoinflipMatchModal({
  open,
  onClose,
  game,
  currentUid,
  avatars,
  onCelebrate,
}: CoinflipMatchModalProps) {
  const [animating, setAnimating] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [burstKey, setBurstKey] = useState(0);

  useEffect(() => {
    if (!open || !game) {
      setAnimating(false);
      setRevealed(false);
      return;
    }

    if (game.status === 'completed') {
      setAnimating(true);
      setRevealed(false);

      const tickOffsets = [100, 280, 500, 760, 1080, 1440, 1780];
      const tickTimers = tickOffsets.map((ms, idx) =>
        window.setTimeout(() => playCoinTick(idx), ms)
      );

      const finishTimer = window.setTimeout(() => {
        setAnimating(false);
        setRevealed(true);
        setBurstKey((k) => k + 1);
        const isParticipant =
          Boolean(currentUid) &&
          (game.leftPlayer.uid === currentUid || game.rightPlayer?.uid === currentUid);
        if (isParticipant && game.winnerUid !== currentUid) {
          playLossThud();
        } else {
          playWinFanfare();
          onCelebrate?.();
        }
      }, 2100);

      return () => {
        tickTimers.forEach((id) => window.clearTimeout(id));
        window.clearTimeout(finishTimer);
      };
    } else {
      setAnimating(false);
      setRevealed(false);
    }
  }, [open, game?.id, game?.status, currentUid]);

  if (!game) return null;

  const oppositeSide: CoinSide = game.creatorSide === 'Ruby' ? 'Sapphire' : 'Ruby';
  const targetSide: CoinSide =
    game.status === 'completed' && game.winnerSide ? game.winnerSide : game.creatorSide;

  const winnerName =
    game.winnerUid === game.leftPlayer.uid
      ? game.leftPlayer.username
      : game.rightPlayer?.username;

  const totalGemPot =
    Math.round(game.leftPlayer.gemAmount || 0) +
    Math.round(game.rightPlayer?.gemAmount || 0);
  const allPetPot = [...game.leftPlayer.pets, ...(game.rightPlayer?.pets || [])];
  const payout = computeMatchPayoutSummary(totalGemPot, allPetPot);

  const spinClass = animating
    ? targetSide === 'Sapphire'
      ? 'animate-coin-tails'
      : 'animate-coin-heads'
    : '';

  const restingTransform = !animating
    ? targetSide === 'Sapphire'
      ? 'rotateY(180deg)'
      : 'rotateY(0deg)'
    : undefined;

  return (
    <ModalShell open={open} onClose={onClose} maxWidthClass="max-w-2xl">
      <div className="p-4 sm:p-6 space-y-5 relative">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close coinflip modal"
          className="btn-surface absolute right-4 top-4 w-8 h-8 rounded-lg text-slate-300 hover:text-white flex items-center justify-center cursor-pointer z-10"
        >
          <X className="w-4 h-4" />
        </button>

        {/* 9-Slice Machined 3D Black (H) / Blue (T) Casino Chip Stage */}
        <div className="pt-12 pb-2 flex flex-col items-center justify-center">
          <div className="relative flex flex-col items-center" style={{ perspective: '1200px' }}>
            {/* Win celebration particle burst */}
            <ParticleBurst
              triggerKey={revealed ? burstKey : 0}
              palette={targetSide === 'Sapphire' ? 'sapphire' : 'gold'}
              count={28}
              spread={165}
            />

            {/* Impact shockwave ring on landing */}
            {revealed && (
              <div
                key={`impact-${game.id}-${burstKey}`}
                aria-hidden="true"
                className={`pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-36 h-36 rounded-full border-2 animate-coin-impact ${
                  targetSide === 'Sapphire'
                    ? 'border-sky-400 shadow-[0_0_24px_rgba(56,189,248,0.65)]'
                    : 'border-amber-300 shadow-[0_0_24px_rgba(251,191,36,0.65)]'
                }`}
              />
            )}

            <div
              key={animating ? `spin-${game.id}` : `idle-${game.id}-${targetSide}`}
              style={restingTransform ? { transform: restingTransform } : undefined}
              className={`relative w-36 h-36 preserve-3d ${spinClass}`}
            >
              {/* Solid 9-slice machined metallic edge rim for realistic 3D thickness */}
              {COIN_EDGE_SLICES.map((z, idx) => (
                <div
                  key={`edge-${z}`}
                  aria-hidden="true"
                  style={{ transform: `translateZ(${z}px)` }}
                  className={`absolute inset-0 rounded-full border ${
                    idx % 2 === 0
                      ? 'bg-[#4b5563] border-[#9ca3af]/60'
                      : 'bg-[#272e3a] border-[#64748b]/45'
                  }`}
                />
              ))}

              {/* Front face: Heads (Black H) */}
              <div
                style={{ transform: 'translateZ(7px)' }}
                className="backface-hidden absolute inset-0 rounded-full drop-shadow-[0_12px_24px_rgba(0,0,0,0.72)] overflow-hidden"
              >
                <CoinChip side="Ruby" sizeClass="w-36 h-36" />
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 rounded-full bg-gradient-to-tr from-transparent via-white/15 to-transparent"
                />
              </div>

              {/* Back face: Tails (Blue T) */}
              <div
                style={{ transform: 'rotateY(180deg) translateZ(7px)' }}
                className="backface-hidden absolute inset-0 rounded-full drop-shadow-[0_12px_24px_rgba(0,0,0,0.72)] overflow-hidden"
              >
                <CoinChip side="Sapphire" sizeClass="w-36 h-36" />
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 rounded-full bg-gradient-to-tr from-transparent via-white/15 to-transparent"
                />
              </div>
            </div>

            {/* Dynamic Table Shadow */}
            <div
              aria-hidden="true"
              className={`mt-5 w-28 h-3.5 rounded-full bg-black/80 blur-sm ${
                animating ? 'animate-coin-shadow' : ''
              }`}
            />
          </div>

          <div className="mt-3 text-center space-y-1.5">
            {game.status === 'waiting' ? (
              <p className="text-xs font-semibold text-slate-400">
                Waiting for a challenger on{' '}
                <strong className="text-white">{formatCoinSideLabel(oppositeSide)}</strong>...
              </p>
            ) : animating ? (
              <p className="text-sm font-bold text-slate-200">
                Flipping for {formatGems(game.totalValue)} Pot...
              </p>
            ) : (
              <>
                <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-sm font-bold shadow-lg shadow-emerald-950/30">
                  <Sparkles className="w-4 h-4" />
                  <span>
                    {winnerName} won {formatGems(payout.netWinnerTotal)} ·{' '}
                    {formatCoinSideLabel(targetSide)}!
                  </span>
                </div>
                {payout.taxValue > 0 && (
                  <p className="text-[11px] font-mono-num text-slate-400">
                    Pot {formatGems(payout.grossPotValue)} − 5% Tax ({formatGems(payout.taxValue)}) ={' '}
                    <span className="text-emerald-300 font-bold">
                      {formatGems(payout.netWinnerTotal)} Net Payout
                    </span>
                  </p>
                )}
              </>
            )}
          </div>
        </div>

        {/* VS Players Row */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Left Player */}
          <div
            className={`rounded-xl bg-[#0e1319] border p-4 space-y-3 transition-colors ${
              revealed && game.winnerUid === game.leftPlayer.uid
                ? 'border-emerald-500/70 shadow-lg shadow-emerald-950/30'
                : 'border-white/[0.08]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <AvatarImage
                  src={game.leftPlayer.avatarUrl || avatars[game.leftPlayer.userId]}
                  username={game.leftPlayer.username}
                  sizeClass="w-10 h-10"
                />
                <div className="min-w-0">
                  <p className="text-sm font-bold text-white truncate">
                    {game.leftPlayer.username}
                  </p>
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-200">
                    <CoinChip side={game.leftPlayer.side} sizeClass="w-4 h-4" />
                    <span>{formatCoinSideLabel(game.leftPlayer.side)}</span>
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-1 font-mono-num text-xs font-bold text-white shrink-0">
                <GemIcon className="w-3.5 h-3.5" />
                <span>{formatGems(game.leftPlayer.wagerValue)}</span>
              </div>
            </div>

            <div className="space-y-1.5">
              {game.leftPlayer.pets.map((pet, idx) => (
                <div
                  key={`cf-l-${idx}`}
                  className="flex items-center justify-between bg-[#151c24] rounded-lg px-2.5 py-1.5 border border-white/[0.06]"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <PetThumbnail pet={pet} sizeClass="w-7 h-7" />
                    <span className="text-xs text-white truncate">{pet.name}</span>
                  </div>
                  <span className="font-mono-num text-[11px] text-sky-400 shrink-0">
                    {formatGems(pet.value)}
                  </span>
                </div>
              ))}
              {game.leftPlayer.gemAmount > 0 && (
                <div className="flex items-center justify-between bg-[#151c24] rounded-lg px-2.5 py-1.5 border border-white/[0.06] text-xs">
                  <span className="text-slate-300">Gems Wager</span>
                  <span className="font-mono-num text-sky-400 font-bold">
                    {formatGems(game.leftPlayer.gemAmount)}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Right Player */}
          <div
            className={`rounded-xl bg-[#0e1319] border p-4 space-y-3 transition-colors ${
              revealed && game.rightPlayer && game.winnerUid === game.rightPlayer.uid
                ? 'border-emerald-500/70 shadow-lg shadow-emerald-950/30'
                : 'border-white/[0.08]'
            }`}
          >
            {game.rightPlayer ? (
              <>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <AvatarImage
                      src={game.rightPlayer.avatarUrl || avatars[game.rightPlayer.userId]}
                      username={game.rightPlayer.username}
                      sizeClass="w-10 h-10"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-white truncate">
                        {game.rightPlayer.username}
                      </p>
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-200">
                        <CoinChip side={game.rightPlayer.side} sizeClass="w-4 h-4" />
                        <span>{formatCoinSideLabel(game.rightPlayer.side)}</span>
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 font-mono-num text-xs font-bold text-white shrink-0">
                    <GemIcon className="w-3.5 h-3.5" />
                    <span>{formatGems(game.rightPlayer.wagerValue)}</span>
                  </div>
                </div>

                <div className="space-y-1.5">
                  {game.rightPlayer.pets.map((pet, idx) => (
                    <div
                      key={`cf-r-${idx}`}
                      className="flex items-center justify-between bg-[#151c24] rounded-lg px-2.5 py-1.5 border border-white/[0.06]"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <PetThumbnail pet={pet} sizeClass="w-7 h-7" />
                        <span className="text-xs text-white truncate">{pet.name}</span>
                      </div>
                      <span className="font-mono-num text-[11px] text-sky-400 shrink-0">
                        {formatGems(pet.value)}
                      </span>
                    </div>
                  ))}
                  {game.rightPlayer.gemAmount > 0 && (
                    <div className="flex items-center justify-between bg-[#151c24] rounded-lg px-2.5 py-1.5 border border-white/[0.06] text-xs">
                      <span className="text-slate-300">Gems Wager</span>
                      <span className="font-mono-num text-sky-400 font-bold">
                        {formatGems(game.rightPlayer.gemAmount)}
                      </span>
                    </div>
                  )}
                </div>
              </>
            ) : (
              <div className="h-full flex flex-col items-center justify-center py-6 text-center">
                <CoinChip side={oppositeSide} sizeClass="w-10 h-10 opacity-75 mb-2" />
                <p className="text-xs font-semibold text-slate-300">
                  Open {formatCoinSideLabel(oppositeSide)} Seat
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">Waiting for challenger</p>
              </div>
            )}
          </div>
        </div>

        {/* Seed Commitment */}
        <div className="px-3.5 py-2.5 rounded-xl bg-[#0e1319] border border-white/[0.08] flex items-center justify-between gap-3 text-[11px]">
          <div className="flex items-center gap-2 min-w-0">
            <Lock className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span className="text-slate-400 shrink-0">Seed commitment:</span>
            <span className="font-mono-num text-slate-300 truncate">{game.seedCommitment}</span>
          </div>
          <span className="text-emerald-400 font-semibold shrink-0">Locked</span>
        </div>
      </div>
    </ModalShell>
  );
}
