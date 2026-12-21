import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  Loader2,
  Package,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  TrendingUp,
  X,
} from 'lucide-react';
import type {
  PetItem,
  UpgraderPoolState,
  UpgraderRollRecord,
  UpgraderSettings,
  UpgraderStockPetItem,
  UserProfile,
} from '../types';
import { formatGems } from '../data/mockData';
import {
  UPGRADER_HOUSE_EDGE_PCT,
  UPGRADER_MAX_TARGET_PETS,
  computeNeedleStopAngle,
  computeTargetFromChance,
  computeTargetFromMultiplier,
  computeUpgraderOdds,
  computeUpgraderSpinFrame,
  resolveEffectiveUpgraderEdge,
  type UpgraderDirection,
  type UpgraderOdds,
} from '../lib/upgraderMath';
import {
  classifyUpgraderPetTier,
  groupUpgraderPoolPets,
  validateUpgraderPoolAvailability,
} from '../lib/upgraderPool';
import {
  playClick,
  playCoinTick,
  playLossThud,
  playWinFanfare,
} from '../lib/soundFx';
import { UpgraderCardArt } from './CoinChip';
import { AvatarImage, GemIcon, PetThumbnail } from './Icons';
import { ParticleBurst } from './ParticleBurst';

interface UpgraderViewProps {
  user: UserProfile | null;
  inventory: PetItem[];
  liveRapPets: PetItem[];
  avatars: Record<number, string>;
  buildAuthHeaders: () => Promise<Record<string, string>>;
  onSyncUser: (userSnapshot: any) => void;
  onOpenAuth: () => void;
  onOpenDeposit: () => void;
  onOpenFairness?: () => void;
  onCelebrate?: () => void;
}

const MULTIPLIER_PRESETS = [1.5, 2, 3, 4, 5, 10, 25, 50];
const CHANCE_PRESETS = [25, 44, 60];
const RARITY_FILTERS = ['All', 'Gargantuan', 'Titanic', 'Huge'] as const;

export function UpgraderView({
  user,
  inventory,
  liveRapPets: _liveRapPets,
  avatars: _avatars,
  buildAuthHeaders,
  onSyncUser,
  onOpenAuth,
  onOpenDeposit,
  onOpenFairness,
  onCelebrate,
}: UpgraderViewProps) {
  const [stakeTab, setStakeTab] = useState<'gems' | 'pets'>('gems');
  const [stakeGemsInput, setStakeGemsInput] = useState<string>('');
  const [selectedStakePetIds, setSelectedStakePetIds] = useState<string[]>([]);

  const [targetMode, setTargetMode] = useState<'gems' | 'pets'>('gems');
  const [targetGems, setTargetGems] = useState<number>(0);
  const [selectedTargetPets, setSelectedTargetPets] = useState<UpgraderStockPetItem[]>([]);
  const [activePreset, setActivePreset] = useState<string>('2x');

  const [direction, setDirection] = useState<UpgraderDirection>('under');
  const [clientSeed, setClientSeed] = useState<string>(
    () => `99flip-${user?.robloxId || Math.floor(10000 + Math.random() * 89999)}`
  );
  const [fairOpen, setFairOpen] = useState(false);

  const [poolSearch, setPoolSearch] = useState('');
  const [poolSort, setPoolSort] = useState<'desc' | 'asc'>('desc');
  const [poolRarity, setPoolRarity] = useState<(typeof RARITY_FILTERS)[number]>('All');
  const [pool, setPool] = useState<UpgraderPoolState>({ gems: 0, pets: [], updatedAtMs: 0 });
  const [settings, setSettings] = useState<UpgraderSettings>({
    mode: 'normal',
    houseEdgePct: UPGRADER_HOUSE_EDGE_PCT,
    titanicHouseEdgePct: null,
    gargantuanHouseEdgePct: null,
    updatedAtMs: 0,
  });
  const [poolLoaded, setPoolLoaded] = useState(false);

  const [spinning, setSpinning] = useState(false);
  const [lockedSpinOdds, setLockedSpinOdds] = useState<UpgraderOdds | null>(null);
  const [liveSpinRoll, setLiveSpinRoll] = useState<number | null>(null);
  const [impactFlashKey, setImpactFlashKey] = useState(0);
  const [needleAngle, setNeedleAngle] = useState(0);
  const [lastResult, setLastResult] = useState<UpgraderRollRecord | null>(null);
  const [displayRoll, setDisplayRoll] = useState<number | null>(null);
  const [burstKey, setBurstKey] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [recentRolls, setRecentRolls] = useState<UpgraderRollRecord[]>([]);
  const spinTimerRef = useRef<number | null>(null);
  const spinRafRef = useRef<number | null>(null);
  const needleRef = useRef<HTMLDivElement | null>(null);
  const baseTurnsRef = useRef(0);
  const lastAngleRef = useRef(0);
  const lastTickSectorRef = useRef(-1);

  // Load real owner-stocked Upgrader pool & recent upgrades feed
  useEffect(() => {
    let active = true;
    const loadPoolAndRecent = () => {
      fetch('/api/arena/upgrader/recent')
        .then((r) => r.json())
        .then((data) => {
          if (!active) return;
          if (Array.isArray(data?.rolls)) {
            setRecentRolls(data.rolls);
          }
          if (data?.pool && typeof data.pool === 'object') {
            setPool({
              gems: Math.max(0, Math.round(Number(data.pool.gems) || 0)),
              pets: Array.isArray(data.pool.pets) ? data.pool.pets : [],
              updatedAtMs: Number(data.pool.updatedAtMs) || 0,
            });
          }
          if (data?.settings && typeof data.settings === 'object') {
            setSettings({
              mode: data.settings.mode || 'normal',
              houseEdgePct: Number.isFinite(Number(data.settings.houseEdgePct))
                ? Number(data.settings.houseEdgePct)
                : UPGRADER_HOUSE_EDGE_PCT,
              titanicHouseEdgePct:
                data.settings.titanicHouseEdgePct != null
                  ? Number(data.settings.titanicHouseEdgePct)
                  : null,
              gargantuanHouseEdgePct:
                data.settings.gargantuanHouseEdgePct != null
                  ? Number(data.settings.gargantuanHouseEdgePct)
                  : null,
              updatedAtMs: Number(data.settings.updatedAtMs) || 0,
              updatedBy:
                typeof data.settings.updatedBy === 'string'
                  ? data.settings.updatedBy
                  : undefined,
            });
          }
          setPoolLoaded(true);
        })
        .catch(() => {
          if (active) setPoolLoaded(true);
        });
    };
    loadPoolAndRecent();
    const interval = window.setInterval(loadPoolAndRecent, 15_000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    return () => {
      if (spinTimerRef.current) window.clearTimeout(spinTimerRef.current);
      if (spinRafRef.current) cancelAnimationFrame(spinRafRef.current);
    };
  }, []);

  const gemsBalance = Math.max(0, Math.round(user?.gems || 0));
  const selectedStakePets = useMemo(
    () => inventory.filter((p) => selectedStakePetIds.includes(p.id)),
    [inventory, selectedStakePetIds]
  );
  const stakePetsValue = useMemo(
    () => selectedStakePets.reduce((acc, p) => acc + p.value, 0),
    [selectedStakePets]
  );
  const parsedStakeGems = useMemo(() => {
    const raw = Math.round(Number(stakeGemsInput.replace(/[^0-9]/g, '')) || 0);
    return user ? Math.min(gemsBalance, Math.max(0, raw)) : Math.max(0, raw);
  }, [stakeGemsInput, gemsBalance, user]);

  const totalStakeValue = stakePetsValue + parsedStakeGems;

  const { houseEdgePct: effectiveEdgePct, appliedTier } = useMemo(
    () =>
      resolveEffectiveUpgraderEdge(
        settings,
        targetMode === 'pets' ? selectedTargetPets : []
      ),
    [settings, targetMode, selectedTargetPets]
  );

  // Keep preset Gem target synced when stake or active house edge changes
  useEffect(() => {
    if (targetMode !== 'gems') return;
    if (totalStakeValue <= 0) {
      setTargetGems(0);
      return;
    }
    if (activePreset.endsWith('x')) {
      const m = parseFloat(activePreset);
      if (Number.isFinite(m) && m > 1) {
        setTargetGems(computeTargetFromMultiplier(totalStakeValue, m, effectiveEdgePct));
      }
    } else if (activePreset.endsWith('%')) {
      const c = parseFloat(activePreset);
      if (Number.isFinite(c) && c > 0) {
        setTargetGems(computeTargetFromChance(totalStakeValue, c, effectiveEdgePct));
      }
    }
  }, [totalStakeValue, activePreset, targetMode, effectiveEdgePct]);

  const targetPetsValue = useMemo(
    () => selectedTargetPets.reduce((acc, p) => acc + p.value, 0),
    [selectedTargetPets]
  );
  const totalTargetValue = targetMode === 'pets' ? targetPetsValue : targetGems;

  const odds = useMemo(
    () => computeUpgraderOdds(totalStakeValue, totalTargetValue, direction, effectiveEdgePct),
    [totalStakeValue, totalTargetValue, direction, effectiveEdgePct]
  );

  // During a spin, lock the exact snapshot of the odds so background balance/pool/settings
  // refreshes or accidental UI updates can NEVER blank out the dial arc, %, multiplier, or win zone!
  const activeDialOdds = spinning && lockedSpinOdds ? lockedSpinOdds : odds;

  // Grouped owner-stocked pets (strictly Huge / Titanic / Gargantuan)
  const groupedPoolPets = useMemo(() => {
    const q = poolSearch.trim().toLowerCase();
    const eligible = pool.pets.filter((p) => {
      const tier = classifyUpgraderPetTier(p.name, p.rarity);
      if (!tier) return false;
      if (poolRarity !== 'All' && tier !== poolRarity) return false;
      if (q.length >= 2 && !p.name.toLowerCase().includes(q)) return false;
      return p.value > 0;
    });
    const grouped = groupUpgraderPoolPets(eligible);
    return grouped.sort((a, b) =>
      poolSort === 'desc' ? b.sample.value - a.sample.value : a.sample.value - b.sample.value
    );
  }, [pool.pets, poolSearch, poolSort, poolRarity]);

  const poolIsCompletelyEmpty = pool.gems <= 0 && pool.pets.length === 0;
  const stockCheck = useMemo(
    () =>
      validateUpgraderPoolAvailability(
        pool,
        targetMode === 'gems' ? totalTargetValue : 0,
        targetMode === 'pets' ? selectedTargetPets : []
      ),
    [pool, targetMode, totalTargetValue, selectedTargetPets]
  );

  const handleApplyMultiplier = (mult: number) => {
    if (spinning) return;
    playClick();
    setErrorMsg(null);
    setTargetMode('gems');
    setSelectedTargetPets([]);
    setActivePreset(`${mult}x`);
    if (totalStakeValue > 0) {
      setTargetGems(computeTargetFromMultiplier(totalStakeValue, mult, effectiveEdgePct));
    }
  };

  const handleApplyChance = (chancePct: number) => {
    if (spinning) return;
    playClick();
    setErrorMsg(null);
    setTargetMode('gems');
    setSelectedTargetPets([]);
    setActivePreset(`${chancePct}%`);
    if (totalStakeValue > 0) {
      setTargetGems(computeTargetFromChance(totalStakeValue, chancePct, effectiveEdgePct));
    }
  };

  const handleToggleStakePet = (id: string) => {
    if (spinning) return;
    playClick();
    setErrorMsg(null);
    setSelectedStakePetIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleAddTargetStockPet = (stockIds: string[], sample: UpgraderStockPetItem) => {
    if (spinning) return;
    playClick();
    setErrorMsg(null);
    setTargetMode('pets');
    setActivePreset('custom');
    setTargetGems(0);
    setSelectedTargetPets((prev) => {
      const selectedIds = new Set(prev.map((p) => p.stockId));
      const nextAvailableStockId = stockIds.find((sid) => !selectedIds.has(sid));
      if (!nextAvailableStockId) {
        // Already selected all available copies -> remove the last copy of this pet stack
        let lastIdx = -1;
        for (let i = prev.length - 1; i >= 0; i--) {
          if (stockIds.includes(prev[i].stockId)) {
            lastIdx = i;
            break;
          }
        }
        return lastIdx >= 0 ? prev.filter((_, i) => i !== lastIdx) : prev;
      }
      if (prev.length >= UPGRADER_MAX_TARGET_PETS) return prev;
      const entry = pool.pets.find((p) => p.stockId === nextAvailableStockId) || sample;
      return [...prev, entry];
    });
  };

  const handleRemoveTargetStockPet = (stockId: string) => {
    if (spinning) return;
    playClick();
    setSelectedTargetPets((prev) => prev.filter((p) => p.stockId !== stockId));
  };

  const handleSelectGemPool = () => {
    if (spinning) return;
    playClick();
    setTargetMode('gems');
    setSelectedTargetPets([]);
    setActivePreset('2x');
    if (totalStakeValue > 0) {
      setTargetGems(computeTargetFromMultiplier(totalStakeValue, 2, effectiveEdgePct));
    }
  };

  const handleClearTargets = () => {
    if (spinning) return;
    playClick();
    setSelectedTargetPets([]);
    setTargetMode('gems');
    setActivePreset('2x');
    setTargetGems(
      totalStakeValue > 0 ? computeTargetFromMultiplier(totalStakeValue, 2, effectiveEdgePct) : 0
    );
  };

  const handleUpgrade = async () => {
    if (spinning) return;
    if (!user) {
      onOpenAuth();
      return;
    }
    if (!odds.valid) {
      setErrorMsg(odds.reason || 'Configure your stake and target first.');
      return;
    }
    if (!stockCheck.ok) {
      setErrorMsg(stockCheck.error || 'Upgrader pool is currently empty.');
      return;
    }

    // Snapshot the exact odds & selections before any network request or state update
    const spinOddsSnapshot: UpgraderOdds = { ...odds };
    const stakedPetCount = selectedStakePetIds.length;
    const wasPetTarget = targetMode === 'pets';
    const submittedStakeGems = parsedStakeGems;

    setErrorMsg(null);
    setLockedSpinOdds(spinOddsSnapshot);
    setSpinning(true);
    setDisplayRoll(null);
    setLiveSpinRoll(null);
    setLastResult(null);

    const finalizeSpin = (rollRec: UpgraderRollRecord, data: any) => {
      if (spinRafRef.current) {
        cancelAnimationFrame(spinRafRef.current);
        spinRafRef.current = null;
      }
      setSpinning(false);
      setLiveSpinRoll(null);
      setLastResult(rollRec);
      setDisplayRoll(rollRec.roll);
      setImpactFlashKey((k) => k + 1);
      setLockedSpinOdds(null);

      if (data.user) {
        onSyncUser(data.user);
      }
      if (data.pool && typeof data.pool === 'object') {
        setPool({
          gems: Math.max(0, Math.round(Number(data.pool.gems) || 0)),
          pets: Array.isArray(data.pool.pets) ? data.pool.pets : [],
          updatedAtMs: Number(data.pool.updatedAtMs) || 0,
        });
      }
      if (data.settings && typeof data.settings === 'object') {
        setSettings({
          mode: data.settings.mode || 'normal',
          houseEdgePct: Number.isFinite(Number(data.settings.houseEdgePct))
            ? Number(data.settings.houseEdgePct)
            : UPGRADER_HOUSE_EDGE_PCT,
          titanicHouseEdgePct:
            data.settings.titanicHouseEdgePct != null
              ? Number(data.settings.titanicHouseEdgePct)
              : null,
          gargantuanHouseEdgePct:
            data.settings.gargantuanHouseEdgePct != null
              ? Number(data.settings.gargantuanHouseEdgePct)
              : null,
          updatedAtMs: Number(data.settings.updatedAtMs) || 0,
          updatedBy:
            typeof data.settings.updatedBy === 'string'
              ? data.settings.updatedBy
              : undefined,
        });
      }
      if (Array.isArray(data.recent)) {
        setRecentRolls(data.recent);
      }
      if (stakedPetCount > 0) {
        setSelectedStakePetIds([]);
      }
      if (wasPetTarget && rollRec.won) {
        setSelectedTargetPets([]);
      }
      if (data.user && submittedStakeGems > (data.user.gems || 0)) {
        setStakeGemsInput(String(Math.max(0, Math.round(data.user.gems || 0))));
      }

      if (rollRec.won) {
        setBurstKey((k) => k + 1);
        playWinFanfare();
        onCelebrate?.();
      } else {
        playLossThud();
      }
    };

    try {
      const headers = await buildAuthHeaders();
      const res = await fetch('/api/arena/upgrader/roll', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...headers,
        },
        body: JSON.stringify({
          stakePets: selectedStakePets,
          stakeGems: submittedStakeGems,
          targetPets: wasPetTarget ? selectedTargetPets : [],
          targetGems: wasPetTarget ? 0 : totalTargetValue,
          direction,
          clientSeed,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok || !data?.result) {
        setSpinning(false);
        setLockedSpinOdds(null);
        setLiveSpinRoll(null);
        setErrorMsg(data?.error || 'Could not execute upgrade.');
        return;
      }

      const rollRec: UpgraderRollRecord = data.result;
      const prefersReduced =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

      baseTurnsRef.current += 6;
      const startAngle = lastAngleRef.current;
      const targetDeg = computeNeedleStopAngle(rollRec.roll, baseTurnsRef.current);

      if (prefersReduced) {
        lastAngleRef.current = targetDeg;
        setNeedleAngle(targetDeg);
        if (needleRef.current) {
          needleRef.current.style.transform = `rotate(${targetDeg}deg)`;
        }
        finalizeSpin(rollRec, data);
        return;
      }

      // Single requestAnimationFrame loop keeps needle angle, live roll readout,
      // and velocity-scaled rim ticks locked together with zero dropped frames or blank flashes.
      const SPIN_DURATION_MS = 3400;
      const startTime = performance.now();
      let lastReadoutUpdate = 0;
      let tickCount = 0;
      lastTickSectorRef.current = Math.floor(startAngle / 30);

      const stepFrame = (now: number) => {
        const progress = Math.min(1, (now - startTime) / SPIN_DURATION_MS);
        const frame = computeUpgraderSpinFrame(progress, startAngle, targetDeg, rollRec.roll);

        lastAngleRef.current = frame.angleDeg;
        if (needleRef.current) {
          needleRef.current.style.transform = `rotate(${frame.angleDeg}deg)`;
        }

        // Update React live digital roll readout cleanly (~24Hz to stay butter-smooth)
        if (now - lastReadoutUpdate >= 42 || progress >= 1) {
          lastReadoutUpdate = now;
          setLiveSpinRoll(frame.liveRoll);
        }

        // Velocity-scaled subtle tick sounds as needle sweeps past rim markers
        const sector = Math.floor(frame.angleDeg / 36);
        if (sector !== lastTickSectorRef.current && tickCount < 16 && progress < 0.94) {
          lastTickSectorRef.current = sector;
          if (frame.velocityNorm < 0.65 || tickCount % 2 === 0) {
            tickCount++;
            playCoinTick(Math.min(8, Math.floor((1 - frame.velocityNorm) * 9)));
          }
        }

        if (progress < 1) {
          spinRafRef.current = requestAnimationFrame(stepFrame);
        } else {
          setNeedleAngle(targetDeg);
          spinRafRef.current = null;
          finalizeSpin(rollRec, data);
        }
      };

      spinRafRef.current = requestAnimationFrame(stepFrame);
    } catch (err) {
      if (spinRafRef.current) {
        cancelAnimationFrame(spinRafRef.current);
        spinRafRef.current = null;
      }
      setSpinning(false);
      setLockedSpinOdds(null);
      setLiveSpinRoll(null);
      setErrorMsg(err instanceof Error ? err.message : 'Network error during upgrade.');
    }
  };

  // SVG Dial Geometry — ALWAYS driven by activeDialOdds so nothing disappears while spinning
  const DIAL_R = 112;
  const CIRCUMFERENCE = 2 * Math.PI * DIAL_R;
  const winArcLength = activeDialOdds.valid ? (activeDialOdds.winChance / 100) * CIRCUMFERENCE : 0;
  // For 'under': start at 12 o'clock (-90deg), sweep clockwise by winChance%
  // For 'over': start at (100 - winChance)% around circle clockwise from 12 o'clock
  const arcStartDeg =
    activeDialOdds.direction === 'under'
      ? -90
      : -90 + ((100 - activeDialOdds.winChance) / 100) * 360;

  return (
    <div className="max-w-6xl mx-auto p-4 sm:p-5 lg:p-6 space-y-5 pb-20 md:pb-10">
      {/* Header Banner */}
      <section className="game-banner-emerald rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <div className="group w-20 h-16 sm:w-24 sm:h-[72px] shrink-0 rounded-xl overflow-hidden border border-emerald-400/25 bg-[#04100b] shadow-lg flex items-center justify-center">
            <UpgraderCardArt />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="font-display text-xl sm:text-2xl font-extrabold text-white tracking-tight">
                Upgrader
              </h1>
              <span className="text-[11px] font-semibold text-emerald-300/90 font-mono-num">
                {100 - effectiveEdgePct}% RTP · {effectiveEdgePct}% House Edge
                {appliedTier === 'gargantuan'
                  ? ' (Gargantuan Odds)'
                  : appliedTier === 'titanic'
                    ? ' (Titanic Odds)'
                    : ''}
              </span>
            </div>
            <p className="text-xs text-slate-300/85 mt-0.5">
              Stake PS99 Gems or Pets and spin the precision dial to upgrade into higher-tier pets or Gems.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {onOpenFairness && (
            <button
              type="button"
              onClick={() => {
                playClick();
                onOpenFairness();
              }}
              className="btn-surface inline-flex items-center gap-1.5 text-slate-200 text-xs font-bold uppercase tracking-wide px-3.5 py-2.5 rounded-xl cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              <span>Fairness</span>
            </button>
          )}
          <div className="inline-flex items-center gap-2 rounded-xl bg-[var(--header-top-bg)] border border-[var(--vault-border)] px-3.5 py-2 text-xs font-mono-num">
            <GemIcon className="w-4 h-4" />
            <span className="text-slate-400">Balance:</span>
            <strong className="text-white">{formatGems(gemsBalance)}</strong>
          </div>
        </div>
      </section>

      {errorMsg && (
        <div className="rounded-xl bg-rose-500/10 border border-rose-500/40 px-4 py-2.5 text-xs text-rose-200 flex items-center justify-between gap-2">
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="text-rose-300 hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 3-Column Upgrader Stage (inspired directly by user's screenshots) */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* LEFT COLUMN: YOUR STAKE */}
        <div className="lg:col-span-4 vault-card rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-4">
          <div className="space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-rose-500 text-white text-[11px] font-extrabold flex items-center justify-center">
                  1
                </span>
                <h2 className="font-display text-sm font-extrabold uppercase tracking-wider text-white">
                  Your Items
                </h2>
              </div>
              <div className="inline-flex items-center bg-[var(--header-top-bg)] border border-[var(--vault-border)] rounded-lg p-0.5 text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => {
                    playClick();
                    setStakeTab('gems');
                  }}
                  className={`px-2.5 py-1 rounded-md inline-flex items-center gap-1 cursor-pointer transition-colors ${
                    stakeTab === 'gems'
                      ? 'bg-sky-500/20 text-sky-300'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <GemIcon className="w-3 h-3" />
                  <span>Gems</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    playClick();
                    setStakeTab('pets');
                  }}
                  className={`px-2.5 py-1 rounded-md inline-flex items-center gap-1 cursor-pointer transition-colors ${
                    stakeTab === 'pets'
                      ? 'bg-rose-500/20 text-rose-300'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <span>Pets ({selectedStakePets.length})</span>
                </button>
              </div>
            </div>

            {stakeTab === 'gems' ? (
              <div className="space-y-2.5">
                <div className="relative">
                  <div className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none">
                    <GemIcon className="w-4 h-4" />
                  </div>
                  <input
                    type="text"
                    inputMode="numeric"
                    disabled={spinning}
                    value={stakeGemsInput}
                    onChange={(e) => setStakeGemsInput(e.target.value.replace(/[^0-9]/g, ''))}
                    placeholder="Enter gems to stake..."
                    data-testid="upgrader-stake-gems-input"
                    className="w-full rounded-xl bg-[var(--header-top-bg)] border border-[var(--vault-border)] focus:border-rose-500 pl-9 pr-24 py-3 text-sm font-mono-num font-bold text-white placeholder-slate-500 focus:outline-none disabled:opacity-60"
                  />
                  <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
                    <button
                      type="button"
                      disabled={spinning}
                      onClick={() => {
                        playClick();
                        const next = user ? Math.floor(gemsBalance / 2) : 50_000_000;
                        setStakeGemsInput(String(next));
                      }}
                      className="px-2 py-1 rounded-md bg-[var(--vault-elevated)] hover:brightness-115 text-[10px] font-bold text-slate-200 cursor-pointer disabled:opacity-50"
                    >
                      1/2
                    </button>
                    <button
                      type="button"
                      disabled={spinning}
                      onClick={() => {
                        playClick();
                        const next = user ? gemsBalance : 100_000_000;
                        setStakeGemsInput(String(next));
                      }}
                      className="px-2 py-1 rounded-md bg-[var(--vault-elevated)] hover:brightness-115 text-[10px] font-bold text-amber-300 cursor-pointer disabled:opacity-50"
                    >
                      Max
                    </button>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {[10_000_000, 50_000_000, 100_000_000, 500_000_000].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      disabled={spinning}
                      onClick={() => {
                        playClick();
                        setStakeGemsInput(String(user ? Math.min(gemsBalance, amt) : amt));
                      }}
                      className="px-2.5 py-1 rounded-lg bg-[var(--header-top-bg)] hover:bg-[var(--vault-elevated)] border border-[var(--vault-border)] text-[11px] font-mono-num text-slate-300 cursor-pointer disabled:opacity-50"
                    >
                      {formatGems(amt)}
                    </button>
                  ))}
                </div>
                {!user && (
                  <p className="text-[11px] text-slate-400">
                    Preview mode: enter any amount to test the live wheel odds.
                  </p>
                )}
              </div>
            ) : (
              <div className="min-h-[156px] max-h-[220px] overflow-y-auto space-y-2 pr-1">
                {inventory.length === 0 ? (
                  <div className="h-[156px] flex flex-col items-center justify-center text-center gap-2 rounded-xl border border-dashed border-[var(--vault-border)] bg-[var(--header-top-bg)]/50 p-4">
                    <Package className="w-7 h-7 text-slate-600" />
                    <p className="text-xs font-bold text-slate-300">No deposited pets yet</p>
                    <p className="text-[11px] text-slate-500">
                      Stake Gems or deposit PS99 pets to upgrade them.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    {inventory.map((pet) => {
                      const active = selectedStakePetIds.includes(pet.id);
                      return (
                        <button
                          key={pet.id}
                          type="button"
                          disabled={spinning}
                          onClick={() => handleToggleStakePet(pet.id)}
                          className={`rounded-xl p-2 border text-left transition-all cursor-pointer flex items-center gap-2 disabled:opacity-55 ${
                            active
                              ? 'bg-rose-500/15 border-rose-500 text-white'
                              : 'bg-[var(--header-top-bg)] border-[var(--vault-border)] hover:border-slate-500 text-slate-300'
                          }`}
                        >
                          <PetThumbnail pet={pet} sizeClass="w-8 h-8" />
                          <div className="min-w-0 flex-1">
                            <p className="text-[10px] font-bold truncate">{pet.name}</p>
                            <p className="text-[10px] font-mono-num text-sky-300">
                              {formatGems(pet.value)}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="pt-3 border-t border-[var(--vault-border)] space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Total Stake
              </span>
              <span className="inline-flex items-center gap-1.5 font-mono-num text-base font-extrabold text-white">
                <GemIcon className="w-4 h-4" />
                {formatGems(totalStakeValue)}
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                playClick();
                if (!user) onOpenAuth();
                else if (inventory.length === 0) onOpenDeposit();
                else setStakeTab('pets');
              }}
              className="btn-surface w-full py-2.5 rounded-xl text-xs font-extrabold uppercase tracking-wide cursor-pointer"
            >
              {!user
                ? 'Sign In to Deposit Pets'
                : inventory.length === 0
                  ? 'Deposit Pets from Inventory'
                  : `Pick Inventory Pets (${selectedStakePets.length} Selected)`}
            </button>
          </div>
        </div>

        {/* CENTER COLUMN: SIGNATURE CIRCULAR UPGRADER DIAL */}
        <div className="lg:col-span-4 vault-card rounded-2xl p-4 sm:p-5 flex flex-col items-center justify-between gap-4 relative overflow-hidden">
          <ParticleBurst
            triggerKey={lastResult?.won ? burstKey : 0}
            palette="emerald"
            count={30}
            spread={180}
          />

          {/* Radial ambient spotlight behind dial */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-0 inset-x-0 h-72 opacity-60"
            style={{
              background:
                lastResult?.won
                  ? 'radial-gradient(circle at 50% 45%, rgba(16,185,129,0.28) 0%, transparent 65%)'
                  : lastResult && !lastResult.won
                    ? 'radial-gradient(circle at 50% 45%, rgba(244,63,94,0.24) 0%, transparent 65%)'
                    : 'radial-gradient(circle at 50% 45%, rgba(56,189,248,0.16) 0%, transparent 65%)',
            }}
          />

          {/* Dial SVG */}
          <div className="relative mx-auto w-[264px] h-[264px] sm:w-[288px] sm:h-[288px] shrink-0">
            {/* Expanding impact shockwave ring when dial stops */}
            {impactFlashKey > 0 && lastResult && (
              <div
                key={`dial-ring-${impactFlashKey}`}
                aria-hidden="true"
                className="pointer-events-none absolute inset-1 rounded-full border-2 animate-dial-impact"
                style={{
                  borderColor: lastResult.won ? '#34d399' : '#fb7185',
                  boxShadow: lastResult.won
                    ? '0 0 28px rgba(16,185,129,0.75)'
                    : '0 0 28px rgba(244,63,94,0.75)',
                }}
              />
            )}

            {/* Anticipation pulse ring while waiting on roll */}
            {spinning && liveSpinRoll === null && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-2 rounded-full border border-emerald-400/55 animate-dial-anticipate"
              />
            )}

            <svg viewBox="0 0 280 280" className="absolute inset-0 w-full h-full drop-shadow-[0_14px_30px_rgba(0,0,0,0.7)]">
              <defs>
                <linearGradient id="upg-win-arc" gradientUnits="userSpaceOnUse" x1="28" y1="28" x2="252" y2="252">
                  <stop offset="0%" stopColor="#34d399" />
                  <stop offset="55%" stopColor="#10b981" />
                  <stop offset="100%" stopColor="#38bdf8" />
                </linearGradient>
                <radialGradient id="upg-dial-core" cx="50%" cy="35%" r="65%">
                  <stop offset="0%" stopColor="#111d28" />
                  <stop offset="100%" stopColor="#060a0f" />
                </radialGradient>
              </defs>

              {/* Outer machined housing */}
              <circle
                cx="140"
                cy="140"
                r="132"
                fill="rgba(255,255,255,0.03)"
                stroke={
                  lastResult?.won
                    ? 'rgba(52,211,153,0.72)'
                    : lastResult && !lastResult.won
                      ? 'rgba(244,63,94,0.68)'
                      : spinning
                        ? 'rgba(56,189,248,0.52)'
                        : 'rgba(148,163,184,0.2)'
                }
                strokeWidth="2"
              />
              {/* Track background (subtle crimson loss tint when odds are active) */}
              <circle
                cx="140"
                cy="140"
                r={DIAL_R}
                fill="url(#upg-dial-core)"
                stroke={activeDialOdds.valid ? 'rgba(244,63,94,0.28)' : 'rgba(148,163,184,0.14)'}
                strokeWidth="14"
              />
              {/* Glowing Win Chance Arc — locked during spins so it NEVER disappears */}
              {activeDialOdds.valid && (
                <>
                  <circle
                    cx="140"
                    cy="140"
                    r={DIAL_R}
                    fill="none"
                    stroke="#10b981"
                    strokeOpacity="0.28"
                    strokeWidth="20"
                    strokeLinecap="round"
                    strokeDasharray={`${winArcLength} ${CIRCUMFERENCE}`}
                    transform={`rotate(${arcStartDeg} 140 140)`}
                  />
                  <circle
                    cx="140"
                    cy="140"
                    r={DIAL_R}
                    fill="none"
                    stroke="url(#upg-win-arc)"
                    strokeWidth="14"
                    strokeLinecap="round"
                    strokeDasharray={`${winArcLength} ${CIRCUMFERENCE}`}
                    transform={`rotate(${arcStartDeg} 140 140)`}
                    style={{
                      filter: 'drop-shadow(0 0 12px rgba(16, 185, 129, 0.82))',
                      transition: spinning ? 'none' : 'stroke-dasharray 260ms ease, transform 260ms ease',
                    }}
                  />
                </>
              )}

              {/* Subtle inner dashed radar ring */}
              <circle
                cx="140"
                cy="140"
                r="82"
                fill="none"
                stroke="rgba(148,163,184,0.18)"
                strokeWidth="1"
                strokeDasharray="3 4"
              />

              {/* 60 Crisp Precision Tick Marks */}
              {Array.from({ length: 60 }, (_, idx) => {
                const isMajor = idx % 15 === 0;
                const isMid = idx % 5 === 0 && !isMajor;
                return (
                  <line
                    key={idx}
                    x1="140"
                    y1={isMajor ? 40 : isMid ? 43 : 46}
                    x2="140"
                    y2="52"
                    stroke={
                      isMajor
                        ? 'rgba(255,255,255,0.82)'
                        : isMid
                          ? 'rgba(203,213,225,0.48)'
                          : 'rgba(148,163,184,0.22)'
                    }
                    strokeWidth={isMajor ? '2.2' : '1.1'}
                    strokeLinecap="round"
                    transform={`rotate(${idx * 6} 140 140)`}
                  />
                );
              })}

              {/* 25 / 50 / 75 Labels */}
              <text x="218" y="144" textAnchor="middle" fill="rgba(148,163,184,0.72)" fontSize="10" fontWeight="700" fontFamily="var(--font-mono)">25</text>
              <text x="140" y="218" textAnchor="middle" fill="rgba(148,163,184,0.72)" fontSize="10" fontWeight="700" fontFamily="var(--font-mono)">50</text>
              <text x="62" y="144" textAnchor="middle" fill="rgba(148,163,184,0.72)" fontSize="10" fontWeight="700" fontFamily="var(--font-mono)">75</text>
            </svg>

            {/* Spinning Precision Needle */}
            <div
              ref={needleRef}
              data-testid="upgrader-needle"
              className="pointer-events-none absolute inset-0 origin-center flex items-start justify-center z-20"
              style={{
                transform: `rotate(${needleAngle}deg)`,
                willChange: 'transform',
              }}
            >
              <div className="flex flex-col items-center -mt-0.5">
                <span
                  className="w-0 h-0 border-l-[9px] border-r-[9px] border-t-[18px] border-l-transparent border-r-transparent border-t-amber-300"
                  style={{ filter: 'drop-shadow(0 2px 10px rgba(251,191,36,0.95))' }}
                />
                <span className="w-[3px] h-7 rounded-full bg-white shadow-[0_0_10px_rgba(255,255,255,0.95)] -mt-1" />
              </div>
            </div>

            {/* Center Digital Readout */}
            <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center text-center px-6">
              {spinning && liveSpinRoll !== null ? (
                <>
                  <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-sky-300 mb-1">
                    Rolling
                  </span>
                  <span
                    data-testid="upgrader-roll-readout"
                    className="font-mono-num text-4xl font-extrabold tracking-tight text-white drop-shadow-[0_0_16px_rgba(56,189,248,0.45)]"
                  >
                    {liveSpinRoll.toFixed(2)}
                  </span>
                  <span className="mt-2 inline-flex items-center px-2.5 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-400/35 font-mono-num text-xs font-extrabold text-emerald-300">
                    {activeDialOdds.valid ? `${activeDialOdds.multiplier.toFixed(2)}x` : '—'}
                  </span>
                </>
              ) : displayRoll !== null && lastResult ? (
                <>
                  <span
                    className={`text-[10px] font-extrabold uppercase tracking-[0.2em] px-2 py-0.5 rounded-md border mb-1 ${
                      lastResult.won
                        ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300'
                        : 'bg-rose-500/20 border-rose-400/50 text-rose-300'
                    }`}
                  >
                    {lastResult.won ? 'Upgraded!' : 'Missed'}
                  </span>
                  <span
                    data-testid="upgrader-roll-readout"
                    className={`font-mono-num text-4xl font-extrabold tracking-tight ${
                      lastResult.won ? 'text-emerald-300' : 'text-rose-300'
                    }`}
                  >
                    {displayRoll.toFixed(2)}
                  </span>
                  <span className="text-[11px] text-slate-400 font-mono-num mt-0.5">
                    Target {lastResult.direction === 'under' ? '<' : '≥'} {lastResult.winThreshold.toFixed(2)}
                  </span>
                </>
              ) : (
                <>
                  <span
                    data-testid="upgrader-chance-readout"
                    className="font-mono-num text-4xl font-extrabold tracking-tight text-white"
                  >
                    {activeDialOdds.valid ? `${activeDialOdds.winChance.toFixed(2)}%` : '—'}
                  </span>
                  <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-slate-400 mt-1">
                    {spinning ? 'Spinning...' : 'Win Chance'}
                  </span>
                  <span
                    data-testid="upgrader-multiplier-readout"
                    className="mt-2 inline-flex items-center px-2.5 py-0.5 rounded-md bg-rose-500/15 border border-rose-500/35 font-mono-num text-xs font-extrabold text-rose-300"
                  >
                    {activeDialOdds.valid ? `${activeDialOdds.multiplier.toFixed(2)}x` : '0.00x'}
                  </span>
                </>
              )}
            </div>
          </div>

          {/* Upgrade Action & Roll Under / Over */}
          <div className="w-full space-y-2.5 relative z-10">
            <div className="flex items-center justify-between text-[11px] font-mono-num text-slate-400 px-1">
              <span>
                Win zone:{' '}
                <strong className="text-emerald-300">{activeDialOdds.rangeLabel}</strong>
              </span>
              <span>
                Edge:{' '}
                <strong className="text-amber-300">
                  {activeDialOdds.houseEdgePct}%
                  {appliedTier === 'gargantuan'
                    ? ' · Garg'
                    : appliedTier === 'titanic'
                      ? ' · Titanic'
                      : ''}
                </strong>
              </span>
            </div>

            <button
              type="button"
              data-testid="upgrader-spin-btn"
              disabled={spinning || (Boolean(user) && (!odds.valid || !stockCheck.ok))}
              onClick={handleUpgrade}
              className="btn-crimson w-full py-3.5 rounded-xl text-sm font-extrabold uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer disabled:opacity-55"
            >
              {spinning ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Rolling...</span>
                </>
              ) : !user ? (
                <span>Sign In to Upgrade</span>
              ) : poolIsCompletelyEmpty ? (
                <span>Pool Empty · Restocking Soon</span>
              ) : !stockCheck.ok ? (
                <span>Insufficient Pool Stock</span>
              ) : (
                <>
                  <TrendingUp className="w-4 h-4" />
                  <span>
                    Upgrade{odds.valid ? ` · ${odds.multiplier.toFixed(2)}x` : ''}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>

            <div className="grid grid-cols-2 gap-2">
              {(['under', 'over'] as const).map((dir) => (
                <button
                  key={dir}
                  type="button"
                  disabled={spinning}
                  onClick={() => {
                    playClick();
                    setDirection(dir);
                  }}
                  className={`py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                    direction === dir
                      ? 'bg-rose-500/20 border-rose-500/60 text-white'
                      : 'bg-[var(--header-top-bg)] border-[var(--vault-border)] text-slate-400 hover:text-white'
                  }`}
                >
                  {dir === 'under' ? 'Roll Under' : 'Roll Over'}
                </button>
              ))}
            </div>

            {/* Expandable Provably Fair SHA-256 Proof */}
            <div className="rounded-xl bg-[var(--header-top-bg)] border border-[var(--vault-border)] overflow-hidden">
              <button
                type="button"
                onClick={() => setFairOpen((o) => !o)}
                className="w-full px-3 py-2 flex items-center justify-between text-[11px] font-semibold text-emerald-300 cursor-pointer"
              >
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Provably Fair · SHA-256
                </span>
                {fairOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>
              {fairOpen && (
                <div className="px-3 pb-3 pt-1 space-y-2 border-t border-white/[0.06] text-[10px] font-mono-num text-slate-400">
                  <div>
                    <label className="block text-slate-500 mb-0.5">Client Seed</label>
                    <input
                      type="text"
                      value={clientSeed}
                      onChange={(e) => setClientSeed(e.target.value.slice(0, 64))}
                      className="w-full rounded-lg bg-black/40 border border-white/[0.08] px-2 py-1 text-slate-200 focus:outline-none focus:border-emerald-400"
                    />
                  </div>
                  {lastResult && (
                    <>
                      <p className="truncate">
                        <span className="text-slate-500">Hash:</span> {lastResult.serverSeedHash}
                      </p>
                      <p className="truncate">
                        <span className="text-slate-500">Seed:</span> {lastResult.serverSeed}
                      </p>
                      <p>
                        <span className="text-slate-500">Nonce:</span> #{lastResult.nonce} ·{' '}
                        <span className="text-slate-500">Roll:</span>{' '}
                        <strong className="text-white">{lastResult.roll.toFixed(2)}</strong>
                      </p>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: TARGET BUNDLE & MULTIPLIERS */}
        <div className="lg:col-span-4 vault-card rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-4">
          <div className="space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-emerald-500 text-slate-950 text-[11px] font-extrabold flex items-center justify-center">
                  2
                </span>
                <h2 className="font-display text-sm font-extrabold uppercase tracking-wider text-white">
                  Target Bundle
                </h2>
              </div>
              <span className="text-[11px] font-mono-num text-slate-400">
                {targetMode === 'pets'
                  ? `${selectedTargetPets.length}/${UPGRADER_MAX_TARGET_PETS} pets`
                  : 'Gems Payout'}
              </span>
            </div>

            {targetMode === 'pets' && selectedTargetPets.length > 0 ? (
              <div className="min-h-[146px] max-h-[210px] overflow-y-auto grid grid-cols-2 gap-2 pr-1">
                {selectedTargetPets.map((pet) => (
                  <button
                    key={pet.stockId}
                    type="button"
                    disabled={spinning}
                    onClick={() => handleRemoveTargetStockPet(pet.stockId)}
                    className="group relative rounded-xl p-2 bg-emerald-500/10 border border-emerald-500/40 text-left flex items-center gap-2 cursor-pointer disabled:opacity-55"
                  >
                    <PetThumbnail pet={pet} sizeClass="w-8 h-8" />
                    <div className="min-w-0 flex-1">
                      <p className="text-[10px] font-bold text-white truncate">{pet.name}</p>
                      <p className="text-[10px] font-mono-num text-emerald-300">
                        {formatGems(pet.value)}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            ) : (
              <div className="min-h-[146px] rounded-xl border border-dashed border-[var(--vault-border)] bg-[var(--header-top-bg)]/50 p-4 flex flex-col items-center justify-center text-center gap-2">
                <GemIcon className="w-9 h-9" />
                <p className="text-xs font-extrabold text-white">
                  {totalTargetValue > 0
                    ? `Win ${formatGems(totalTargetValue)} Gems`
                    : 'Pick a Multiplier or Pets Below'}
                </p>
                <p className="text-[11px] text-slate-400 max-w-[220px]">
                  Select quick multiplier targets here or pick up to {UPGRADER_MAX_TARGET_PETS} PS99 pets from the Item Pool below.
                </p>
              </div>
            )}

            {/* Quick Multiplier Presets */}
            <div className="space-y-1.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Multiplier Targets
              </p>
              <div className="grid grid-cols-4 gap-1.5">
                {MULTIPLIER_PRESETS.map((mult) => {
                  const active = targetMode === 'gems' && activePreset === `${mult}x`;
                  return (
                    <button
                      key={mult}
                      type="button"
                      disabled={spinning}
                      onClick={() => handleApplyMultiplier(mult)}
                      className={`py-2 rounded-lg text-xs font-mono-num font-bold border transition-all cursor-pointer disabled:opacity-50 ${
                        active
                          ? 'bg-rose-500/20 border-rose-500 text-white'
                          : 'bg-[var(--header-top-bg)] border-[var(--vault-border)] text-slate-300 hover:border-slate-500 hover:text-white'
                      }`}
                    >
                      {mult}x
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Quick Chance Presets */}
            <div className="space-y-1.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Win Chance Presets
              </p>
              <div className="grid grid-cols-3 gap-1.5">
                {CHANCE_PRESETS.map((ch) => {
                  const active = targetMode === 'gems' && activePreset === `${ch}%`;
                  return (
                    <button
                      key={ch}
                      type="button"
                      disabled={spinning}
                      onClick={() => handleApplyChance(ch)}
                      className={`py-1.5 rounded-lg text-xs font-mono-num font-bold border transition-all cursor-pointer disabled:opacity-50 ${
                        active
                          ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                          : 'bg-[var(--header-top-bg)] border-[var(--vault-border)] text-slate-300 hover:border-slate-500'
                      }`}
                    >
                      {ch}%
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-[var(--vault-border)] flex items-center justify-between gap-2">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Target Value
              </p>
              <p className="inline-flex items-center gap-1.5 font-mono-num text-base font-extrabold text-emerald-300">
                <GemIcon className="w-4 h-4" />
                {formatGems(totalTargetValue)}
              </p>
            </div>
            {(selectedTargetPets.length > 0 || totalTargetValue > 0) && (
              <button
                type="button"
                disabled={spinning}
                onClick={handleClearTargets}
                className="btn-surface px-3 py-2 rounded-lg text-xs font-semibold text-slate-300 hover:text-white inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Recent Real Upgrades Strip */}
      {recentRolls.length > 0 && (
        <section className="vault-card rounded-2xl p-3.5 space-y-2.5">
          <div className="flex items-center gap-2 px-1">
            <Sparkles className="w-3.5 h-3.5 text-amber-400" />
            <h2 className="text-[11px] font-extrabold uppercase tracking-wider text-slate-300">
              Recent Upgrades
            </h2>
          </div>
          <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
            {recentRolls.slice(0, 12).map((r) => (
              <div
                key={r.id}
                className={`shrink-0 rounded-xl px-3 py-2 border flex items-center gap-2.5 text-xs ${
                  r.won
                    ? 'bg-emerald-500/10 border-emerald-500/35'
                    : 'bg-rose-500/10 border-rose-500/30'
                }`}
              >
                <AvatarImage src={r.avatarUrl} username={r.username} sizeClass="w-6 h-6" />
                <div className="leading-tight">
                  <p className="font-bold text-white text-[11px] truncate max-w-[90px]">
                    {r.username}
                  </p>
                  <p
                    className={`font-mono-num text-[10px] font-bold ${
                      r.won ? 'text-emerald-300' : 'text-rose-300'
                    }`}
                  >
                    {r.multiplier.toFixed(2)}x · {r.won ? 'WIN' : 'BUST'} ({r.roll.toFixed(2)})
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Bottom Item & Gem Pool Grid (strictly Owner-stocked Gems & Huge/Titanic/Gargantuan pets) */}
      <section className="vault-card rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h2 className="font-display text-base font-extrabold text-white">Pool</h2>
              <span className="text-[11px] font-mono-num text-slate-400">
                {pool.pets.length} pet{pool.pets.length === 1 ? '' : 's'} · {formatGems(pool.gems)} gems
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              Owner-stocked prize pool · Huge, Titanic &amp; Gargantuan pets only.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={poolSearch}
                onChange={(e) => setPoolSearch(e.target.value)}
                placeholder="Search the pool..."
                className="rounded-xl bg-[var(--header-top-bg)] border border-[var(--vault-border)] pl-8 pr-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-400 w-48"
              />
            </div>

            <select
              value={poolSort}
              onChange={(e) => setPoolSort(e.target.value as 'desc' | 'asc')}
              className="rounded-xl bg-[var(--header-top-bg)] border border-[var(--vault-border)] px-3 py-2 text-xs text-slate-200 focus:outline-none cursor-pointer"
            >
              <option value="desc">Highest value</option>
              <option value="asc">Lowest value</option>
            </select>

            <select
              value={poolRarity}
              onChange={(e) => setPoolRarity(e.target.value as (typeof RARITY_FILTERS)[number])}
              className="rounded-xl bg-[var(--header-top-bg)] border border-[var(--vault-border)] px-3 py-2 text-xs text-slate-200 focus:outline-none cursor-pointer"
            >
              {RARITY_FILTERS.map((rf) => (
                <option key={rf} value={rf}>
                  {rf === 'All' ? 'All types' : rf}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5">
          {/* Gem Pool Card (only clickable/available when stocked) */}
          {pool.gems > 0 && (
            <button
              type="button"
              disabled={spinning}
              onClick={handleSelectGemPool}
              className={`group rounded-xl p-3 border text-center flex flex-col items-center justify-between gap-2 transition-all cursor-pointer disabled:opacity-55 ${
                targetMode === 'gems'
                  ? 'bg-sky-500/15 border-sky-400 shadow-[0_0_20px_-8px_rgba(56,189,248,0.6)]'
                  : 'bg-[var(--header-top-bg)] border-[var(--vault-border)] hover:border-sky-400/60'
              }`}
            >
              <div className="w-full flex items-center justify-between text-[9px] font-extrabold uppercase tracking-wider">
                <span className="text-sky-300">Gems</span>
                {targetMode === 'gems' && <Check className="w-3.5 h-3.5 text-sky-300" />}
              </div>
              <GemIcon className="w-11 h-11 group-hover:scale-110 transition-transform" />
              <div className="w-full">
                <p className="text-xs font-extrabold text-white truncate">Gem pool</p>
                <p className="inline-flex items-center justify-center gap-1 text-[11px] font-mono-num font-bold text-sky-300 mt-0.5">
                  <GemIcon className="w-3 h-3" />
                  {formatGems(pool.gems)}
                </p>
              </div>
            </button>
          )}

          {/* Owner-Stocked Huge / Titanic / Gargantuan Pets */}
          {groupedPoolPets.map((group) => {
            const pet = group.sample;
            const selectedCount = selectedTargetPets.filter((p) =>
              group.stockIds.includes(p.stockId)
            ).length;
            const selected = targetMode === 'pets' && selectedCount > 0;
            return (
              <button
                key={group.groupKey}
                type="button"
                onClick={() => handleAddTargetStockPet(group.stockIds, pet)}
                className={`group relative rounded-xl p-2.5 border text-center flex flex-col items-center justify-between gap-2 transition-all cursor-pointer ${
                  selected
                    ? 'bg-emerald-500/15 border-emerald-400 shadow-[0_0_20px_-8px_rgba(16,185,129,0.6)]'
                    : 'bg-[var(--header-top-bg)] border-[var(--vault-border)] hover:border-emerald-400/50'
                }`}
              >
                <div className="w-full flex items-center justify-between text-[9px] font-bold uppercase tracking-wider text-slate-400">
                  <span className="truncate">{pet.rarity}</span>
                  <span className="font-mono-num text-emerald-300">
                    {selectedCount > 0 ? `${selectedCount}/${group.quantity}` : `x${group.quantity}`}
                  </span>
                </div>
                <PetThumbnail pet={pet} sizeClass="w-14 h-14" />
                <div className="w-full">
                  <p className="text-[11px] font-bold text-white leading-tight line-clamp-2 min-h-[28px]">
                    {pet.name}
                  </p>
                  <p className="inline-flex items-center justify-center gap-1 text-[11px] font-mono-num font-bold text-amber-300 mt-1">
                    <GemIcon className="w-3 h-3" />
                    {formatGems(pet.value)}
                  </p>
                </div>
              </button>
            );
          })}
        </div>

        {/* Empty Pool State */}
        {poolLoaded && pool.pets.length === 0 && (
          <div
            data-testid="upgrader-empty-pool"
            className="rounded-xl border border-dashed border-[var(--vault-border)] bg-[var(--header-top-bg)]/60 py-6 px-4 text-center"
          >
            <p className="text-xs font-bold text-slate-300">
              {pool.gems > 0
                ? 'No pets in the pool right now. You can still upgrade into gems.'
                : 'The Upgrader pool is currently empty. Check back once the Owner restocks Gems or Huge / Titanic / Gargantuan pets.'}
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
