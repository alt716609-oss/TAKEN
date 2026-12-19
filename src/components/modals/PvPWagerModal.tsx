import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, Check, Crown, Dices, Loader2, Palette, Plus, Search } from 'lucide-react';
import type { CoinSide, DiceColor, DiceDuelMode, PetItem } from '../../types';
import { formatGems } from '../../data/mockData';
import { CoinChip, formatCoinSideLabel } from '../CoinChip';
import { DICE_COLORS, pickRemainingColors } from '../../lib/arenaMath';
import { GemIcon, PetThumbnail } from '../Icons';
import { ModalShell } from './ModalShell';

interface PvPWagerModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle: string;
  submitLabel: string;
  inventory: PetItem[];
  gemsAvailable: number;
  showMatchTarget?: boolean;
  initialDuelMode?: DiceDuelMode;
  duelModeForJoin?: DiceDuelMode;
  takenDiceColors?: DiceColor[];
  showSideSelector?: boolean;
  lockedSide?: CoinSide;
  requiredWager?: number; // When joining a Dice Duel or Coinflip, target wager (+/- 10% allowed)
  isJoinMode?: boolean;
  canForceWin?: boolean;
  defaultForceWin?: boolean;
  onOpenDeposit: () => void;
  onSubmit: (payload: {
    pets: PetItem[];
    gemAmount: number;
    firstTo: 3 | 5;
    duelMode: DiceDuelMode;
    diceColors: [DiceColor, DiceColor];
    side: CoinSide;
    forceWin?: boolean;
  }) => Promise<boolean>;
}

const CHIP_STYLES: Record<DiceColor, { active: string; dot: string }> = {
  Red: { active: 'bg-rose-500/20 border-rose-500 text-rose-200', dot: 'bg-rose-500' },
  Green: { active: 'bg-emerald-500/20 border-emerald-500 text-emerald-200', dot: 'bg-emerald-500' },
  Purple: { active: 'bg-purple-500/20 border-purple-500 text-purple-200', dot: 'bg-purple-500' },
  Blue: { active: 'bg-sky-500/20 border-sky-500 text-sky-200', dot: 'bg-sky-500' },
  Gold: { active: 'bg-amber-500/20 border-amber-500 text-amber-200', dot: 'bg-amber-400' },
  Cyan: { active: 'bg-cyan-500/20 border-cyan-500 text-cyan-200', dot: 'bg-cyan-400' },
};

export function PvPWagerModal({
  open,
  onClose,
  title,
  subtitle,
  submitLabel,
  inventory,
  gemsAvailable,
  showMatchTarget = false,
  initialDuelMode = 'classic',
  duelModeForJoin,
  takenDiceColors = [],
  showSideSelector = false,
  lockedSide,
  requiredWager,
  isJoinMode = false,
  canForceWin = false,
  defaultForceWin = false,
  onOpenDeposit,
  onSubmit,
}: PvPWagerModalProps) {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [gemInput, setGemInput] = useState<string>('0');
  const [firstTo, setFirstTo] = useState<3 | 5>(3);
  const [duelMode, setDuelMode] = useState<DiceDuelMode>(initialDuelMode);
  const [diceColors, setDiceColors] = useState<[DiceColor, DiceColor]>(['Red', 'Green']);
  const [side, setSide] = useState<CoinSide>('Ruby');
  const [petSearch, setPetSearch] = useState('');
  const [submittingAction, setSubmittingAction] = useState<null | 'normal' | 'force'>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setSelectedIds([]);
      setGemInput('0');
      setSubmitError(null);
      setSubmittingAction(null);
      return;
    }
    setSubmitError(null);
    setDuelMode(duelModeForJoin || initialDuelMode || 'classic');
    if (takenDiceColors.length > 0) {
      setDiceColors(pickRemainingColors(takenDiceColors));
    } else {
      setDiceColors(['Red', 'Green']);
    }

    if (requiredWager && gemsAvailable >= requiredWager) {
      setGemInput(String(requiredWager));
    } else {
      setGemInput('0');
    }
  }, [open, requiredWager, gemsAvailable, initialDuelMode, duelModeForJoin]);

  const showColorPicker =
    (showMatchTarget && duelMode === 'color') || duelModeForJoin === 'color';

  const handleToggleDiceColor = (color: DiceColor) => {
    if (takenDiceColors.includes(color)) return;
    setDiceColors((prev) => {
      if (prev.includes(color)) return prev; // Always keep 2 colors selected; click a 3rd to cycle oldest out
      return [prev[1], color];
    });
  };

  const togglePet = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const filteredInventory = useMemo(() => {
    const q = petSearch.trim().toLowerCase();
    if (!q) return inventory;
    return inventory.filter(
      (p) => p.name.toLowerCase().includes(q) || p.rarity.toLowerCase().includes(q)
    );
  }, [inventory, petSearch]);

  const chosenPets = useMemo(
    () => inventory.filter((p) => selectedIds.includes(p.id)),
    [inventory, selectedIds]
  );

  const petsValue = chosenPets.reduce((acc, p) => acc + p.value, 0);
  const parsedGems = Math.max(0, Math.min(gemsAvailable, Math.round(Number(gemInput) || 0)));
  const totalWager = petsValue + parsedGems;

  const minRequired = requiredWager ? Math.max(1, Math.floor(requiredWager * 0.9)) : 1;
  const maxRequired = requiredWager ? Math.ceil(requiredWager * 1.1) : Number.MAX_SAFE_INTEGER;
  const wagerValid = requiredWager
    ? totalWager >= minRequired && totalWager <= maxRequired
    : totalWager > 0;

  const handleSubmit = async (forceWin = false) => {
    if (!wagerValid || submittingAction) return;
    setSubmitError(null);
    setSubmittingAction(forceWin ? 'force' : 'normal');
    try {
      const ok = await onSubmit({
        pets: chosenPets,
        gemAmount: parsedGems,
        firstTo,
        duelMode,
        diceColors,
        side: lockedSide || side,
        forceWin: Boolean(forceWin && isJoinMode && canForceWin),
      });
      if (ok) {
        onClose();
      } else {
        setSubmitError('Could not submit wager. Check your balance or try again.');
      }
    } finally {
      setSubmittingAction(null);
    }
  };

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      title={title}
      subtitle={subtitle}
      maxWidthClass="max-w-xl"
    >
      <div className="p-4 sm:p-6 space-y-5">
        {submitError && (
          <div className="rounded-xl bg-rose-500/10 border border-rose-500/35 px-3.5 py-2.5 text-xs text-rose-300 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{submitError}</span>
          </div>
        )}

        {isJoinMode && canForceWin && defaultForceWin && (
          <div className="rounded-xl bg-amber-500/10 border border-amber-400/40 px-3.5 py-2.5 text-xs text-amber-200 flex items-center gap-2">
            <Crown className="w-4 h-4 text-amber-400 shrink-0" />
            <span>
              <strong className="text-amber-300">Owner Force Win ready:</strong> Pick your wager and click <strong className="text-white">Force Win</strong> below to win automatically.
            </span>
          </div>
        )}

        {/* Duel Type & Match Target (Creating Dice Duel) */}
        {showMatchTarget && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-300">Duel Mode</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setDuelMode('classic')}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${
                    duelMode === 'classic'
                      ? 'bg-rose-500/15 border-rose-500 text-rose-300'
                      : 'bg-[#080c14] border-slate-800 text-slate-400 hover:text-white'
                  }`}
                >
                  <Dices className="w-3.5 h-3.5" />
                  <span>Classic Dice</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDuelMode('color')}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${
                    duelMode === 'color'
                      ? 'bg-purple-500/20 border-purple-500 text-purple-200'
                      : 'bg-[#080c14] border-slate-800 text-slate-400 hover:text-white'
                  }`}
                >
                  <Palette className="w-3.5 h-3.5" />
                  <span>Color Dice</span>
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-300">Match Target</span>
              <div className="flex items-center gap-2">
                {([3, 5] as const).map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setFirstTo(n)}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${
                      firstTo === n
                        ? 'bg-rose-500/15 border-rose-500 text-rose-300'
                        : 'bg-[#080c14] border-slate-800 text-slate-400'
                    }`}
                  >
                    First to {n}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Color Dice Duel Glowing Circular Color Picker */}
        {showColorPicker && (
          <div className="rounded-xl bg-[#0f1619] border border-[#24343c] p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-extrabold uppercase tracking-wider text-slate-200">
                Pick 2 Colors
              </span>
              <span className="text-[11px] text-slate-400">
                4 arena dice auto-roll · most color hits wins
              </span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              {DICE_COLORS.map((color) => {
                const isTaken = takenDiceColors.includes(color);
                const isSelected = diceColors.includes(color);
                return (
                  <button
                    key={color}
                    type="button"
                    disabled={isTaken}
                    title={isTaken ? `${color} (taken)` : color}
                    onClick={() => handleToggleDiceColor(color)}
                    className={`flex items-center gap-2 px-2.5 py-1.5 rounded-full border text-xs font-bold transition-all cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                      isSelected
                        ? `${CHIP_STYLES[color].active} ring-2 ring-white/25 scale-[1.03]`
                        : 'bg-[#131c20] border-[#24343c] text-slate-400 hover:text-white hover:border-[#37515e]'
                    }`}
                  >
                    <span
                      className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 shadow-md ${CHIP_STYLES[color].dot}`}
                    >
                      {isSelected && <Check className="w-3 h-3 text-white drop-shadow" />}
                    </span>
                    <span className="pr-1">{color}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Optional Coinflip Side */}
        {showSideSelector && (
          <div className="space-y-1.5">
            <span className="text-xs font-semibold text-slate-300">Choose Your Coin Side</span>
            <div className="grid grid-cols-2 gap-2.5">
              {(['Ruby', 'Sapphire'] as const).map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setSide(opt)}
                  className={`py-2.5 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-2.5 transition-colors cursor-pointer ${
                    side === opt
                      ? opt === 'Ruby'
                        ? 'bg-[#1c2128] border-slate-200/80 text-white'
                        : 'bg-slate-100/12 border-white text-white'
                      : 'bg-[#0b1017] border-slate-800 text-slate-400 hover:text-white'
                  }`}
                >
                  <CoinChip side={opt} sizeClass="w-6 h-6" />
                  <span>{formatCoinSideLabel(opt)}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {lockedSide && (
          <div className="px-3.5 py-2 rounded-xl bg-[#0b1017] border border-slate-800 flex items-center justify-between text-xs">
            <span className="text-slate-400">Joining Side</span>
            <span className="inline-flex items-center gap-2 font-bold text-white">
              <CoinChip side={lockedSide} sizeClass="w-5 h-5" />
              <span>{formatCoinSideLabel(lockedSide)}</span>
            </span>
          </div>
        )}

        {requiredWager !== undefined && (
          <div className="px-3.5 py-2.5 rounded-xl bg-sky-500/10 border border-sky-500/30 flex items-center justify-between text-xs">
            <span className="text-sky-200">Required Match Range (±10%)</span>
            <span className="font-mono-num font-bold text-white">
              {formatGems(minRequired)} – {formatGems(maxRequired)}
            </span>
          </div>
        )}

        {/* Pets Selector */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-300">
              Vaulted PS99 Pets ({inventory.length})
            </span>
            <div className="flex items-center gap-2">
              {inventory.length > 0 && (
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={petSearch}
                    onChange={(e) => setPetSearch(e.target.value)}
                    placeholder="Search pets..."
                    className="bg-[#0f1619] border border-[#24343c] focus:border-rose-500 rounded-lg pl-7 pr-2.5 py-1 text-[11px] text-white placeholder-slate-500 focus:outline-none w-36"
                  />
                </div>
              )}
              {inventory.length === 0 && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenDeposit();
                  }}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-rose-400 hover:text-rose-300 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Deposit Pets</span>
                </button>
              )}
            </div>
          </div>

          {filteredInventory.length === 0 ? (
            <div className="rounded-xl bg-[#0f1619] border border-[#24343c] p-5 text-center text-xs text-slate-400">
              {inventory.length === 0
                ? 'No pets in vault — wager using Gems below or deposit PS99 pets.'
                : 'No vaulted pets match your search.'}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2.5 max-h-48 overflow-y-auto pr-1">
              {filteredInventory.map((pet) => {
                const active = selectedIds.includes(pet.id);
                return (
                  <button
                    key={pet.id}
                    type="button"
                    onClick={() => togglePet(pet.id)}
                    className={`p-2.5 rounded-xl border text-left flex items-center gap-2.5 cursor-pointer transition-colors ${
                      active
                        ? 'bg-rose-500/12 border-rose-500'
                        : 'bg-[#0f1619] border-[#24343c] hover:border-[#36505c]'
                    }`}
                  >
                    <PetThumbnail pet={pet} sizeClass="w-9 h-9" />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-white truncate">{pet.name}</p>
                      <p className="font-mono-num text-[11px] text-sky-400">
                        {formatGems(pet.value)} RAP
                      </p>
                    </div>
                    {active && <Check className="w-4 h-4 text-rose-400 shrink-0" />}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Gems Wager Input */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">Gem Value</span>
            <span className="font-mono-num text-slate-400">
              Balance: <strong className="text-white">{formatGems(gemsAvailable)}</strong>
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="number"
              min={0}
              max={gemsAvailable}
              value={gemInput}
              onChange={(e) => setGemInput(e.target.value)}
              placeholder="0"
              className="flex-1 min-w-[120px] bg-[#0f1619] border border-[#24343c] rounded-xl px-3.5 py-2 text-xs font-mono-num text-white focus:outline-none focus:border-rose-500"
            />
            {requiredWager !== undefined && (
              <button
                type="button"
                disabled={gemsAvailable < Math.max(0, requiredWager - petsValue)}
                onClick={() =>
                  setGemInput(String(Math.max(0, requiredWager - petsValue)))
                }
                className="px-2.5 py-2 rounded-lg bg-sky-600/20 border border-sky-500/40 text-sky-300 text-[11px] font-bold cursor-pointer disabled:opacity-40"
              >
                Exact
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setSelectedIds([]);
                setGemInput('0');
              }}
              className="px-2.5 py-2 rounded-lg bg-[#0f1619] border border-[#24343c] text-slate-300 text-[11px] font-bold cursor-pointer hover:border-[#3c5966]"
            >
              Clear
            </button>
            <button
              type="button"
              onClick={() => setGemInput(String(Math.floor(gemsAvailable * 0.5)))}
              className="px-2.5 py-2 rounded-lg bg-[#0f1619] border border-[#24343c] text-slate-300 text-[11px] font-bold cursor-pointer hover:border-[#3c5966]"
            >
              50%
            </button>
            <button
              type="button"
              onClick={() => setGemInput(String(gemsAvailable))}
              className="px-2.5 py-2 rounded-lg bg-[#0f1619] border border-[#24343c] text-slate-300 text-[11px] font-bold cursor-pointer hover:border-[#3c5966]"
            >
              Max
            </button>
          </div>
        </div>

        {/* Footer Total & Submit */}
        <div className="flex items-center justify-between pt-3 border-t border-[#24343c]">
          <div>
            <p className="text-[11px] text-slate-400">
              Total Wager <span className="text-slate-500">· 5% PvP Tax on Pot</span>
            </p>
            <div className="flex items-center gap-1.5 font-mono-num text-base font-bold text-white">
              <GemIcon className="w-4 h-4" />
              <span>{formatGems(totalWager)}</span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!wagerValid || Boolean(submittingAction)}
              onClick={() => handleSubmit(false)}
              className="btn-crimson disabled:opacity-40 text-white text-xs font-extrabold uppercase tracking-wide px-5 py-2.5 rounded-xl inline-flex items-center gap-2 cursor-pointer"
            >
              {submittingAction === 'normal' && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{submitLabel}</span>
            </button>
            {isJoinMode && canForceWin && (
              <button
                type="button"
                disabled={!wagerValid || Boolean(submittingAction)}
                onClick={() => handleSubmit(true)}
                className="btn-gold disabled:opacity-40 text-slate-950 text-xs font-extrabold px-4 py-2.5 rounded-xl inline-flex items-center gap-1.5 cursor-pointer"
              >
                {submittingAction === 'force' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Crown className="w-3.5 h-3.5" />
                )}
                <span>Force Win</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </ModalShell>
  );
}
