--[[
  99flip PS99 Auto-Deposit & Auto-Withdraw Bot — ULTRA-OPTIMIZED (Zero-Lag Edition)
  --------------------------------------------------------------------------------
  Recommended: Copy or download the pre-filled version from your
  99flip Owner Panel -> "Trades & Bot" tab so API_BASE and BOT_SECRET are
  filled in automatically.

  - Ultra Potato Mode: Disables 3D rendering, caps FPS to 5, mutes audio, strips heavy effects.
  - Anti-AFK: Prevents Roblox 20-minute idle disconnects.
  - Discord Embeds: Sent automatically by your 99flip server with real PS99 pet pictures
    (Titanic / Huge / Gargantuan) — no webhook URL ever exposed inside this script.
  - Auto Manual Fallback: When you close Roblox or turn off your PC, the site switches
    back to Manual Ticket Mode automatically within 45s (or instantly via _G.__99flipStopAutoBot()).
]]

if _G.__99flipAutoBotRunning then
    warn("[99flip AutoBot] Stopping previous instance...")
    _G.__99flipAutoBotRunning = false
    task.wait(1)
end
_G.__99flipAutoBotRunning = true

local CONFIG = {
    API_BASE = "https://YOUR_99FLIP_SITE_URL",
    BOT_SECRET = "PASTE_YOUR_BOT_SECRET_FROM_OWNER_PANEL",
    HOLDER_USERNAME = "littlechimp_og",

    -- Performance / Anti-Lag Settings
    ULTRA_POTATO_MODE = true,
    TARGET_FPS_CAP = 5,
    ANTI_AFK_ENABLED = true,

    -- Sync Settings
    POLL_INTERVAL_SECONDS = 6,
    HEARTBEAT_INTERVAL_SECONDS = 15,
    AUTO_DEPOSIT_ENABLED = true,
    AUTO_WITHDRAW_ENABLED = true,
    MAX_SEEN_CACHE = 400,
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
    error("[99flip AutoBot] Your executor does not support HTTP requests.")
end

local function enableUltraPotatoMode()
    if not CONFIG.ULTRA_POTATO_MODE then return end
    if type(setfpscap) == "function" then
        pcall(setfpscap, CONFIG.TARGET_FPS_CAP)
    end
    pcall(function() RunService:Set3dRenderingEnabled(false) end)
    pcall(function()
        settings().Rendering.QualityLevel = Enum.QualityLevel.Level01
        settings().Rendering.MeshPartDetailLevel = Enum.MeshPartDetailLevel.Level04
    end)
    pcall(function() UserSettings():GetService("UserGameSettings").MasterVolume = 0 end)
    pcall(function() SoundService.RespectFilteringEnabled = false end)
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
    pcall(function()
        local terrain = workspace:FindFirstChildOfClass("Terrain")
        if terrain then
            terrain.WaterWaveSize = 0
            terrain.WaterWaveSpeed = 0
            terrain.WaterReflectance = 0
            terrain.WaterTransparency = 0
        end
    end)
    task.spawn(function()
        local count = 0
        for _, obj in ipairs(workspace:GetDescendants()) do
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
        pcall(function()
            if type(collectgarbage) == "function" then collectgarbage("collect") end
        end)
    end)
end

enableUltraPotatoMode()

if CONFIG.ANTI_AFK_ENABLED then
    LocalPlayer.Idled:Connect(function()
        pcall(function()
            VirtualUser:CaptureController()
            VirtualUser:ClickButton2(Vector2.new())
        end)
    end)
end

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
        Url = CONFIG.API_BASE:gsub("/+$", "") .. path,
        Method = method,
        Headers = {
            ["Content-Type"] = "application/json",
            ["x-bot-secret"] = CONFIG.BOT_SECRET,
        },
    }
    if bodyTable ~= nil then
        payload.Body = HttpService:JSONEncode(bodyTable)
    end
    local ok, res = pcall(function() return httpRequest(payload) end)
    if not ok or not res then return false, 0, { error = tostring(res) } end
    local status = tonumber(res.StatusCode or res.Status) or 0
    local decoded = nil
    if type(res.Body) == "string" and #res.Body > 0 then
        pcall(function() decoded = HttpService:JSONDecode(res.Body) end)
    end
    return (status >= 200 and status < 300), status, decoded
end

local function parseVariantLabel(pt, sh)
    local parts = {}
    if pt == 1 then table.insert(parts, "Golden") elseif pt == 2 then table.insert(parts, "Rainbow") end
    if sh then table.insert(parts, "Shiny") end
    return #parts == 0 and "Normal" or table.concat(parts, " ")
end

local function processMailboxDeposits()
    if not CONFIG.AUTO_DEPOSIT_ENABLED then return end
    local ok, inbox = pcall(function() return Network.Invoke("Mailbox: Get") end)
    if not ok or type(inbox) ~= "table" then return end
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
                local claimOk, claimRes = pcall(function()
                    return Network.Invoke("Mailbox: Claim", { mailUuid })
                end)
                if claimOk and claimRes ~= false then
                    markMailSeen(mailUuid)
                    apiCall("POST", "/api/bot/auto-deposit", {
                        externalId = "mail_" .. mailUuid,
                        robloxId = senderId,
                        robloxUsername = senderName,
                        gemAmount = diamonds,
                        pets = pets,
                        source = "mailbox",
                    })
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
    if not ok or type(data) ~= "table" or type(data.withdrawals) ~= "table" then return end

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
                        if mailOk and mailRes ~= false then sentSuccess = true else errReason = tostring(mailRes) end
                    end
                elseif trade.type == "withdraw_items" and type(trade.items) == "table" then
                    local allSent = true
                    for _, item in ipairs(trade.items) do
                        local petUid = findPetUidForWithdrawal(item)
                        if not petUid then
                            allSent = false
                            errReason = "Missing pet: " .. tostring(item.name)
                            break
                        end
                        local mailOk, mailRes = pcall(function()
                            return Network.Invoke("Mailbox: Send", targetUser, "99flip Withdrawal #" .. string.sub(tradeId, -6), "Pet", petUid, 1)
                        end)
                        if not mailOk or mailRes == false then
                            allSent = false
                            errReason = "Mailbox send failed"
                            break
                        end
                        task.wait(0.8)
                    end
                    sentSuccess = allSent
                end
                if sentSuccess then
                    apiCall("POST", "/api/bot/withdrawals/" .. tradeId .. "/complete", { txRef = "ps99_mail_" .. os.time() })
                else
                    apiCall("POST", "/api/bot/withdrawals/" .. tradeId .. "/fail", { refund = false, reason = errReason })
                end
            end
        end
    end
end

_G.__99flipStopAutoBot = function()
    _G.__99flipAutoBotRunning = false
    pcall(function() apiCall("POST", "/api/bot/offline", { holderUsername = LocalPlayer.Name }) end)
    pcall(function() RunService:Set3dRenderingEnabled(true) end)
end

apiCall("POST", "/api/bot/heartbeat", { holderUsername = LocalPlayer.Name })
local lastHeartbeat = os.clock()
while _G.__99flipAutoBotRunning do
    pcall(processMailboxDeposits)
    pcall(processPendingWithdrawals)
    if os.clock() - lastHeartbeat >= CONFIG.HEARTBEAT_INTERVAL_SECONDS then
        lastHeartbeat = os.clock()
        pcall(function() apiCall("POST", "/api/bot/heartbeat", { holderUsername = LocalPlayer.Name }) end)
    end
    task.wait(CONFIG.POLL_INTERVAL_SECONDS)
end
pcall(function() apiCall("POST", "/api/bot/offline", { holderUsername = LocalPlayer.Name }) end)
