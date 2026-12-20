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
    const lookupKey = normalizePetLookupName(rawName, raw?.variant);
    const catalogMatch = byFullName.get(lookupKey) || byFullName.get(rawName.toLowerCase());
    const displayName = catalogMatch?.name || (raw?.variant && raw.variant !== 'Normal' && !rawName.toLowerCase().startsWith(raw.variant.toLowerCase()) ? `${raw.variant} ${rawName}` : rawName);
    const rarity = catalogMatch?.rarity || inferPetRarityFromName(displayName, raw?.rarity);
    const value =
      catalogMatch && catalogMatch.value > 0
        ? catalogMatch.value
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
  99flip PS99 Auto-Deposit & Auto-Withdraw Bot — ULTRA-OPTIMIZED (Zero-Lag Edition)
  --------------------------------------------------------------------------------
  Run this script while logged into your Holder Roblox account (@${cleanHolder}) inside PS99.
  - Ultra Potato Mode: Disables 3D rendering, caps FPS to 5, mutes audio, strips heavy effects.
  - Anti-AFK: Prevents Roblox 20-minute idle kicks automatically.
  - Discord Embeds: Your server posts rich Titanic / Huge / Gargantuan embeds WITH pictures
    automatically (no webhook URL ever exposed inside this script).
  - Auto Manual Fallback: When you close Roblox or shut down your PC, the site automatically
    switches back to Manual Ticket Mode within 45s (or instantly via _G.__99flipStopAutoBot()).
]]

if _G.__99flipAutoBotRunning then
    warn("[99flip AutoBot] Stopping previous instance...")
    _G.__99flipAutoBotRunning = false
    task.wait(1)
end
_G.__99flipAutoBotRunning = true

local CONFIG = {
    API_BASE = "${cleanBase}",
    BOT_SECRET = "${cleanSecret}",
    HOLDER_USERNAME = "${cleanHolder}",

    -- Performance / Anti-Lag Settings (uses ~0-2% GPU on most PCs!)
    ULTRA_POTATO_MODE = true,       -- Turns off 3D rendering + strips particles/shadows/audio
    TARGET_FPS_CAP = 5,             -- 5 FPS is plenty for Mailbox API & keeps CPU near idle
    ANTI_AFK_ENABLED = true,        -- Prevents 20-minute Roblox idle disconnects

    -- Sync Settings
    POLL_INTERVAL_SECONDS = 6,      -- Low-overhead mailbox check every 6s
    HEARTBEAT_INTERVAL_SECONDS = 15,-- Keeps Auto Mode active (offline after 45s -> Manual Mode)
    AUTO_DEPOSIT_ENABLED = true,
    AUTO_WITHDRAW_ENABLED = true,
    MAX_SEEN_CACHE = 400,           -- Prevents RAM growth over multi-day uptime
}

local Players = game:GetService("Players")
local HttpService = game:GetService("HttpService")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")
local Lighting = game:GetService("Lighting")
local SoundService = game:GetService("SoundService")
local VirtualUser = game:GetService("VirtualUser")

local LocalPlayer = Players.LocalPlayer or Players.PlayerAdded:Wait()

local httpRequest = (syn and syn.request)
    or (http and http.request)
    or http_request
    or (fluxus and fluxus.request)
    or request

if not httpRequest then
    error("[99flip AutoBot] Your executor does not support HTTP requests (request / http_request / syn.request).")
end

-- === ULTRA-OPTIMIZED POTATO MODE (Runs once, zero loop overhead) ===
local function enableUltraPotatoMode()
    if not CONFIG.ULTRA_POTATO_MODE then return end

    -- 1. Cap FPS drastically if executor supports setfpscap
    if type(setfpscap) == "function" then
        pcall(setfpscap, CONFIG.TARGET_FPS_CAP)
    end

    -- 2. Disable 3D scene rendering (massive GPU/CPU drop!)
    pcall(function()
        RunService:Set3dRenderingEnabled(false)
    end)

    -- 3. Drop global graphics quality & silence audio
    pcall(function()
        settings().Rendering.QualityLevel = Enum.QualityLevel.Level01
        settings().Rendering.MeshPartDetailLevel = Enum.MeshPartDetailLevel.Level04
    end)
    pcall(function()
        UserSettings():GetService("UserGameSettings").MasterVolume = 0
    end)
    pcall(function()
        SoundService.RespectFilteringEnabled = false
    end)

    -- 4. Disable heavy lighting & post-processing effects
    pcall(function()
        Lighting.GlobalShadows = false
        Lighting.FogEnd = 9e9
        Lighting.Brightness = 0
        for _, child in ipairs(Lighting:GetChildren()) do
            if child:IsA("PostEffect") or child:IsA("Sky") or child:IsA("Atmosphere") then
                child:Destroy()
            end
        end
    end)

    -- 5. Strip Terrain water animations
    pcall(function()
        local terrain = workspace:FindFirstChildOfClass("Terrain")
        if terrain then
            terrain.WaterWaveSize = 0
            terrain.WaterWaveSpeed = 0
            terrain.WaterReflectance = 0
            terrain.WaterTransparency = 0
        end
    end)

    -- 6. Strip particles, trails, beams, fire, smoke & decals once in chunks (no lag spike)
    task.spawn(function()
        local count = 0
        for _, obj in ipairs(workspace:GetDescendants()) do
            if obj:IsA("ParticleEmitter")
                or obj:IsA("Trail")
                or obj:IsA("Beam")
                or obj:IsA("Fire")
                or obj:IsA("Smoke")
                or obj:IsA("Sparkles")
            then
                obj.Enabled = false
            elseif obj:IsA("Decal") or obj:IsA("Texture") then
                obj.Transparency = 1
            elseif obj:IsA("BasePart") then
                obj.Material = Enum.Material.SmoothPlastic
                obj.Reflectance = 0
                obj.CastShadow = false
            end
            count += 1
            if count % 400 == 0 then
                task.wait()
            end
        end
        pcall(function()
            if type(collectgarbage) == "function" then
                collectgarbage("collect")
            end
        end)
    end)

    -- 7. Compact lightweight overlay label so you can tell the bot is alive
    pcall(function()
        local coreGui = game:GetService("CoreGui")
        local existing = coreGui:FindFirstChild("__99flipAutoBotHud")
        if existing then existing:Destroy() end
        local gui = Instance.new("ScreenGui")
        gui.Name = "__99flipAutoBotHud"
        gui.IgnoreGuiInset = true
        gui.ResetOnSpawn = false
        local bg = Instance.new("Frame")
        bg.Size = UDim2.fromScale(1, 1)
        bg.BackgroundColor3 = Color3.fromRGB(6, 10, 18)
        bg.BorderSizePixel = 0
        bg.Parent = gui
        local label = Instance.new("TextLabel")
        label.Size = UDim2.new(1, -40, 0, 90)
        label.Position = UDim2.new(0, 20, 0.5, -45)
        label.BackgroundTransparency = 1
        label.Font = Enum.Font.GothamBold
        label.TextColor3 = Color3.fromRGB(52, 211, 153)
        label.TextSize = 18
        label.TextWrapped = true
        label.Text = "99flip Auto-Deposit Bot ACTIVE (@" .. LocalPlayer.Name .. ")\\n3D Rendering OFF • " .. tostring(CONFIG.TARGET_FPS_CAP) .. " FPS Cap • Close Roblox to return to Manual Mode"
        label.Parent = bg
        gui.Parent = coreGui
    end)
end

enableUltraPotatoMode()

-- === ANTI-AFK (Prevents 20-minute kick) ===
if CONFIG.ANTI_AFK_ENABLED then
    LocalPlayer.Idled:Connect(function()
        pcall(function()
            VirtualUser:CaptureController()
            VirtualUser:ClickButton2(Vector2.new())
        end)
    end)
end

-- === WAIT FOR PS99 MODULES ===
local Library = ReplicatedStorage:WaitForChild("Library", 20)
local Network = require(Library.Client.Network)
local Save = require(Library.Client.Save)

local seenMailIds = {}
local seenOrder = {}

local function markMailSeen(uuid)
    if seenMailIds[uuid] then return end
    seenMailIds[uuid] = true
    table.insert(seenOrder, uuid)
    if #seenOrder > CONFIG.MAX_SEEN_CACHE then
        local oldest = table.remove(seenOrder, 1)
        if oldest then seenMailIds[oldest] = nil end
    end
end

local function apiCall(method, path, bodyTable)
    local payload = {
        Url = CONFIG.API_BASE .. path,
        Method = method,
        Headers = {
            ["Content-Type"] = "application/json",
            ["x-bot-secret"] = CONFIG.BOT_SECRET,
        },
    }
    if bodyTable ~= nil then
        payload.Body = HttpService:JSONEncode(bodyTable)
    end

    local ok, res = pcall(function()
        return httpRequest(payload)
    end)
    if not ok or not res then
        return false, 0, { error = tostring(res) }
    end

    local status = tonumber(res.StatusCode or res.Status) or 0
    local decoded = nil
    if type(res.Body) == "string" and #res.Body > 0 then
        pcall(function()
            decoded = HttpService:JSONDecode(res.Body)
        end)
    end
    return (status >= 200 and status < 300), status, decoded
end

local function parseVariantLabel(pt, sh)
    local parts = {}
    if pt == 1 then
        table.insert(parts, "Golden")
    elseif pt == 2 then
        table.insert(parts, "Rainbow")
    end
    if sh then
        table.insert(parts, "Shiny")
    end
    if #parts == 0 then
        return "Normal"
    end
    return table.concat(parts, " ")
end

local function processMailboxDeposits()
    if not CONFIG.AUTO_DEPOSIT_ENABLED then return end

    local ok, inbox = pcall(function()
        return Network.Invoke("Mailbox: Get")
    end)
    if not ok or type(inbox) ~= "table" then
        return
    end

    local mailList = inbox.Inbox or inbox
    if type(mailList) ~= "table" then return end

    for _, mail in pairs(mailList) do
        local mailUuid = tostring(mail.uuid or mail.UUID or mail.id or "")
        if mailUuid ~= "" and not seenMailIds[mailUuid] then
            local senderName = tostring(mail.Sender or mail.SenderName or mail.From or "")
            local senderId = tonumber(mail.SenderId or mail.FromUserId or 0) or 0
            local diamonds = math.max(0, math.floor(tonumber(mail.Diamonds or mail.Gems or 0) or 0))
            local pets = {}

            if type(mail.Item) == "table" and (mail.ItemType == "Pet" or mail.Category == "Pet") then
                local itemData = mail.Item.data or mail.Item
                table.insert(pets, {
                    name = tostring(itemData.id or itemData.Name or "Unknown Pet"),
                    variant = parseVariantLabel(tonumber(itemData.pt or 0) or 0, itemData.sh == true),
                })
            end

            if (diamonds > 0 or #pets > 0) and (senderName ~= "" or senderId > 0) then
                -- Claim in-game mail first so we never credit an uncollected/invalid gift
                local claimOk, claimRes = pcall(function()
                    return Network.Invoke("Mailbox: Claim", { mailUuid })
                end)

                if claimOk and claimRes ~= false then
                    markMailSeen(mailUuid)
                    local apiOk, status, resp = apiCall("POST", "/api/bot/auto-deposit", {
                        externalId = "mail_" .. mailUuid,
                        robloxId = senderId,
                        robloxUsername = senderName,
                        gemAmount = diamonds,
                        pets = pets,
                        source = "mailbox",
                    })
                    if apiOk then
                        print(string.format("[99flip AutoBot] Credited deposit from @%s (Discord embed sent!)", senderName))
                    else
                        warn(string.format("[99flip AutoBot] Auto-deposit API error (%d) for @%s: %s",
                            status, senderName, tostring(resp and resp.error)))
                    end
                end
            end
        end
    end
end

local function findPetUidForWithdrawal(targetPet)
    local saveData = Save.Get()
    local inv = saveData and saveData.Inventory and saveData.Inventory.Pet
    if type(inv) ~= "table" then return nil end

    local wantFull = string.lower(tostring(targetPet.name or ""))
    for uid, petObj in pairs(inv) do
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

local function processPendingWithdrawals()
    if not CONFIG.AUTO_WITHDRAW_ENABLED then return end

    local ok, _, data = apiCall("GET", "/api/bot/withdrawals/pending")
    if not ok or type(data) ~= "table" or type(data.withdrawals) ~= "table" then
        return
    end

    for _, trade in ipairs(data.withdrawals) do
        if not _G.__99flipAutoBotRunning then break end

        local tradeId = tostring(trade.id or "")
        local targetUser = tostring(trade.robloxUsername or "")
        if tradeId ~= "" and targetUser ~= "" then
            local claimedOk = apiCall("POST", "/api/bot/withdrawals/" .. tradeId .. "/claim", {})
            if claimedOk then
                local sentSuccess = false
                local errReason = "Delivery failed"

                if trade.type == "withdraw_gems" then
                    local amount = math.max(0, math.floor(tonumber(trade.gemAmount) or 0))
                    if amount > 0 then
                        local mailOk, mailRes = pcall(function()
                            return Network.Invoke("Mailbox: Send", targetUser, "99flip Withdrawal #" .. string.sub(tradeId, -6), "Currency", "Diamonds", amount)
                        end)
                        if mailOk and mailRes ~= false then
                            sentSuccess = true
                        else
                            errReason = "Mailbox:Send Diamonds rejected (" .. tostring(mailRes) .. ")"
                        end
                    else
                        errReason = "Invalid gem amount"
                    end
                elseif trade.type == "withdraw_items" and type(trade.items) == "table" then
                    local allSent = true
                    for _, item in ipairs(trade.items) do
                        local petUid = findPetUidForWithdrawal(item)
                        if not petUid then
                            allSent = false
                            errReason = "Holder missing pet: " .. tostring(item.name)
                            break
                        end
                        local mailOk, mailRes = pcall(function()
                            return Network.Invoke("Mailbox: Send", targetUser, "99flip Withdrawal #" .. string.sub(tradeId, -6), "Pet", petUid, 1)
                        end)
                        if not mailOk or mailRes == false then
                            allSent = false
                            errReason = "Mailbox:Send Pet failed for " .. tostring(item.name)
                            break
                        end
                        task.wait(0.8)
                    end
                    sentSuccess = allSent
                end

                if sentSuccess then
                    apiCall("POST", "/api/bot/withdrawals/" .. tradeId .. "/complete", {
                        txRef = "ps99_mail_" .. os.time(),
                    })
                    print(string.format("[99flip AutoBot] Fulfilled withdrawal %s for @%s", tradeId, targetUser))
                else
                    apiCall("POST", "/api/bot/withdrawals/" .. tradeId .. "/fail", {
                        refund = false,
                        reason = errReason,
                    })
                    warn(string.format("[99flip AutoBot] Withdrawal %s re-queued: %s", tradeId, errReason))
                end
            end
        end
    end
end

-- Clean stop helper: switches site straight back to Manual Mode immediately
_G.__99flipStopAutoBot = function()
    _G.__99flipAutoBotRunning = false
    pcall(function()
        apiCall("POST", "/api/bot/offline", { holderUsername = LocalPlayer.Name })
    end)
    pcall(function()
        RunService:Set3dRenderingEnabled(true)
        local gui = game:GetService("CoreGui"):FindFirstChild("__99flipAutoBotHud")
        if gui then gui:Destroy() end
    end)
end

print(string.format("[99flip AutoBot] Ultra-Optimized Bot Started for @%s -> %s", LocalPlayer.Name, CONFIG.API_BASE))
apiCall("POST", "/api/bot/heartbeat", { holderUsername = LocalPlayer.Name })

local lastHeartbeat = os.clock()
while _G.__99flipAutoBotRunning do
    pcall(processMailboxDeposits)
    pcall(processPendingWithdrawals)

    if os.clock() - lastHeartbeat >= CONFIG.HEARTBEAT_INTERVAL_SECONDS then
        lastHeartbeat = os.clock()
        pcall(function()
            apiCall("POST", "/api/bot/heartbeat", { holderUsername = LocalPlayer.Name })
        end)
    end

    task.wait(CONFIG.POLL_INTERVAL_SECONDS)
end

pcall(function()
    apiCall("POST", "/api/bot/offline", { holderUsername = LocalPlayer.Name })
end)
print("[99flip AutoBot] Stopped cleanly — site switched to Manual Mode.")
`;
}

