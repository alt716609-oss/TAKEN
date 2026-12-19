import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Gem,
  Package,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import type { PetItem, UpgraderPoolState } from '../../types';
import { formatGems } from '../../data/mockData';
import {
  classifyUpgraderPetTier,
  filterAllowedUpgraderPets,
  groupUpgraderPoolPets,
  type UpgraderAllowedRarity,
} from '../../lib/upgraderPool';
import { playClick, playGemGrant, playSuccessChime } from '../../lib/soundFx';
import { GemIcon, PetThumbnail } from '../Icons';

interface OwnerUpgraderStockTabProps {
  liveRapPets: PetItem[];
  resolveHeaders: () => Promise<Record<string, string>>;
}

const GEM_PRESETS = [
  { label: '1B', amount: 1_000_000_000 },
  { label: '10B', amount: 10_000_000_000 },
  { label: '100B', amount: 100_000_000_000 },
  { label: '1T', amount: 1_000_000_000_000 },
];

const TIER_FILTERS: Array<'All' | UpgraderAllowedRarity> = [
  'All',
  'Gargantuan',
  'Titanic',
  'Huge',
];

export function OwnerUpgraderStockTab({
  liveRapPets,
  resolveHeaders,
}: OwnerUpgraderStockTabProps) {
  const [pool, setPool] = useState<UpgraderPoolState>({
    gems: 0,
    pets: [],
    updatedAtMs: 0,
  });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const [gemInput, setGemInput] = useState('10000000000');
  const [catalogSearch, setCatalogSearch] = useState('');
  const [tierFilter, setTierFilter] = useState<'All' | UpgraderAllowedRarity>('All');
  const [quantity, setQuantity] = useState<number>(1);

  const loadPool = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/arena/upgrader/pool');
      const data = await res.json().catch(() => null);
      if (res.ok && data?.pool) {
        setPool({
          gems: Math.max(0, Math.round(Number(data.pool.gems) || 0)),
          pets: Array.isArray(data.pool.pets) ? data.pool.pets : [],
          updatedAtMs: Number(data.pool.updatedAtMs) || 0,
        });
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPool();
  }, [loadPool]);

  // Strictly Huge, Titanic, and Gargantuan only — nothing smaller!
  const eligibleCatalog = useMemo(
    () => filterAllowedUpgraderPets(liveRapPets, catalogSearch, tierFilter).slice(0, 60),
    [liveRapPets, catalogSearch, tierFilter]
  );

  const groupedStock = useMemo(() => groupUpgraderPoolPets(pool.pets), [pool.pets]);

  const tierCounts = useMemo(() => {
    let garg = 0;
    let tit = 0;
    let huge = 0;
    for (const p of pool.pets) {
      const t = classifyUpgraderPetTier(p.name, p.rarity);
      if (t === 'Gargantuan') garg++;
      else if (t === 'Titanic') tit++;
      else if (t === 'Huge') huge++;
    }
    return { garg, tit, huge };
  }, [pool.pets]);

  const totalPetRap = useMemo(
    () => pool.pets.reduce((s, p) => s + (Number(p.value) || 0), 0),
    [pool.pets]
  );

  const updateGems = async (mode: 'add' | 'set' | 'clear', amountOverride?: number) => {
    if (busy) return;
    const rawAmt = amountOverride ?? Math.max(0, Math.round(Number(gemInput.replace(/[^0-9]/g, '')) || 0));
    if (mode !== 'clear' && rawAmt <= 0) {
      setFeedback({ ok: false, text: 'Enter a gem amount greater than 0.' });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const headers = await resolveHeaders();
      const res = await fetch('/api/owner/upgrader/pool/gems', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ mode, amount: rawAmt }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.pool) {
        setFeedback({ ok: false, text: data?.error || 'Could not update Upgrader gems.' });
        return;
      }
      setPool(data.pool);
      if (mode === 'clear') {
        playClick();
        setFeedback({ ok: true, text: 'Cleared Upgrader gem pool to 0.' });
      } else {
        playGemGrant();
        setFeedback({
          ok: true,
          text:
            mode === 'add'
              ? `Added ${formatGems(rawAmt)} Gems to Upgrader pool.`
              : `Set Upgrader gem pool to ${formatGems(rawAmt)} Gems.`,
        });
      }
    } finally {
      setBusy(false);
    }
  };

  const stockPet = async (pet: PetItem) => {
    if (busy) return;
    const tier = classifyUpgraderPetTier(pet.name, pet.rarity);
    if (!tier) {
      setFeedback({
        ok: false,
        text: 'Only Huge, Titanic, and Gargantuan pets can be stocked in Upgrader.',
      });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const headers = await resolveHeaders();
      const res = await fetch('/api/owner/upgrader/pool/pets', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ pets: [{ ...pet, rarity: tier }], quantity }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.pool) {
        setFeedback({ ok: false, text: data?.error || 'Could not stock pet.' });
        return;
      }
      setPool(data.pool);
      playSuccessChime();
      setFeedback({
        ok: true,
        text: `Stocked ${quantity}× ${pet.name} (${tier}) into Upgrader pool.`,
      });
    } finally {
      setBusy(false);
    }
  };

  const removeStockPet = async (stockId: string, label: string, removeStack: boolean) => {
    if (busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      const headers = await resolveHeaders();
      const res = await fetch('/api/owner/upgrader/pool/pets/remove', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ stockId, removeStack }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.pool) {
        setPool(data.pool);
        playClick();
        setFeedback({
          ok: true,
          text: removeStack
            ? `Removed all copies of ${label} from Upgrader pool.`
            : `Removed 1× ${label} from Upgrader pool.`,
        });
      }
    } finally {
      setBusy(false);
    }
  };

  const clearPool = async (scope: 'all' | 'pets' | 'gems') => {
    if (busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      const headers = await resolveHeaders();
      const res = await fetch('/api/owner/upgrader/pool/clear', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ scope }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.pool) {
        setPool(data.pool);
        playClick();
        setFeedback({
          ok: true,
          text:
            scope === 'all'
              ? 'Wiped entire Upgrader pool (0 gems, 0 pets).'
              : scope === 'pets'
                ? 'Removed all pets from the Upgrader pool.'
                : 'Cleared Upgrader gem pool to 0.',
        });
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5 animate-card-enter">
      {/* Header + Live Pool KPIs */}
      <div className="vault-card rounded-2xl p-5 space-y-4 border-emerald-500/30">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-400/40 flex items-center justify-center">
              <TrendingUp className="w-5 h-5 text-emerald-400" />
            </div>
            <div>
              <h2 className="font-display text-base sm:text-lg font-extrabold text-white">
                Upgrader Pool &amp; Restock
              </h2>
              <p className="text-xs text-slate-400">
                Upgrader starts empty until you restock it here. Pets are strictly limited to{' '}
                <strong className="text-amber-300">Gargantuan</strong>,{' '}
                <strong className="text-sky-300">Titanic</strong>, and{' '}
                <strong className="text-emerald-300">Huge</strong> (nothing smaller).
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={loading || busy}
              onClick={() => void loadPool()}
              className="btn-surface px-3 py-2 rounded-xl text-xs font-bold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              disabled={busy || (pool.gems === 0 && pool.pets.length === 0)}
              onClick={() => void clearPool('all')}
              className="btn-ruby px-3 py-2 rounded-xl text-xs font-bold text-white inline-flex items-center gap-1.5 disabled:opacity-45 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Empty Entire Pool</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono-num">
          <div className="rounded-xl bg-[#080c14] border border-white/[0.07] p-3">
            <p className="text-[10px] uppercase font-bold text-sky-400">Gem Pool</p>
            <p className="text-base font-extrabold text-white flex items-center gap-1.5 mt-0.5">
              <GemIcon className="w-4 h-4" />
              {formatGems(pool.gems)}
            </p>
          </div>
          <div className="rounded-xl bg-[#080c14] border border-white/[0.07] p-3">
            <p className="text-[10px] uppercase font-bold text-emerald-400">Pets Stocked</p>
            <p className="text-base font-extrabold text-white mt-0.5">
              {pool.pets.length}{' '}
              <span className="text-[11px] font-normal text-slate-400">
                ({tierCounts.garg}G · {tierCounts.tit}T · {tierCounts.huge}H)
              </span>
            </p>
          </div>
          <div className="rounded-xl bg-[#080c14] border border-white/[0.07] p-3">
            <p className="text-[10px] uppercase font-bold text-amber-400">Pet RAP Value</p>
            <p className="text-base font-extrabold text-white mt-0.5">{formatGems(totalPetRap)}</p>
          </div>
          <div className="rounded-xl bg-[#080c14] border border-white/[0.07] p-3">
            <p className="text-[10px] uppercase font-bold text-rose-400">Total Prize Pool</p>
            <p className="text-base font-extrabold text-white mt-0.5">
              {formatGems(pool.gems + totalPetRap)}
            </p>
          </div>
        </div>

        {feedback && (
          <div
            className={`rounded-xl px-3.5 py-2.5 text-xs font-semibold border ${
              feedback.ok
                ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-200'
                : 'bg-rose-500/10 border-rose-500/35 text-rose-200'
            }`}
          >
            {feedback.text}
          </div>
        )}
      </div>

      {/* Gem Restock Controls */}
      <div className="vault-card rounded-2xl p-5 space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <Gem className="w-4 h-4 text-sky-400" />
            <h3 className="font-display text-sm font-extrabold text-white">Restock Gem Pool</h3>
          </div>
          <span className="text-[11px] font-mono-num text-slate-400">
            Current: <strong className="text-sky-300">{formatGems(pool.gems)}</strong>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            inputMode="numeric"
            value={gemInput}
            onChange={(e) => setGemInput(e.target.value.replace(/[^0-9]/g, ''))}
            placeholder="Gem amount..."
            aria-label="Upgrader gem restock amount"
            className="flex-1 min-w-[180px] rounded-xl bg-[#080c14] border border-white/[0.09] px-3.5 py-2.5 text-xs font-mono-num font-bold text-white focus:outline-none focus:border-sky-400"
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => void updateGems('add')}
            className="btn-emerald text-slate-950 text-xs font-extrabold px-4 py-2.5 rounded-xl cursor-pointer disabled:opacity-50"
          >
            + Add Gems
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void updateGems('set')}
            className="btn-surface text-white text-xs font-bold px-4 py-2.5 rounded-xl cursor-pointer disabled:opacity-50"
          >
            Set Exact
          </button>
          <button
            type="button"
            disabled={busy || pool.gems === 0}
            onClick={() => void updateGems('clear', 0)}
            className="btn-ruby text-white text-xs font-bold px-3.5 py-2.5 rounded-xl cursor-pointer disabled:opacity-45"
          >
            Clear Gems
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {GEM_PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              disabled={busy}
              onClick={() => void updateGems('add', p.amount)}
              className="btn-surface px-3 py-1.5 rounded-lg text-[11px] font-mono-num font-bold text-sky-300 cursor-pointer"
            >
              +{p.label}
            </button>
          ))}
        </div>
      </div>

      {/* Currently Stocked Pets */}
      <div className="vault-card rounded-2xl p-5 space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <Package className="w-4 h-4 text-emerald-400" />
            <h3 className="font-display text-sm font-extrabold text-white">
              Currently in Upgrader Pool ({pool.pets.length})
            </h3>
          </div>
          {pool.pets.length > 0 && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void clearPool('pets')}
              className="text-[11px] font-bold text-rose-300 hover:text-rose-200 inline-flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear All Pets
            </button>
          )}
        </div>

        {groupedStock.length === 0 ? (
          <div className="rounded-xl border border-dashed border-white/[0.1] bg-[#080c14]/60 py-6 text-center text-xs text-slate-400">
            No pets stocked yet. Add Gargantuan, Titanic, or Huge pets from the catalog below.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-[260px] overflow-y-auto pr-1">
            {groupedStock.map((g) => (
              <div
                key={g.groupKey}
                className="rounded-xl bg-[#080c14] border border-white/[0.08] p-2.5 flex items-center gap-2.5"
              >
                <PetThumbnail pet={g.sample} sizeClass="w-10 h-10" />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-white truncate">{g.sample.name}</p>
                  <p className="text-[10px] font-mono-num text-amber-300">
                    {g.sample.rarity} · {formatGems(g.sample.value)} ·{' '}
                    <strong className="text-emerald-300">x{g.quantity}</strong>
                  </p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={busy}
                    title={`Remove 1 ${g.sample.name}`}
                    onClick={() => void removeStockPet(g.stockIds[0], g.sample.name, false)}
                    className="px-2 py-1 rounded-lg bg-white/[0.06] hover:bg-rose-500/20 text-[10px] font-bold text-slate-200 hover:text-rose-200 cursor-pointer"
                  >
                    -1
                  </button>
                  {g.quantity > 1 && (
                    <button
                      type="button"
                      disabled={busy}
                      title={`Remove all ${g.sample.name}`}
                      onClick={() => void removeStockPet(g.stockIds[0], g.sample.name, true)}
                      className="p-1.5 rounded-lg bg-white/[0.06] hover:bg-rose-500/25 text-slate-300 hover:text-rose-200 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Add Eligible Pets (Gargantuan / Titanic / Huge ONLY) */}
      <div className="vault-card rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-sm font-extrabold text-white">
              Add Pets to Upgrader (Gargantuan · Titanic · Huge Only)
            </h3>
            <p className="text-[11px] text-slate-400">
              Exclusive and smaller pets are automatically excluded here and blocked on the server.
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] text-slate-400 font-semibold mr-1">Qty:</span>
            {[1, 2, 3, 5, 10].map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => {
                  playClick();
                  setQuantity(q);
                }}
                className={`px-2.5 py-1 rounded-lg text-xs font-mono-num font-bold border cursor-pointer ${
                  quantity === q
                    ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                    : 'bg-[#080c14] border-white/[0.08] text-slate-400 hover:text-white'
                }`}
              >
                {q}×
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={catalogSearch}
              onChange={(e) => setCatalogSearch(e.target.value)}
              placeholder="Search Huge, Titanic, or Gargantuan pets..."
              className="w-full rounded-xl bg-[#080c14] border border-white/[0.08] pl-9 pr-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-400"
            />
          </div>
          <div className="flex items-center gap-1.5">
            {TIER_FILTERS.map((tf) => (
              <button
                key={tf}
                type="button"
                onClick={() => {
                  playClick();
                  setTierFilter(tf);
                }}
                className={`px-3 py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                  tierFilter === tf
                    ? 'bg-emerald-500/18 border-emerald-400/60 text-emerald-200'
                    : 'bg-[#080c14] border-white/[0.08] text-slate-400 hover:text-white'
                }`}
              >
                {tf}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-[340px] overflow-y-auto pr-1">
          {eligibleCatalog.map((pet) => {
            const tier = classifyUpgraderPetTier(pet.name, pet.rarity);
            return (
              <button
                key={pet.id}
                type="button"
                disabled={busy}
                onClick={() => void stockPet(pet)}
                className="rounded-xl bg-[#080c14] hover:bg-[#10192b] border border-white/[0.07] hover:border-emerald-400/50 p-2.5 flex items-center gap-2.5 text-left transition-all cursor-pointer disabled:opacity-50"
              >
                <PetThumbnail pet={pet} sizeClass="w-10 h-10" />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-white truncate">{pet.name}</p>
                  <p className="text-[10px] font-mono-num text-amber-300">
                    {tier} · {formatGems(pet.value)}
                  </p>
                </div>
                <span className="inline-flex items-center gap-0.5 px-2 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-[10px] font-extrabold text-emerald-300 shrink-0">
                  <Plus className="w-3 h-3" />
                  {quantity}
                </span>
              </button>
            );
          })}
          {eligibleCatalog.length === 0 && (
            <div className="col-span-full py-6 text-center text-xs text-slate-400">
              No matching Huge, Titanic, or Gargantuan pets found.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
