import crypto from 'node:crypto';
import type { PetRarity } from '../src/types.ts';
import type { RegisteredUserSnapshot } from './discordStore.ts';
import {
  appendAutoBotLogServer,
  applyTradeStatusChange,
  findStoredUserByRobloxAccount,
  getAutoBotConfigServer,
  getProcessedBotDepositServer,
  getTradeTicket,
  listAllTicketTrades,
  markProcessedBotDepositServer,
  recordAutoBotHeartbeatServer,
  sanitizeStoredPet,
  saveTradeTicket,
  type DiscordTicketTrade,
  type StoredPetItem,
} from './discordStore.ts';
import { loadFallbackPs99Catalog, slugifyPetId, type Ps99RapPet } from './ps99Catalog.ts';
import { classifyUpgraderPetTier } from '../src/lib/upgraderPool.ts';

export interface BotIncomingPetPayload {
  id?: string;
  name: string;
  variant?: string;
  rarity?: string;
  value?: number;
}

export interface AutoDepositBotInput {
  externalId: string;
  robloxId?: number;
  robloxUsername?: string;
  gemAmount?: number;
  pets?: BotIncomingPetPayload[];
  source?: 'mailbox' | 'trade';
  catalog?: readonly Ps99RapPet[];
  nowMs?: number;
}

export type AutoDepositBotResult =
  | {
      ok: true;
      idempotentReplay: boolean;
      trade: DiscordTicketTrade;
      user: RegisteredUserSnapshot;
      creditedGems: number;
      creditedPetsCount: number;
      matchedPendingTrade: boolean;
    }
  | {
      ok: false;
      status: number;
      error: string;
    };

function normalizePetLookupName(name: string, variant?: string): string {
  const cleanName = String(name || '').trim();
  const cleanVar = String(variant || '').trim();
  if (
    cleanVar &&
    cleanVar.toLowerCase() !== 'normal' &&
    !cleanName.toLowerCase().startsWith(cleanVar.toLowerCase())
  ) {
    return `${cleanVar} ${cleanName}`.trim().toLowerCase();
  }
  return cleanName.toLowerCase();
}

function inferPetRarityFromName(name: string, rawRarity?: string): PetRarity {
  if (
    rawRarity === 'Gargantuan' ||
    rawRarity === 'Titanic' ||
    rawRarity === 'Huge' ||
    rawRarity === 'Exclusive'
  ) {
    return rawRarity;
  }
  const lower = name.toLowerCase();
  if (lower.includes('gargantuan ')) return 'Gargantuan';
  if (lower.includes('titanic ')) return 'Titanic';
  if (lower.includes('huge ')) return 'Huge';
  return 'Exclusive';
}

export function resolveBotIncomingPets(
  rawPets: readonly BotIncomingPetPayload[] | undefined,
  catalog: readonly Ps99RapPet[] = loadFallbackPs99Catalog()
): StoredPetItem[] {
  if (!Array.isArray(rawPets) || rawPets.length === 0) return [];
  const byFullName = new Map<string, Ps99RapPet>();
  for (const entry of catalog) {
    byFullName.set(entry.name.toLowerCase(), entry);
  }

  return rawPets.slice(0, 25).map((raw, idx) => {
    const rawName = String(raw?.name || '').trim().slice(0, 80) || 'PS99 Pet';
    const rawVar = String(raw?.variant || '').trim();
    const lookupKey = normalizePetLookupName(rawName, rawVar);
    // Try both "Golden Shiny X" and "Shiny Golden X" orderings since PS99 catalogs vary
    const reversedVar = rawVar.toLowerCase().includes(' ')
      ? rawVar.split(/\s+/).reverse().join(' ')
      : '';
    const altLookupKey = reversedVar ? normalizePetLookupName(rawName, reversedVar) : '';
    const catalogMatch =
      byFullName.get(lookupKey) ||
      (altLookupKey ? byFullName.get(altLookupKey) : undefined) ||
      byFullName.get(rawName.toLowerCase());
    const displayName =
      catalogMatch?.name ||
      (rawVar &&
      rawVar.toLowerCase() !== 'normal' &&
      !rawName.toLowerCase().startsWith(rawVar.toLowerCase())
        ? `${rawVar} ${rawName}`
        : rawName);
    const rarity = catalogMatch?.rarity || inferPetRarityFromName(displayName, raw?.rarity);
    const value =
      catalogMatch && Number.isFinite(catalogMatch.value) && catalogMatch.value > 0
        ? Math.round(catalogMatch.value)
        : Math.max(0, Math.round(Number(raw?.value) || 0));

    return sanitizeStoredPet({
      id: raw?.id || catalogMatch?.id || `${slugifyPetId(displayName)}-${idx}`,
      name: displayName,
      rarity,
      value,
      imageUrl: catalogMatch?.imageUrl,
      accentColor:
        rarity === 'Gargantuan'
          ? '#f43f5e'
          : rarity === 'Titanic'
            ? '#38bdf8'
            : rarity === 'Huge'
              ? '#f59e0b'
              : '#a855f7',
    });
  });
}

export interface ValidateBotOfferResult {
  ok: boolean;
  accepted: boolean;
  reason?: string;
  acceptedGems: number;
  acceptedPets: Array<{ name: string; rarity: PetRarity; value: number }>;
  rejectedPets: Array<{ name: string; rarity: PetRarity; reason: string }>;
  totalValue: number;
}

export function validateBotOfferServer(input: {
  gemAmount?: number;
  pets?: readonly BotIncomingPetPayload[];
  catalog?: readonly Ps99RapPet[];
}): ValidateBotOfferResult {
  const rawGems = Number(input.gemAmount ?? 0);
  const MAX_SINGLE_DEPOSIT_GEMS = 10_000_000_000_000;
  if (!Number.isFinite(rawGems) || rawGems < 0 || rawGems > MAX_SINGLE_DEPOSIT_GEMS) {
    return {
      ok: true,
      accepted: false,
      reason: 'Invalid gem amount.',
      acceptedGems: 0,
      acceptedPets: [],
      rejectedPets: [],
      totalValue: 0,
    };
  }
  const acceptedGems = Math.round(rawGems);
  const resolved = resolveBotIncomingPets(input.pets, input.catalog);
  const acceptedPets: Array<{ name: string; rarity: PetRarity; value: number }> = [];
  const rejectedPets: Array<{ name: string; rarity: PetRarity; reason: string }> = [];

  for (const pet of resolved) {
    const tier = classifyUpgraderPetTier(pet.name, pet.rarity);
    if (!tier) {
      rejectedPets.push({
        name: pet.name,
        rarity: pet.rarity,
        reason: 'Below Huge tier (only Huge, Titanic, and Gargantuan accepted).',
      });
      continue;
    }
    if (!Number.isFinite(pet.value) || pet.value <= 0) {
      rejectedPets.push({
        name: pet.name,
        rarity: pet.rarity,
        reason: 'Pet value could not be verified in the live catalog.',
      });
      continue;
    }
    acceptedPets.push({ name: pet.name, rarity: pet.rarity, value: pet.value });
  }

  if (rejectedPets.length > 0) {
    return {
      ok: true,
      accepted: false,
      reason: rejectedPets[0].reason,
      acceptedGems,
      acceptedPets,
      rejectedPets,
      totalValue: acceptedGems + acceptedPets.reduce((sum, p) => sum + p.value, 0),
    };
  }

  const totalValue = acceptedGems + acceptedPets.reduce((sum, p) => sum + p.value, 0);
  if (acceptedGems <= 0 && acceptedPets.length === 0) {
    return {
      ok: true,
      accepted: false,
      reason: 'Offer is empty (send Gems or Huge+ pets).',
      acceptedGems: 0,
      acceptedPets: [],
      rejectedPets: [],
      totalValue: 0,
    };
  }

  return {
    ok: true,
    accepted: true,
    acceptedGems,
    acceptedPets,
    rejectedPets: [],
    totalValue,
  };
}

export function processAutoDepositFromBotServer(input: AutoDepositBotInput): AutoDepositBotResult {
  const nowMs = Math.max(0, Math.round(input.nowMs ?? Date.now()));
  recordAutoBotHeartbeatServer(nowMs);
  const config = getAutoBotConfigServer(nowMs);
  if (!config.enabled || !config.autoApproveDeposits) {
    return {
      ok: false,
      status: 409,
      error: 'Auto-Deposit Bot is currently paused in the Owner Panel.',
    };
  }

  const externalId = String(input.externalId || '').trim().slice(0, 128);
  if (!externalId || externalId.length < 3) {
    return {
      ok: false,
      status: 400,
      error: 'externalId (unique PS99 mail or trade UUID) is required for idempotency.',
    };
  }

  const existingProcessed = getProcessedBotDepositServer(externalId);
  if (existingProcessed) {
    const existingTrade = getTradeTicket(existingProcessed.tradeId);
    const existingUser = findStoredUserByRobloxAccount(
      input.robloxId,
      input.robloxUsername
    );
    if (existingTrade && existingUser) {
      return {
        ok: true,
        idempotentReplay: true,
        trade: existingTrade,
        user: existingUser,
        creditedGems: 0,
        creditedPetsCount: 0,
        matchedPendingTrade: false,
      };
    }
  }

  const user = findStoredUserByRobloxAccount(input.robloxId, input.robloxUsername);
  if (!user) {
    return {
      ok: false,
      status: 404,
      error: `Player "${input.robloxUsername || input.robloxId || 'Unknown'}" must sign in to 99flip with Roblox first.`,
    };
  }

  const addedGems = Math.max(0, Math.round(Number(input.gemAmount) || 0));
  const resolvedPets = resolveBotIncomingPets(input.pets, input.catalog);
  if (addedGems <= 0 && resolvedPets.length === 0) {
    return {
      ok: false,
      status: 400,
      error: 'Deposit payload must contain Gems or at least 1 Pet.',
    };
  }

  const allTrades = listAllTicketTrades();
  const matchingPending = allTrades.find(
    (t) =>
      t.type === 'deposit' &&
      (t.status === 'pending' || t.status === 'in_trade') &&
      (t.uid === user.uid ||
        (user.robloxId > 0 && t.robloxId === user.robloxId) ||
        t.robloxUsername.trim().toLowerCase() === user.robloxUsername.trim().toLowerCase())
  );

  let trade: DiscordTicketTrade;
  let matchedPendingTrade = false;
  if (matchingPending) {
    matchedPendingTrade = true;
    matchingPending.items = resolvedPets;
    matchingPending.gemAmount = addedGems;
    matchingPending.note = `${matchingPending.note ? `${matchingPending.note} · ` : ''}Auto-Bot (${input.source || 'mailbox'}:${externalId})`;
    matchingPending.updatedAtMs = nowMs;
    saveTradeTicket(matchingPending);
    trade = applyTradeStatusChange(matchingPending.id, 'completed', 'AutoBot', 'onsite') || matchingPending;
  } else {
    const newId = `tr-bot-${nowMs}-${crypto.randomBytes(3).toString('hex')}`;
    const created: DiscordTicketTrade = {
      id: newId,
      uid: user.uid,
      discordId: user.discordId || '',
      discordUsername: user.discordUsername || user.robloxUsername,
      robloxId: user.robloxId || Math.max(0, Math.round(Number(input.robloxId) || 0)),
      robloxUsername: user.robloxUsername || String(input.robloxUsername || 'Player'),
      type: 'deposit',
      note: `Auto-Bot Direct (${input.source || 'mailbox'}:${externalId})`,
      items: resolvedPets,
      gemAmount: addedGems,
      status: 'pending',
      settledInFirebase: true,
      createdAtMs: nowMs,
      updatedAtMs: nowMs,
    };
    saveTradeTicket(created);
    trade = applyTradeStatusChange(newId, 'completed', 'AutoBot', 'onsite') || created;
  }

  markProcessedBotDepositServer({
    externalId,
    tradeId: trade.id,
    uid: user.uid,
    processedAtMs: nowMs,
  });

  const parts: string[] = [];
  if (resolvedPets.length > 0) parts.push(`${resolvedPets.length} pet(s)`);
  if (addedGems > 0) parts.push(`${addedGems.toLocaleString()} Gems`);

  appendAutoBotLogServer({
    action: 'auto_deposit',
    robloxUsername: user.robloxUsername,
    summary: `Auto-credited ${parts.join(' + ')} (${input.source || 'mailbox'})`,
    tradeId: trade.id,
    externalId,
    createdAtMs: nowMs,
  });

  const refreshedUser = findStoredUserByRobloxAccount(user.robloxId, user.robloxUsername) || user;
  return {
    ok: true,
    idempotentReplay: false,
    trade,
    user: refreshedUser,
    creditedGems: addedGems,
    creditedPetsCount: resolvedPets.length,
    matchedPendingTrade,
  };
}

export function listPendingBotWithdrawalsServer(nowMs: number = Date.now()): {
  enabled: boolean;
  withdrawals: DiscordTicketTrade[];
} {
  recordAutoBotHeartbeatServer(nowMs);
  const config = getAutoBotConfigServer(nowMs);
  if (!config.enabled || !config.autoFulfillWithdrawals) {
    return { enabled: false, withdrawals: [] };
  }
  const cap = config.maxAutoWithdrawGems;
  const pending = listAllTicketTrades()
    .filter((t) => {
      if (t.status !== 'pending') return false;
      if (t.type !== 'withdraw_gems' && t.type !== 'withdraw_items') return false;
      const totalVal =
        (Number(t.gemAmount) || 0) +
        t.items.reduce((sum, p) => sum + (Number(p.value) || 0), 0);
      if (cap > 0 && totalVal > cap) return false;
      return Boolean(t.robloxUsername && t.robloxUsername.trim());
    })
    .sort((a, b) => a.createdAtMs - b.createdAtMs);
  return { enabled: true, withdrawals: pending };
}

export function claimBotWithdrawalServer(
  tradeId: string,
  nowMs: number = Date.now()
): { ok: boolean; status: number; error?: string; trade?: DiscordTicketTrade } {
  recordAutoBotHeartbeatServer(nowMs);
  const config = getAutoBotConfigServer(nowMs);
  if (!config.enabled || !config.autoFulfillWithdrawals) {
    return { ok: false, status: 409, error: 'Auto-Withdraw Bot is paused.' };
  }
  const trade = getTradeTicket(tradeId);
  if (!trade) {
    return { ok: false, status: 404, error: 'Withdrawal trade not found.' };
  }
  if (trade.type !== 'withdraw_gems' && trade.type !== 'withdraw_items') {
    return { ok: false, status: 400, error: 'Trade is not a withdrawal.' };
  }
  if (trade.status !== 'pending') {
    return { ok: false, status: 409, error: `Withdrawal is already ${trade.status}.`, trade };
  }
  const updated = applyTradeStatusChange(tradeId, 'in_trade', 'AutoBot', 'onsite');
  if (!updated) {
    return { ok: false, status: 500, error: 'Could not claim withdrawal.' };
  }
  appendAutoBotLogServer({
    action: 'withdraw_claim',
    robloxUsername: updated.robloxUsername,
    summary: `Claimed withdrawal #${updated.id.slice(-6)}`,
    tradeId: updated.id,
    createdAtMs: nowMs,
  });
  return { ok: true, status: 200, trade: updated };
}

export function completeBotWithdrawalServer(
  tradeId: string,
  txRef?: string,
  nowMs: number = Date.now()
): { ok: boolean; status: number; error?: string; trade?: DiscordTicketTrade } {
  recordAutoBotHeartbeatServer(nowMs);
  const trade = getTradeTicket(tradeId);
  if (!trade) {
    return { ok: false, status: 404, error: 'Withdrawal trade not found.' };
  }
  if (trade.type !== 'withdraw_gems' && trade.type !== 'withdraw_items') {
    return { ok: false, status: 400, error: 'Trade is not a withdrawal.' };
  }
  if (trade.status === 'completed') {
    return { ok: true, status: 200, trade };
  }
  if (trade.status === 'declined') {
    return { ok: false, status: 409, error: 'Withdrawal was already declined/refunded.', trade };
  }
  if (txRef) {
    trade.note = `${trade.note ? `${trade.note} · ` : ''}Sent (${String(txRef).slice(0, 64)})`;
    saveTradeTicket(trade);
  }
  const updated = applyTradeStatusChange(tradeId, 'completed', 'AutoBot', 'onsite');
  if (!updated) {
    return { ok: false, status: 500, error: 'Could not complete withdrawal.' };
  }
  appendAutoBotLogServer({
    action: 'withdraw_complete',
    robloxUsername: updated.robloxUsername,
    summary:
      updated.type === 'withdraw_gems'
        ? `Sent ${updated.gemAmount.toLocaleString()} Gems`
        : `Sent ${updated.items.length} PS99 pet(s)`,
    tradeId: updated.id,
    externalId: txRef,
    createdAtMs: nowMs,
  });
  return { ok: true, status: 200, trade: updated };
}

export function failBotWithdrawalServer(
  tradeId: string,
  opts: { refund?: boolean; reason?: string },
  nowMs: number = Date.now()
): { ok: boolean; status: number; error?: string; trade?: DiscordTicketTrade } {
  recordAutoBotHeartbeatServer(nowMs);
  const trade = getTradeTicket(tradeId);
  if (!trade) {
    return { ok: false, status: 404, error: 'Withdrawal trade not found.' };
  }
  if (trade.type !== 'withdraw_gems' && trade.type !== 'withdraw_items') {
    return { ok: false, status: 400, error: 'Trade is not a withdrawal.' };
  }
  if (trade.status === 'completed' || trade.status === 'declined') {
    return { ok: false, status: 409, error: `Withdrawal is already ${trade.status}.`, trade };
  }

  const reason = String(opts.reason || 'Delivery failed in PS99').slice(0, 120);
  if (opts.refund) {
    trade.note = `${trade.note ? `${trade.note} · ` : ''}Refunded: ${reason}`;
    saveTradeTicket(trade);
    const updated = applyTradeStatusChange(tradeId, 'declined', 'AutoBot', 'onsite')!;
    appendAutoBotLogServer({
      action: 'withdraw_fail',
      robloxUsername: updated.robloxUsername,
      summary: `Refunded withdrawal: ${reason}`,
      tradeId: updated.id,
      createdAtMs: nowMs,
    });
    return { ok: true, status: 200, trade: updated };
  }

  trade.status = 'pending';
  trade.handledBy = undefined;
  trade.note = `${trade.note ? `${trade.note} · ` : ''}Re-queued: ${reason}`;
  trade.updatedAtMs = nowMs;
  saveTradeTicket(trade);
  appendAutoBotLogServer({
    action: 'withdraw_fail',
    robloxUsername: trade.robloxUsername,
    summary: `Re-queued for retry: ${reason}`,
    tradeId: trade.id,
    createdAtMs: nowMs,
  });
  return { ok: true, status: 200, trade };
}

export function buildPs99LuauAutoBotScript(params: {
  apiBaseUrl: string;
  botSecret: string;
  holderRobloxUsername: string;
}): string {
  const cleanBase = String(params.apiBaseUrl || 'https://your-site-url.com').replace(/\/+$/, '');
  const cleanSecret = String(params.botSecret || 'PASTE_YOUR_BOT_SECRET_HERE').replace(/"/g, '\\"');
  const cleanHolder = String(params.holderRobloxUsername || 'littlechimp_og').replace(/"/g, '\\"');

  return `--[[
  99flip PS99 Auto-Deposit & Auto-Withdrawal Bot — SOLARA DIRECT-REMOTE EDITION
  --------------------------------------------------------------------------------
  Execute this script while logged into your Holder Roblox account (@${cleanHolder}) inside PS99.

  What's fixed & built in:
  - Solara Direct-Remote: Calls ReplicatedStorage.Network remotes directly (InvokeServer/FireServer)
    so Mailbox AND In-Game Trades work even when Solara cannot require() encrypted PS99 modules!
  - Instant Heartbeat FIRST: Connects to your site immediately before loading optional modules.
  - Full Mailbox Reading & Claiming: Supports all PS99 Inbox/Item/Currency shapes, tries both
    { uuid } and raw uuid on Mailbox: Claim, and logs inbox counts in F9!
  - Live In-Game Trade Auto-Accept: Hooks Trading: Request/Created/Updated/SetItem/SetReady/Closed,
    falls back to clicking the Accept popup GUI button, verifies Huge+ & Gems, and confirms cleanly!
  - Retry Deposit Queue: If a deposit is claimed in-game while the API blips or before the player
    signs in, it retries automatically every 10s instead of dropping their balance!
  - Auto-Withdraw via Mailbox: Fulfills pending Gem & Pet withdrawals with NO ticket needed when online.
  - Ultra Potato Mode + Anti-AFK + Auto Manual Fallback (switches back within 45s or via _G.__99flipStopAutoBot()).
  - Rich Discord Embeds: Sent securely by your server with real PS99 pet pictures (no webhook leak in Lua!).

  Tip: Press F9 in Roblox to watch live [99flip AutoBot] logs!
  Run _G.__99flipSet3DRender(true) to see your screen, or _G.__99flipStopAutoBot() to stop cleanly.
]]

if _G.__99flipAutoBotRunning then
    warn("[99flip AutoBot] Stopping previous instance...")
    _G.__99flipAutoBotRunning = false
    task.wait(1)
end
_G.__99flipAutoBotRunning = true

if type(_G.__99flipConns) == "table" then
    for _, c in ipairs(_G.__99flipConns) do
        pcall(function() c:Disconnect() end)
    end
end
_G.__99flipConns = {}

local function trackConn(conn)
    if conn then table.insert(_G.__99flipConns, conn) end
    return conn
end

local CONFIG = {
    API_BASE = "${cleanBase}",
    BOT_SECRET = "${cleanSecret}",
    HOLDER_USERNAME = "${cleanHolder}",

    -- Feature toggles
    AUTO_DEPOSIT_ENABLED = true,
    AUTO_TRADE_ENABLED = true,
    AUTO_WITHDRAW_ENABLED = true,

    -- Performance / Ultra Potato Mode (keeps PC near idle!)
    ULTRA_POTATO_MODE = true,
    DISABLE_3D_RENDERING = true,   -- Toggle anytime with _G.__99flipSet3DRender(true/false)
    TARGET_FPS_CAP = 5,            -- 5 FPS is plenty for Mailbox/Trade APIs
    MUTE_AUDIO = true,
    ANTI_AFK_ENABLED = true,

    -- Sync timings
    ACTIVE_POLL_SECONDS = 2,
    IDLE_POLL_SECONDS = 5,
    HEARTBEAT_INTERVAL_SECONDS = 12,
    RETRY_DEPOSIT_SECONDS = 10,
    MAX_SEEN_CACHE = 400,
}

local Players = game:GetService("Players")
local HttpService = game:GetService("HttpService")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")
local Lighting = game:GetService("Lighting")
local Workspace = game:GetService("Workspace")
local SoundService = game:GetService("SoundService")
local VirtualUser = game:GetService("VirtualUser")

local LocalPlayer = Players.LocalPlayer or Players.PlayerAdded:Wait()

-- Solara / multi-executor HTTP detection + thread-identity preservation
-- NOTE: Calling require() on PS99 ModuleScripts can drop the current thread's identity to 2,
-- causing Solara's request() to fail with: "The current thread cannot access 'HttpService' (lacking capability RobloxScript)".
-- To prevent that permanently, we:
--   1) Collect all HTTP functions at startup BEFORE touching any Roblox module
--   2) Restore thread identity before HTTP calls when available
--   3) Execute ALL HTTP requests inside an isolated worker coroutine created before require()
local function boostThreadIdentity()
    local setId = nil
    pcall(function()
        setId = setthreadidentity or setidentity or set_thread_identity or (syn and syn.set_thread_identity)
    end)
    if type(setId) == "function" then
        pcall(setId, 8)
    end
end

local function readThreadIdentity()
    local getId = nil
    pcall(function()
        getId = getthreadidentity or getidentity or get_thread_identity or (syn and syn.get_thread_identity)
    end)
    if type(getId) == "function" then
        local ok, id = pcall(getId)
        if ok then return tostring(id) end
    end
    return "?"
end

local httpBackends = {}
local function addHttpBackend(label, fn)
    if type(fn) == "function" then
        table.insert(httpBackends, { label = label, fn = fn })
    end
end
pcall(function() addHttpBackend("request", request) end)
pcall(function() addHttpBackend("http_request", http_request) end)
pcall(function() addHttpBackend("http.request", http and http.request) end)
pcall(function() addHttpBackend("syn.request", syn and syn.request) end)
pcall(function() addHttpBackend("fluxus.request", fluxus and fluxus.request) end)

if #httpBackends == 0 then
    error("[99flip AutoBot] Your executor does not expose request / http_request.")
end

-- Dedicated HTTP request worker spawned BEFORE any game/module require() so its thread keeps executor capability!
local httpQueue = {}
local httpQueueCounter = 0
local httpResults = {}

task.spawn(function()
    boostThreadIdentity()
    while _G.__99flipAutoBotRunning do
        local job = table.remove(httpQueue, 1)
        if job then
            boostThreadIdentity()
            local ok, res = false, "no http backend"
            for _, backend in ipairs(httpBackends) do
                ok, res = pcall(function()
                    return backend.fn(job.payload)
                end)
                if ok and type(res) == "table" then
                    break
                end
                local errStr = string.lower(tostring(res))
                if not string.find(errStr, "capability") and not string.find(errStr, "httpservice") then
                    break
                end
            end
            httpResults[job.id] = { ok = ok, res = res }
        else
            task.wait(0.05)
        end
    end
end)

local lastApiTouch = 0
local lastCapabilityWarnAt = 0

local function apiCall(method, path, bodyTable)
    local url = CONFIG.API_BASE:gsub("/+$", "") .. path
    local payload = {
        Url = url,
        Method = method,
        Headers = {
            ["Content-Type"] = "application/json",
            ["x-bot-secret"] = CONFIG.BOT_SECRET,
            ["User-Agent"] = "99flip-AutoBot/2.1",
        },
    }
    if bodyTable ~= nil then
        payload.Body = HttpService:JSONEncode(bodyTable)
    end

    httpQueueCounter += 1
    local jobId = httpQueueCounter
    table.insert(httpQueue, { id = jobId, payload = payload })

    local deadline = os.clock() + 18
    local entry = nil
    while _G.__99flipAutoBotRunning and os.clock() < deadline do
        entry = httpResults[jobId]
        if entry then
            httpResults[jobId] = nil
            break
        end
        task.wait(0.05)
    end

    local ok = entry and entry.ok or false
    local res = entry and entry.res or "HTTP worker timed out"
    if not ok or type(res) ~= "table" then
        local errStr = tostring(res)
        if string.find(string.lower(errStr), "capability") then
            if os.clock() - lastCapabilityWarnAt > 20 then
                lastCapabilityWarnAt = os.clock()
                warn(string.format("[99flip AutoBot] Solara HTTP capability error (id=%s) on %s %s: %s — update Solara or verify executor supports request() in this Roblox build.", readThreadIdentity(), method, path, errStr))
            end
        else
            warn(string.format("[99flip AutoBot] HTTP failed (%s %s): %s", method, path, errStr))
        end
        return false, 0, { error = errStr }
    end

    local status = tonumber(res.StatusCode or res.Status or res.status_code) or 0
    local bodyStr = type(res.Body) == "string" and res.Body or ""
    local decoded = nil
    if #bodyStr > 0 then
        pcall(function() decoded = HttpService:JSONDecode(bodyStr) end)
    end
    local success = (status >= 200 and status < 300) or (status == 0 and res.Success == true)
    if success then
        lastApiTouch = os.clock()
    elseif path == "/api/bot/heartbeat" then
        local preview = string.sub(bodyStr:gsub("[%r%n]+", " "), 1, 140)
        if string.find(string.lower(preview), "<!doctype html") or string.find(string.lower(preview), "<html") then
            warn(string.format("[99flip AutoBot] Heartbeat blocked (HTTP %d): %s returned an HTML page instead of JSON. Copy the script from your PUBLIC site URL!", status, CONFIG.API_BASE))
        else
            warn(string.format("[99flip AutoBot] Heartbeat rejected (HTTP %d) -> %s", status, preview ~= "" and preview or "empty response"))
        end
    end
    return success, status, decoded
end

local function sendHeartbeat(logOnOk)
    local ok, status, resp = apiCall("POST", "/api/bot/heartbeat", {
        holderUsername = LocalPlayer.Name,
        placeId = tonumber(game.PlaceId) or 0,
        jobId = tostring(game.JobId or ""),
    })
    if ok and logOnOk then
        print(string.format("[99flip AutoBot] Heartbeat OK (HTTP %d) — Site is now ONLINE for @%s!", status, LocalPlayer.Name))
    end
    return ok, status, resp
end

-- 1) HEARTBEAT FIRST so site flips ONLINE immediately even on Solara!
print(string.format("[99flip AutoBot] Connecting to %s as @%s (PlaceId=%s)...", CONFIG.API_BASE, LocalPlayer.Name, tostring(game.PlaceId)))
sendHeartbeat(true)

task.spawn(function()
    while _G.__99flipAutoBotRunning do
        task.wait(CONFIG.HEARTBEAT_INTERVAL_SECONDS)
        if not _G.__99flipAutoBotRunning then break end
        if os.clock() - lastApiTouch >= (CONFIG.HEARTBEAT_INTERVAL_SECONDS - 1) then
            pcall(sendHeartbeat, false)
        end
    end
end)

-- 2) 3D Render toggle + Ultra Potato Mode (zero loop overhead)
_G.__99flipSet3DRender = function(enabled)
    pcall(function() RunService:Set3dRenderingEnabled(enabled == true) end)
end

task.spawn(function()
    if not CONFIG.ULTRA_POTATO_MODE then return end
    if type(setfpscap) == "function" and CONFIG.TARGET_FPS_CAP and CONFIG.TARGET_FPS_CAP > 0 then
        pcall(setfpscap, CONFIG.TARGET_FPS_CAP)
    end
    pcall(function()
        settings().Rendering.QualityLevel = Enum.QualityLevel.Level01
        settings().Rendering.MeshPartDetailLevel = Enum.MeshPartDetailLevel.Level04
    end)
    if CONFIG.MUTE_AUDIO then
        pcall(function() UserSettings():GetService("UserGameSettings").MasterVolume = 0 end)
        pcall(function() SoundService.RespectFilteringEnabled = false end)
    end
    pcall(function()
        Lighting.GlobalShadows = false
        Lighting.FogEnd = 9e9
        Lighting.Brightness = 0
        for _, child in ipairs(Lighting:GetChildren()) do
            if child:IsA("PostEffect") or child:IsA("Sky") or child:IsA("Atmosphere") or child:IsA("Clouds") then
                pcall(function() child.Enabled = false end)
            end
        end
    end)
    pcall(function()
        local terrain = Workspace:FindFirstChildOfClass("Terrain")
        if terrain then
            terrain.WaterWaveSize = 0
            terrain.WaterWaveSpeed = 0
            terrain.WaterReflectance = 0
            terrain.WaterTransparency = 0
        end
    end)
    local count = 0
    pcall(function()
        for _, obj in ipairs(Workspace:GetDescendants()) do
            if obj:IsA("ParticleEmitter") or obj:IsA("Trail") or obj:IsA("Beam")
                or obj:IsA("Fire") or obj:IsA("Smoke") or obj:IsA("Sparkles") then
                obj.Enabled = false
            elseif obj:IsA("Decal") or obj:IsA("Texture") then
                obj.Transparency = 1
            elseif obj:IsA("BasePart") then
                obj.Material = Enum.Material.SmoothPlastic
                obj.Reflectance = 0
                obj.CastShadow = false
            end
            count += 1
            if count % 400 == 0 then task.wait() end
        end
    end)
    if CONFIG.DISABLE_3D_RENDERING then
        _G.__99flipSet3DRender(false)
    end
    pcall(function()
        if type(collectgarbage) == "function" then collectgarbage("collect") end
    end)
end)

-- 3) Anti-AFK (prevents 20-min idle kicks)
if CONFIG.ANTI_AFK_ENABLED then
    pcall(function()
        trackConn(LocalPlayer.Idled:Connect(function()
            pcall(function()
                VirtualUser:CaptureController()
                VirtualUser:ClickButton2(Vector2.new())
            end)
        end))
    end)
end

-- 4) DIRECT ReplicatedStorage.Network remotes (100% Solara-safe, NO require required!)
local NetFolder = ReplicatedStorage:FindFirstChild("Network") or ReplicatedStorage:WaitForChild("Network", 12)
if NetFolder then
    print("[99flip AutoBot] Direct ReplicatedStorage.Network connected (Solara mode active)!")
else
    warn("[99flip AutoBot] WARNING: ReplicatedStorage.Network not found yet!")
end

-- Optional module fallbacks (safely wrapped in pcall so Solara NEVER hangs/crashes)
local Library = ReplicatedStorage:FindFirstChild("Library")
local NetworkMod, SaveMod, DirectoryMod, TradingCmds, RAPCmds = nil, nil, nil, nil, nil

local function tryLoadOptionalModules()
    if not Library then Library = ReplicatedStorage:FindFirstChild("Library") end
    if not Library then return end
    if not NetworkMod then pcall(function() NetworkMod = require(Library.Client.Network) end) end
    if not SaveMod then pcall(function() SaveMod = require(Library.Client.Save) end) end
    if not DirectoryMod then pcall(function() DirectoryMod = require(Library.Directory) end) end
    if not TradingCmds then pcall(function() TradingCmds = require(Library.Client.TradingCmds) end) end
    if not RAPCmds then pcall(function() RAPCmds = require(Library.Client.RAPCmds) end) end
end
task.spawn(function()
    tryLoadOptionalModules()
    print(string.format(
        "[99flip AutoBot] Modules -> Network=%s Save=%s Directory=%s TradingCmds=%s RAPCmds=%s (id=%s)",
        tostring(NetworkMod ~= nil), tostring(SaveMod ~= nil), tostring(DirectoryMod ~= nil),
        tostring(TradingCmds ~= nil), tostring(RAPCmds ~= nil), readThreadIdentity()
    ))
end)

if NetFolder then
    local foundRemotes = {}
    for _, ch in ipairs(NetFolder:GetChildren()) do
        if string.find(ch.Name, "^Trading:") or string.find(ch.Name, "^Mailbox:") then
            local shortType = ch:IsA("RemoteFunction") and "RF" or (ch:IsA("RemoteEvent") and "RE" or ch.ClassName)
            table.insert(foundRemotes, ch.Name .. "[" .. shortType .. "]")
        end
    end
    table.sort(foundRemotes)
    print("[99flip AutoBot] PS99 Remotes -> " .. (#foundRemotes > 0 and table.concat(foundRemotes, ", ") or "NONE FOUND"))
end

local function getRemote(name)
    if not NetFolder then NetFolder = ReplicatedStorage:FindFirstChild("Network") end
    return NetFolder and NetFolder:FindFirstChild(name) or nil
end

local function invokeNet(name, ...)
    local args = table.pack(...)
    local remote = getRemote(name)
    if remote then
        if remote:IsA("RemoteFunction") then
            return pcall(function()
                return remote:InvokeServer(table.unpack(args, 1, args.n))
            end)
        elseif remote:IsA("RemoteEvent") then
            local ok = pcall(function()
                remote:FireServer(table.unpack(args, 1, args.n))
            end)
            return ok, ok
        end
    end
    if NetworkMod and type(NetworkMod.Invoke) == "function" then
        return pcall(function()
            return NetworkMod.Invoke(name, table.unpack(args, 1, args.n))
        end)
    end
    return false, "Remote not found: " .. tostring(name)
end

-- Bounded dedup caches + retry queue so NO claimed deposit is ever lost!
local seenMailIds = {}
local seenMailOrder = {}
local seenTradeIds = {}
local seenTradeOrder = {}
local pendingDepositQueue = {}
local lastRetryTick = 0

local function markBounded(map, order, key)
    if not key or key == "" or map[key] then return end
    map[key] = true
    table.insert(order, key)
    while #order > CONFIG.MAX_SEEN_CACHE do
        local oldest = table.remove(order, 1)
        if oldest then map[oldest] = nil end
    end
end

local function submitDepositWithRetry(payload)
    local apiOk, status, resp = apiCall("POST", "/api/bot/auto-deposit", payload)
    if apiOk then
        local newBal = resp and resp.newBalanceGems
        print(string.format(
            "[99flip AutoBot] CREDITED %s deposit from @%s (+%s gems, %d pet(s)%s)!",
            tostring(payload.source or "mailbox"),
            tostring(payload.robloxUsername or payload.robloxId),
            tostring(resp and resp.creditedGems or payload.gemAmount or 0),
            tonumber(resp and resp.creditedPetsCount or #(payload.pets or {})) or 0,
            newBal ~= nil and (", newBal=" .. tostring(newBal)) or ""
        ))
        return true
    end
    -- Queue for automatic retry (e.g. transient error or player hasn't signed in yet)
    local extId = tostring(payload.externalId or "")
    if extId ~= "" then
        pendingDepositQueue[extId] = payload
    end
    warn(string.format(
        "[99flip AutoBot] Auto-deposit API error (%d) for @%s -> %s (queued for retry!)",
        status, tostring(payload.robloxUsername or payload.robloxId), tostring(resp and resp.error)
    ))
    return false
end

local function flushPendingDepositQueue()
    local now = os.clock()
    if (now - lastRetryTick) < CONFIG.RETRY_DEPOSIT_SECONDS then return false end
    lastRetryTick = now
    local worked = false
    for extId, payload in pairs(pendingDepositQueue) do
        if not _G.__99flipAutoBotRunning then break end
        local apiOk, status, resp = apiCall("POST", "/api/bot/auto-deposit", payload)
        if apiOk then
            pendingDepositQueue[extId] = nil
            worked = true
            print(string.format("[99flip AutoBot] RETRY CREDITED %s for @%s!", extId, tostring(payload.robloxUsername or payload.robloxId)))
        elseif status == 400 then
            -- Permanent bad payload, drop from retry loop
            pendingDepositQueue[extId] = nil
            warn(string.format("[99flip AutoBot] Dropped invalid deposit %s (HTTP 400): %s", extId, tostring(resp and resp.error)))
        else
            warn(string.format("[99flip AutoBot] Retry pending for %s (HTTP %d): %s", extId, status, tostring(resp and resp.error)))
        end
    end
    return worked
end

local function parseVariantLabel(pt, sh)
    local parts = {}
    if pt == 1 then table.insert(parts, "Golden")
    elseif pt == 2 then table.insert(parts, "Rainbow") end
    if sh then table.insert(parts, "Shiny") end
    return #parts == 0 and "Normal" or table.concat(parts, " ")
end

local function extractPetData(rawItem)
    if type(rawItem) ~= "table" then return nil end
    local d = rawItem.data or rawItem._data or rawItem
    if type(d) ~= "table" then return nil end
    local petId = tostring(d.id or d.Id or d.Name or d.name or "")
    if petId == "" then return nil end
    return {
        id = petId,
        pt = tonumber(d.pt or d.PT or 0) or 0,
        sh = (d.sh == true or d.SH == true),
        am = math.max(1, math.floor(tonumber(d._am or d.Amount or 1) or 1)),
        raw = d,
    }
end

local function isHugeOrBetterPet(petInfo)
    if type(petInfo) ~= "table" then return false end
    local lowerId = string.lower(tostring(petInfo.id or ""))
    if string.find(lowerId, "gargantuan") or string.find(lowerId, "titanic") or string.find(lowerId, "huge") then
        return true
    end
    if DirectoryMod and DirectoryMod.Pets and petInfo.id ~= "" then
        local entry = DirectoryMod.Pets[petInfo.id]
        if type(entry) == "table" and (entry.gargantuan == true or entry.titanic == true or entry.huge == true) then
            return true
        end
    end
    return false
end

local function getLocalPetRapValue(petInfo)
    if not RAPCmds or type(petInfo) ~= "table" then return 0 end
    local ok, val = pcall(function()
        if type(RAPCmds.Get) == "function" then
            return RAPCmds.Get({ Class = { Name = "Pet" }, _data = petInfo.raw or petInfo })
        end
        return 0
    end)
    if ok and type(val) == "number" and val > 0 then
        return math.floor(val)
    end
    return 0
end

local function validateOfferWithServer(pets, diamonds)
    local ok, status, resp = apiCall("POST", "/api/bot/validate-offer", {
        gemAmount = diamonds,
        pets = pets,
    })
    if not ok or type(resp) ~= "table" then
        return false, string.format("Server value check failed (HTTP %d)", status)
    end
    if resp.accepted == true then return true, resp end
    return false, tostring(resp.reason or "Rejected (Huge+ only)")
end

local function resolvePlayer(p)
    if typeof(p) == "Instance" and p:IsA("Player") then return p end
    if type(p) == "number" then return Players:GetPlayerByUserId(p) end
    if type(p) == "string" then return Players:FindFirstChild(p) end
    return nil
end

-- 5) MAILBOX AUTO-CHECK & CLAIM (Direct remote, tries {uuid} AND raw uuid, retries API failures!)
local lastMailCount = -1

local function processMailboxDeposits()
    if not CONFIG.AUTO_DEPOSIT_ENABLED then return false end
    local ok, inbox = invokeNet("Mailbox: Get")
    if not ok or type(inbox) ~= "table" then
        return false
    end

    local mailList = inbox.Inbox or inbox.inbox or inbox
    if type(mailList) ~= "table" then return false end

    local count = 0
    for _ in pairs(mailList) do count += 1 end
    if count ~= lastMailCount then
        lastMailCount = count
        print(string.format("[99flip AutoBot] Mailbox checked -> %d mail item(s) in inbox", count))
    end

    local didWork = false
    for mapKey, mail in pairs(mailList) do
        if not _G.__99flipAutoBotRunning then break end
        if type(mail) == "table" then
            local mailUuid = tostring(mail.uuid or mail.UUID or mail.id or mail.Uid or mapKey or "")
            if mailUuid ~= "" and not seenMailIds[mailUuid] then
                local senderName = tostring(mail.Sender or mail.SenderName or mail.From or mail.from or "")
                local senderId = tonumber(mail.SenderId or mail.FromUserId or mail.senderId or 0) or 0
                if senderName == "" and senderId > 0 then
                    local plr = Players:GetPlayerByUserId(senderId)
                    if plr then senderName = plr.Name end
                end

                local diamonds = math.max(0, math.floor(tonumber(mail.Diamonds or mail.Gems or mail.diamonds or 0) or 0))
                local pets = {}
                local hasLowTierPet = false

                local item = mail.Item or mail.item
                local itemClass = ""
                if type(item) == "table" then
                    itemClass = string.lower(tostring(item.class or (type(item.Class) == "table" and item.Class.Name) or mail.ItemType or mail.Category or ""))
                end

                if type(item) == "table" and itemClass == "currency" then
                    local d = item.data or item._data or item
                    if string.lower(tostring(d.id or "")) == "diamonds" then
                        diamonds += math.max(0, math.floor(tonumber(d._am or d.Amount or 0) or 0))
                    end
                elseif type(item) == "table" and (itemClass == "pet" or itemClass == "") then
                    local petInfo = extractPetData(item)
                    if petInfo then
                        local variant = parseVariantLabel(petInfo.pt, petInfo.sh)
                        local fullLabel = variant ~= "Normal" and (variant .. " " .. petInfo.id) or petInfo.id
                        print(string.format("[99flip AutoBot] Detected mail pet from @%s: %s", senderName, fullLabel))
                        if not isHugeOrBetterPet(petInfo) then
                            hasLowTierPet = true
                        else
                            table.insert(pets, {
                                name = petInfo.id,
                                variant = variant,
                                value = getLocalPetRapValue(petInfo),
                            })
                        end
                    end
                end

                if hasLowTierPet and diamonds <= 0 then
                    markBounded(seenMailIds, seenMailOrder, mailUuid)
                    warn(string.format("[99flip AutoBot] SKIPPED mail %s from @%s (pet lower than Huge)", mailUuid, senderName))
                elseif (diamonds > 0 or #pets > 0) and (senderName ~= "" or senderId > 0) then
                    -- Try PS99 Mailbox: Claim with { uuid } first, then raw uuid fallback
                    local claimOk, claimRes = invokeNet("Mailbox: Claim", { mailUuid })
                    if not claimOk or (claimRes ~= true and type(claimRes) ~= "table") then
                        claimOk, claimRes = invokeNet("Mailbox: Claim", mailUuid)
                    end

                    if claimOk and (claimRes == true or type(claimRes) == "table") then
                        didWork = true
                        markBounded(seenMailIds, seenMailOrder, mailUuid)
                        submitDepositWithRetry({
                            externalId = "mail_" .. mailUuid,
                            robloxId = senderId,
                            robloxUsername = senderName,
                            gemAmount = diamonds,
                            pets = pets,
                            source = "mailbox",
                        })
                        task.wait(0.25)
                    else
                        warn(string.format("[99flip AutoBot] Mailbox: Claim failed for %s -> %s", mailUuid, tostring(claimRes)))
                    end
                end
            end
        end
    end
    return didWork
end

-- 6) LIVE IN-GAME TRADE AUTO-ACCEPT, READ PET, VERIFY, READY & CONFIRM
local directTradeState = nil
local pendingTradeSenders = {}
local lastAcceptAttempt = {}
local activeTradeCache = nil

local function tryClickTradeAcceptGui(senderName)
    local clicked = false
    local pgui = LocalPlayer:FindFirstChild("PlayerGui")
    if not pgui then return false end
    local lowerSender = string.lower(tostring(senderName or ""))
    pcall(function()
        for _, inst in ipairs(pgui:GetDescendants()) do
            if (inst:IsA("TextButton") or inst:IsA("ImageButton")) and inst.Visible then
                local label = ""
                if inst:IsA("TextButton") then label = string.lower(tostring(inst.Text or "")) end
                local txtChild = inst:FindFirstChildWhichIsA("TextLabel", true)
                if label == "" and txtChild then label = string.lower(tostring(txtChild.Text or "")) end
                if label == "accept" or label == "yes" or string.find(label, "^accept") then
                    local anc = inst.Parent
                    local isTradePrompt = false
                    for _ = 1, 6 do
                        if not anc then break end
                        local an = string.lower(anc.Name or "")
                        if string.find(an, "trade") or string.find(an, "request") or string.find(an, "notif")
                            or string.find(an, "prompt") or string.find(an, "popup") or string.find(an, "dialog")
                            or string.find(an, "message") then
                            isTradePrompt = true
                        end
                        if lowerSender ~= "" then
                            for _, sub in ipairs(anc:GetDescendants()) do
                                if sub:IsA("TextLabel") and string.find(string.lower(tostring(sub.Text or "")), lowerSender, 1, true) then
                                    isTradePrompt = true
                                    break
                                end
                            end
                        end
                        if isTradePrompt then break end
                        anc = anc.Parent
                    end
                    if isTradePrompt then
                        if type(firesignal) == "function" then
                            pcall(firesignal, inst.Activated)
                            pcall(firesignal, inst.MouseButton1Click)
                            clicked = true
                        elseif type(getconnections) == "function" then
                            for _, conn in ipairs(getconnections(inst.Activated)) do
                                pcall(function() conn:Fire() end)
                                clicked = true
                            end
                            for _, conn in ipairs(getconnections(inst.MouseButton1Click)) do
                                pcall(function() conn:Fire() end)
                                clicked = true
                            end
                        end
                        if clicked then
                            print(string.format("[99flip AutoBot] Clicked Trade Accept GUI for @%s!", tostring(senderName)))
                            break
                        end
                    end
                end
            end
        end
    end)
    return clicked
end

local function acceptTradeFrom(sender)
    local plr = resolvePlayer(sender)
    if not plr or plr == LocalPlayer then return false end
    local uid = plr.UserId
    local now = os.clock()
    if lastAcceptAttempt[uid] and (now - lastAcceptAttempt[uid]) < 5 then return false end
    lastAcceptAttempt[uid] = now

    print(string.format("[99flip AutoBot] Incoming trade request from @%s (UserId=%d) -> ACCEPTING!", plr.Name, uid))

    if TradingCmds and type(TradingCmds.Request) == "function" then
        local okC, r1 = pcall(function() return TradingCmds.Request(plr) end)
        if okC and r1 ~= false then return true end
    end

    for _, rName in ipairs({ "Trading: AcceptRequest", "Trading: Accept", "Trading: AcceptTrade" }) do
        if getRemote(rName) then
            local okA, r1 = invokeNet(rName, plr)
            if okA and r1 ~= false then return true end
            local okA2, r1b = invokeNet(rName, uid)
            if okA2 and r1b ~= false then return true end
        end
    end

    local ok, r1 = invokeNet("Trading: Request", plr)
    if ok and r1 == true then return true end
    local okU, u1 = invokeNet("Trading: Request", uid)
    if okU and u1 == true then return true end

    if tryClickTradeAcceptGui(plr.Name) then return true end
    return ok and r1 ~= false
end

local function hookDirectTradingEvents()
    local evReq = getRemote("Trading: Request")
    if evReq and evReq:IsA("RemoteEvent") then
        trackConn(evReq.OnClientEvent:Connect(function(sender)
            pcall(function()
                local plr = resolvePlayer(sender)
                if plr and plr ~= LocalPlayer and CONFIG.AUTO_TRADE_ENABLED then
                    pendingTradeSenders[plr] = true
                    task.defer(function()
                        acceptTradeFrom(plr)
                        pendingTradeSenders[plr] = nil
                    end)
                end
            end)
        end))
    end

    local evCreated = getRemote("Trading: Created")
    if evCreated and evCreated:IsA("RemoteEvent") then
        trackConn(evCreated.OnClientEvent:Connect(function(state)
            pcall(function()
                if type(state) == "table" then
                    directTradeState = state
                    print(string.format("[99flip AutoBot] Trade CREATED (id=%s)", tostring(state._id)))
                end
            end)
        end))
    end

    for _, updName in ipairs({ "Trading: Updated", "Trading: SetState", "Trading: State" }) do
        local evUpdated = getRemote(updName)
        if evUpdated and evUpdated:IsA("RemoteEvent") then
            trackConn(evUpdated.OnClientEvent:Connect(function(state)
                pcall(function()
                    if type(state) == "table" then directTradeState = state end
                end)
            end))
        end
    end

    for _, clsName in ipairs({ "Trading: Closed", "Trading: Destroyed" }) do
        local evClosed = getRemote(clsName)
        if evClosed and evClosed:IsA("RemoteEvent") then
            trackConn(evClosed.OnClientEvent:Connect(function(tradeId, completed)
                pcall(function()
                    print(string.format("[99flip AutoBot] Trade CLOSED (id=%s, completed=%s)", tostring(tradeId), tostring(completed)))
                    if activeTradeCache and activeTradeCache.confirmed and activeTradeCache.tradeId ~= "" and not seenTradeIds[activeTradeCache.tradeId] then
                        if completed ~= false then
                            local done = activeTradeCache
                            activeTradeCache = nil
                            markBounded(seenTradeIds, seenTradeOrder, done.tradeId)
                            task.spawn(function()
                                submitDepositWithRetry({
                                    externalId = "trade_" .. done.tradeId,
                                    robloxId = tonumber(done.robloxId) or 0,
                                    robloxUsername = tostring(done.robloxUsername or ""),
                                    gemAmount = done.diamonds,
                                    pets = done.pets,
                                    source = "trade",
                                })
                            end)
                        end
                    end
                    directTradeState = nil
                    activeTradeCache = nil
                end)
            end))
        end
    end

    local evItem = getRemote("Trading: SetItem")
    if evItem and evItem:IsA("RemoteEvent") then
        trackConn(evItem.OnClientEvent:Connect(function(tradeId, userId, className, uid, itemData, counter)
            pcall(function()
                if type(tradeId) == "table" then directTradeState = tradeId; return end
                if directTradeState and tostring(directTradeState._id) == tostring(tradeId) then
                    if counter ~= nil then directTradeState._counter = counter end
                    directTradeState._items = directTradeState._items or {}
                    local players = directTradeState._players or {}
                    local idx = nil
                    for i, p in ipairs(players) do
                        local plr = resolvePlayer(p)
                        if (plr and plr.UserId == tonumber(userId)) or tonumber(p) == tonumber(userId) then idx = i; break end
                    end
                    if idx then
                        directTradeState._items[idx] = directTradeState._items[idx] or {}
                        directTradeState._items[idx][className] = directTradeState._items[idx][className] or {}
                        if itemData == nil then directTradeState._items[idx][className][uid] = nil
                        else directTradeState._items[idx][className][uid] = itemData end
                    end
                end
            end)
        end))
    end

    local evReady = getRemote("Trading: SetReady")
    if evReady and evReady:IsA("RemoteEvent") then
        trackConn(evReady.OnClientEvent:Connect(function(tradeId, userId, isReady, counter)
            pcall(function()
                if type(tradeId) == "table" then directTradeState = tradeId; return end
                if directTradeState and tostring(directTradeState._id) == tostring(tradeId) then
                    if counter ~= nil then directTradeState._counter = counter end
                    directTradeState._ready = directTradeState._ready or {}
                    local players = directTradeState._players or {}
                    for i, p in ipairs(players) do
                        local plr = resolvePlayer(p)
                        if (plr and plr.UserId == tonumber(userId)) or tonumber(p) == tonumber(userId) then
                            directTradeState._ready[i] = (isReady == true)
                            break
                        end
                    end
                end
            end)
        end))
    end
end
pcall(hookDirectTradingEvents)

local function getActiveTradeState()
    if TradingCmds and type(TradingCmds.GetState) == "function" then
        local ok, st = pcall(function() return TradingCmds.GetState() end)
        if ok and type(st) == "table" then return st end
    end
    return directTradeState
end

local function sendTradeReady(state)
    local counter = state._counter
    if TradingCmds and type(TradingCmds.SetReady) == "function" then
        local okC, r1 = pcall(function() return TradingCmds.SetReady(true) end)
        if okC and r1 ~= false then return true end
    end
    local ok, res = false, nil
    if counter ~= nil then ok, res = invokeNet("Trading: SetReady", state._id, true, counter) end
    if not ok or res == false then ok, res = invokeNet("Trading: SetReady", state._id, true) end
    return ok and res ~= false
end

local function sendTradeConfirm(state)
    local counter = state._counter
    if TradingCmds and type(TradingCmds.SetConfirmed) == "function" then
        local okC, r1 = pcall(function() return TradingCmds.SetConfirmed(true) end)
        if okC and r1 ~= false then return true end
    end
    local ok, res = false, nil
    if counter ~= nil then ok, res = invokeNet("Trading: SetConfirmed", state._id, true, counter) end
    if not ok or res == false then ok, res = invokeNet("Trading: SetConfirmed", state._id, true) end
    if not ok or res == false then ok, res = invokeNet("Trading: Confirm", state._id, counter) end
    return ok and res ~= false
end

local function sendTradeDecline(state)
    if TradingCmds and type(TradingCmds.Decline) == "function" then
        local okC = pcall(function() return TradingCmds.Decline() end)
        if okC then return true end
    end
    local ok = invokeNet("Trading: Decline", state._id)
    return ok
end

local function buildOfferSnapshot(tradeState)
    local players = tradeState._players or {}
    local p1 = resolvePlayer(players[1])
    local p2 = resolvePlayer(players[2])
    local myIdx = (p1 == LocalPlayer) and 1 or ((p2 == LocalPlayer) and 2 or nil)
    if not myIdx then return nil end
    local otherIdx = myIdx == 1 and 2 or 1
    local otherPlayer = myIdx == 1 and p2 or p1
    if not otherPlayer then return nil end

    local items = tradeState._items or {}
    local myItems = items[myIdx] or {}
    local otherItems = items[otherIdx] or {}

    for _, bucket in pairs(myItems) do
        if type(bucket) == "table" and next(bucket) ~= nil then
            return { invalid = true, reason = "Bot never offers items in a deposit trade." }
        end
    end

    local diamonds = 0
    local pets = {}
    local fpParts = { tostring(tradeState._id or "") }

    local currencyBucket = otherItems.Currency or {}
    if type(currencyBucket) == "table" then
        for _, entry in pairs(currencyBucket) do
            local d = type(entry) == "table" and (entry.data or entry._data or entry) or nil
            if type(d) == "table" and string.lower(tostring(d.id or "")) == "diamonds" then
                diamonds += math.max(0, math.floor(tonumber(d._am or d.Amount or 0) or 0))
            end
        end
    end
    table.insert(fpParts, "d:" .. tostring(diamonds))

    local petBucket = otherItems.Pet or {}
    if type(petBucket) == "table" then
        for uid, entry in pairs(petBucket) do
            local petInfo = extractPetData(entry)
            if petInfo then
                local variant = parseVariantLabel(petInfo.pt, petInfo.sh)
                local fullLabel = variant ~= "Normal" and (variant .. " " .. petInfo.id) or petInfo.id
                if not isHugeOrBetterPet(petInfo) then
                    return { invalid = true, reason = "Rejected pet lower than Huge: " .. fullLabel }
                end
                table.insert(pets, {
                    name = petInfo.id,
                    variant = variant,
                    value = getLocalPetRapValue(petInfo),
                })
                table.insert(fpParts, tostring(uid) .. ":" .. fullLabel)
            end
        end
    end

    for cat, bucket in pairs(otherItems) do
        if cat ~= "Pet" and cat ~= "Currency" and type(bucket) == "table" and next(bucket) ~= nil then
            return { invalid = true, reason = "Only Gems and Huge+ pets are accepted (got " .. tostring(cat) .. ")." }
        end
    end

    table.sort(fpParts)
    return {
        invalid = false,
        tradeId = tostring(tradeState._id or ""),
        otherPlayer = otherPlayer,
        otherIdx = otherIdx,
        myIdx = myIdx,
        diamonds = diamonds,
        pets = pets,
        fingerprint = table.concat(fpParts, "|"),
    }
end

local function processIncomingTrade()
    if not CONFIG.AUTO_TRADE_ENABLED then return false end
    local state = getActiveTradeState()

    if type(state) ~= "table" then
        for plr in pairs(pendingTradeSenders) do
            pendingTradeSenders[plr] = nil
            acceptTradeFrom(plr)
            return true
        end
        if TradingCmds and type(TradingCmds.GetRequests) == "function" then
            local okReq, requests = pcall(function() return TradingCmds.GetRequests() end)
            if okReq and type(requests) == "table" then
                for sender, isIncoming in pairs(requests) do
                    if isIncoming then
                        acceptTradeFrom(sender)
                        return true
                    end
                end
            end
        end
        -- Fallback GUI scan if a trade popup appeared without firing Trading: Request
        tryClickTradeAcceptGui("")
        return false
    end

    local snap = buildOfferSnapshot(state)
    if not snap then return false end
    if snap.invalid then
        warn("[99flip AutoBot] DECLINING trade: " .. tostring(snap.reason))
        activeTradeCache = nil
        sendTradeDecline(state)
        return true
    end
    if snap.diamonds <= 0 and #snap.pets == 0 then return true end

    local readyMap = state._ready or {}
    if readyMap[snap.otherIdx] == true then
        if not activeTradeCache or activeTradeCache.fingerprint ~= snap.fingerprint then
            local okVal, valRes = validateOfferWithServer(snap.pets, snap.diamonds)
            if not okVal then
                warn(string.format("[99flip AutoBot] DECLINING offer from @%s: %s", snap.otherPlayer.Name, tostring(valRes)))
                activeTradeCache = nil
                sendTradeDecline(state)
                return true
            end
            activeTradeCache = {
                tradeId = snap.tradeId,
                fingerprint = snap.fingerprint,
                robloxId = snap.otherPlayer.UserId,
                robloxUsername = snap.otherPlayer.Name,
                diamonds = snap.diamonds,
                pets = snap.pets,
                confirmed = false,
            }
        end

        if readyMap[snap.myIdx] ~= true then
            sendTradeReady(state)
        else
            local recheck = buildOfferSnapshot(state)
            if recheck and not recheck.invalid and recheck.fingerprint == activeTradeCache.fingerprint then
                activeTradeCache.confirmed = true
                sendTradeConfirm(state)
            else
                activeTradeCache = nil
                invokeNet("Trading: SetReady", state._id, false)
            end
        end
    else
        activeTradeCache = nil
        if readyMap[snap.myIdx] == true then
            invokeNet("Trading: SetReady", state._id, false)
        end
    end
    return true
end

-- 7) AUTO-WITHDRAWAL (Direct Mailbox: Send — NO ticket created when bot is online!)
local function findPetUidForWithdrawal(cachedInv, targetPet)
    if type(cachedInv) ~= "table" then return nil end
    local wantFull = string.lower(tostring(targetPet.name or ""))
    for uid, petObj in pairs(cachedInv) do
        if type(petObj) == "table" and not petObj.lk then
            local baseId = tostring(petObj.id or "")
            local varLabel = parseVariantLabel(tonumber(petObj.pt or 0) or 0, petObj.sh == true)
            local candidateFull = varLabel ~= "Normal" and string.lower(varLabel .. " " .. baseId) or string.lower(baseId)
            if candidateFull == wantFull or string.lower(baseId) == wantFull then
                return uid
            end
        end
    end
    return nil
end

local function findDiamondsUid(saveData)
    local currInv = saveData and saveData.Inventory and saveData.Inventory.Currency
    if type(currInv) ~= "table" then return nil end
    for uid, entry in pairs(currInv) do
        if type(entry) == "table" and string.lower(tostring(entry.id or "")) == "diamonds" then
            return uid
        end
    end
    return nil
end

local withdrawalRetryAt = {}
local lastWithdrawCheck = 0

local function processPendingWithdrawals()
    if not CONFIG.AUTO_WITHDRAW_ENABLED then return false end
    local now = os.clock()
    if (now - lastWithdrawCheck) < 6 then return false end
    lastWithdrawCheck = now

    local ok, _, data = apiCall("GET", "/api/bot/withdrawals/pending")
    if not ok or type(data) ~= "table" or type(data.withdrawals) ~= "table" or #data.withdrawals == 0 then
        return false
    end

    local saveData, petInv, didAny = nil, nil, false

    for _, trade in ipairs(data.withdrawals) do
        if not _G.__99flipAutoBotRunning then break end
        local tradeId = tostring(trade.id or "")
        local targetUser = tostring(trade.robloxUsername or "")
        if tradeId ~= "" and targetUser ~= "" and not (withdrawalRetryAt[tradeId] and os.clock() < withdrawalRetryAt[tradeId]) then
            local claimedOk = apiCall("POST", "/api/bot/withdrawals/" .. tradeId .. "/claim", {})
            if claimedOk then
                didAny = true
                local sentSuccess = false
                local errReason = "Delivery failed"

                if not saveData and SaveMod then
                    pcall(function() saveData = SaveMod.Get() end)
                    petInv = saveData and saveData.Inventory and saveData.Inventory.Pet
                end

                if trade.type == "withdraw_gems" then
                    local amount = math.max(0, math.floor(tonumber(trade.gemAmount) or 0))
                    if amount > 0 then
                        local diamondUid = findDiamondsUid(saveData) or "Diamonds"
                        local mailOk, mailRes, mailErr = invokeNet("Mailbox: Send", targetUser, "99flip Withdrawal #" .. string.sub(tradeId, -6), "Currency", diamondUid, amount)
                        if mailOk and (mailRes == true or type(mailRes) == "table") then
                            sentSuccess = true
                        else
                            errReason = string.format("Mailbox:Send Diamonds rejected (%s / %s)", tostring(mailRes), tostring(mailErr))
                        end
                    else
                        errReason = "Invalid gem amount"
                    end
                elseif trade.type == "withdraw_items" and type(trade.items) == "table" then
                    if not SaveMod then
                        errReason = "Solara blocked Save module — fulfill pet withdrawal manually"
                    else
                        local allSent = true
                        for _, item in ipairs(trade.items) do
                            local petUid = findPetUidForWithdrawal(petInv, item)
                            if not petUid then
                                allSent = false
                                errReason = "Holder missing pet: " .. tostring(item.name)
                                break
                            end
                            local mailOk, mailRes, mailErr = invokeNet("Mailbox: Send", targetUser, "99flip Withdrawal #" .. string.sub(tradeId, -6), "Pet", petUid, 1)
                            if not mailOk or (mailRes ~= true and type(mailRes) ~= "table") then
                                allSent = false
                                errReason = string.format("Mailbox:Send Pet failed for %s (%s / %s)", tostring(item.name), tostring(mailRes), tostring(mailErr))
                                break
                            end
                            if petInv then petInv[petUid] = nil end
                            task.wait(0.8)
                        end
                        sentSuccess = allSent
                    end
                else
                    errReason = "Unsupported withdrawal type: " .. tostring(trade.type)
                end

                if sentSuccess then
                    withdrawalRetryAt[tradeId] = nil
                    apiCall("POST", "/api/bot/withdrawals/" .. tradeId .. "/complete", { txRef = "ps99_mail_" .. os.time() })
                    print(string.format("[99flip AutoBot] Fulfilled withdrawal %s for @%s", tradeId, targetUser))
                else
                    withdrawalRetryAt[tradeId] = os.clock() + 60
                    apiCall("POST", "/api/bot/withdrawals/" .. tradeId .. "/fail", { refund = false, reason = errReason })
                    warn(string.format("[99flip AutoBot] Withdrawal %s re-queued (retry in 60s): %s", tradeId, errReason))
                end
            end
        end
    end
    return didAny
end

-- Clean stop helper: immediately returns site to Manual Mode
_G.__99flipStopAutoBot = function()
    _G.__99flipAutoBotRunning = false
    pcall(function() apiCall("POST", "/api/bot/offline", { holderUsername = LocalPlayer.Name }) end)
    _G.__99flipSet3DRender(true)
    if type(_G.__99flipConns) == "table" then
        for _, c in ipairs(_G.__99flipConns) do pcall(function() c:Disconnect() end) end
        _G.__99flipConns = {}
    end
end

while _G.__99flipAutoBotRunning do
    local okRetry, retryWorked = pcall(flushPendingDepositQueue)
    local okTrade, tradeWorked = pcall(processIncomingTrade)
    local okDep, depWorked = pcall(processMailboxDeposits)
    local okWit, witWorked = pcall(processPendingWithdrawals)

    local isActive = (okRetry and retryWorked) or (okTrade and tradeWorked) or (okDep and depWorked) or (okWit and witWorked)
    task.wait(isActive and CONFIG.ACTIVE_POLL_SECONDS or CONFIG.IDLE_POLL_SECONDS)
end

pcall(function() apiCall("POST", "/api/bot/offline", { holderUsername = LocalPlayer.Name }) end)
_G.__99flipSet3DRender(true)
if type(_G.__99flipConns) == "table" then
    for _, c in ipairs(_G.__99flipConns) do pcall(function() c:Disconnect() end) end
    _G.__99flipConns = {}
end
print("[99flip AutoBot] Stopped cleanly — site switched to Manual Mode.")
`;
}

