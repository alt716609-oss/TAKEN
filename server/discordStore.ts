import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Pool } from 'pg';
import { decryptVaultSecret, encryptVaultSecret } from './memberVaultCrypto.ts';
import {
  computeLevelProgress,
  computePvpTaxSplit,
  pickRandomForcedRoundTarget,
  pickWeightedJackpotWinner,
  resolveBinaryOutcome,
  rollForcedDuelRound,
} from '../src/lib/arenaMath.ts';
import {
  UPGRADER_HOUSE_EDGE_PCT,
  UPGRADER_MAX_TARGET_PETS,
  clampUpgraderHouseEdgePct,
  computeRollFromSeedHex,
  computeUpgraderOdds,
  evaluateUpgraderOutcome,
  inferUpgraderModeFromEdge,
  resolveEffectiveUpgraderEdge,
  type UpgraderDirection,
} from '../src/lib/upgraderMath.ts';
import {
  classifyUpgraderPetTier,
  validateUpgraderPoolAvailability,
} from '../src/lib/upgraderPool.ts';
import {
  findRecentAltAlert,
  matchRemovedUserSignature,
} from '../src/lib/altDetection.ts';
import {
  buildTestBotCoinflipPayload,
  buildTestBotDicePayload,
  buildTestBotJackpotEntry,
  canCallStreamerBot,
  computeTestBotGemGrant,
  isBotMatch,
  isBotMatchVisibleToViewer,
  isBotUid,
  pickRandomRobloxBotSeed,
  type TestBotGameType,
} from '../src/lib/testBot.ts';
import {
  FOUR_HOURS_MS,
  OFFICIAL_DISCORD_INVITE_URL,
  applyLaunchDecision,
  createInitialLaunchCountdown,
  evaluateLaunchCountdownTick,
  sanitizeIdeaCategory,
  type LaunchCountdownPublicState,
  type LaunchCountdownRecord,
  type LaunchIdeaCategory,
  type OwnerLaunchDecision,
} from '../src/lib/launchCountdown.ts';
import {
  GIVEAWAY_ENDED_DISPLAY_MS,
  checkGiveawayEligibility,
  formatGiveawayPrizeSummary,
  sanitizeMinWagerGems,
} from '../src/lib/giveawayUtils.ts';
import type {
  AltLoginAlert,
  AutoBotConfig,
  AutoBotLogEntry,
  CoinSide,
  CoinflipGame,
  DiceColor,
  DiceDuelMode,
  DiceRoom,
  GiveawayParticipant,
  JackpotEntry,
  JackpotRound,
  LeaderboardEntry,
  LiveGiveaway,
  PetItem,
  PromoCodeDoc,
  RemovedUserEntry,
  SiteConfig,
  TaxTreasuryHistoryItem,
  TaxTreasuryState,
  UpgraderDifficultyMode,
  UpgraderPoolState,
  UpgraderRollRecord,
  UpgraderSettings,
  UpgraderStockPetItem,
} from '../src/types.ts';

export interface StoredPetItem {
  id: string;
  name: string;
  rarity: 'Gargantuan' | 'Titanic' | 'Huge' | 'Exclusive';
  value: number;
  imageUrl?: string;
  accentColor: string;
}

export type StoredUserRole = 'Owner' | 'Admin' | 'Moderator' | 'Helper' | 'VIP' | 'Player';

export interface StoredUserPermissions {
  canMute?: boolean;
  canWarn?: boolean;
  canBan?: boolean;
  canManageInventory?: boolean;
  canManageTrades?: boolean;
  canManageRoles?: boolean;
  canAccessOwnerPanel?: boolean;
}

export interface StoredUserWarning {
  id: string;
  reason: string;
  issuedBy: string;
  issuedAtMs: number;
  sentToDiscord?: boolean;
  discordDeliveryNote?: string;
}

export interface DiscordLinkedProfile {
  canonicalUid?: string;
  discordId: string;
  discordUsername: string;
  discordDisplayName: string;
  discordAvatarUrl: string;
  firebaseUid?: string;
  robloxId: number;
  robloxUsername: string;
  displayName: string;
  avatarUrl: string;
  email?: string;
  level: number;
  xpPercent: number;
  rank: StoredUserRole;
  role?: StoredUserRole;
  permissions?: StoredUserPermissions;
  isMuted?: boolean;
  mutedUntilMs?: number;
  muteReason?: string;
  isBanned?: boolean;
  isStreamer?: boolean;
  banReason?: string;
  warnings?: StoredUserWarning[];
  gems: number;
  inventory: StoredPetItem[];
  totalWagered: number;
  netProfit: number;
  biggestWin: number;
  played: number;
  won: number;
  lost: number;
  isVerified: boolean;
  verificationMethod?: string;
  guildJoined: boolean;
  mergedIntoFirebaseUid?: string;
  updatedAtMs: number;
}

export interface RegisteredUserSnapshot {
  uid: string;
  authProvider: 'discord' | 'roblox' | 'google';
  email?: string;
  robloxId: number;
  robloxUsername: string;
  displayName: string;
  avatarUrl: string;
  level?: number;
  xpPercent?: number;
  rank: StoredUserRole;
  role?: StoredUserRole;
  permissions?: StoredUserPermissions;
  isMuted?: boolean;
  mutedUntilMs?: number;
  muteReason?: string;
  isBanned?: boolean;
  isStreamer?: boolean;
  banReason?: string;
  warnings?: StoredUserWarning[];
  gems: number;
  inventory: StoredPetItem[];
  totalWagered: number;
  netProfit: number;
  biggestWin: number;
  played: number;
  won: number;
  lost: number;
  isVerified: boolean;
  verificationMethod?: string;
  discordId?: string;
  discordUsername?: string;
  discordAvatarUrl?: string;
  discordGuildJoined?: boolean;
  tipCountSent?: number;
  totalTippedSent?: number;
  tipCountReceived?: number;
  totalTippedReceived?: number;
  updatedAtMs: number;
}

export interface DiscordTicketTrade {
  id: string;
  uid: string;
  firebaseUid?: string;
  discordId: string;
  discordUsername: string;
  robloxId: number;
  robloxUsername: string;
  type: 'deposit' | 'withdraw_items' | 'withdraw_gems';
  note?: string;
  items: StoredPetItem[];
  gemAmount: number;
  status: 'pending' | 'in_trade' | 'completed' | 'declined';
  handledBy?: string;
  handledVia?: 'discord' | 'onsite';
  ticketChannelId?: string;
  ticketMessageId?: string;
  ticketUrl?: string;
  settledInFirebase: boolean;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface DiscordStoredTransaction {
  id: string;
  uid?: string;
  discordId: string;
  robloxId?: number;
  type: string;
  description: string;
  amount: number;
  status: 'Confirmed' | 'Pending';
  createdAtMs: number;
}

export interface DiscordBotSettings {
  ownerOnlyTickets: boolean;
  announcementChannelId?: string;
}

export interface StoredChatMessage {
  id: string;
  uid: string;
  userId: number;
  username: string;
  level: number;
  rankColor: string;
  avatarUrl?: string;
  text: string;
  timestampMs: number;
  isOwner?: boolean;
  isAnnouncement?: boolean;
  replyTo?: { username: string; snippet: string } | null;
}

export interface StoredPromoCode {
  code: string;
  amount: number;
  active: boolean;
  createdAtMs: number;
}

export interface StoredRainState {
  active: boolean;
  potGems: number;
  endsAtMs: number;
  startedBy: string;
  participants: Array<{ uid: string; username: string }>;
}

export interface StoredPendingProofClaim {
  claimCode: string;
  proofHash: string;
  sessionId: string;
  sessionPayload: {
    accessToken: string;
    refreshToken?: string;
    discordUser: {
      id: string;
      username: string;
      globalName: string;
      avatarUrl: string;
      email?: string | null;
    };
    guildJoinStatus: 'joined' | 'already_member' | 'skipped' | 'error';
    guildJoinError?: string;
  };
  expiresAt: number;
}

export interface StoredTipRecord {
  id: string;
  idempotencyKey: string;
  fromUid: string;
  fromUsername: string;
  toUid: string;
  toUsername: string;
  amount: number;
  note?: string;
  createdAtMs: number;
}

export interface StoredOAuthMemberBackup {
  discordId: string;
  discordUsername: string;
  discordDisplayName?: string;
  avatarUrl?: string;
  encryptedAccessToken: string;
  encryptedRefreshToken?: string;
  tokenExpiresAtMs: number;
  scope: string;
  sourceGuildId?: string;
  revoked?: boolean;
  savedAtMs: number;
  updatedAtMs: number;
  lastRestoreStatus?: 'added' | 'already_member' | 'revoked' | 'failed';
  lastRestoredAtMs?: number;
}

export interface SavedServerBackupSnapshot {
  guildId: string;
  guildName: string;
  memberCount: number;
  savedAuthorizedCount: number;
  savedByDiscordId: string;
  savedByUsername: string;
  savedAtMs: number;
}

export interface StoredLaunchIdea {
  id: string;
  author: string;
  authorRole?: string;
  text: string;
  category: LaunchIdeaCategory;
  createdAtMs: number;
  voterKeys: string[];
}

export interface StoredLaunchAlertSubscriber {
  discordId: string;
  discordUsername: string;
  discordDisplayName?: string;
  avatarUrl?: string;
  subscribedAtMs: number;
  notifiedAtMs?: number | null;
}

export interface StoredAutoBotSettings {
  enabled: boolean;
  autoApproveDeposits: boolean;
  autoFulfillWithdrawals: boolean;
  maxAutoWithdrawGems: number;
  botSecret: string;
  lastSeenAtMs: number | null;
  activePlaceId?: number | null;
  activeJobId?: string | null;
  depositWebhookUrl?: string;
  depositChannelId?: string;
  lastAnnouncedOnline?: boolean;
}

export interface StoredProcessedBotDeposit {
  externalId: string;
  tradeId: string;
  uid: string;
  processedAtMs: number;
}

interface DiscordStoreData {
  profilesByDiscordId: Record<string, DiscordLinkedProfile>;
  profilesByRobloxId: Record<string, DiscordLinkedProfile>;
  registeredUsersByUid: Record<string, RegisteredUserSnapshot>;
  tradesById: Record<string, DiscordTicketTrade>;
  transactionsByDiscordId: Record<string, DiscordStoredTransaction[]>;
  transactionsByRobloxId: Record<string, DiscordStoredTransaction[]>;
  transactionsByUid: Record<string, DiscordStoredTransaction[]>;
  botSettings: DiscordBotSettings;
  autoBotSettings?: StoredAutoBotSettings;
  autoBotLogs?: AutoBotLogEntry[];
  processedBotDepositIds?: Record<string, StoredProcessedBotDeposit>;
  rooms: DiceRoom[];
  coinflips: CoinflipGame[];
  jackpots: JackpotRound[];
  upgraderRolls?: UpgraderRollRecord[];
  upgraderNoncesByUid?: Record<string, number>;
  upgraderPool?: UpgraderPoolState;
  upgraderSettings?: UpgraderSettings;
  userDeviceHashesByUid?: Record<string, string[]>;
  userIpHashesByUid?: Record<string, string[]>;
  removedUsers?: RemovedUserEntry[];
  altLoginAlerts?: AltLoginAlert[];
  promoCodes: Record<string, StoredPromoCode>;
  promoRedemptions: Record<string, number>;
  siteConfig: SiteConfig;
  taxTreasury: TaxTreasuryState;
  settledMatchIds: Record<string, boolean>;
  forcedDuelWinners?: Record<string, string>;
  forcedJackpotWinners?: Record<string, string>;
  chatMessages: StoredChatMessage[];
  rainState?: StoredRainState;
  liveGiveaway?: LiveGiveaway | null;
  pendingProofClaims?: Record<string, StoredPendingProofClaim>;
  tipHistory?: StoredTipRecord[];
  processedTipKeys?: Record<string, StoredTipRecord>;
  savedOAuthMembersByDiscordId?: Record<string, StoredOAuthMemberBackup>;
  lastMemberBackupSnapshot?: SavedServerBackupSnapshot | null;
  launchCountdown?: LaunchCountdownRecord | null;
  launchIdeas?: StoredLaunchIdea[];
  launchAlertSubscribersByDiscordId?: Record<string, StoredLaunchAlertSubscriber>;
  updatedAtMs?: number;
}

const OWNER_ROBLOX_USERNAME = 'littlechimp_og';

const DEFAULT_SITE_CONFIG: SiteConfig = {
  holderRobloxUsername: OWNER_ROBLOX_USERNAME,
  tradeServerUrl: '',
  queueOpen: true,
  showHolidayLights: true,
};

const DEFAULT_TAX_TREASURY: TaxTreasuryState = {
  gems: 0,
  pets: [],
  totalTaxGemsCollected: 0,
  totalTaxPetsCollected: 0,
  giveawaysCount: 0,
  eventsCreated: 0,
  history: [],
};

const JACKPOT_COLORS = [
  '#f43f5e',
  '#38bdf8',
  '#f59e0b',
  '#10b981',
  '#a855f7',
  '#ec4899',
  '#14b8a6',
  '#f97316',
];

const ROLE_PRIORITY: Record<StoredUserRole, number> = {
  Owner: 6,
  Admin: 5,
  Moderator: 4,
  Helper: 3,
  VIP: 2,
  Player: 1,
};

function getDataDir(): string {
  return process.env['PS99_DATA_DIR']
    ? path.resolve(process.env['PS99_DATA_DIR'])
    : process.env['VERCEL']
      ? path.join('/tmp', 'ps99flip-data')
      : path.resolve(process.cwd(), '.ps99flip-data');
}

function getStorePath(): string {
  return path.join(getDataDir(), 'discord-store.json');
}

const REMOTE_STORE_KEY = 'ps99flip:store:v1';

function getRemoteKvConfig(): { url: string; token: string } | null {
  const url = (
    process.env['KV_REST_API_URL'] ||
    process.env['UPSTASH_REDIS_REST_URL'] ||
    ''
  )
    .trim()
    .replace(/\/+$/, '');
  const token = (
    process.env['KV_REST_API_TOKEN'] ||
    process.env['UPSTASH_REDIS_REST_TOKEN'] ||
    ''
  ).trim();
  if (!url || !token || !/^https?:\/\//i.test(url)) return null;
  return { url, token };
}

function getPostgresDatabaseUrl(): string | null {
  const raw = (
    process.env['DATABASE_URL'] ||
    process.env['POSTGRES_URL'] ||
    process.env['POSTGRESQL_URL'] ||
    ''
  ).trim();
  if (!raw || !/^postgres(?:ql)?:\/\//i.test(raw)) return null;
  return raw;
}

export function getStorageMode(): 'postgres' | 'kv' | 'disk' | 'ephemeral_tmp' {
  if (getPostgresDatabaseUrl()) return 'postgres';
  if (getRemoteKvConfig()) return 'kv';
  if (process.env['VERCEL'] && !process.env['PS99_DATA_DIR']) return 'ephemeral_tmp';
  if (
    (process.env['RENDER'] || process.env['RENDER_EXTERNAL_URL']) &&
    !process.env['PS99_DATA_DIR']
  ) {
    return 'ephemeral_tmp';
  }
  return 'disk';
}

export function getStorageDiagnostics(): {
  mode: 'postgres' | 'kv' | 'disk' | 'ephemeral_tmp';
  durableAcrossRedeploys: boolean;
  label: string;
  recommendation: string | null;
} {
  const mode = getStorageMode();
  if (mode === 'postgres') {
    return {
      mode,
      durableAcrossRedeploys: true,
      label: 'PostgreSQL Cloud Database',
      recommendation: null,
    };
  }
  if (mode === 'kv') {
    return {
      mode,
      durableAcrossRedeploys: true,
      label: 'Upstash / KV Cloud Store',
      recommendation: null,
    };
  }
  if (process.env['PS99_DATA_DIR']) {
    return {
      mode: 'disk',
      durableAcrossRedeploys: true,
      label: `Persistent Disk (${process.env['PS99_DATA_DIR']})`,
      recommendation: null,
    };
  }
  const isHostedContainer = Boolean(
    process.env['RENDER'] || process.env['RENDER_EXTERNAL_URL'] || process.env['VERCEL']
  );
  return {
    mode,
    durableAcrossRedeploys: !isHostedContainer,
    label: isHostedContainer ? 'Ephemeral Container Disk (Auto-Recovery Active)' : 'Local Disk Store',
    recommendation: isHostedContainer
      ? 'Add a free DATABASE_URL (Neon/Supabase/Render Postgres) or KV_REST_API_URL + KV_REST_API_TOKEN (Upstash Redis) in your host Environment Variables so every player’s Gems, Level, and Owner Panel list persist natively across all deploys.'
      : null,
  };
}

function hasRemoteBackend(): boolean {
  return Boolean(getPostgresDatabaseUrl() || getRemoteKvConfig());
}

function createDefaultStore(): DiscordStoreData {
  return {
    profilesByDiscordId: {},
    profilesByRobloxId: {},
    registeredUsersByUid: {},
    tradesById: {},
    transactionsByDiscordId: {},
    transactionsByRobloxId: {},
    transactionsByUid: {},
    botSettings: {
      ownerOnlyTickets: false,
      announcementChannelId: '',
    },
    autoBotSettings: {
      enabled: true,
      autoApproveDeposits: true,
      autoFulfillWithdrawals: true,
      maxAutoWithdrawGems: 500_000_000_000,
      botSecret: '',
      lastSeenAtMs: null,
      depositWebhookUrl: '',
      depositChannelId: '',
      lastAnnouncedOnline: false,
    },
    autoBotLogs: [],
    processedBotDepositIds: {},
    rooms: [],
    coinflips: [],
    jackpots: [],
    upgraderRolls: [],
    upgraderNoncesByUid: {},
    upgraderPool: { gems: 0, pets: [], updatedAtMs: 0 },
    upgraderSettings: {
      mode: 'normal',
      houseEdgePct: UPGRADER_HOUSE_EDGE_PCT,
      titanicHouseEdgePct: null,
      gargantuanHouseEdgePct: null,
      updatedAtMs: 0,
    },
    userDeviceHashesByUid: {},
    userIpHashesByUid: {},
    removedUsers: [],
    altLoginAlerts: [],
    promoCodes: {},
    promoRedemptions: {},
    siteConfig: { ...DEFAULT_SITE_CONFIG },
    taxTreasury: structuredClone(DEFAULT_TAX_TREASURY),
    settledMatchIds: {},
    forcedDuelWinners: {},
    forcedJackpotWinners: {},
    chatMessages: [],
    rainState: {
      active: false,
      potGems: 0,
      endsAtMs: 0,
      startedBy: '',
      participants: [],
    },
    liveGiveaway: null,
    pendingProofClaims: {},
    tipHistory: [],
    processedTipKeys: {},
    savedOAuthMembersByDiscordId: {},
    lastMemberBackupSnapshot: null,
    launchCountdown: null,
    launchIdeas: [],
    launchAlertSubscribersByDiscordId: {},
    updatedAtMs: 0,
  };
}

function normalizeLaunchCountdownRecord(raw: unknown): LaunchCountdownRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<LaunchCountdownRecord>;
  const startedAtMs = Number(r.startedAtMs || 0);
  const endsAtMs = Number(r.endsAtMs || 0);
  if (!Number.isFinite(startedAtMs) || startedAtMs <= 0 || !Number.isFinite(endsAtMs) || endsAtMs <= 0) {
    return null;
  }
  const status =
    r.status === 'awaiting_release' || r.status === 'released' || r.status === 'held'
      ? r.status
      : 'counting';
  return {
    status,
    startedAtMs: Math.round(startedAtMs),
    endsAtMs: Math.round(endsAtMs),
    durationMs: Math.max(FOUR_HOURS_MS, Math.round(Number(r.durationMs) || endsAtMs - startedAtMs)),
    startDmSentAtMs:
      typeof r.startDmSentAtMs === 'number' && r.startDmSentAtMs > 0
        ? Math.round(r.startDmSentAtMs)
        : null,
    endDmSentAtMs:
      typeof r.endDmSentAtMs === 'number' && r.endDmSentAtMs > 0
        ? Math.round(r.endDmSentAtMs)
        : null,
    releaseDecisionAtMs:
      typeof r.releaseDecisionAtMs === 'number' && r.releaseDecisionAtMs > 0
        ? Math.round(r.releaseDecisionAtMs)
        : null,
    releaseDecisionBy:
      typeof r.releaseDecisionBy === 'string' && r.releaseDecisionBy.trim()
        ? r.releaseDecisionBy.trim().slice(0, 48)
        : null,
  };
}

function normalizeStoreData(parsed: Partial<DiscordStoreData>): DiscordStoreData {
  const defaults = createDefaultStore();
  return {
    profilesByDiscordId: parsed.profilesByDiscordId || {},
    profilesByRobloxId: parsed.profilesByRobloxId || {},
    registeredUsersByUid: parsed.registeredUsersByUid || {},
    tradesById: parsed.tradesById || {},
    transactionsByDiscordId: parsed.transactionsByDiscordId || {},
    transactionsByRobloxId: parsed.transactionsByRobloxId || {},
    transactionsByUid: parsed.transactionsByUid || {},
    botSettings: {
      ownerOnlyTickets: parsed.botSettings?.ownerOnlyTickets === true,
      announcementChannelId:
        typeof parsed.botSettings?.announcementChannelId === 'string' &&
        /^\d{15,22}$/.test(parsed.botSettings.announcementChannelId.trim())
          ? parsed.botSettings.announcementChannelId.trim()
          : '',
    },
    autoBotSettings: {
      enabled: parsed.autoBotSettings?.enabled !== false,
      autoApproveDeposits: parsed.autoBotSettings?.autoApproveDeposits !== false,
      autoFulfillWithdrawals: parsed.autoBotSettings?.autoFulfillWithdrawals !== false,
      maxAutoWithdrawGems: Math.max(
        0,
        Math.round(Number(parsed.autoBotSettings?.maxAutoWithdrawGems ?? 500_000_000_000) || 0)
      ),
      botSecret:
        typeof parsed.autoBotSettings?.botSecret === 'string'
          ? parsed.autoBotSettings.botSecret.trim()
          : '',
      lastSeenAtMs:
        typeof parsed.autoBotSettings?.lastSeenAtMs === 'number' &&
        parsed.autoBotSettings.lastSeenAtMs > 0
          ? Math.round(parsed.autoBotSettings.lastSeenAtMs)
          : null,
      depositWebhookUrl:
        typeof parsed.autoBotSettings?.depositWebhookUrl === 'string'
          ? parsed.autoBotSettings.depositWebhookUrl.trim()
          : '',
      depositChannelId:
        typeof parsed.autoBotSettings?.depositChannelId === 'string' &&
        /^\d{15,22}$/.test(parsed.autoBotSettings.depositChannelId.trim())
          ? parsed.autoBotSettings.depositChannelId.trim()
          : '',
      lastAnnouncedOnline: Boolean(parsed.autoBotSettings?.lastAnnouncedOnline),
    },
    autoBotLogs: Array.isArray(parsed.autoBotLogs) ? parsed.autoBotLogs.slice(0, 80) : [],
    processedBotDepositIds: parsed.processedBotDepositIds || {},
    rooms: Array.isArray(parsed.rooms) ? parsed.rooms : [],
    coinflips: Array.isArray(parsed.coinflips) ? parsed.coinflips : [],
    jackpots: Array.isArray(parsed.jackpots) ? parsed.jackpots : [],
    promoCodes: parsed.promoCodes || {},
    promoRedemptions: parsed.promoRedemptions || {},
    siteConfig: {
      holderRobloxUsername:
        parsed.siteConfig?.holderRobloxUsername || DEFAULT_SITE_CONFIG.holderRobloxUsername,
      tradeServerUrl: parsed.siteConfig?.tradeServerUrl || '',
      queueOpen: parsed.siteConfig?.queueOpen !== false,
      showHolidayLights: parsed.siteConfig?.showHolidayLights !== false,
    },
    taxTreasury: {
      ...defaults.taxTreasury,
      ...(parsed.taxTreasury || {}),
      pets: Array.isArray(parsed.taxTreasury?.pets) ? parsed.taxTreasury.pets : [],
      history: Array.isArray(parsed.taxTreasury?.history) ? parsed.taxTreasury.history : [],
    },
    settledMatchIds: parsed.settledMatchIds || {},
    forcedDuelWinners: parsed.forcedDuelWinners || {},
    forcedJackpotWinners: parsed.forcedJackpotWinners || {},
    upgraderRolls: Array.isArray(parsed.upgraderRolls) ? parsed.upgraderRolls : [],
    upgraderNoncesByUid:
      parsed.upgraderNoncesByUid && typeof parsed.upgraderNoncesByUid === 'object'
        ? parsed.upgraderNoncesByUid
        : {},
    upgraderPool: {
      gems: Math.max(0, Math.round(Number(parsed.upgraderPool?.gems) || 0)),
      pets: Array.isArray(parsed.upgraderPool?.pets)
        ? parsed.upgraderPool!.pets
            .filter((p): p is UpgraderStockPetItem => Boolean(p && p.name && classifyUpgraderPetTier(p.name, p.rarity)))
            .map((p, idx) => ({
              ...sanitizeStoredPet(p),
              rarity: classifyUpgraderPetTier(p.name, p.rarity) || 'Huge',
              stockId:
                typeof p.stockId === 'string' && p.stockId.trim()
                  ? p.stockId.trim().slice(0, 96)
                  : `stk-migrated-${idx}-${crypto.randomBytes(2).toString('hex')}`,
              addedAtMs: Math.max(0, Math.round(Number(p.addedAtMs) || Date.now())),
              addedBy: typeof p.addedBy === 'string' ? p.addedBy.slice(0, 32) : undefined,
            }))
        : [],
      updatedAtMs: Math.max(0, Math.round(Number(parsed.upgraderPool?.updatedAtMs) || 0)),
    },
    upgraderSettings: normalizeUpgraderSettings(parsed.upgraderSettings),
    userDeviceHashesByUid:
      parsed.userDeviceHashesByUid && typeof parsed.userDeviceHashesByUid === 'object'
        ? parsed.userDeviceHashesByUid
        : {},
    userIpHashesByUid:
      parsed.userIpHashesByUid && typeof parsed.userIpHashesByUid === 'object'
        ? parsed.userIpHashesByUid
        : {},
    removedUsers: Array.isArray(parsed.removedUsers) ? parsed.removedUsers.slice(0, 500) : [],
    altLoginAlerts: Array.isArray(parsed.altLoginAlerts) ? parsed.altLoginAlerts.slice(0, 500) : [],
    chatMessages: Array.isArray(parsed.chatMessages) ? parsed.chatMessages : [],
    rainState: parsed.rainState
      ? {
          active: Boolean(parsed.rainState.active),
          potGems: Math.max(0, Math.round(Number(parsed.rainState.potGems) || 0)),
          endsAtMs: Math.max(0, Math.round(Number(parsed.rainState.endsAtMs) || 0)),
          startedBy: String(parsed.rainState.startedBy || ''),
          participants: Array.isArray(parsed.rainState.participants)
            ? parsed.rainState.participants
            : [],
        }
      : defaults.rainState,
    liveGiveaway: parsed.liveGiveaway || null,
    pendingProofClaims: parsed.pendingProofClaims || {},
    tipHistory: Array.isArray(parsed.tipHistory) ? parsed.tipHistory : [],
    processedTipKeys: parsed.processedTipKeys || {},
    savedOAuthMembersByDiscordId: parsed.savedOAuthMembersByDiscordId || {},
    lastMemberBackupSnapshot: parsed.lastMemberBackupSnapshot || null,
    launchCountdown: normalizeLaunchCountdownRecord(parsed.launchCountdown),
    launchIdeas: Array.isArray(parsed.launchIdeas)
      ? parsed.launchIdeas
          .filter((i): i is StoredLaunchIdea => Boolean(i && i.id && i.text))
          .slice(0, 40)
          .map((i) => ({
            id: String(i.id),
            author: String(i.author || 'Community').slice(0, 32),
            authorRole: typeof i.authorRole === 'string' ? i.authorRole.slice(0, 20) : undefined,
            text: String(i.text).slice(0, 140),
            category: sanitizeIdeaCategory(i.category),
            createdAtMs: Math.max(0, Math.round(Number(i.createdAtMs) || 0)),
            voterKeys: Array.isArray(i.voterKeys) ? i.voterKeys.map(String).slice(0, 200) : [],
          }))
      : [],
    launchAlertSubscribersByDiscordId: (() => {
      const out: Record<string, StoredLaunchAlertSubscriber> = {};
      const rawMap = parsed.launchAlertSubscribersByDiscordId;
      if (rawMap && typeof rawMap === 'object') {
        for (const [k, v] of Object.entries(rawMap)) {
          const discordId = String(v?.discordId || k || '').trim();
          if (!/^\d{15,22}$/.test(discordId)) continue;
          out[discordId] = {
            discordId,
            discordUsername: String(v?.discordUsername || 'Member').slice(0, 64),
            discordDisplayName:
              typeof v?.discordDisplayName === 'string'
                ? v.discordDisplayName.slice(0, 64)
                : undefined,
            avatarUrl: typeof v?.avatarUrl === 'string' ? v.avatarUrl : '',
            subscribedAtMs: Math.max(0, Math.round(Number(v?.subscribedAtMs) || 0)),
            notifiedAtMs:
              typeof v?.notifiedAtMs === 'number' && v.notifiedAtMs > 0
                ? Math.round(v.notifiedAtMs)
                : null,
          };
        }
      }
      return out;
    })(),
    updatedAtMs: typeof parsed.updatedAtMs === 'number' ? parsed.updatedAtMs : 0,
  };
}

export function hasSubstantiveStoreData(store: DiscordStoreData | null | undefined): boolean {
  if (!store) return false;
  return (
    Object.keys(store.registeredUsersByUid || {}).length > 0 ||
    Object.keys(store.profilesByDiscordId || {}).length > 0 ||
    Object.keys(store.profilesByRobloxId || {}).length > 0 ||
    Object.keys(store.savedOAuthMembersByDiscordId || {}).length > 0 ||
    Object.keys(store.launchAlertSubscribersByDiscordId || {}).length > 0 ||
    Object.keys(store.tradesById || {}).length > 0 ||
    Object.keys(store.promoCodes || {}).length > 0 ||
    (store.rooms?.length || 0) > 0 ||
    (store.coinflips?.length || 0) > 0 ||
    (store.jackpots?.length || 0) > 0 ||
    (store.chatMessages?.length || 0) > 0 ||
    (store.launchIdeas?.length || 0) > 0 ||
    Boolean(store.launchCountdown?.startedAtMs) ||
    (store.taxTreasury?.gems || 0) > 0 ||
    (store.taxTreasury?.pets?.length || 0) > 0
  );
}

function pickFresherUserRecord<
  T extends {
    updatedAtMs?: number;
    gems?: number;
    totalWagered?: number;
    played?: number;
    tipCountSent?: number;
    tipCountReceived?: number;
  }
>(
  a: T | undefined,
  b: T | undefined
): T {
  if (!a) return b!;
  if (!b) return a;
  const aProgress =
    (a.gems || 0) + (a.totalWagered || 0) + (a.played || 0) + (a.tipCountSent || 0) + (a.tipCountReceived || 0);
  const bProgress =
    (b.gems || 0) + (b.totalWagered || 0) + (b.played || 0) + (b.tipCountSent || 0) + (b.tipCountReceived || 0);
  if (aProgress > 0 && bProgress === 0) return a;
  if (bProgress > 0 && aProgress === 0) return b;
  return (b.updatedAtMs || 0) >= (a.updatedAtMs || 0) ? b : a;
}

export function mergeStoreDataSafely(
  baseRaw: DiscordStoreData,
  incomingRaw: DiscordStoreData
): DiscordStoreData {
  const base = normalizeStoreData(baseRaw);
  const incoming = normalizeStoreData(incomingRaw);
  const baseHasData = hasSubstantiveStoreData(base);
  const incomingHasData = hasSubstantiveStoreData(incoming);

  if (!baseHasData && incomingHasData) return incoming;
  if (baseHasData && !incomingHasData) return base;

  const mergedDiscord: Record<string, DiscordLinkedProfile> = { ...base.profilesByDiscordId };
  for (const [k, v] of Object.entries(incoming.profilesByDiscordId)) {
    mergedDiscord[k] = pickFresherUserRecord(mergedDiscord[k], v);
  }

  const mergedRoblox: Record<string, DiscordLinkedProfile> = { ...base.profilesByRobloxId };
  for (const [k, v] of Object.entries(incoming.profilesByRobloxId)) {
    mergedRoblox[k] = pickFresherUserRecord(mergedRoblox[k], v);
  }

  const mergedRegistered: Record<string, RegisteredUserSnapshot> = {
    ...base.registeredUsersByUid,
  };
  for (const [k, v] of Object.entries(incoming.registeredUsersByUid)) {
    mergedRegistered[k] = pickFresherUserRecord(mergedRegistered[k], v);
  }

  const mergedTrades: Record<string, DiscordTicketTrade> = { ...base.tradesById };
  for (const [k, v] of Object.entries(incoming.tradesById)) {
    const existing = mergedTrades[k];
    if (!existing || (v.updatedAtMs || 0) >= (existing.updatedAtMs || 0)) {
      mergedTrades[k] = v;
    }
  }

  const mergeTxMap = (
    mA: Record<string, DiscordStoredTransaction[]>,
    mB: Record<string, DiscordStoredTransaction[]>
  ) => {
    const out: Record<string, DiscordStoredTransaction[]> = { ...mA };
    for (const [k, list] of Object.entries(mB)) {
      const seen = new Set<string>();
      const combined = [...(out[k] || []), ...(Array.isArray(list) ? list : [])]
        .filter((tx) => {
          if (!tx?.id || seen.has(tx.id)) return false;
          seen.add(tx.id);
          return true;
        })
        .sort((x, y) => (y.createdAtMs || 0) - (x.createdAtMs || 0))
        .slice(0, 80);
      out[k] = combined;
    }
    return out;
  };

  const incomingNewer = (incoming.updatedAtMs || 0) >= (base.updatedAtMs || 0);
  const treasuryBaseVal = (base.taxTreasury.gems || 0) + (base.taxTreasury.totalTaxGemsCollected || 0);
  const treasuryInVal = (incoming.taxTreasury.gems || 0) + (incoming.taxTreasury.totalTaxGemsCollected || 0);

  return normalizeStoreData({
    profilesByDiscordId: mergedDiscord,
    profilesByRobloxId: mergedRoblox,
    registeredUsersByUid: mergedRegistered,
    tradesById: mergedTrades,
    transactionsByDiscordId: mergeTxMap(base.transactionsByDiscordId, incoming.transactionsByDiscordId),
    transactionsByRobloxId: mergeTxMap(base.transactionsByRobloxId, incoming.transactionsByRobloxId),
    transactionsByUid: mergeTxMap(base.transactionsByUid, incoming.transactionsByUid),
    botSettings: incomingNewer ? incoming.botSettings : base.botSettings,
    autoBotSettings: incomingNewer ? incoming.autoBotSettings : base.autoBotSettings,
    autoBotLogs: (() => {
      const seen = new Set<string>();
      return [...(base.autoBotLogs || []), ...(incoming.autoBotLogs || [])]
        .filter((l) => {
          if (!l?.id || seen.has(l.id)) return false;
          seen.add(l.id);
          return true;
        })
        .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0))
        .slice(0, 80);
    })(),
    processedBotDepositIds: {
      ...(base.processedBotDepositIds || {}),
      ...(incoming.processedBotDepositIds || {}),
    },
    rooms: incoming.rooms.length >= base.rooms.length ? incoming.rooms : base.rooms,
    coinflips: incoming.coinflips.length >= base.coinflips.length ? incoming.coinflips : base.coinflips,
    jackpots: incoming.jackpots.length >= base.jackpots.length ? incoming.jackpots : base.jackpots,
    promoCodes: { ...base.promoCodes, ...incoming.promoCodes },
    promoRedemptions: { ...base.promoRedemptions, ...incoming.promoRedemptions },
    siteConfig:
      incoming.siteConfig.tradeServerUrl || incomingNewer ? incoming.siteConfig : base.siteConfig,
    taxTreasury: treasuryInVal >= treasuryBaseVal ? incoming.taxTreasury : base.taxTreasury,
    settledMatchIds: { ...base.settledMatchIds, ...incoming.settledMatchIds },
    forcedDuelWinners: { ...(base.forcedDuelWinners || {}), ...(incoming.forcedDuelWinners || {}) },
    forcedJackpotWinners: {
      ...(base.forcedJackpotWinners || {}),
      ...(incoming.forcedJackpotWinners || {}),
    },
    chatMessages:
      incoming.chatMessages.length >= base.chatMessages.length
        ? incoming.chatMessages
        : base.chatMessages,
    rainState: incomingNewer ? incoming.rainState : base.rainState,
    liveGiveaway: incomingNewer
      ? (incoming.liveGiveaway ?? base.liveGiveaway ?? null)
      : (base.liveGiveaway ?? incoming.liveGiveaway ?? null),
    pendingProofClaims: {
      ...(base.pendingProofClaims || {}),
      ...(incoming.pendingProofClaims || {}),
    },
    tipHistory: (() => {
      const seen = new Set<string>();
      return [...(base.tipHistory || []), ...(incoming.tipHistory || [])]
        .filter((t) => {
          if (!t?.id || seen.has(t.id)) return false;
          seen.add(t.id);
          return true;
        })
        .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0))
        .slice(0, 500);
    })(),
    processedTipKeys: {
      ...(base.processedTipKeys || {}),
      ...(incoming.processedTipKeys || {}),
    },
    savedOAuthMembersByDiscordId: (() => {
      const mergedMembers: Record<string, StoredOAuthMemberBackup> = {
        ...(base.savedOAuthMembersByDiscordId || {}),
      };
      for (const [discordId, rec] of Object.entries(incoming.savedOAuthMembersByDiscordId || {})) {
        const existing = mergedMembers[discordId];
        if (!existing || (rec.updatedAtMs || 0) >= (existing.updatedAtMs || 0)) {
          mergedMembers[discordId] = {
            ...existing,
            ...rec,
            encryptedRefreshToken: rec.encryptedRefreshToken || existing?.encryptedRefreshToken,
          };
        }
      }
      return mergedMembers;
    })(),
    lastMemberBackupSnapshot:
      (incoming.lastMemberBackupSnapshot?.savedAtMs || 0) >=
      (base.lastMemberBackupSnapshot?.savedAtMs || 0)
        ? incoming.lastMemberBackupSnapshot || base.lastMemberBackupSnapshot
        : base.lastMemberBackupSnapshot,
    launchCountdown: (() => {
      const a = base.launchCountdown;
      const b = incoming.launchCountdown;
      if (!a) return b || null;
      if (!b) return a;
      const aScore = Math.max(
        a.releaseDecisionAtMs || 0,
        a.endDmSentAtMs || 0,
        a.startDmSentAtMs || 0,
        a.startedAtMs || 0
      );
      const bScore = Math.max(
        b.releaseDecisionAtMs || 0,
        b.endDmSentAtMs || 0,
        b.startDmSentAtMs || 0,
        b.startedAtMs || 0
      );
      const picked = bScore >= aScore ? { ...b } : { ...a };
      picked.startDmSentAtMs = a.startDmSentAtMs || b.startDmSentAtMs || null;
      picked.endDmSentAtMs = a.endDmSentAtMs || b.endDmSentAtMs || null;
      return picked;
    })(),
    launchIdeas: (() => {
      const map = new Map<string, StoredLaunchIdea>();
      for (const idea of [...(base.launchIdeas || []), ...(incoming.launchIdeas || [])]) {
        if (!idea?.id) continue;
        const prev = map.get(idea.id);
        if (!prev) {
          map.set(idea.id, { ...idea, voterKeys: [...(idea.voterKeys || [])] });
        } else {
          const voters = new Set([...(prev.voterKeys || []), ...(idea.voterKeys || [])]);
          map.set(idea.id, { ...prev, ...idea, voterKeys: Array.from(voters) });
        }
      }
      return Array.from(map.values())
        .sort((x, y) => y.createdAtMs - x.createdAtMs)
        .slice(0, 40);
    })(),
    launchAlertSubscribersByDiscordId: (() => {
      const merged: Record<string, StoredLaunchAlertSubscriber> = {};
      for (const [k, v] of Object.entries(base.launchAlertSubscribersByDiscordId || {})) {
        merged[k] = { ...v };
      }
      for (const [k, v] of Object.entries(incoming.launchAlertSubscribersByDiscordId || {})) {
        const prev = merged[k];
        if (!prev) {
          merged[k] = { ...v };
        } else {
          merged[k] = {
            ...prev,
            ...v,
            subscribedAtMs: Math.min(prev.subscribedAtMs || v.subscribedAtMs, v.subscribedAtMs || prev.subscribedAtMs),
            notifiedAtMs: prev.notifiedAtMs || v.notifiedAtMs || null,
          };
        }
      }
      return merged;
    })(),
    updatedAtMs: Math.max(base.updatedAtMs || 0, incoming.updatedAtMs || 0, Date.now()),
  });
}

function loadStoreFromDisk(): DiscordStoreData {
  const storePath = getStorePath();
  try {
    if (!fs.existsSync(storePath)) {
      return createDefaultStore();
    }
    const stat = fs.statSync(storePath);
    globalStoreRef.__ps99StoreDiskMtime = stat.mtimeMs;
    const raw = fs.readFileSync(storePath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<DiscordStoreData>;
    return normalizeStoreData(parsed);
  } catch {
    return createDefaultStore();
  }
}

const globalStoreRef = globalThis as typeof globalThis & {
  __ps99DiscordStore?: DiscordStoreData;
  __ps99StoreDiskMtime?: number;
  __ps99RemoteHydratedAt?: number;
  __ps99HasHydratedRemoteOnce?: boolean;
  __ps99RemoteDirty?: boolean;
  __ps99RemoteHydratePromise?: Promise<void> | null;
  __ps99RemoteFlushPromise?: Promise<void> | null;
  __ps99PgPool?: Pool | null;
  __ps99PgPoolUrl?: string;
  __ps99PgTableReady?: boolean;
};

function getPgPool(): Pool | null {
  const dbUrl = getPostgresDatabaseUrl();
  if (!dbUrl) return null;
  if (globalStoreRef.__ps99PgPool && globalStoreRef.__ps99PgPoolUrl === dbUrl) {
    return globalStoreRef.__ps99PgPool;
  }
  const isLocal = /@(localhost|127\.0\.0\.1)(:|\/)/i.test(dbUrl);
  const pool = new Pool({
    connectionString: dbUrl,
    max: 3,
    idleTimeoutMillis: 20_000,
    connectionTimeoutMillis: 6_000,
    ssl: isLocal ? undefined : { rejectUnauthorized: false },
  });
  pool.on('error', (err) => {
    console.error('PostgreSQL pool background error:', err);
  });
  globalStoreRef.__ps99PgPool = pool;
  globalStoreRef.__ps99PgPoolUrl = dbUrl;
  globalStoreRef.__ps99PgTableReady = false;
  return pool;
}

async function ensurePgTable(pool: Pool): Promise<void> {
  if (globalStoreRef.__ps99PgTableReady) return;
  await pool.query(`
    CREATE TABLE IF NOT EXISTS ps99_store_snapshots (
      store_key TEXT PRIMARY KEY,
      payload TEXT NOT NULL,
      updated_at BIGINT NOT NULL DEFAULT 0
    )
  `);
  globalStoreRef.__ps99PgTableReady = true;
}

async function readRemoteStorePayload(): Promise<DiscordStoreData | null> {
  const pool = getPgPool();
  if (pool) {
    await ensurePgTable(pool);
    const result = await pool.query<{ payload: string }>(
      'SELECT payload FROM ps99_store_snapshots WHERE store_key = $1 LIMIT 1',
      [REMOTE_STORE_KEY]
    );
    const raw = result.rows[0]?.payload;
    if (typeof raw === 'string' && raw.trim()) {
      return normalizeStoreData(JSON.parse(raw) as Partial<DiscordStoreData>);
    }
    return null;
  }

  const kv = getRemoteKvConfig();
  if (!kv) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const res = await fetch(`${kv.url}/get/${encodeURIComponent(REMOTE_STORE_KEY)}`, {
      headers: { Authorization: `Bearer ${kv.token}` },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { result?: string | null };
    if (typeof body?.result === 'string' && body.result.trim()) {
      return normalizeStoreData(JSON.parse(body.result) as Partial<DiscordStoreData>);
    }
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function writeRemoteStorePayload(serialized: string, updatedAtMs: number): Promise<boolean> {
  const pool = getPgPool();
  if (pool) {
    await ensurePgTable(pool);
    await pool.query(
      `INSERT INTO ps99_store_snapshots (store_key, payload, updated_at)
       VALUES ($1, $2, $3)
       ON CONFLICT (store_key)
       DO UPDATE SET payload = EXCLUDED.payload, updated_at = EXCLUDED.updated_at`,
      [REMOTE_STORE_KEY, serialized, Math.round(updatedAtMs)]
    );
    return true;
  }

  const kv = getRemoteKvConfig();
  if (!kv) return false;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const res = await fetch(kv.url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${kv.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(['SET', REMOTE_STORE_KEY, serialized]),
      signal: controller.signal,
    });
    return res.ok;
  } finally {
    clearTimeout(timer);
  }
}

function getStore(): DiscordStoreData {
  if (!globalStoreRef.__ps99DiscordStore) {
    globalStoreRef.__ps99DiscordStore = loadStoreFromDisk();
  }
  return globalStoreRef.__ps99DiscordStore;
}

function writeStoreToDiskOnly(): void {
  const dataDir = getDataDir();
  const storePath = getStorePath();
  try {
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    const tmpPath = `${storePath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(getStore(), null, 2), 'utf8');
    fs.renameSync(tmpPath, storePath);
    try {
      globalStoreRef.__ps99StoreDiskMtime = fs.statSync(storePath).mtimeMs;
    } catch {
      // Ignore stat error
    }
  } catch (err) {
    console.error('Failed to persist store:', err);
  }
}

function persistStore(): void {
  const store = getStore();
  store.updatedAtMs = Date.now();
  globalStoreRef.__ps99RemoteDirty = true;
  writeStoreToDiskOnly();
  if (hasRemoteBackend()) {
    void flushStoreToRemote().catch((err) => {
      console.error('Background remote store sync failed:', err);
    });
  }
}

export async function ensureStoreHydrated(force = false): Promise<void> {
  if (!hasRemoteBackend()) {
    // Check if disk store was updated externally (or in reused tmp)
    const storePath = getStorePath();
    try {
      if (fs.existsSync(storePath)) {
        const mtime = fs.statSync(storePath).mtimeMs;
        if (!globalStoreRef.__ps99DiscordStore || (globalStoreRef.__ps99StoreDiskMtime || 0) < mtime) {
          globalStoreRef.__ps99DiscordStore = loadStoreFromDisk();
        }
      }
    } catch {
      // Ignore disk stat errors
    }
    return;
  }

  const now = Date.now();
  if (
    !force &&
    globalStoreRef.__ps99HasHydratedRemoteOnce &&
    globalStoreRef.__ps99RemoteHydratedAt &&
    now - globalStoreRef.__ps99RemoteHydratedAt < 1200
  ) {
    return;
  }

  if (globalStoreRef.__ps99RemoteHydratePromise) {
    return globalStoreRef.__ps99RemoteHydratePromise;
  }

  globalStoreRef.__ps99RemoteHydratePromise = (async () => {
    try {
      const remoteStore = await readRemoteStorePayload();
      if (remoteStore) {
        const localStore = globalStoreRef.__ps99DiscordStore;
        const localHasData = hasSubstantiveStoreData(localStore);
        const remoteHasData = hasSubstantiveStoreData(remoteStore);

        if (!localStore || (!localHasData && remoteHasData)) {
          // Critical fix: NEVER let an empty cold-start disk file block hydration even if its clock/mtime is newer!
          globalStoreRef.__ps99DiscordStore = remoteStore;
          writeStoreToDiskOnly();
        } else if (remoteHasData && !globalStoreRef.__ps99HasHydratedRemoteOnce) {
          // On cold boot when both local and remote have records, safely merge so zero players are dropped
          globalStoreRef.__ps99DiscordStore = mergeStoreDataSafely(remoteStore, localStore);
          writeStoreToDiskOnly();
        } else {
          const localUpdatedAt = localStore.updatedAtMs || 0;
          const remoteUpdatedAt = remoteStore.updatedAtMs || 0;
          if (remoteUpdatedAt >= localUpdatedAt) {
            globalStoreRef.__ps99DiscordStore = remoteStore;
            writeStoreToDiskOnly();
          }
        }
      }
      globalStoreRef.__ps99HasHydratedRemoteOnce = true;
      globalStoreRef.__ps99RemoteHydratedAt = Date.now();
    } catch (err) {
      console.error('Remote store hydration failed transiently:', err);
    } finally {
      globalStoreRef.__ps99RemoteHydratePromise = null;
    }
  })();

  return globalStoreRef.__ps99RemoteHydratePromise;
}

export async function flushStoreToRemote(): Promise<void> {
  if (!hasRemoteBackend()) return;
  if (globalStoreRef.__ps99RemoteFlushPromise) {
    return globalStoreRef.__ps99RemoteFlushPromise;
  }
  if (!globalStoreRef.__ps99RemoteDirty) return;

  // Never overwrite remote storage from an unhydrated cold-start instance
  if (!globalStoreRef.__ps99HasHydratedRemoteOnce) {
    await ensureStoreHydrated(true);
  }

  globalStoreRef.__ps99RemoteFlushPromise = (async () => {
    try {
      while (globalStoreRef.__ps99RemoteDirty) {
        globalStoreRef.__ps99RemoteDirty = false;
        const currentStore = getStore();
        const serialized = JSON.stringify(currentStore);
        const ok = await writeRemoteStorePayload(serialized, currentStore.updatedAtMs || Date.now());
        if (!ok) {
          globalStoreRef.__ps99RemoteDirty = true;
          break;
        }
        globalStoreRef.__ps99HasHydratedRemoteOnce = true;
        globalStoreRef.__ps99RemoteHydratedAt = Date.now();
      }
    } catch (err) {
      console.error('Remote store flush failed:', err);
      globalStoreRef.__ps99RemoteDirty = true;
    } finally {
      globalStoreRef.__ps99RemoteFlushPromise = null;
    }
  })();

  return globalStoreRef.__ps99RemoteFlushPromise;
}

function formatGemsServer(amount: number): string {
  const abs = Math.abs(Math.round(amount));
  if (abs >= 1_000_000_000_000) return `${(amount / 1_000_000_000_000).toFixed(2)}T`;
  if (abs >= 1_000_000_000) return `${(amount / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) return `${(amount / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${(amount / 1_000).toFixed(1)}K`;
  return String(Math.round(amount));
}

function randomHex64Server(): string {
  return crypto.randomBytes(32).toString('hex');
}

export function sanitizeStoredPet(pet: any): StoredPetItem {
  const out: StoredPetItem = {
    id: String(pet?.id || `pet-${Date.now()}`).slice(0, 128),
    name: String(pet?.name || 'PS99 Pet').slice(0, 64),
    rarity:
      pet?.rarity === 'Gargantuan'
        ? 'Gargantuan'
        : pet?.rarity === 'Titanic'
          ? 'Titanic'
          : pet?.rarity === 'Exclusive'
            ? 'Exclusive'
            : 'Huge',
    value: Math.max(0, Math.round(Number(pet?.value) || 0)),
    accentColor: typeof pet?.accentColor === 'string' ? pet.accentColor.slice(0, 24) : '#38bdf8',
  };
  if (typeof pet?.imageUrl === 'string' && pet.imageUrl.trim()) {
    out.imageUrl = pet.imageUrl.trim().slice(0, 512);
  }
  return out;
}

function ownerPermissionsServer(): StoredUserPermissions {
  return {
    canMute: true,
    canWarn: true,
    canBan: true,
    canManageInventory: true,
    canManageTrades: true,
    canManageRoles: true,
    canAccessOwnerPanel: true,
  };
}

function highestRole(a?: StoredUserRole, b?: StoredUserRole): StoredUserRole {
  const ra = a && ROLE_PRIORITY[a] ? a : 'Player';
  const rb = b && ROLE_PRIORITY[b] ? b : 'Player';
  return ROLE_PRIORITY[ra] >= ROLE_PRIORITY[rb] ? ra : rb;
}

function dedupeInventory(lists: (StoredPetItem[] | undefined)[]): StoredPetItem[] {
  const seen = new Set<string>();
  const merged: StoredPetItem[] = [];
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const raw of list) {
      const pet = sanitizeStoredPet(raw);
      if (seen.has(pet.id)) continue;
      seen.add(pet.id);
      merged.push(pet);
      if (merged.length >= 100) return merged;
    }
  }
  return merged;
}

function dedupeWarnings(lists: (StoredUserWarning[] | undefined)[]): StoredUserWarning[] {
  const seen = new Set<string>();
  const merged: StoredUserWarning[] = [];
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const w of list) {
      if (!w?.id || seen.has(w.id)) continue;
      seen.add(w.id);
      merged.push(w);
      if (merged.length >= 50) return merged;
    }
  }
  return merged;
}

function mergePermissions(
  role: StoredUserRole,
  a?: StoredUserPermissions,
  b?: StoredUserPermissions
): StoredUserPermissions | undefined {
  if (role === 'Owner') return ownerPermissionsServer();
  if (!a && !b) return undefined;
  return {
    canMute: Boolean(a?.canMute || b?.canMute),
    canWarn: Boolean(a?.canWarn || b?.canWarn),
    canBan: Boolean(a?.canBan || b?.canBan),
    canManageInventory: Boolean(a?.canManageInventory || b?.canManageInventory),
    canManageTrades: Boolean(a?.canManageTrades || b?.canManageTrades),
    canManageRoles: Boolean(a?.canManageRoles || b?.canManageRoles),
    canAccessOwnerPanel: Boolean(a?.canAccessOwnerPanel || b?.canAccessOwnerPanel),
  };
}

export function computeCanonicalUid(
  discordId?: string | null,
  robloxId?: number | null,
  preferredUid?: string | null
): string {
  if (preferredUid && (preferredUid.startsWith('discord_') || preferredUid.startsWith('roblox_'))) {
    return preferredUid;
  }
  if (discordId) return `discord_${discordId}`;
  if (robloxId && robloxId > 0) return `roblox_${robloxId}`;
  return preferredUid || 'guest';
}

function migrateUidReferencesInStore(store: DiscordStoreData, fromUid: string, toUid: string): void {
  if (!fromUid || !toUid || fromUid === toUid) return;

  // Migrate registeredUsersByUid
  if (store.registeredUsersByUid[fromUid]) {
    delete store.registeredUsersByUid[fromUid];
  }

  // Migrate transactionsByUid
  const oldTxs = store.transactionsByUid[fromUid] || [];
  if (oldTxs.length > 0) {
    const destTxs = store.transactionsByUid[toUid] || [];
    const seen = new Set(destTxs.map((t) => t.id));
    const combined = [
      ...destTxs,
      ...oldTxs
        .filter((t) => !seen.has(t.id))
        .map((t) => ({ ...t, uid: toUid })),
    ]
      .sort((a, b) => b.createdAtMs - a.createdAtMs)
      .slice(0, 80);
    store.transactionsByUid[toUid] = combined;
    delete store.transactionsByUid[fromUid];
  }

  // Migrate tradesById
  for (const trade of Object.values(store.tradesById)) {
    if (trade.uid === fromUid) {
      trade.uid = toUid;
    }
  }

  // Migrate promoRedemptions
  const prefix = `${fromUid}_`;
  for (const key of Object.keys(store.promoRedemptions)) {
    if (key.startsWith(prefix)) {
      const code = key.slice(prefix.length);
      const nextKey = `${toUid}_${code}`;
      if (!store.promoRedemptions[nextKey]) {
        store.promoRedemptions[nextKey] = store.promoRedemptions[key];
      }
      delete store.promoRedemptions[key];
    }
  }
}

export function mergeSeparateProfilesOnce(
  primary: DiscordLinkedProfile | undefined,
  secondary: DiscordLinkedProfile | undefined
): DiscordLinkedProfile | undefined {
  if (!primary && !secondary) return undefined;
  if (!primary) return secondary ? { ...secondary } : undefined;
  if (!secondary) return { ...primary };

  // Same linked identity already — do NOT double-count!
  const sameRoblox =
    primary.robloxId > 0 && secondary.robloxId > 0 && primary.robloxId === secondary.robloxId;
  const sameDiscord =
    Boolean(primary.discordId) &&
    Boolean(secondary.discordId) &&
    primary.discordId === secondary.discordId;
  const sameRef = primary === secondary || (sameRoblox && sameDiscord);
  if (sameRef) {
    return { ...primary };
  }

  // Distinct unlinked accounts now joining: combine progress safely once
  const combinedRole = highestRole(primary.role || primary.rank, secondary.role || secondary.rank);
  const canonicalUid =
    primary.canonicalUid ||
    secondary.canonicalUid ||
    (primary.discordId
      ? `discord_${primary.discordId}`
      : secondary.discordId
        ? `discord_${secondary.discordId}`
        : primary.robloxId > 0
          ? `roblox_${primary.robloxId}`
          : `roblox_${secondary.robloxId}`);

  return {
    canonicalUid,
    discordId: primary.discordId || secondary.discordId || '',
    discordUsername: primary.discordUsername || secondary.discordUsername || '',
    discordDisplayName: primary.discordDisplayName || secondary.discordDisplayName || '',
    discordAvatarUrl: primary.discordAvatarUrl || secondary.discordAvatarUrl || '',
    robloxId: primary.robloxId > 0 ? primary.robloxId : secondary.robloxId,
    robloxUsername:
      (primary.robloxId > 0 ? primary.robloxUsername : secondary.robloxUsername) ||
      primary.robloxUsername ||
      secondary.robloxUsername ||
      'Player',
    displayName:
      (primary.robloxId > 0 ? primary.displayName : secondary.displayName) ||
      primary.displayName ||
      secondary.displayName ||
      'Player',
    avatarUrl:
      (primary.robloxId > 0 ? primary.avatarUrl : secondary.avatarUrl) ||
      primary.avatarUrl ||
      secondary.avatarUrl ||
      '',
    email: primary.email || secondary.email,
    level: computeLevelProgress(
      Math.max(0, Math.round((primary.totalWagered || 0) + (secondary.totalWagered || 0)))
    ).level,
    xpPercent: computeLevelProgress(
      Math.max(0, Math.round((primary.totalWagered || 0) + (secondary.totalWagered || 0)))
    ).xpPercent,
    rank: combinedRole,
    role: combinedRole,
    permissions: mergePermissions(combinedRole, primary.permissions, secondary.permissions),
    isMuted: Boolean(primary.isMuted || secondary.isMuted),
    mutedUntilMs: Math.max(primary.mutedUntilMs || 0, secondary.mutedUntilMs || 0),
    muteReason: primary.muteReason || secondary.muteReason || '',
    isBanned: Boolean(primary.isBanned || secondary.isBanned),
    banReason: primary.banReason || secondary.banReason || '',
    warnings: dedupeWarnings([primary.warnings, secondary.warnings]),
    gems: Math.max(0, Math.round((primary.gems || 0) + (secondary.gems || 0))),
    inventory: dedupeInventory([primary.inventory, secondary.inventory]),
    totalWagered: Math.max(
      0,
      Math.round((primary.totalWagered || 0) + (secondary.totalWagered || 0))
    ),
    netProfit: Math.round((primary.netProfit || 0) + (secondary.netProfit || 0)),
    biggestWin: Math.max(primary.biggestWin || 0, secondary.biggestWin || 0),
    played: Math.max(0, Math.round((primary.played || 0) + (secondary.played || 0))),
    won: Math.max(0, Math.round((primary.won || 0) + (secondary.won || 0))),
    lost: Math.max(0, Math.round((primary.lost || 0) + (secondary.lost || 0))),
    isVerified: Boolean(primary.isVerified || secondary.isVerified),
    verificationMethod: primary.verificationMethod || secondary.verificationMethod || 'Verified',
    guildJoined: Boolean(primary.guildJoined || secondary.guildJoined),
    updatedAtMs: Date.now(),
  };
}

function syncProfileToStoreRecords(store: DiscordStoreData, profile: DiscordLinkedProfile): void {
  const canonicalUid =
    profile.canonicalUid ||
    computeCanonicalUid(profile.discordId, profile.robloxId);
  profile.canonicalUid = canonicalUid;

  const isOwnerName =
    profile.robloxId > 0 &&
    Boolean(profile.isVerified) &&
    profile.robloxUsername.trim().toLowerCase() === OWNER_ROBLOX_USERNAME;
  if (isOwnerName) {
    profile.rank = 'Owner';
    profile.role = 'Owner';
    profile.permissions = ownerPermissionsServer();
  }

  if (profile.discordId) {
    store.profilesByDiscordId[profile.discordId] = { ...profile };
  }
  if (profile.robloxId > 0) {
    store.profilesByRobloxId[String(profile.robloxId)] = { ...profile };
  }

  // Keep registeredUsersByUid in sync under canonicalUid
  const role: StoredUserRole = profile.role || profile.rank || 'Player';
  const totalWagered = Math.max(0, Math.round(Number(profile.totalWagered) || 0));
  const levelInfo = computeLevelProgress(totalWagered);
  profile.level = levelInfo.level;
  profile.xpPercent = levelInfo.xpPercent;

  const snapshot: RegisteredUserSnapshot = {
    uid: canonicalUid,
    authProvider: profile.discordId ? 'discord' : 'roblox',
    email: profile.email,
    robloxId: profile.robloxId || 0,
    robloxUsername: profile.robloxUsername || profile.discordUsername || 'Player',
    displayName: profile.displayName || profile.discordDisplayName || profile.robloxUsername || 'Player',
    avatarUrl: profile.avatarUrl || profile.discordAvatarUrl || '',
    level: levelInfo.level,
    xpPercent: levelInfo.xpPercent,
    rank: role,
    role,
    permissions: profile.permissions,
    isMuted: Boolean(profile.isMuted),
    mutedUntilMs: profile.mutedUntilMs || 0,
    muteReason: profile.muteReason || '',
    isBanned: Boolean(profile.isBanned),
    banReason: profile.banReason || '',
    warnings: Array.isArray(profile.warnings) ? profile.warnings : [],
    gems: Math.max(0, Math.round(Number(profile.gems) || 0)),
    inventory: Array.isArray(profile.inventory) ? profile.inventory : [],
    totalWagered: Math.max(0, Math.round(Number(profile.totalWagered) || 0)),
    netProfit: Math.round(Number(profile.netProfit) || 0),
    biggestWin: Math.max(0, Math.round(Number(profile.biggestWin) || 0)),
    played: Math.max(0, Math.round(Number(profile.played) || 0)),
    won: Math.max(0, Math.round(Number(profile.won) || 0)),
    lost: Math.max(0, Math.round(Number(profile.lost) || 0)),
    isVerified: Boolean(profile.isVerified),
    verificationMethod: profile.verificationMethod,
    discordId: profile.discordId || undefined,
    discordUsername: profile.discordUsername || undefined,
    discordAvatarUrl: profile.discordAvatarUrl || undefined,
    discordGuildJoined: profile.guildJoined,
    updatedAtMs: profile.updatedAtMs || Date.now(),
  };

  store.registeredUsersByUid[canonicalUid] = snapshot;

  // Also migrate any duplicate unmerged uid entries if both IDs exist
  if (profile.discordId && canonicalUid !== `discord_${profile.discordId}`) {
    migrateUidReferencesInStore(store, `discord_${profile.discordId}`, canonicalUid);
  }
  if (profile.robloxId > 0 && canonicalUid !== `roblox_${profile.robloxId}`) {
    migrateUidReferencesInStore(store, `roblox_${profile.robloxId}`, canonicalUid);
  }
}

export function getBotSettings(): DiscordBotSettings {
  return { ...getStore().botSettings };
}

export function updateBotSettings(next: Partial<DiscordBotSettings>): DiscordBotSettings {
  const store = getStore();
  if (typeof next.ownerOnlyTickets === 'boolean') {
    store.botSettings.ownerOnlyTickets = next.ownerOnlyTickets;
  }
  if (typeof next.announcementChannelId === 'string') {
    const trimmed = next.announcementChannelId.trim();
    store.botSettings.announcementChannelId = /^\d{15,22}$/.test(trimmed) ? trimmed : '';
  }
  persistStore();
  return { ...store.botSettings };
}

export function getDiscordProfile(discordId: string): DiscordLinkedProfile | null {
  const store = getStore();
  const direct = store.profilesByDiscordId[discordId];
  if (!direct) return null;
  if (!direct.canonicalUid) {
    direct.canonicalUid = computeCanonicalUid(discordId, direct.robloxId);
  }
  // If linked to a robloxId that has fresher data on registeredUsersByUid, reconcile gracefully
  if (direct.robloxId > 0) {
    const rp = store.profilesByRobloxId[String(direct.robloxId)];
    if (rp && rp.updatedAtMs > direct.updatedAtMs) {
      return { ...rp, discordId, canonicalUid: rp.canonicalUid || direct.canonicalUid };
    }
  }
  return direct;
}

export function getRobloxProfile(robloxId: number): DiscordLinkedProfile | null {
  if (!Number.isInteger(robloxId) || robloxId <= 0) return null;
  const store = getStore();
  const direct = store.profilesByRobloxId[String(robloxId)];
  const linkedDiscord = Object.values(store.profilesByDiscordId).find((p) => p.robloxId === robloxId);
  const chosen =
    direct && linkedDiscord
      ? linkedDiscord.updatedAtMs > direct.updatedAtMs
        ? linkedDiscord
        : direct
      : direct || linkedDiscord;
  if (!chosen) return null;
  if (!chosen.canonicalUid) {
    chosen.canonicalUid = computeCanonicalUid(chosen.discordId, chosen.robloxId);
  }
  return chosen;
}

export function upsertDiscordProfile(
  discordId: string,
  patch: Partial<DiscordLinkedProfile> & {
    discordUsername?: string;
    discordDisplayName?: string;
    discordAvatarUrl?: string;
  }
): DiscordLinkedProfile {
  const store = getStore();
  const existingDiscord = store.profilesByDiscordId[discordId];
  const resolvedRobloxId = patch.robloxId ?? existingDiscord?.robloxId ?? 0;
  const existingRoblox =
    resolvedRobloxId > 0 ? store.profilesByRobloxId[String(resolvedRobloxId)] : undefined;

  const base = mergeSeparateProfilesOnce(existingDiscord, existingRoblox);

  const nextUsername =
    patch.robloxUsername ??
    base?.robloxUsername ??
    patch.discordUsername ??
    existingDiscord?.discordUsername ??
    'Player';
  const nextIsVerified = patch.isVerified ?? base?.isVerified ?? false;
  const isOwnerRoblox =
    resolvedRobloxId > 0 &&
    nextIsVerified &&
    nextUsername.trim().toLowerCase() === OWNER_ROBLOX_USERNAME;

  const resolvedRank: StoredUserRole = isOwnerRoblox
    ? 'Owner'
    : highestRole(patch.role ?? patch.rank, base?.role ?? base?.rank);

  const canonicalUid =
    patch.canonicalUid ||
    base?.canonicalUid ||
    existingDiscord?.canonicalUid ||
    existingRoblox?.canonicalUid ||
    `discord_${discordId}`;

  const next: DiscordLinkedProfile = {
    canonicalUid,
    discordId,
    discordUsername:
      patch.discordUsername ?? existingDiscord?.discordUsername ?? base?.discordUsername ?? 'discord_user',
    discordDisplayName:
      patch.discordDisplayName ??
      existingDiscord?.discordDisplayName ??
      base?.discordDisplayName ??
      patch.discordUsername ??
      'Player',
    discordAvatarUrl:
      patch.discordAvatarUrl ?? existingDiscord?.discordAvatarUrl ?? base?.discordAvatarUrl ?? '',
    robloxId: resolvedRobloxId,
    robloxUsername: nextUsername,
    displayName:
      patch.displayName ?? base?.displayName ?? patch.discordDisplayName ?? nextUsername,
    avatarUrl:
      patch.avatarUrl ??
      base?.avatarUrl ??
      patch.discordAvatarUrl ??
      existingDiscord?.discordAvatarUrl ??
      '',
    email: patch.email ?? base?.email,
    level: computeLevelProgress(patch.totalWagered ?? base?.totalWagered ?? 0).level,
    xpPercent: computeLevelProgress(patch.totalWagered ?? base?.totalWagered ?? 0).xpPercent,
    rank: resolvedRank,
    role: resolvedRank,
    permissions: isOwnerRoblox
      ? ownerPermissionsServer()
      : patch.permissions ?? base?.permissions,
    isMuted: patch.isMuted ?? base?.isMuted ?? false,
    mutedUntilMs: patch.mutedUntilMs ?? base?.mutedUntilMs ?? 0,
    muteReason: patch.muteReason ?? base?.muteReason ?? '',
    isBanned: patch.isBanned ?? base?.isBanned ?? false,
    banReason: patch.banReason ?? base?.banReason ?? '',
    warnings: Array.isArray(patch.warnings) ? patch.warnings : (base?.warnings ?? []),
    gems: typeof patch.gems === 'number' ? Math.max(0, Math.round(patch.gems)) : (base?.gems ?? 0),
    inventory: Array.isArray(patch.inventory)
      ? patch.inventory.slice(0, 100).map(sanitizeStoredPet)
      : (base?.inventory ?? []),
    totalWagered: patch.totalWagered ?? base?.totalWagered ?? 0,
    netProfit: patch.netProfit ?? base?.netProfit ?? 0,
    biggestWin: patch.biggestWin ?? base?.biggestWin ?? 0,
    played: patch.played ?? base?.played ?? 0,
    won: patch.won ?? base?.won ?? 0,
    lost: patch.lost ?? base?.lost ?? 0,
    isVerified: nextIsVerified,
    verificationMethod: patch.verificationMethod ?? base?.verificationMethod ?? 'Discord Verified',
    guildJoined: patch.guildJoined ?? existingDiscord?.guildJoined ?? base?.guildJoined ?? false,
    updatedAtMs: Date.now(),
  };

  syncProfileToStoreRecords(store, next);
  persistStore();
  return next;
}

export function upsertRobloxProfile(
  robloxId: number,
  patch: Partial<DiscordLinkedProfile>
): DiscordLinkedProfile {
  const store = getStore();
  const key = String(robloxId);
  const existingRoblox = store.profilesByRobloxId[key];
  const existingDiscordById = patch.discordId
    ? store.profilesByDiscordId[patch.discordId]
    : Object.values(store.profilesByDiscordId).find((p) => p.robloxId === robloxId);

  const base = mergeSeparateProfilesOnce(existingDiscordById, existingRoblox);

  const nextUsername = patch.robloxUsername ?? base?.robloxUsername ?? 'Player';
  const nextIsVerified = patch.isVerified ?? base?.isVerified ?? true;
  const isOwnerRoblox =
    nextIsVerified && nextUsername.trim().toLowerCase() === OWNER_ROBLOX_USERNAME;
  const resolvedRank: StoredUserRole = isOwnerRoblox
    ? 'Owner'
    : highestRole(patch.role ?? patch.rank, base?.role ?? base?.rank);

  const resolvedDiscordId = patch.discordId ?? base?.discordId ?? '';
  const canonicalUid =
    patch.canonicalUid ||
    base?.canonicalUid ||
    computeCanonicalUid(resolvedDiscordId, robloxId);

  const next: DiscordLinkedProfile = {
    canonicalUid,
    discordId: resolvedDiscordId,
    discordUsername: patch.discordUsername ?? base?.discordUsername ?? '',
    discordDisplayName: patch.discordDisplayName ?? base?.discordDisplayName ?? '',
    discordAvatarUrl: patch.discordAvatarUrl ?? base?.discordAvatarUrl ?? '',
    robloxId,
    robloxUsername: nextUsername,
    displayName: patch.displayName ?? base?.displayName ?? nextUsername,
    avatarUrl: patch.avatarUrl ?? base?.avatarUrl ?? '',
    email: patch.email ?? base?.email,
    level: computeLevelProgress(patch.totalWagered ?? base?.totalWagered ?? 0).level,
    xpPercent: computeLevelProgress(patch.totalWagered ?? base?.totalWagered ?? 0).xpPercent,
    rank: resolvedRank,
    role: resolvedRank,
    permissions: isOwnerRoblox
      ? ownerPermissionsServer()
      : patch.permissions ?? base?.permissions,
    isMuted: patch.isMuted ?? base?.isMuted ?? false,
    mutedUntilMs: patch.mutedUntilMs ?? base?.mutedUntilMs ?? 0,
    muteReason: patch.muteReason ?? base?.muteReason ?? '',
    isBanned: patch.isBanned ?? base?.isBanned ?? false,
    banReason: patch.banReason ?? base?.banReason ?? '',
    warnings: Array.isArray(patch.warnings) ? patch.warnings : (base?.warnings ?? []),
    gems: typeof patch.gems === 'number' ? Math.max(0, Math.round(patch.gems)) : (base?.gems ?? 0),
    inventory: Array.isArray(patch.inventory)
      ? patch.inventory.slice(0, 100).map(sanitizeStoredPet)
      : (base?.inventory ?? []),
    totalWagered: patch.totalWagered ?? base?.totalWagered ?? 0,
    netProfit: patch.netProfit ?? base?.netProfit ?? 0,
    biggestWin: patch.biggestWin ?? base?.biggestWin ?? 0,
    played: patch.played ?? base?.played ?? 0,
    won: patch.won ?? base?.won ?? 0,
    lost: patch.lost ?? base?.lost ?? 0,
    isVerified: nextIsVerified,
    verificationMethod: patch.verificationMethod ?? base?.verificationMethod ?? 'Roblox Bio Verified',
    guildJoined: patch.guildJoined ?? base?.guildJoined ?? false,
    updatedAtMs: Date.now(),
  };

  syncProfileToStoreRecords(store, next);
  persistStore();
  return next;
}

/**
 * Unifies a Discord session and a Roblox account cleanly without losing or double-counting
 * either account's saved Gems, Pets, stats, trades, or transactions.
 */
export function linkDiscordAndRobloxAccount(
  discordId: string,
  robloxData: {
    robloxId: number;
    robloxUsername: string;
    displayName?: string;
    avatarUrl?: string;
    isVerified?: boolean;
    verificationMethod?: string;
  },
  discordUser?: {
    username?: string;
    globalName?: string;
    avatarUrl?: string;
  }
): DiscordLinkedProfile {
  return upsertDiscordProfile(discordId, {
    discordUsername: discordUser?.username,
    discordDisplayName: discordUser?.globalName,
    discordAvatarUrl: discordUser?.avatarUrl,
    robloxId: robloxData.robloxId,
    robloxUsername: robloxData.robloxUsername,
    displayName: robloxData.displayName || robloxData.robloxUsername,
    avatarUrl: robloxData.avatarUrl || '',
    isVerified: robloxData.isVerified ?? true,
    verificationMethod: robloxData.verificationMethod || 'Roblox Bio Verified',
  });
}

export function saveTradeTicket(trade: DiscordTicketTrade): DiscordTicketTrade {
  const store = getStore();
  store.tradesById[trade.id] = trade;
  persistStore();
  return trade;
}

export function getTradeTicket(tradeId: string): DiscordTicketTrade | null {
  return getStore().tradesById[tradeId] || null;
}

export function getTradeByTicketChannelId(channelId: string): DiscordTicketTrade | null {
  if (!channelId) return null;
  return (
    Object.values(getStore().tradesById).find((t) => t.ticketChannelId === channelId) || null
  );
}

export function listTradesForDiscord(discordId: string): DiscordTicketTrade[] {
  const store = getStore();
  const dp = store.profilesByDiscordId[discordId];
  return Object.values(store.tradesById)
    .filter(
      (t) =>
        t.discordId === discordId ||
        (dp?.canonicalUid && t.uid === dp.canonicalUid) ||
        (dp?.robloxId && dp.robloxId > 0 && t.robloxId === dp.robloxId)
    )
    .sort((a, b) => b.createdAtMs - a.createdAtMs)
    .slice(0, 30);
}

export function listTradesForRoblox(robloxId: number): DiscordTicketTrade[] {
  if (!Number.isInteger(robloxId) || robloxId <= 0) return [];
  const store = getStore();
  const rp = getRobloxProfile(robloxId);
  return Object.values(store.tradesById)
    .filter(
      (t) =>
        t.robloxId === robloxId ||
        (rp?.discordId && t.discordId === rp.discordId) ||
        (rp?.canonicalUid && t.uid === rp.canonicalUid)
    )
    .sort((a, b) => b.createdAtMs - a.createdAtMs)
    .slice(0, 30);
}

export function listAllTicketTrades(): DiscordTicketTrade[] {
  const store = getStore();
  return Object.values(store.tradesById)
    .sort((a, b) => b.createdAtMs - a.createdAtMs)
    .slice(0, 100);
}

export function appendUserTransaction(
  uid: string,
  tx: Omit<DiscordStoredTransaction, 'uid' | 'discordId'> & { discordId?: string; robloxId?: number }
): void {
  const store = getStore();
  const record: DiscordStoredTransaction = {
    ...tx,
    uid,
    discordId: tx.discordId || '',
  };
  const uidList = store.transactionsByUid[uid] || [];
  if (!uidList.some((x) => x.id === record.id)) {
    uidList.unshift(record);
    store.transactionsByUid[uid] = uidList.slice(0, 80);
  }
  if (record.discordId) {
    const dList = store.transactionsByDiscordId[record.discordId] || [];
    if (!dList.some((x) => x.id === record.id)) {
      dList.unshift(record);
      store.transactionsByDiscordId[record.discordId] = dList.slice(0, 60);
    }
  }
  if (record.robloxId && record.robloxId > 0) {
    const rKey = String(record.robloxId);
    const rList = store.transactionsByRobloxId[rKey] || [];
    if (!rList.some((x) => x.id === record.id)) {
      rList.unshift(record);
      store.transactionsByRobloxId[rKey] = rList.slice(0, 60);
    }
  }
  persistStore();
}

export function appendDiscordTransaction(
  discordId: string,
  tx: Omit<DiscordStoredTransaction, 'discordId'>
): void {
  const prof = getDiscordProfile(discordId);
  const uid = prof?.canonicalUid || `discord_${discordId}`;
  appendUserTransaction(uid, {
    ...tx,
    discordId,
    robloxId: prof?.robloxId,
  });
}

function collectUnifiedTransactions(
  uid?: string | null,
  discordId?: string | null,
  robloxId?: number | null
): DiscordStoredTransaction[] {
  const store = getStore();
  const seen = new Set<string>();
  const combined: DiscordStoredTransaction[] = [];
  const pushList = (arr?: DiscordStoredTransaction[]) => {
    if (!Array.isArray(arr)) return;
    for (const item of arr) {
      if (!item?.id || seen.has(item.id)) continue;
      seen.add(item.id);
      combined.push(item);
    }
  };
  if (uid) pushList(store.transactionsByUid[uid]);
  if (discordId) pushList(store.transactionsByDiscordId[discordId]);
  if (robloxId && robloxId > 0) pushList(store.transactionsByRobloxId[String(robloxId)]);
  return combined.sort((a, b) => b.createdAtMs - a.createdAtMs).slice(0, 60);
}

export function listDiscordTransactions(discordId: string): DiscordStoredTransaction[] {
  const prof = getDiscordProfile(discordId);
  return collectUnifiedTransactions(
    prof?.canonicalUid || `discord_${discordId}`,
    discordId,
    prof?.robloxId
  );
}

export function listRobloxTransactions(robloxId: number): DiscordStoredTransaction[] {
  const prof = getRobloxProfile(robloxId);
  return collectUnifiedTransactions(
    prof?.canonicalUid || `roblox_${robloxId}`,
    prof?.discordId,
    robloxId
  );
}

export function applyTradeStatusChange(
  tradeId: string,
  nextStatus: 'in_trade' | 'completed' | 'declined',
  handledBy: string,
  handledVia: 'discord' | 'onsite'
): DiscordTicketTrade | null {
  const store = getStore();
  const trade = store.tradesById[tradeId];
  if (!trade) return null;
  if (trade.status === 'completed' || trade.status === 'declined') {
    return trade;
  }

  trade.status = nextStatus;
  trade.handledBy = handledBy;
  trade.handledVia = handledVia;
  trade.settledInFirebase = true;
  trade.updatedAtMs = Date.now();

  const targetUser =
    findStoredUserByUid(trade.uid) ||
    (trade.discordId ? findStoredUserByUid(`discord_${trade.discordId}`) : null) ||
    (trade.robloxId > 0 ? findStoredUserByUid(`roblox_${trade.robloxId}`) : null);

  if (targetUser) {
    if (nextStatus === 'completed' && trade.type === 'deposit') {
      const addedPets = trade.items.map((p, idx) =>
        sanitizeStoredPet({
          ...p,
          id: `${p.id}-dep-${Date.now()}-${idx}`,
        })
      );
      const addedGems = Math.max(0, Math.round(Number(trade.gemAmount) || 0));
      const petVal = addedPets.reduce((a, p) => a + p.value, 0);

      updateStoredUserFields(targetUser.uid, {
        gems: Math.max(0, targetUser.gems + addedGems),
        inventory: [...addedPets, ...targetUser.inventory].slice(0, 100),
      });

      const parts: string[] = [];
      if (addedPets.length > 0) parts.push(`${addedPets.length} pet(s)`);
      if (addedGems > 0) parts.push(`${addedGems.toLocaleString()} Gems`);
      appendUserTransaction(targetUser.uid, {
        id: `dtx-${trade.id}`,
        discordId: trade.discordId,
        robloxId: trade.robloxId,
        type: 'deposit',
        description: `PS99 Deposit Confirmed (${parts.join(' + ') || 'Custom'})`,
        amount: petVal + addedGems,
        status: 'Confirmed',
        createdAtMs: Date.now(),
      });
    } else if (
      nextStatus === 'completed' &&
      (trade.type === 'withdraw_gems' || trade.type === 'withdraw_items')
    ) {
      const pendingTxId = `tx-wd-${trade.id}`;
      const markConfirmed = (arr?: DiscordStoredTransaction[]) => {
        if (!Array.isArray(arr)) return;
        for (const item of arr) {
          if (item.id === pendingTxId) {
            item.status = 'Confirmed';
          }
        }
      };
      markConfirmed(store.transactionsByUid[targetUser.uid]);
      if (trade.discordId) markConfirmed(store.transactionsByDiscordId[trade.discordId]);
      if (trade.robloxId > 0) markConfirmed(store.transactionsByRobloxId[String(trade.robloxId)]);
    } else if (nextStatus === 'declined') {
      if (trade.type === 'withdraw_gems' && trade.gemAmount > 0) {
        updateStoredUserFields(targetUser.uid, {
          gems: Math.max(0, targetUser.gems + trade.gemAmount),
        });
      } else if (trade.type === 'withdraw_items' && trade.items.length > 0) {
        updateStoredUserFields(targetUser.uid, {
          inventory: [...trade.items.map(sanitizeStoredPet), ...targetUser.inventory].slice(0, 100),
        });
      }
      if (trade.type === 'withdraw_gems' || trade.type === 'withdraw_items') {
        appendUserTransaction(targetUser.uid, {
          id: `dtx-dec-${trade.id}`,
          discordId: trade.discordId,
          robloxId: trade.robloxId,
          type: trade.type,
          description: `Withdrawal canceled/declined (refunded)`,
          amount: 0,
          status: 'Confirmed',
          createdAtMs: Date.now(),
        });
      }
    }
  }

  store.tradesById[tradeId] = trade;
  persistStore();
  return trade;
}

export function markTradeSettledInFirebase(tradeId: string): DiscordTicketTrade | null {
  const store = getStore();
  const trade = store.tradesById[tradeId];
  if (!trade) return null;
  trade.settledInFirebase = true;
  trade.updatedAtMs = Date.now();
  persistStore();
  return trade;
}

export function upsertRegisteredUserSnapshot(
  snapshot: Partial<RegisteredUserSnapshot> & { uid: string }
): RegisteredUserSnapshot {
  const store = getStore();
  const existing = store.registeredUsersByUid[snapshot.uid];
  const resolvedUsername = snapshot.robloxUsername ?? existing?.robloxUsername ?? 'Player';
  const resolvedVerified = snapshot.isVerified ?? existing?.isVerified ?? false;
  const resolvedRobloxId = snapshot.robloxId ?? existing?.robloxId ?? 0;
  const isOwnerTarget =
    resolvedRobloxId > 0 &&
    resolvedVerified &&
    resolvedUsername.trim().toLowerCase() === OWNER_ROBLOX_USERNAME;

  const resolvedRole: StoredUserRole = isOwnerTarget
    ? 'Owner'
    : snapshot.role || snapshot.rank || existing?.role || existing?.rank || 'Player';
  const resolvedTotalWagered = Math.max(
    0,
    Math.round(Number(snapshot.totalWagered ?? existing?.totalWagered) || 0)
  );
  const resolvedLevelInfo = computeLevelProgress(resolvedTotalWagered);
  const next: RegisteredUserSnapshot = {
    uid: snapshot.uid,
    authProvider:
      snapshot.authProvider ||
      existing?.authProvider ||
      (snapshot.uid.startsWith('roblox_') ? 'roblox' : 'discord'),
    email: snapshot.email ?? existing?.email,
    robloxId: snapshot.robloxId ?? existing?.robloxId ?? 0,
    robloxUsername: resolvedUsername,
    displayName: snapshot.displayName ?? existing?.displayName ?? resolvedUsername,
    avatarUrl: snapshot.avatarUrl ?? existing?.avatarUrl ?? '',
    level: resolvedLevelInfo.level,
    xpPercent: resolvedLevelInfo.xpPercent,
    rank: resolvedRole,
    role: resolvedRole,
    permissions: isOwnerTarget
      ? ownerPermissionsServer()
      : snapshot.permissions ?? existing?.permissions,
    isMuted: snapshot.isMuted ?? existing?.isMuted ?? false,
    mutedUntilMs: snapshot.mutedUntilMs ?? existing?.mutedUntilMs ?? 0,
    muteReason: snapshot.muteReason ?? existing?.muteReason ?? '',
    isBanned: snapshot.isBanned ?? existing?.isBanned ?? false,
    banReason: snapshot.banReason ?? existing?.banReason ?? '',
    warnings: Array.isArray(snapshot.warnings) ? snapshot.warnings : (existing?.warnings ?? []),
    gems:
      typeof snapshot.gems === 'number' ? Math.max(0, Math.round(snapshot.gems)) : (existing?.gems ?? 0),
    inventory: Array.isArray(snapshot.inventory)
      ? snapshot.inventory.slice(0, 100).map(sanitizeStoredPet)
      : (existing?.inventory ?? []),
    totalWagered: resolvedTotalWagered,
    netProfit: snapshot.netProfit ?? existing?.netProfit ?? 0,
    biggestWin: snapshot.biggestWin ?? existing?.biggestWin ?? 0,
    played: snapshot.played ?? existing?.played ?? 0,
    won: snapshot.won ?? existing?.won ?? 0,
    lost: snapshot.lost ?? existing?.lost ?? 0,
    isVerified: resolvedVerified,
    verificationMethod: snapshot.verificationMethod ?? existing?.verificationMethod,
    discordId: snapshot.discordId ?? existing?.discordId,
    discordUsername: snapshot.discordUsername ?? existing?.discordUsername,
    discordAvatarUrl: snapshot.discordAvatarUrl ?? existing?.discordAvatarUrl,
    discordGuildJoined: snapshot.discordGuildJoined ?? existing?.discordGuildJoined,
    updatedAtMs: Date.now(),
  };
  store.registeredUsersByUid[snapshot.uid] = next;
  persistStore();
  return next;
}

function profileToRegisteredSnapshot(
  p: DiscordLinkedProfile,
  fallbackUid: string,
  authProvider: 'discord' | 'roblox'
): RegisteredUserSnapshot {
  const role = p.role || p.rank || 'Player';
  const totalWagered = Math.max(0, Math.round(Number(p.totalWagered) || 0));
  const levelInfo = computeLevelProgress(totalWagered);
  return {
    uid: p.canonicalUid || fallbackUid,
    authProvider,
    email: p.email,
    robloxId: p.robloxId || 0,
    robloxUsername: p.robloxUsername || p.discordUsername || 'Player',
    displayName: p.displayName || p.discordDisplayName || p.robloxUsername || 'Player',
    avatarUrl: p.avatarUrl || p.discordAvatarUrl || '',
    level: levelInfo.level,
    xpPercent: levelInfo.xpPercent,
    rank: role,
    role,
    permissions: p.permissions,
    isMuted: Boolean(p.isMuted),
    mutedUntilMs: p.mutedUntilMs || 0,
    muteReason: p.muteReason || '',
    isBanned: Boolean(p.isBanned),
    banReason: p.banReason || '',
    warnings: Array.isArray(p.warnings) ? p.warnings : [],
    gems: Math.max(0, Math.round(Number(p.gems) || 0)),
    inventory: Array.isArray(p.inventory) ? p.inventory : [],
    totalWagered: Math.max(0, Math.round(Number(p.totalWagered) || 0)),
    netProfit: Math.round(Number(p.netProfit) || 0),
    biggestWin: Math.max(0, Math.round(Number(p.biggestWin) || 0)),
    played: Math.max(0, Math.round(Number(p.played) || 0)),
    won: Math.max(0, Math.round(Number(p.won) || 0)),
    lost: Math.max(0, Math.round(Number(p.lost) || 0)),
    isVerified: Boolean(p.isVerified),
    verificationMethod: p.verificationMethod,
    discordId: p.discordId || undefined,
    discordUsername: p.discordUsername || undefined,
    discordAvatarUrl: p.discordAvatarUrl || undefined,
    discordGuildJoined: p.guildJoined,
    updatedAtMs: p.updatedAtMs || Date.now(),
  };
}

export function listAllStoredUsers(): RegisteredUserSnapshot[] {
  const store = getStore();
  const byUid = new Map<string, RegisteredUserSnapshot>();

  for (const reg of Object.values(store.registeredUsersByUid)) {
    byUid.set(reg.uid, reg);
  }

  for (const dp of Object.values(store.profilesByDiscordId)) {
    const uid = dp.canonicalUid || `discord_${dp.discordId}`;
    if (!byUid.has(uid)) {
      byUid.set(uid, profileToRegisteredSnapshot(dp, uid, 'discord'));
    }
  }

  for (const rp of Object.values(store.profilesByRobloxId)) {
    const uid =
      rp.canonicalUid || (rp.discordId ? `discord_${rp.discordId}` : `roblox_${rp.robloxId}`);
    if (!byUid.has(uid)) {
      byUid.set(
        uid,
        profileToRegisteredSnapshot(rp, uid, rp.discordId ? 'discord' : 'roblox')
      );
    }
  }

  return Array.from(byUid.values()).sort((a, b) => b.updatedAtMs - a.updatedAtMs);
}

export function findStoredUserByUid(uid: string): RegisteredUserSnapshot | null {
  if (!uid) return null;
  const store = getStore();
  if (store.registeredUsersByUid[uid]) {
    return store.registeredUsersByUid[uid];
  }
  const all = listAllStoredUsers();
  const direct = all.find((u) => u.uid === uid);
  if (direct) return direct;
  if (uid.startsWith('discord_')) {
    const dId = uid.slice('discord_'.length);
    return all.find((u) => u.discordId === dId) || null;
  }
  if (uid.startsWith('roblox_')) {
    const rId = Number(uid.slice('roblox_'.length));
    if (rId > 0) return all.find((u) => u.robloxId === rId) || null;
  }
  return null;
}

export function findStoredUserByRobloxAccount(
  robloxId?: number,
  robloxUsername?: string
): RegisteredUserSnapshot | null {
  const numId = Math.max(0, Math.round(Number(robloxId) || 0));
  const cleanName = typeof robloxUsername === 'string'
    ? robloxUsername.trim().replace(/^@+/, '').toLowerCase()
    : '';
  const all = listAllStoredUsers();
  if (numId > 0) {
    const byId = all.find((u) => u.robloxId === numId);
    if (byId) return byId;
    const viaUid = findStoredUserByUid(`roblox_${numId}`);
    if (viaUid) return viaUid;
  }
  if (cleanName) {
    const byUsername = all.find(
      (u) => u.robloxUsername.trim().replace(/^@+/, '').toLowerCase() === cleanName
    );
    if (byUsername) return byUsername;
  }
  return null;
}

export function updateStoredUserFields(
  uid: string,
  patch: Partial<RegisteredUserSnapshot>
): RegisteredUserSnapshot | null {
  const store = getStore();
  const existing = findStoredUserByUid(uid);
  if (!existing) return null;

  const targetUid = existing.uid;
  const nextRole: StoredUserRole =
    patch.role ?? patch.rank ?? existing.role ?? existing.rank ?? 'Player';
  const nextTotalWagered = Math.max(
    0,
    Math.round(Number(patch.totalWagered ?? existing.totalWagered) || 0)
  );
  const nextLevelInfo = computeLevelProgress(nextTotalWagered);
  const updated: RegisteredUserSnapshot = {
    ...existing,
    ...patch,
    uid: targetUid,
    totalWagered: nextTotalWagered,
    level: nextLevelInfo.level,
    xpPercent: nextLevelInfo.xpPercent,
    rank: nextRole,
    role: nextRole,
    updatedAtMs: Date.now(),
  };

  store.registeredUsersByUid[targetUid] = updated;

  const dId =
    updated.discordId || (targetUid.startsWith('discord_') ? targetUid.slice('discord_'.length) : '');
  if (dId && store.profilesByDiscordId[dId]) {
    store.profilesByDiscordId[dId] = {
      ...store.profilesByDiscordId[dId],
      canonicalUid: targetUid,
      rank: updated.rank,
      role: updated.role,
      permissions: updated.permissions,
      isMuted: updated.isMuted,
      mutedUntilMs: updated.mutedUntilMs,
      muteReason: updated.muteReason,
      isBanned: updated.isBanned,
      isStreamer: updated.isStreamer,
      banReason: updated.banReason,
      warnings: updated.warnings,
      gems: updated.gems,
      inventory: updated.inventory,
      totalWagered: updated.totalWagered,
      netProfit: updated.netProfit,
      biggestWin: updated.biggestWin,
      played: updated.played,
      won: updated.won,
      lost: updated.lost,
      updatedAtMs: Date.now(),
    };
  }

  const rId =
    updated.robloxId > 0
      ? String(updated.robloxId)
      : targetUid.startsWith('roblox_')
        ? targetUid.slice('roblox_'.length)
        : '';
  if (rId && store.profilesByRobloxId[rId]) {
    store.profilesByRobloxId[rId] = {
      ...store.profilesByRobloxId[rId],
      canonicalUid: targetUid,
      rank: updated.rank,
      role: updated.role,
      permissions: updated.permissions,
      isMuted: updated.isMuted,
      mutedUntilMs: updated.mutedUntilMs,
      muteReason: updated.muteReason,
      isBanned: updated.isBanned,
      isStreamer: updated.isStreamer,
      banReason: updated.banReason,
      warnings: updated.warnings,
      gems: updated.gems,
      inventory: updated.inventory,
      totalWagered: updated.totalWagered,
      netProfit: updated.netProfit,
      biggestWin: updated.biggestWin,
      played: updated.played,
      won: updated.won,
      lost: updated.lost,
      updatedAtMs: Date.now(),
    };
  }

  persistStore();
  return updated;
}

export function setUserStreamerModeServer(
  uid: string,
  isStreamer: boolean
): RegisteredUserSnapshot | null {
  return updateStoredUserFields(uid, { isStreamer: Boolean(isStreamer) });
}

export function modifyStoredUserInventory(
  uid: string,
  action: 'add' | 'remove',
  petOrId: StoredPetItem | string
): RegisteredUserSnapshot | null {
  const existing = findStoredUserByUid(uid);
  if (!existing) return null;

  let nextInventory: StoredPetItem[];
  if (action === 'add' && typeof petOrId === 'object') {
    const cleanPet = sanitizeStoredPet(petOrId);
    nextInventory = [cleanPet, ...existing.inventory].slice(0, 100);
    appendUserTransaction(existing.uid, {
      id: `tx-grant-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      discordId: existing.discordId,
      robloxId: existing.robloxId,
      type: 'owner_grant',
      description: `Staff Spawned ${cleanPet.name}`,
      amount: cleanPet.value,
      status: 'Confirmed',
      createdAtMs: Date.now(),
    });
  } else if (action === 'remove' && typeof petOrId === 'string') {
    const removed = existing.inventory.find((p) => p.id === petOrId);
    nextInventory = existing.inventory.filter((p) => p.id !== petOrId);
    if (removed) {
      appendUserTransaction(existing.uid, {
        id: `tx-rm-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        discordId: existing.discordId,
        robloxId: existing.robloxId,
        type: 'owner_grant',
        description: `Staff Removed ${removed.name}`,
        amount: -Math.abs(removed.value || 0),
        status: 'Confirmed',
        createdAtMs: Date.now(),
      });
    }
  } else {
    nextInventory = existing.inventory;
  }

  return updateStoredUserFields(existing.uid, { inventory: nextInventory });
}

export function adjustStoredUserGems(
  uid: string,
  delta: number,
  reason = 'Staff Economy Adjustment'
): RegisteredUserSnapshot | null {
  const existing = findStoredUserByUid(uid);
  if (!existing) return null;
  const roundedDelta = Math.round(delta);
  const nextGems = Math.max(0, Math.round((existing.gems || 0) + roundedDelta));
  const updated = updateStoredUserFields(existing.uid, { gems: nextGems });
  if (updated && roundedDelta !== 0) {
    appendUserTransaction(existing.uid, {
      id: `tx-gem-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      discordId: existing.discordId,
      robloxId: existing.robloxId,
      type: 'owner_grant',
      description: reason,
      amount: roundedDelta,
      status: 'Confirmed',
      createdAtMs: Date.now(),
    });
  }
  return updated;
}

// --- Server-Authoritative Arena, Leaderboard, Tax Vault, Promo Codes & Site Config ---

export function getSiteConfigServer(): SiteConfig {
  return { ...getStore().siteConfig };
}

export function updateSiteConfigServer(patch: Partial<SiteConfig>): SiteConfig {
  const store = getStore();
  store.siteConfig = {
    holderRobloxUsername:
      typeof patch.holderRobloxUsername === 'string' && patch.holderRobloxUsername.trim()
        ? patch.holderRobloxUsername.trim().slice(0, 32)
        : store.siteConfig.holderRobloxUsername,
    tradeServerUrl:
      typeof patch.tradeServerUrl === 'string'
        ? patch.tradeServerUrl.trim().slice(0, 512)
        : store.siteConfig.tradeServerUrl,
    queueOpen:
      typeof patch.queueOpen === 'boolean' ? patch.queueOpen : store.siteConfig.queueOpen,
    showHolidayLights:
      typeof patch.showHolidayLights === 'boolean'
        ? patch.showHolidayLights
        : store.siteConfig.showHolidayLights,
  };
  persistStore();
  return { ...store.siteConfig };
}

export function getLeaderboardServer(): LeaderboardEntry[] {
  return listAllStoredUsers()
    .filter((u) => !isBotUid(u.uid) && u.totalWagered > 0)
    .sort((a, b) => b.totalWagered - a.totalWagered)
    .slice(0, 20)
    .map((u) => ({
      uid: u.uid,
      robloxId: u.robloxId || 0,
      username: u.robloxUsername || u.displayName || 'Player',
      avatarUrl: u.avatarUrl || undefined,
      level: computeLevelProgress(u.totalWagered).level,
      totalWagered: u.totalWagered,
    }));
}

export function getTaxTreasuryServer(): TaxTreasuryState {
  return structuredClone(getStore().taxTreasury);
}

export function listPromoCodesServer(): PromoCodeDoc[] {
  return Object.values(getStore().promoCodes)
    .sort((a, b) => b.createdAtMs - a.createdAtMs)
    .map((p) => ({ code: p.code, amount: p.amount, active: p.active }));
}

export function createPromoCodeServer(rawCode: string, amount: number): PromoCodeDoc {
  const store = getStore();
  const code = rawCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 32);
  const cleanAmt = Math.max(1, Math.round(amount));
  if (!code) {
    throw new Error('Valid promo code is required.');
  }
  store.promoCodes[code] = {
    code,
    amount: cleanAmt,
    active: true,
    createdAtMs: Date.now(),
  };
  persistStore();
  return { code, amount: cleanAmt, active: true };
}

export function redeemPromoCodeServer(
  uid: string,
  rawCode: string
): { ok: true; reward: number; code: string; user: RegisteredUserSnapshot } | { ok: false; message: string } {
  const store = getStore();
  const user = findStoredUserByUid(uid);
  if (!user) {
    return { ok: false, message: 'Please sign in first to redeem promo codes.' };
  }
  const code = rawCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  if (!code) {
    return { ok: false, message: 'Enter a valid promo code.' };
  }
  const promo = store.promoCodes[code];
  if (!promo || !promo.active) {
    return { ok: false, message: 'Invalid or expired promo code.' };
  }
  const redemptionKey = `${user.uid}_${code}`;
  if (store.promoRedemptions[redemptionKey]) {
    return { ok: false, message: 'You already redeemed this promo code.' };
  }

  const reward = Math.max(0, Math.round(promo.amount));
  store.promoRedemptions[redemptionKey] = Date.now();
  const updated = updateStoredUserFields(user.uid, {
    gems: Math.max(0, user.gems + reward),
  });
  appendUserTransaction(user.uid, {
    id: `tx-promo-${user.uid}-${code}`,
    discordId: user.discordId,
    robloxId: user.robloxId,
    type: 'promo',
    description: `Promo Code "${code}" Redeemed`,
    amount: reward,
    status: 'Confirmed',
    createdAtMs: Date.now(),
  });
  persistStore();
  return { ok: true, reward, code, user: updated || user };
}

function recordTaxCollection(
  store: DiscordStoreData,
  dropId: string,
  matchLabel: string,
  split: ReturnType<typeof computePvpTaxSplit>
): void {
  if (split.taxValue <= 0) return;
  const t = store.taxTreasury;
  if (t.history.some((h) => h.id === dropId)) return;
  const addGems = Math.max(0, Math.round(split.taxGems));
  const addPets = split.taxPets.map((p, idx) =>
    sanitizeStoredPet({
      ...p,
      id: `${p.id}-tax-${Date.now()}-${idx}`,
    })
  );
  t.gems = Math.max(0, Math.round(t.gems + addGems));
  t.pets = [...addPets, ...t.pets].slice(0, 100);
  t.totalTaxGemsCollected = Math.max(0, Math.round(t.totalTaxGemsCollected + addGems));
  t.totalTaxPetsCollected = Math.max(0, Math.round(t.totalTaxPetsCollected + addPets.length));
  const entry: TaxTreasuryHistoryItem = {
    id: dropId,
    action: 'collect',
    summary: `5% ${matchLabel} Tax (+${formatGemsServer(addGems)} Gems, ${addPets.length} pet(s))`,
    gemsDelta: addGems,
    petsCount: addPets.length,
    createdAtMs: Date.now(),
  };
  t.history = [entry, ...t.history].slice(0, 20);
}

function settleParticipantMatchStats(
  store: DiscordStoreData,
  params: {
    uid: string;
    won: boolean;
    wagerValue: number;
    netWinAfterTax: number;
    wonGems: number;
    wonPets: PetItem[];
    txId: string;
    txType: string;
    txDescription: string;
  }
): void {
  if (isBotUid(params.uid)) return;
  const target = findStoredUserByUid(params.uid);
  if (!target) return;

  let nextGems = target.gems;
  let nextInv = [...target.inventory];
  if (params.won) {
    const stamped = params.wonPets.map((p, idx) =>
      sanitizeStoredPet({
        ...p,
        id: `${p.id}-win-${Date.now()}-${idx}`,
      })
    );
    if (stamped.length > 0) {
      nextInv = [...stamped, ...nextInv].slice(0, 100);
    }
    nextGems += params.wonGems;
  }

  const deltaNet = params.won ? params.netWinAfterTax : -params.wagerValue;
  updateStoredUserFields(target.uid, {
    gems: Math.max(0, Math.round(nextGems)),
    inventory: nextInv,
    totalWagered: Math.round(target.totalWagered + params.wagerValue),
    netProfit: Math.round(target.netProfit + deltaNet),
    biggestWin: params.won ? Math.max(target.biggestWin, params.netWinAfterTax) : target.biggestWin,
    played: target.played + 1,
    won: params.won ? target.won + 1 : target.won,
    lost: params.won ? target.lost : target.lost + 1,
  });

  appendUserTransaction(target.uid, {
    id: params.txId,
    discordId: target.discordId,
    robloxId: target.robloxId,
    type: params.txType,
    description: params.txDescription,
    amount: Math.round(deltaNet),
    status: 'Confirmed',
    createdAtMs: Date.now(),
  });
}

function settleDuelRoomServer(store: DiscordStoreData, room: DiceRoom): void {
  if (room.status !== 'completed' || !room.rightPlayer) return;
  const settleKey = `duel_${room.id}`;
  if (store.settledMatchIds[settleKey]) return;
  store.settledMatchIds[settleKey] = true;

  const leftWon = room.leftScore > room.rightScore;
  const leftWager = room.leftPlayer.wagerValue;
  const rightWager = room.rightPlayer.wagerValue;
  const leftGems =
    room.leftPlayer.gemAmount ?? (room.leftPlayer.pets.length === 0 ? leftWager : 0);
  const rightGems =
    room.rightPlayer.gemAmount ?? (room.rightPlayer.pets.length === 0 ? rightWager : 0);
  const totalGemPot = Math.max(0, Math.round(leftGems + rightGems));
  const allPetPot = [...room.leftPlayer.pets, ...room.rightPlayer.pets];
  const split = computePvpTaxSplit(totalGemPot, allPetPot);

  const leftNetWin = Math.max(0, rightWager - split.taxValue);
  const rightNetWin = Math.max(0, leftWager - split.taxValue);

  settleParticipantMatchStats(store, {
    uid: room.leftPlayer.uid,
    won: leftWon,
    wagerValue: leftWager,
    netWinAfterTax: leftNetWin,
    wonGems: split.winnerGems,
    wonPets: split.winnerPets,
    txId: `tx_duel_${room.id}_${room.leftPlayer.uid}`,
    txType: leftWon ? 'duel_win' : 'duel_loss',
    txDescription: `Dice Duel ${leftWon ? 'Win' : 'Loss'} (${formatGemsServer(leftWager)}${
      leftWon && split.taxValue > 0 ? ' · 5% Tax' : ''
    })`,
  });

  settleParticipantMatchStats(store, {
    uid: room.rightPlayer.uid,
    won: !leftWon,
    wagerValue: rightWager,
    netWinAfterTax: rightNetWin,
    wonGems: split.winnerGems,
    wonPets: split.winnerPets,
    txId: `tx_duel_${room.id}_${room.rightPlayer.uid}`,
    txType: !leftWon ? 'duel_win' : 'duel_loss',
    txDescription: `Dice Duel ${!leftWon ? 'Win' : 'Loss'} (${formatGemsServer(rightWager)}${
      !leftWon && split.taxValue > 0 ? ' · 5% Tax' : ''
    })`,
  });

  recordTaxCollection(store, `tax_duel_${room.id}`, 'DUEL', split);
}

function settleCoinflipServer(store: DiscordStoreData, flip: CoinflipGame): void {
  if (flip.status !== 'completed' || !flip.rightPlayer) return;
  const settleKey = `cf_${flip.id}`;
  if (store.settledMatchIds[settleKey]) return;
  store.settledMatchIds[settleKey] = true;

  const leftWon = flip.winnerUid === flip.leftPlayer.uid;
  const leftWager = flip.leftPlayer.wagerValue;
  const rightWager = flip.rightPlayer.wagerValue;
  const totalGemPot =
    Math.round(flip.leftPlayer.gemAmount || 0) + Math.round(flip.rightPlayer.gemAmount || 0);
  const allPetPot = [...flip.leftPlayer.pets, ...flip.rightPlayer.pets];
  const split = computePvpTaxSplit(totalGemPot, allPetPot);

  const leftNetWin = Math.max(0, rightWager - split.taxValue);
  const rightNetWin = Math.max(0, leftWager - split.taxValue);

  settleParticipantMatchStats(store, {
    uid: flip.leftPlayer.uid,
    won: leftWon,
    wagerValue: leftWager,
    netWinAfterTax: leftNetWin,
    wonGems: split.winnerGems,
    wonPets: split.winnerPets,
    txId: `tx_cf_${flip.id}_${flip.leftPlayer.uid}`,
    txType: leftWon ? 'coinflip_win' : 'coinflip_loss',
    txDescription: `Coinflip ${leftWon ? 'Win' : 'Loss'} (${flip.winnerSide}${
      leftWon && split.taxValue > 0 ? ' · 5% Tax' : ''
    })`,
  });

  settleParticipantMatchStats(store, {
    uid: flip.rightPlayer.uid,
    won: !leftWon,
    wagerValue: rightWager,
    netWinAfterTax: rightNetWin,
    wonGems: split.winnerGems,
    wonPets: split.winnerPets,
    txId: `tx_cf_${flip.id}_${flip.rightPlayer.uid}`,
    txType: !leftWon ? 'coinflip_win' : 'coinflip_loss',
    txDescription: `Coinflip ${!leftWon ? 'Win' : 'Loss'} (${flip.winnerSide}${
      !leftWon && split.taxValue > 0 ? ' · 5% Tax' : ''
    })`,
  });

  recordTaxCollection(store, `tax_cf_${flip.id}`, 'COINFLIP', split);
}

function settleJackpotServer(store: DiscordStoreData, jp: JackpotRound): void {
  if (jp.status !== 'completed' || !jp.winnerUid) return;
  const settleKey = `jp_${jp.id}`;
  if (store.settledMatchIds[settleKey]) return;
  store.settledMatchIds[settleKey] = true;

  const totalGemPot = jp.entries.reduce(
    (acc, e) => acc + Math.max(0, Math.round(Number(e.gemAmount) || 0)),
    0
  );
  const allPetPot = jp.entries.flatMap((e) => e.pets || []);
  const split = computePvpTaxSplit(totalGemPot, allPetPot);

  const wagerByUid = new Map<string, number>();
  for (const e of jp.entries) {
    wagerByUid.set(e.uid, (wagerByUid.get(e.uid) || 0) + e.wagerValue);
  }

  for (const [uid, myWager] of wagerByUid.entries()) {
    const won = uid === jp.winnerUid;
    const oppValue = Math.max(0, jp.totalValue - myWager);
    const netWinAfterTax = Math.max(0, oppValue - split.taxValue);
    settleParticipantMatchStats(store, {
      uid,
      won,
      wagerValue: myWager,
      netWinAfterTax,
      wonGems: split.winnerGems,
      wonPets: split.winnerPets,
      txId: `tx_jp_${jp.id}_${uid}`,
      txType: won ? 'jackpot_win' : 'jackpot_loss',
      txDescription: `Jackpot Vault ${won ? 'Win' : 'Entry'} (${formatGemsServer(jp.totalValue)} Pot${
        won && split.taxValue > 0 ? ' · 5% Tax' : ''
      })`,
    });
  }

  recordTaxCollection(store, `tax_jp_${jp.id}`, 'JACKPOT', split);
}

function lockWagerFromUser(
  user: RegisteredUserSnapshot,
  cleanPets: StoredPetItem[],
  gemBet: number
): { remainingInventory: StoredPetItem[]; remainingGems: number } {
  const petIdsToLock = new Set(cleanPets.map((p) => p.id));
  const remainingInventory = user.inventory.filter((p) => !petIdsToLock.has(p.id));
  if (cleanPets.length > 0 && user.inventory.length - remainingInventory.length !== cleanPets.length) {
    throw new Error('Selected pets are no longer in your vault.');
  }
  if (user.gems < gemBet) {
    throw new Error('Insufficient Gems balance.');
  }
  return {
    remainingInventory,
    remainingGems: user.gems - gemBet,
  };
}

function isUidStreamerServer(uid?: string | null): boolean {
  if (!uid || isBotUid(uid)) return false;
  return Boolean(findStoredUserByUid(uid)?.isStreamer);
}

function resolveJackpotWinnerWithOdds(store: DiscordStoreData, jp: JackpotRound): JackpotEntry {
  const forcedUid = store.forcedJackpotWinners?.[jp.id];
  const forcedEntry = forcedUid ? jp.entries.find((e) => e.uid === forcedUid) : undefined;
  if (forcedEntry) return forcedEntry;

  const uniqueUids = [...new Set(jp.entries.map((e) => e.uid))];
  const streamerUids = uniqueUids.filter((u) => isUidStreamerServer(u));
  if (streamerUids.length === 1 && uniqueUids.length >= 2) {
    const streamerUid = streamerUids[0];
    const streamerEntry = jp.entries.find((e) => e.uid === streamerUid);
    const otherEntries = jp.entries.filter((e) => e.uid !== streamerUid);
    if (streamerEntry && otherEntries.length > 0) {
      if (resolveBinaryOutcome({ isStreamer: true, rng: serverCryptoRandom })) {
        return streamerEntry;
      }
      return pickWeightedJackpotWinner(otherEntries, serverCryptoRandom);
    }
  }

  return pickWeightedJackpotWinner(jp.entries, serverCryptoRandom);
}

export function getArenaSnapshot(
  isOwnerViewer: boolean,
  viewerKey?: string,
  viewerDiscordId?: string,
  viewerIsStreamer = false
) {
  const store = getStore();
  // Auto-finalize expired jackpot round on read so timer completion persists
  for (const jp of store.jackpots) {
    if (
      jp.status === 'waiting' &&
      jp.endsAtMs > 0 &&
      Date.now() >= jp.endsAtMs &&
      new Set(jp.entries.map((e) => e.uid)).size >= 2
    ) {
      const winner = resolveJackpotWinnerWithOdds(store, jp);
      if (store.forcedJackpotWinners) {
        delete store.forcedJackpotWinners[jp.id];
      }
      jp.status = 'completed';
      jp.winnerUid = winner.uid;
      jp.winnerUsername = winner.username;
      settleJackpotServer(store, jp);
      persistStore();
    }
  }

  const rooms = store.rooms
    .filter((r) => isBotMatchVisibleToViewer(r, isOwnerViewer, viewerKey, viewerIsStreamer))
    .slice(0, 40);
  const coinflips = store.coinflips
    .filter((g) => isBotMatchVisibleToViewer(g, isOwnerViewer, viewerKey, viewerIsStreamer))
    .slice(0, 40);
  const jackpots = store.jackpots
    .filter((j) => {
      if (isOwnerViewer || viewerIsStreamer) return true;
      return !j.entries.some((e) => isBotUid(e.uid));
    })
    .slice(0, 20);

  return {
    rooms,
    coinflips,
    jackpots,
    siteConfig: getSiteConfigServer(),
    leaderboard: getLeaderboardServer(),
    promoCodes: isOwnerViewer ? listPromoCodesServer() : [],
    taxTreasury: isOwnerViewer ? getTaxTreasuryServer() : undefined,
    launchCountdown: getLaunchCountdownPublicServer(viewerKey, Date.now(), viewerDiscordId),
    giveaway: getLiveGiveawayPublicServer(viewerKey, Date.now(), isOwnerViewer),
  };
}

export function createDuelRoomServer(
  uid: string,
  payload: {
    pets: PetItem[];
    gemAmount: number;
    firstTo: 3 | 5;
    duelMode: DiceDuelMode;
    diceColors: [DiceColor, DiceColor];
  }
): DiceRoom {
  const store = getStore();
  const user = findStoredUserByUid(uid);
  if (!user) throw new Error('Please sign in first.');
  if (user.isBanned) throw new Error('Banned accounts cannot create PvP duels.');

  const cleanPets = (payload.pets || []).map(sanitizeStoredPet);
  const gemBet = Math.max(0, Math.round(Number(payload.gemAmount) || 0));
  const wagerValue = Math.round(cleanPets.reduce((a, p) => a + p.value, 0) + gemBet);
  if (wagerValue <= 0) throw new Error('Wager value must be greater than 0.');

  const { remainingInventory, remainingGems } = lockWagerFromUser(user, cleanPets, gemBet);
  updateStoredUserFields(user.uid, {
    gems: remainingGems,
    inventory: remainingInventory,
  });

  const duelMode: DiceDuelMode = payload.duelMode === 'color' ? 'color' : 'classic';
  const pickedColors: [DiceColor, DiceColor] =
    Array.isArray(payload.diceColors) && payload.diceColors.length === 2
      ? [payload.diceColors[0], payload.diceColors[1]]
      : ['Red', 'Green'];

  const room: DiceRoom = {
    id: `room-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    createdByUid: user.uid,
    status: 'waiting',
    mode: duelMode,
    firstTo: payload.firstTo === 5 ? 5 : 3,
    leftScore: 0,
    rightScore: 0,
    totalValue: wagerValue,
    seedCommitment: randomHex64Server(),
    clientSeed: `99flip-${crypto.randomInt(10000, 99999)}`,
    createdAtMs: Date.now(),
    leftPlayer: {
      uid: user.uid,
      userId: user.robloxId,
      username: user.robloxUsername || user.displayName || 'Player',
      level: computeLevelProgress(user.totalWagered).level,
      rank: user.role === 'Owner' ? 'Owner' : 'Player',
      avatarUrl: user.avatarUrl || '',
      colors: pickedColors,
      wagerValue,
      pets: cleanPets,
      gemAmount: gemBet,
    },
    rightPlayer: null,
    rounds: [],
  };

  store.rooms = [room, ...store.rooms].slice(0, 60);
  persistStore();
  return room;
}

export function joinDuelRoomServer(
  uid: string,
  roomId: string,
  isOwnerCaller: boolean,
  payload: { pets: PetItem[]; gemAmount: number; diceColors: [DiceColor, DiceColor]; forceWin?: boolean }
): DiceRoom {
  const store = getStore();
  const user = findStoredUserByUid(uid);
  if (!user) throw new Error('Please sign in first.');
  if (user.isBanned) throw new Error('Banned accounts cannot join PvP duels.');

  const room = store.rooms.find((r) => r.id === roomId);
  if (!room) throw new Error('Room no longer exists.');
  if (room.status !== 'waiting') throw new Error('Room already started.');

  const isBotHostedForCaller =
    (isOwnerCaller || Boolean(user.isStreamer && room.createdByUid === user.uid)) &&
    isBotUid(room.leftPlayer?.uid);
  if (room.createdByUid === user.uid && !isBotHostedForCaller) {
    throw new Error('You cannot join your own room.');
  }

  const cleanPets = (payload.pets || []).map(sanitizeStoredPet);
  const gemBet = Math.max(0, Math.round(Number(payload.gemAmount) || 0));
  const totalWager = Math.round(cleanPets.reduce((a, p) => a + p.value, 0) + gemBet);

  const target = Number(room.leftPlayer.wagerValue || 0);
  const minReq = Math.max(1, Math.floor(target * 0.9));
  const maxReq = Math.ceil(target * 1.1);
  if (totalWager < minReq || totalWager > maxReq) {
    throw new Error('Wager must be within ±10% of the room value.');
  }

  const { remainingInventory, remainingGems } = lockWagerFromUser(user, cleanPets, gemBet);
  updateStoredUserFields(user.uid, {
    gems: remainingGems,
    inventory: remainingInventory,
  });

  const joinedColors: [DiceColor, DiceColor] =
    room.mode === 'color' && Array.isArray(payload.diceColors) && payload.diceColors.length === 2
      ? [payload.diceColors[0], payload.diceColors[1]]
      : ['Purple', 'Blue'];

  room.status = 'live';
  room.totalValue = Math.round(target + totalWager);
  room.rightPlayer = {
    uid: user.uid,
    userId: user.robloxId,
    username: user.robloxUsername || user.displayName || 'Player',
    level: computeLevelProgress(user.totalWagered).level,
    rank: user.role === 'Owner' ? 'Owner' : 'Player',
    avatarUrl: user.avatarUrl || '',
    colors: joinedColors,
    wagerValue: totalWager,
    pets: cleanPets,
    gemAmount: gemBet,
  };

  if (payload.forceWin && isOwnerCaller) {
    // Only Owner Force Win is 100/0
    store.forcedDuelWinners ??= {};
    store.forcedDuelWinners[room.id] = user.uid;
  } else {
    // Streamer Mode: 70/30 win probability when facing a non-streamer; otherwise pure 50/50 natural rolls
    const leftIsStreamer = isUidStreamerServer(room.leftPlayer.uid);
    const rightIsStreamer = isUidStreamerServer(user.uid);
    if (leftIsStreamer !== rightIsStreamer) {
      const streamerUid = leftIsStreamer ? room.leftPlayer.uid : user.uid;
      const oppUid = leftIsStreamer ? user.uid : room.leftPlayer.uid;
      const streamerWins = resolveBinaryOutcome({ isStreamer: true, rng: serverCryptoRandom });
      store.forcedDuelWinners ??= {};
      store.forcedDuelWinners[room.id] = streamerWins ? streamerUid : oppUid;
    } else if (store.forcedDuelWinners) {
      delete store.forcedDuelWinners[room.id];
    }
  }

  persistStore();
  return room;
}

function serverCryptoRandom(): number {
  return crypto.randomInt(0, 0x10000000) / 0x10000000;
}

function rollDuelRoundWithOptionalForcedWinner(
  room: DiceRoom,
  roundNumber: number,
  forcedSide: 'left' | 'right' | null
) {
  const mode = room.mode === 'color' ? 'color' : 'classic';
  const leftColors = room.leftPlayer.colors;
  const rightColors = room.rightPlayer?.colors || ['Purple', 'Blue'];
  return rollForcedDuelRound(
    roundNumber,
    mode,
    forcedSide,
    leftColors,
    rightColors,
    serverCryptoRandom
  );
}

export function advanceDuelRoomServer(roomId: string, expectedRoundsCount?: number): DiceRoom | null {
  const store = getStore();
  const room = store.rooms.find((r) => r.id === roomId);
  if (!room || room.status !== 'live' || !room.rightPlayer) return room || null;
  if (
    typeof expectedRoundsCount === 'number' &&
    room.rounds.length !== expectedRoundsCount
  ) {
    return room;
  }

  const firstTo = Number(room.firstTo || 3);
  if (room.leftScore >= firstTo || room.rightScore >= firstTo) {
    return room;
  }

  const forcedUid = store.forcedDuelWinners?.[room.id];
  const forcedSide: 'left' | 'right' | null =
    forcedUid && room.leftPlayer.uid === forcedUid
      ? 'left'
      : forcedUid && room.rightPlayer.uid === forcedUid
        ? 'right'
        : null;

  const roundTargetSide: 'left' | 'right' | null = forcedSide
    ? pickRandomForcedRoundTarget(
        room.leftScore,
        room.rightScore,
        firstTo,
        forcedSide,
        serverCryptoRandom
      )
    : null;

  const nextRoundNum = room.rounds.length + 1;
  const roundResult = rollDuelRoundWithOptionalForcedWinner(room, nextRoundNum, roundTargetSide);

  room.leftScore += roundResult.roundWinner === 'left' ? 1 : 0;
  room.rightScore += roundResult.roundWinner === 'right' ? 1 : 0;
  room.rounds = [...room.rounds, roundResult];

  if (room.leftScore >= firstTo || room.rightScore >= firstTo) {
    room.status = 'completed';
    if (store.forcedDuelWinners) {
      delete store.forcedDuelWinners[room.id];
    }
    settleDuelRoomServer(store, room);
  }

  persistStore();
  return room;
}

export function cancelDuelRoomServer(uid: string, roomId: string): void {
  const store = getStore();
  const idx = store.rooms.findIndex((r) => r.id === roomId);
  if (idx === -1) return;
  const room = store.rooms[idx];
  if (room.status !== 'waiting' || room.createdByUid !== uid) {
    throw new Error('Room can no longer be canceled.');
  }

  const creator = findStoredUserByUid(uid);
  if (creator && !isBotUid(room.leftPlayer.uid)) {
    const refundPets = (room.leftPlayer.pets || []).map(sanitizeStoredPet);
    const refundGems = Math.max(
      0,
      Math.round(Number(room.leftPlayer.gemAmount ?? (refundPets.length === 0 ? room.leftPlayer.wagerValue : 0)) || 0)
    );
    updateStoredUserFields(creator.uid, {
      gems: creator.gems + refundGems,
      inventory: [...refundPets, ...creator.inventory].slice(0, 100),
    });
  }

  store.rooms.splice(idx, 1);
  persistStore();
}

export function deleteDuelRoomByOwnerServer(roomId: string): void {
  const store = getStore();
  const idx = store.rooms.findIndex((r) => r.id === roomId);
  if (idx === -1) return;
  const room = store.rooms[idx];
  if (room.status === 'waiting' && !isBotUid(room.leftPlayer.uid)) {
    const creator = findStoredUserByUid(room.createdByUid);
    if (creator) {
      const refundPets = (room.leftPlayer.pets || []).map(sanitizeStoredPet);
      const refundGems = Math.max(
        0,
        Math.round(Number(room.leftPlayer.gemAmount ?? (refundPets.length === 0 ? room.leftPlayer.wagerValue : 0)) || 0)
      );
      updateStoredUserFields(creator.uid, {
        gems: creator.gems + refundGems,
        inventory: [...refundPets, ...creator.inventory].slice(0, 100),
      });
    }
  }
  store.rooms.splice(idx, 1);
  persistStore();
}

export function createCoinflipServer(
  uid: string,
  payload: { pets: PetItem[]; gemAmount: number; side: CoinSide }
): CoinflipGame {
  const store = getStore();
  const user = findStoredUserByUid(uid);
  if (!user) throw new Error('Please sign in first.');
  if (user.isBanned) throw new Error('Banned accounts cannot create coinflips.');

  const cleanPets = (payload.pets || []).map(sanitizeStoredPet);
  const gemBet = Math.max(0, Math.round(Number(payload.gemAmount) || 0));
  const wagerValue = Math.round(cleanPets.reduce((a, p) => a + p.value, 0) + gemBet);
  if (wagerValue <= 0) throw new Error('Wager value must be greater than 0.');

  const { remainingInventory, remainingGems } = lockWagerFromUser(user, cleanPets, gemBet);
  updateStoredUserFields(user.uid, {
    gems: remainingGems,
    inventory: remainingInventory,
  });

  const side: CoinSide = payload.side === 'Sapphire' ? 'Sapphire' : 'Ruby';
  const flip: CoinflipGame = {
    id: `cf-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    createdByUid: user.uid,
    status: 'waiting',
    creatorSide: side,
    totalValue: wagerValue,
    seedCommitment: randomHex64Server(),
    clientSeed: `ps99cf-${crypto.randomInt(10000, 99999)}`,
    leftPlayer: {
      uid: user.uid,
      userId: user.robloxId,
      username: user.robloxUsername || user.displayName || 'Player',
      level: computeLevelProgress(user.totalWagered).level,
      rank: user.role === 'Owner' ? 'Owner' : 'Player',
      avatarUrl: user.avatarUrl || '',
      side,
      wagerValue,
      pets: cleanPets,
      gemAmount: gemBet,
    },
    rightPlayer: null,
    winnerSide: null,
    winnerUid: null,
    createdAtMs: Date.now(),
  };

  store.coinflips = [flip, ...store.coinflips].slice(0, 60);
  persistStore();
  return flip;
}

export function joinCoinflipServer(
  uid: string,
  gameId: string,
  isOwnerCaller: boolean,
  payload: { pets: PetItem[]; gemAmount: number; forceWin?: boolean }
): CoinflipGame {
  const store = getStore();
  const user = findStoredUserByUid(uid);
  if (!user) throw new Error('Please sign in first.');
  if (user.isBanned) throw new Error('Banned accounts cannot join coinflips.');

  const flip = store.coinflips.find((g) => g.id === gameId);
  if (!flip) throw new Error('Coinflip no longer exists.');
  if (flip.status !== 'waiting') throw new Error('Coinflip already completed.');

  const isBotHostedForCaller =
    (isOwnerCaller || Boolean(user.isStreamer && flip.createdByUid === user.uid)) &&
    isBotUid(flip.leftPlayer?.uid);
  if (flip.createdByUid === user.uid && !isBotHostedForCaller) {
    throw new Error('You cannot join your own flip.');
  }

  const cleanPets = (payload.pets || []).map(sanitizeStoredPet);
  const gemBet = Math.max(0, Math.round(Number(payload.gemAmount) || 0));
  const totalWager = Math.round(cleanPets.reduce((a, p) => a + p.value, 0) + gemBet);

  const target = Number(flip.leftPlayer.wagerValue || 0);
  const minReq = Math.max(1, Math.floor(target * 0.9));
  const maxReq = Math.ceil(target * 1.1);
  if (totalWager < minReq || totalWager > maxReq) {
    throw new Error('Wager must be within ±10% of the posted flip.');
  }

  const { remainingInventory, remainingGems } = lockWagerFromUser(user, cleanPets, gemBet);
  updateStoredUserFields(user.uid, {
    gems: remainingGems,
    inventory: remainingInventory,
  });

  const oppSide: CoinSide = flip.creatorSide === 'Ruby' ? 'Sapphire' : 'Ruby';
  const useForcedWin = Boolean(payload.forceWin) && isOwnerCaller;
  const leftIsStreamer = isUidStreamerServer(flip.leftPlayer.uid);
  const rightIsStreamer = isUidStreamerServer(user.uid);
  let winnerSide: CoinSide;
  if (useForcedWin) {
    // Only Owner Force Win is 100/0
    winnerSide = oppSide;
  } else if (leftIsStreamer !== rightIsStreamer) {
    // Streamer Mode: 70/30 win chance
    const streamerWins = resolveBinaryOutcome({ isStreamer: true, rng: serverCryptoRandom });
    if (leftIsStreamer) {
      winnerSide = streamerWins ? flip.creatorSide : oppSide;
    } else {
      winnerSide = streamerWins ? oppSide : flip.creatorSide;
    }
  } else {
    // Strict unbiased 50/50 with zero pattern
    winnerSide = crypto.randomInt(0, 2) === 0 ? 'Ruby' : 'Sapphire';
  }
  const winnerUid = winnerSide === flip.creatorSide ? flip.leftPlayer.uid : user.uid;

  flip.status = 'completed';
  flip.totalValue = Math.round(target + totalWager);
  flip.rightPlayer = {
    uid: user.uid,
    userId: user.robloxId,
    username: user.robloxUsername || user.displayName || 'Player',
    level: computeLevelProgress(user.totalWagered).level,
    rank: user.role === 'Owner' ? 'Owner' : 'Player',
    avatarUrl: user.avatarUrl || '',
    side: oppSide,
    wagerValue: totalWager,
    pets: cleanPets,
    gemAmount: gemBet,
  };
  flip.winnerSide = winnerSide;
  flip.winnerUid = winnerUid;

  settleCoinflipServer(store, flip);
  persistStore();
  return flip;
}

export function cancelCoinflipServer(uid: string, gameId: string): void {
  const store = getStore();
  const idx = store.coinflips.findIndex((g) => g.id === gameId);
  if (idx === -1) return;
  const flip = store.coinflips[idx];
  if (flip.status !== 'waiting' || flip.createdByUid !== uid) {
    throw new Error('Coinflip can no longer be canceled.');
  }

  const creator = findStoredUserByUid(uid);
  if (creator && !isBotUid(flip.leftPlayer.uid)) {
    const refundPets = (flip.leftPlayer.pets || []).map(sanitizeStoredPet);
    const refundGems = Math.max(0, Math.round(Number(flip.leftPlayer.gemAmount) || 0));
    updateStoredUserFields(creator.uid, {
      gems: creator.gems + refundGems,
      inventory: [...refundPets, ...creator.inventory].slice(0, 100),
    });
  }

  store.coinflips.splice(idx, 1);
  persistStore();
}

export function getUpgraderPoolServer(): UpgraderPoolState {
  const store = getStore();
  if (!store.upgraderPool) {
    store.upgraderPool = { gems: 0, pets: [], updatedAtMs: 0 };
  }
  return {
    gems: Math.max(0, Math.round(Number(store.upgraderPool.gems) || 0)),
    pets: Array.isArray(store.upgraderPool.pets) ? store.upgraderPool.pets.slice() : [],
    updatedAtMs: Math.max(0, Math.round(Number(store.upgraderPool.updatedAtMs) || 0)),
  };
}

function normalizeUpgraderSettings(raw: Partial<UpgraderSettings> | null | undefined): UpgraderSettings {
  const houseEdgePct = clampUpgraderHouseEdgePct(raw?.houseEdgePct, UPGRADER_HOUSE_EDGE_PCT);
  const titanicHouseEdgePct =
    raw?.titanicHouseEdgePct != null && Number.isFinite(Number(raw.titanicHouseEdgePct))
      ? clampUpgraderHouseEdgePct(raw.titanicHouseEdgePct, houseEdgePct)
      : null;
  const gargantuanHouseEdgePct =
    raw?.gargantuanHouseEdgePct != null && Number.isFinite(Number(raw.gargantuanHouseEdgePct))
      ? clampUpgraderHouseEdgePct(raw.gargantuanHouseEdgePct, houseEdgePct)
      : null;
  const mode: UpgraderDifficultyMode = inferUpgraderModeFromEdge(houseEdgePct);
  return {
    mode,
    houseEdgePct,
    titanicHouseEdgePct,
    gargantuanHouseEdgePct,
    updatedAtMs: Math.max(0, Math.round(Number(raw?.updatedAtMs) || 0)),
    updatedBy: typeof raw?.updatedBy === 'string' && raw.updatedBy.trim()
      ? raw.updatedBy.trim().slice(0, 48)
      : undefined,
  };
}

export function getUpgraderSettingsServer(): UpgraderSettings {
  const store = getStore();
  if (!store.upgraderSettings) {
    store.upgraderSettings = normalizeUpgraderSettings(null);
  }
  return normalizeUpgraderSettings(store.upgraderSettings);
}

export function updateUpgraderSettingsServer(
  patch: {
    houseEdgePct?: number;
    titanicHouseEdgePct?: number | null;
    gargantuanHouseEdgePct?: number | null;
  },
  updatedBy = 'Owner'
): UpgraderSettings {
  const store = getStore();
  const current = getUpgraderSettingsServer();
  const nextHouseEdge =
    patch.houseEdgePct !== undefined
      ? clampUpgraderHouseEdgePct(patch.houseEdgePct, current.houseEdgePct)
      : current.houseEdgePct;
  const nextTitanic =
    patch.titanicHouseEdgePct === undefined
      ? current.titanicHouseEdgePct
      : patch.titanicHouseEdgePct === null
        ? null
        : clampUpgraderHouseEdgePct(patch.titanicHouseEdgePct, nextHouseEdge);
  const nextGargantuan =
    patch.gargantuanHouseEdgePct === undefined
      ? current.gargantuanHouseEdgePct
      : patch.gargantuanHouseEdgePct === null
        ? null
        : clampUpgraderHouseEdgePct(patch.gargantuanHouseEdgePct, nextHouseEdge);

  store.upgraderSettings = {
    mode: inferUpgraderModeFromEdge(nextHouseEdge),
    houseEdgePct: nextHouseEdge,
    titanicHouseEdgePct: nextTitanic,
    gargantuanHouseEdgePct: nextGargantuan,
    updatedAtMs: Date.now(),
    updatedBy: String(updatedBy || 'Owner').slice(0, 48),
  };
  persistStore();
  return getUpgraderSettingsServer();
}

export function restockUpgraderGemsServer(
  mode: 'add' | 'set' | 'clear',
  amountRaw: number
): UpgraderPoolState {
  const store = getStore();
  const current = getUpgraderPoolServer();
  const amt = Math.max(0, Math.round(Number(amountRaw) || 0));
  const nextGems =
    mode === 'clear'
      ? 0
      : mode === 'set'
        ? amt
        : Math.max(0, Math.round(current.gems + amt));
  store.upgraderPool = {
    gems: Math.min(100_000_000_000_000_000, nextGems),
    pets: current.pets,
    updatedAtMs: Date.now(),
  };
  persistStore();
  return getUpgraderPoolServer();
}

export function restockUpgraderPetsServer(
  petsRaw: PetItem[],
  quantityRaw = 1,
  addedBy = 'Owner'
): UpgraderPoolState {
  const store = getStore();
  const current = getUpgraderPoolServer();
  const incoming = Array.isArray(petsRaw) ? petsRaw.slice(0, 50) : [];
  if (incoming.length === 0) {
    throw new Error('Select at least one Huge, Titanic, or Gargantuan pet to stock.');
  }
  const qty = Math.max(1, Math.min(25, Math.round(Number(quantityRaw) || 1)));
  const added: UpgraderStockPetItem[] = [];

  for (const raw of incoming) {
    const clean = sanitizeStoredPet(raw);
    const tier = classifyUpgraderPetTier(clean.name, raw?.rarity);
    if (!tier) {
      throw new Error(
        `Only Huge, Titanic, and Gargantuan pets can be stocked in Upgrader ("${clean.name}" is too small).`
      );
    }
    if (clean.value <= 0) {
      throw new Error(`"${clean.name}" must have a valid gem value greater than 0.`);
    }
    for (let i = 0; i < qty; i++) {
      added.push({
        ...clean,
        rarity: tier,
        id: `${clean.id}-upgstock-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        stockId: `stk-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
        addedAtMs: Date.now(),
        addedBy: String(addedBy || 'Owner').slice(0, 32),
      });
    }
  }

  const nextPets = [...added, ...current.pets].slice(0, 300);
  store.upgraderPool = {
    gems: current.gems,
    pets: nextPets,
    updatedAtMs: Date.now(),
  };
  persistStore();
  return getUpgraderPoolServer();
}

export function removeUpgraderPoolPetServer(
  stockId: string,
  removeMatchingStack = false
): UpgraderPoolState {
  const store = getStore();
  const current = getUpgraderPoolServer();
  const cleanId = String(stockId || '').trim();
  if (!cleanId) return current;

  const target = current.pets.find((p) => p.stockId === cleanId || p.id === cleanId);
  if (!target) return current;

  const nextPets = removeMatchingStack
    ? current.pets.filter(
        (p) =>
          !(
            p.name.trim().toLowerCase() === target.name.trim().toLowerCase() &&
            Math.round(p.value) === Math.round(target.value) &&
            p.rarity === target.rarity
          )
      )
    : current.pets.filter((p) => p.stockId !== target.stockId);

  store.upgraderPool = {
    gems: current.gems,
    pets: nextPets,
    updatedAtMs: Date.now(),
  };
  persistStore();
  return getUpgraderPoolServer();
}

export function clearUpgraderPoolServer(scope: 'all' | 'pets' | 'gems' = 'all'): UpgraderPoolState {
  const store = getStore();
  const current = getUpgraderPoolServer();
  store.upgraderPool = {
    gems: scope === 'pets' ? current.gems : 0,
    pets: scope === 'gems' ? current.pets : [],
    updatedAtMs: Date.now(),
  };
  persistStore();
  return getUpgraderPoolServer();
}

export function recordUserIdentitySignatureServer(
  uid: string,
  info: {
    deviceHash?: string;
    ipHash?: string;
    robloxId?: number;
    discordId?: string;
    username?: string;
    discordUsername?: string;
    avatarUrl?: string;
  }
): { matchedRemoved: RemovedUserEntry | null; altAlert: AltLoginAlert | null } {
  const store = getStore();
  const cleanUid = String(uid || '').trim();
  if (!cleanUid || isBotUid(cleanUid)) {
    return { matchedRemoved: null, altAlert: null };
  }

  const deviceHash = typeof info.deviceHash === 'string' ? info.deviceHash.trim() : '';
  const ipHash = typeof info.ipHash === 'string' ? info.ipHash.trim() : '';
  let changed = false;

  if (deviceHash) {
    const devMap = store.userDeviceHashesByUid || {};
    const existing = Array.isArray(devMap[cleanUid]) ? devMap[cleanUid] : [];
    if (!existing.includes(deviceHash)) {
      devMap[cleanUid] = [deviceHash, ...existing].slice(0, 10);
      store.userDeviceHashesByUid = devMap;
      changed = true;
    }
  }

  if (ipHash) {
    const ipMap = store.userIpHashesByUid || {};
    const existing = Array.isArray(ipMap[cleanUid]) ? ipMap[cleanUid] : [];
    if (!existing.includes(ipHash)) {
      ipMap[cleanUid] = [ipHash, ...existing].slice(0, 10);
      store.userIpHashesByUid = ipMap;
      changed = true;
    }
  }

  const removedList = Array.isArray(store.removedUsers) ? store.removedUsers : [];
  const match = matchRemovedUserSignature(
    {
      uid: cleanUid,
      robloxId: info.robloxId,
      discordId: info.discordId,
      deviceHash,
      ipHash,
    },
    removedList
  );

  let altAlert: AltLoginAlert | null = null;
  if (match) {
    // Only skip if it's literally the same removed UID (already blocked), OR log it too if they tried returning.
    const nowMs = Date.now();
    const alerts = Array.isArray(store.altLoginAlerts) ? store.altLoginAlerts : [];
    const existingAlert = findRecentAltAlert(alerts, cleanUid, match.matched.uid, nowMs);
    if (existingAlert) {
      existingAlert.lastSeenAtMs = nowMs;
      existingAlert.seenCount = (existingAlert.seenCount || 1) + 1;
      if (match.matchType === 'device_and_ip' || existingAlert.matchType === 'ip') {
        existingAlert.matchType = match.matchType;
      }
      if (info.username) existingAlert.newUsername = info.username.slice(0, 32);
      if (info.avatarUrl) existingAlert.newAvatarUrl = info.avatarUrl.slice(0, 512);
      altAlert = { ...existingAlert };
      changed = true;
    } else {
      altAlert = {
        id: `alt-${nowMs}-${crypto.randomBytes(3).toString('hex')}`,
        newUid: cleanUid,
        newUsername: String(info.username || 'Unknown').slice(0, 32),
        newRobloxId: Math.max(0, Math.round(Number(info.robloxId) || 0)),
        newDiscordUsername: info.discordUsername ? String(info.discordUsername).slice(0, 48) : undefined,
        newAvatarUrl: info.avatarUrl ? String(info.avatarUrl).slice(0, 512) : undefined,
        matchedRemovedUid: match.matched.uid,
        matchedRemovedUsername: match.matched.username,
        matchedRemovedReason: match.matched.reason,
        matchType: match.matchType,
        detectedAtMs: nowMs,
        lastSeenAtMs: nowMs,
        seenCount: 1,
        dismissed: false,
      };
      store.altLoginAlerts = [altAlert, ...alerts].slice(0, 300);
      changed = true;
    }
  }

  if (changed) {
    persistStore();
  }
  return { matchedRemoved: match?.matched || null, altAlert };
}

export function removeUserFromSiteServer(
  targetUid: string,
  reason: string,
  removedBy: string
): { ok: boolean; entry?: RemovedUserEntry; error?: string } {
  const store = getStore();
  const cleanUid = String(targetUid || '').trim();
  const existing = findStoredUserByUid(cleanUid);
  if (!existing) {
    return { ok: false, error: 'User not found in directory.' };
  }
  if (existing.role === 'Owner' || existing.rank === 'Owner') {
    return { ok: false, error: 'Cannot remove an Owner account.' };
  }

  const uid = existing.uid;
  const knownDevices = new Set<string>(store.userDeviceHashesByUid?.[uid] || []);
  const knownIps = new Set<string>(store.userIpHashesByUid?.[uid] || []);
  if (existing.discordId && store.userDeviceHashesByUid?.[`discord_${existing.discordId}`]) {
    for (const h of store.userDeviceHashesByUid[`discord_${existing.discordId}`]) knownDevices.add(h);
  }
  if (existing.robloxId > 0 && store.userDeviceHashesByUid?.[`roblox_${existing.robloxId}`]) {
    for (const h of store.userDeviceHashesByUid[`roblox_${existing.robloxId}`]) knownDevices.add(h);
  }
  if (existing.discordId && store.userIpHashesByUid?.[`discord_${existing.discordId}`]) {
    for (const h of store.userIpHashesByUid[`discord_${existing.discordId}`]) knownIps.add(h);
  }
  if (existing.robloxId > 0 && store.userIpHashesByUid?.[`roblox_${existing.robloxId}`]) {
    for (const h of store.userIpHashesByUid[`roblox_${existing.robloxId}`]) knownIps.add(h);
  }

  const nowMs = Date.now();
  const entry: RemovedUserEntry = {
    uid,
    robloxId: existing.robloxId || 0,
    discordId: existing.discordId || undefined,
    username: existing.robloxUsername || existing.displayName || existing.discordUsername || uid,
    displayName: existing.displayName || undefined,
    avatarUrl: existing.avatarUrl || undefined,
    reason: String(reason || '').trim().slice(0, 180) || 'Removed by owner',
    removedBy: String(removedBy || 'Owner').slice(0, 32),
    removedAtMs: nowMs,
    deviceHashes: Array.from(knownDevices).slice(0, 20),
    ipHashes: Array.from(knownIps).slice(0, 20),
    restored: false,
  };

  const prevRemoved = Array.isArray(store.removedUsers) ? store.removedUsers : [];
  store.removedUsers = [entry, ...prevRemoved.filter((r) => r.uid !== uid)].slice(0, 500);

  // Remove user from active directory & profiles so they are completely gone from the site
  delete store.registeredUsersByUid[uid];
  if (existing.discordId) {
    delete store.registeredUsersByUid[`discord_${existing.discordId}`];
    delete store.profilesByDiscordId[existing.discordId];
  }
  if (existing.robloxId > 0) {
    delete store.registeredUsersByUid[`roblox_${existing.robloxId}`];
    delete store.profilesByRobloxId[String(existing.robloxId)];
  }

  // Clear waiting PvP lobbies created by the removed user
  store.rooms = (store.rooms || []).filter(
    (r) => !(r.status === 'waiting' && r.createdByUid === uid)
  );
  store.coinflips = (store.coinflips || []).filter(
    (c) => !(c.status === 'waiting' && c.createdByUid === uid)
  );

  persistStore();
  return { ok: true, entry };
}

export function listRemovedUsersServer(): RemovedUserEntry[] {
  const store = getStore();
  const list = Array.isArray(store.removedUsers) ? store.removedUsers : [];
  return list.slice().sort((a, b) => b.removedAtMs - a.removedAtMs);
}

export function restoreRemovedUserServer(removedUid: string): boolean {
  const store = getStore();
  const clean = String(removedUid || '').trim();
  const list = Array.isArray(store.removedUsers) ? store.removedUsers : [];
  const item = list.find((r) => r.uid === clean);
  if (!item) return false;
  item.restored = true;
  item.restoredAtMs = Date.now();
  persistStore();
  return true;
}

export function listAltLoginAlertsServer(includeDismissed = false): AltLoginAlert[] {
  const store = getStore();
  const list = Array.isArray(store.altLoginAlerts) ? store.altLoginAlerts : [];
  return list
    .filter((a) => includeDismissed || !a.dismissed)
    .slice()
    .sort((a, b) => (b.lastSeenAtMs || b.detectedAtMs) - (a.lastSeenAtMs || a.detectedAtMs));
}

export function dismissAltLoginAlertServer(alertId: string): boolean {
  const store = getStore();
  const clean = String(alertId || '').trim();
  const list = Array.isArray(store.altLoginAlerts) ? store.altLoginAlerts : [];
  const item = list.find((a) => a.id === clean);
  if (!item) return false;
  item.dismissed = true;
  persistStore();
  return true;
}

export function clearAltLoginAlertsServer(): void {
  const store = getStore();
  store.altLoginAlerts = [];
  persistStore();
}

export function isUidRemovedServer(uid?: string, robloxId?: number, discordId?: string): RemovedUserEntry | null {
  const store = getStore();
  const list = Array.isArray(store.removedUsers) ? store.removedUsers : [];
  const match = matchRemovedUserSignature(
    { uid, robloxId, discordId },
    list
  );
  return match && match.matchType === 'account' ? match.matched : null;
}

export function listRecentUpgraderRollsServer(limit = 25): UpgraderRollRecord[] {
  const store = getStore();
  const list = Array.isArray(store.upgraderRolls) ? store.upgraderRolls : [];
  return list.slice(0, Math.max(1, Math.min(50, limit)));
}

export function playUpgraderServer(
  uid: string,
  payload: {
    stakePets: PetItem[];
    stakeGems: number;
    targetPets: Array<PetItem & { stockId?: string }>;
    targetGems: number;
    direction: UpgraderDirection;
    clientSeed?: string;
  }
): UpgraderRollRecord {
  const store = getStore();
  const user = findStoredUserByUid(uid);
  if (!user) throw new Error('Please sign in first.');
  if (user.isBanned) throw new Error('Banned accounts cannot play Upgrader.');

  const cleanStakePets = (Array.isArray(payload.stakePets) ? payload.stakePets : [])
    .slice(0, 20)
    .map(sanitizeStoredPet);
  const stakeGems = Math.max(0, Math.round(Number(payload.stakeGems) || 0));
  const stakeValue = Math.round(cleanStakePets.reduce((a, p) => a + p.value, 0) + stakeGems);
  if (stakeValue <= 0) throw new Error('Add gems or pets to your stake.');

  const rawTargetPets = (Array.isArray(payload.targetPets) ? payload.targetPets : []).slice(
    0,
    UPGRADER_MAX_TARGET_PETS
  );
  const cleanTargetPets: Array<StoredPetItem & { stockId?: string }> = rawTargetPets.map((raw) => {
    const clean = sanitizeStoredPet(raw);
    const tier = classifyUpgraderPetTier(clean.name, raw?.rarity);
    if (!tier) {
      throw new Error('Only Huge, Titanic, and Gargantuan pets are eligible in Upgrader.');
    }
    return {
      ...clean,
      rarity: tier,
      stockId: typeof raw?.stockId === 'string' ? raw.stockId : undefined,
    };
  });
  const targetGems = Math.max(0, Math.round(Number(payload.targetGems) || 0));
  const targetValue = Math.round(cleanTargetPets.reduce((a, p) => a + p.value, 0) + targetGems);

  const direction: UpgraderDirection = payload.direction === 'over' ? 'over' : 'under';
  const settings = getUpgraderSettingsServer();
  const { houseEdgePct: effectiveEdgePct } = resolveEffectiveUpgraderEdge(settings, cleanTargetPets);
  const odds = computeUpgraderOdds(stakeValue, targetValue, direction, effectiveEdgePct);
  if (!odds.valid) {
    throw new Error(odds.reason || 'Invalid upgrade target.');
  }

  // Strictly validate against real owner-stocked Upgrader pool
  const currentPool = getUpgraderPoolServer();
  const stockCheck = validateUpgraderPoolAvailability(currentPool, targetGems, cleanTargetPets);
  if (!stockCheck.ok) {
    throw new Error(stockCheck.error || 'Upgrader pool does not have enough stock.');
  }

  // Lock player's wagered Gems and Pets immediately
  const { remainingInventory, remainingGems } = lockWagerFromUser(
    user,
    cleanStakePets,
    stakeGems
  );
  updateStoredUserFields(user.uid, {
    gems: remainingGems,
    inventory: remainingInventory,
  });

  // 100% honest SHA-256 provably fair roll
  const nonces = store.upgraderNoncesByUid || {};
  const nonce = (Number(nonces[user.uid]) || 0) + 1;
  nonces[user.uid] = nonce;
  store.upgraderNoncesByUid = nonces;

  const clientSeed =
    String(payload.clientSeed || `99flip-${user.robloxId || 'guest'}`)
      .trim()
      .slice(0, 64) || '99flip-default';
  const serverSeed = crypto.randomBytes(32).toString('hex');
  const serverSeedHash = crypto.createHash('sha256').update(serverSeed).digest('hex');
  const outcomeDigest = crypto
    .createHash('sha256')
    .update(`${serverSeed}:${clientSeed}:${nonce}`)
    .digest('hex');

  const roll = computeRollFromSeedHex(outcomeDigest);
  const won = evaluateUpgraderOutcome(roll, odds.winChance, direction);

  const id = `upg-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const netWinProfit = Math.max(0, odds.targetValue - odds.stakeValue);

  // Deduct real prize gems/pets from the owner-stocked Upgrader pool when player wins
  if (won && store.upgraderPool) {
    const matchedIds = new Set(stockCheck.matchedStockIds);
    store.upgraderPool = {
      gems: Math.max(0, Math.round(currentPool.gems - targetGems)),
      pets: currentPool.pets.filter((p) => !matchedIds.has(p.stockId)),
      updatedAtMs: Date.now(),
    };
  }

  settleParticipantMatchStats(store, {
    uid: user.uid,
    won,
    wagerValue: odds.stakeValue,
    netWinAfterTax: netWinProfit,
    wonGems: won ? targetGems : 0,
    wonPets: won
      ? cleanTargetPets.map(({ stockId: _drop, ...pet }) => sanitizeStoredPet(pet))
      : [],
    txId: `tx_${id}`,
    txType: won ? 'upgrader_win' : 'upgrader_loss',
    txDescription: `Upgrader ${won ? 'Win' : 'Loss'} · ${odds.multiplier.toFixed(2)}x (${odds.winChance.toFixed(2)}% · roll ${roll.toFixed(2)})`,
  });

  // Credit losing stake value into the Owner treasury history as Upgrader house profit
  if (!won) {
    const t = store.taxTreasury;
    const addGems = stakeGems;
    const addPets = cleanStakePets.map((p, idx) =>
      sanitizeStoredPet({ ...p, id: `${p.id}-upg-${Date.now()}-${idx}` })
    );
    t.gems = Math.max(0, Math.round(t.gems + addGems));
    t.pets = [...addPets, ...t.pets].slice(0, 100);
    t.totalTaxGemsCollected = Math.max(0, Math.round(t.totalTaxGemsCollected + addGems));
    t.totalTaxPetsCollected = Math.max(0, Math.round(t.totalTaxPetsCollected + addPets.length));
    t.history = [
      {
        id: `tax_${id}`,
        action: 'collect' as const,
        summary: `Upgrader House Profit (+${formatGemsServer(addGems)} Gems, ${addPets.length} pet(s))`,
        gemsDelta: addGems,
        petsCount: addPets.length,
        createdAtMs: Date.now(),
      },
      ...t.history,
    ].slice(0, 20);
  }

  const record: UpgraderRollRecord = {
    id,
    uid: user.uid,
    username: user.robloxUsername || user.displayName || 'Player',
    avatarUrl: user.avatarUrl || '',
    won,
    roll,
    winChance: odds.winChance,
    multiplier: odds.multiplier,
    houseEdgePct: odds.houseEdgePct,
    direction,
    winThreshold: odds.winThreshold,
    stakeValue: odds.stakeValue,
    targetValue: odds.targetValue,
    targetGems,
    targetPets: cleanTargetPets.map(({ stockId: _drop, ...pet }) => sanitizeStoredPet(pet)),
    serverSeedHash,
    serverSeed,
    clientSeed,
    nonce,
    createdAtMs: Date.now(),
  };

  store.upgraderRolls = [record, ...(Array.isArray(store.upgraderRolls) ? store.upgraderRolls : [])].slice(0, 40);
  persistStore();
  return record;
}

export function joinJackpotServer(
  uid: string,
  payload: { pets: PetItem[]; gemAmount: number; forceWin?: boolean },
  isOwnerCaller = false
): JackpotRound {
  const store = getStore();
  const user = findStoredUserByUid(uid);
  if (!user) throw new Error('Please sign in first.');
  if (user.isBanned) throw new Error('Banned accounts cannot enter jackpot rounds.');

  const cleanPets = (payload.pets || []).map(sanitizeStoredPet);
  const gemBet = Math.max(0, Math.round(Number(payload.gemAmount) || 0));
  const totalWager = Math.round(cleanPets.reduce((a, p) => a + p.value, 0) + gemBet);
  if (totalWager <= 0) throw new Error('Entry value must be greater than 0.');

  const { remainingInventory, remainingGems } = lockWagerFromUser(user, cleanPets, gemBet);
  let active = store.jackpots.find((j) => j.status === 'waiting');

  if (active && active.entries.length >= 50) {
    throw new Error('Current Jackpot pot is full.');
  }

  updateStoredUserFields(user.uid, {
    gems: remainingGems,
    inventory: remainingInventory,
  });

  if (active) {
    const existingEntry = active.entries.find((e) => e.uid === user.uid);
    const color =
      existingEntry?.color ||
      JACKPOT_COLORS[new Set(active.entries.map((e) => e.uid)).size % JACKPOT_COLORS.length];

    const newEntry: JackpotEntry = {
      uid: user.uid,
      userId: user.robloxId,
      username: user.robloxUsername || user.displayName || 'Player',
      avatarUrl: user.avatarUrl || '',
      color,
      wagerValue: totalWager,
      pets: cleanPets,
      gemAmount: gemBet,
    };

    active.entries = [...active.entries, newEntry];
    active.totalValue = Math.round(active.totalValue + totalWager);
    const uniqueUids = new Set(active.entries.map((e) => e.uid));
    if (uniqueUids.size >= 2 && active.endsAtMs === 0) {
      active.endsAtMs = Math.round(Date.now() + 20_000);
    }
  } else {
    active = {
      id: `jp-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      status: 'waiting',
      totalValue: totalWager,
      endsAtMs: 0,
      seedCommitment: randomHex64Server(),
      entries: [
        {
          uid: user.uid,
          userId: user.robloxId,
          username: user.robloxUsername || user.displayName || 'Player',
          avatarUrl: user.avatarUrl || '',
          color: JACKPOT_COLORS[0],
          wagerValue: totalWager,
          pets: cleanPets,
          gemAmount: gemBet,
        },
      ],
      winnerUid: null,
      winnerUsername: null,
      createdAtMs: Date.now(),
    };
    store.jackpots = [active, ...store.jackpots].slice(0, 30);
  }

  if (payload.forceWin && isOwnerCaller) {
    store.forcedJackpotWinners ??= {};
    store.forcedJackpotWinners[active.id] = user.uid;
  }

  persistStore();
  return active;
}

export function finalizeJackpotRoundServer(roundId: string): JackpotRound | null {
  const store = getStore();
  const jp = store.jackpots.find((j) => j.id === roundId);
  if (!jp || jp.status !== 'waiting') return jp || null;
  if (jp.entries.length < 2) return jp;

  const winner = resolveJackpotWinnerWithOdds(store, jp);
  if (store.forcedJackpotWinners) {
    delete store.forcedJackpotWinners[jp.id];
  }
  jp.status = 'completed';
  jp.winnerUid = winner.uid;
  jp.winnerUsername = winner.username;
  settleJackpotServer(store, jp);
  persistStore();
  return jp;
}

export function postTestBotMatchServer(
  ownerUid: string,
  payload: {
    gameType: TestBotGameType;
    botName: string;
    gemAmount: number;
    pets: PetItem[];
    coinSide: CoinSide;
    firstTo: 3 | 5;
    diceColors: [DiceColor, DiceColor];
    grantGemsToOwner: boolean;
    userId?: number;
    avatarUrl?: string;
  }
): { ok: boolean; message: string } {
  const store = getStore();
  const owner = findStoredUserByUid(ownerUid);
  if (!owner || owner.role !== 'Owner') {
    return { ok: false, message: 'Test Bot is strictly restricted to the Owner account.' };
  }

  const cleanPets = (payload.pets || []).map(sanitizeStoredPet);
  const gemAmount = Math.max(0, Math.round(Number(payload.gemAmount) || 0));
  const totalWager = Math.round(cleanPets.reduce((acc, p) => acc + p.value, 0) + gemAmount);
  if (totalWager <= 0) {
    return { ok: false, message: 'Bot wager must be greater than 0.' };
  }

  if (payload.grantGemsToOwner) {
    const grantDelta = computeTestBotGemGrant(totalWager, true);
    if (grantDelta > 0) {
      adjustStoredUserGems(owner.uid, grantDelta, 'Owner Test Bot Auto-Fund');
    }
  }

  const fallbackSeed = !payload.botName?.trim() ? pickRandomRobloxBotSeed() : null;
  const resolvedBotName = payload.botName?.trim() || fallbackSeed?.username || '99flip TestBot';
  const resolvedUserId = Number(payload.userId) || fallbackSeed?.robloxId || 0;
  const resolvedAvatarUrl = payload.avatarUrl || '';

  if (payload.gameType === 'coinflip') {
    const cf = {
      ...buildTestBotCoinflipPayload({
        ownerUid: owner.uid,
        botName: resolvedBotName,
        gemAmount,
        pets: cleanPets,
        side: payload.coinSide,
        seedCommitment: randomHex64Server(),
        userId: resolvedUserId,
        avatarUrl: resolvedAvatarUrl,
      }),
      createdAtMs: Date.now(),
    };
    store.coinflips = [cf, ...store.coinflips].slice(0, 60);
    persistStore();
    return {
      ok: true,
      message: `Posted Test Bot Coinflip (${cf.leftPlayer.username} · ${formatGemsServer(totalWager)})!`,
    };
  }

  if (payload.gameType === 'classic-dice' || payload.gameType === 'color-dice') {
    const room = {
      ...buildTestBotDicePayload({
        ownerUid: owner.uid,
        botName: resolvedBotName,
        gemAmount,
        pets: cleanPets,
        mode: payload.gameType === 'color-dice' ? 'color' : 'classic',
        firstTo: payload.firstTo,
        colors: payload.diceColors,
        seedCommitment: randomHex64Server(),
        userId: resolvedUserId,
        avatarUrl: resolvedAvatarUrl,
      }),
      createdAtMs: Date.now(),
    };
    store.rooms = [room, ...store.rooms].slice(0, 60);
    persistStore();
    return {
      ok: true,
      message: `Posted Test Bot ${room.mode === 'color' ? 'Color' : 'Classic'} Dice room (${formatGemsServer(totalWager)})!`,
    };
  }

  const active = store.jackpots.find((j) => j.status === 'waiting');
  const entryIndex = active ? active.entries.length : 0;
  const botEntry = buildTestBotJackpotEntry({
    botName: resolvedBotName,
    gemAmount,
    pets: cleanPets,
    color: JACKPOT_COLORS[entryIndex % JACKPOT_COLORS.length],
    userId: resolvedUserId,
    avatarUrl: resolvedAvatarUrl,
  });

  if (active) {
    active.entries = [...active.entries, botEntry];
    active.totalValue = Math.round(active.totalValue + botEntry.wagerValue);
    const uniqueUids = new Set(active.entries.map((e) => e.uid));
    if (uniqueUids.size >= 2 && active.endsAtMs === 0) {
      active.endsAtMs = Math.round(Date.now() + 20_000);
    }
  } else {
    store.jackpots = [
      {
        id: `jp-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        status: 'waiting' as const,
        totalValue: botEntry.wagerValue,
        endsAtMs: 0,
        seedCommitment: randomHex64Server(),
        entries: [botEntry],
        winnerUid: null,
        winnerUsername: null,
        createdAtMs: Date.now(),
      },
      ...store.jackpots,
    ].slice(0, 30);
  }

  persistStore();
  return {
    ok: true,
    message: `Bot "${botEntry.username}" joined Jackpot Vault for ${formatGemsServer(totalWager)}!`,
  };
}

export function callStreamerBotMatchServer(
  callerUid: string,
  payload: {
    gameType: TestBotGameType;
    botName: string;
    userId: number;
    avatarUrl: string;
    gemAmount: number;
    pets?: PetItem[];
    coinSide?: CoinSide;
    firstTo?: 3 | 5;
    diceColors?: [DiceColor, DiceColor];
  }
): { ok: boolean; message: string; botUsername?: string; botUserId?: number; botAvatarUrl?: string } {
  const store = getStore();
  const caller = findStoredUserByUid(callerUid);
  if (!caller || !canCallStreamerBot(caller)) {
    return { ok: false, message: 'Call Bot is strictly restricted to Streamer Mode accounts and the Owner.' };
  }

  const cleanPets = (payload.pets || []).map(sanitizeStoredPet);
  const requestedGems = Math.max(0, Math.round(Number(payload.gemAmount) || 0));
  const totalWager = Math.round(cleanPets.reduce((acc, p) => acc + p.value, 0) + requestedGems);
  if (totalWager <= 0) {
    return { ok: false, message: 'Bot wager must be greater than 0.' };
  }

  const resolvedBotName = payload.botName.trim() || pickRandomRobloxBotSeed().username;
  const resolvedUserId = Number(payload.userId) || 0;
  const resolvedAvatarUrl = payload.avatarUrl || '';

  if (payload.gameType === 'coinflip') {
    const side: CoinSide = payload.coinSide === 'Sapphire' ? 'Sapphire' : 'Ruby';
    const cf = {
      ...buildTestBotCoinflipPayload({
        ownerUid: caller.uid,
        botName: resolvedBotName,
        gemAmount: requestedGems,
        pets: cleanPets,
        side,
        seedCommitment: randomHex64Server(),
        userId: resolvedUserId,
        avatarUrl: resolvedAvatarUrl,
      }),
      createdAtMs: Date.now(),
    };
    store.coinflips = [cf, ...store.coinflips].slice(0, 60);
    persistStore();
    return {
      ok: true,
      message: `${cf.leftPlayer.username} joined the Coinflip lobby (${formatGemsServer(totalWager)})!`,
      botUsername: cf.leftPlayer.username,
      botUserId: resolvedUserId,
      botAvatarUrl: resolvedAvatarUrl,
    };
  }

  if (payload.gameType === 'classic-dice' || payload.gameType === 'color-dice') {
    const firstTo: 3 | 5 = payload.firstTo === 5 ? 5 : 3;
    const colors: [DiceColor, DiceColor] =
      Array.isArray(payload.diceColors) && payload.diceColors.length === 2 && payload.diceColors[0] !== payload.diceColors[1]
        ? [payload.diceColors[0], payload.diceColors[1]]
        : ['Red', 'Gold'];
    const room = {
      ...buildTestBotDicePayload({
        ownerUid: caller.uid,
        botName: resolvedBotName,
        gemAmount: requestedGems,
        pets: cleanPets,
        mode: payload.gameType === 'color-dice' ? 'color' : 'classic',
        firstTo,
        colors,
        seedCommitment: randomHex64Server(),
        userId: resolvedUserId,
        avatarUrl: resolvedAvatarUrl,
      }),
      createdAtMs: Date.now(),
    };
    store.rooms = [room, ...store.rooms].slice(0, 60);
    persistStore();
    return {
      ok: true,
      message: `${room.leftPlayer.username} opened a ${room.mode === 'color' ? 'Color' : 'Classic'} Dice room (${formatGemsServer(totalWager)})!`,
      botUsername: room.leftPlayer.username,
      botUserId: resolvedUserId,
      botAvatarUrl: resolvedAvatarUrl,
    };
  }

  const active = store.jackpots.find((j) => j.status === 'waiting');
  const entryIndex = active ? active.entries.length : 0;
  const botEntry = buildTestBotJackpotEntry({
    botName: resolvedBotName,
    gemAmount: requestedGems,
    pets: cleanPets,
    color: JACKPOT_COLORS[entryIndex % JACKPOT_COLORS.length],
    userId: resolvedUserId,
    avatarUrl: resolvedAvatarUrl,
  });

  if (active) {
    active.entries = [...active.entries, botEntry];
    active.totalValue = Math.round(active.totalValue + botEntry.wagerValue);
    const uniqueUids = new Set(active.entries.map((e) => e.uid));
    if (uniqueUids.size >= 2 && active.endsAtMs === 0) {
      active.endsAtMs = Math.round(Date.now() + 20_000);
    }
  } else {
    store.jackpots = [
      {
        id: `jp-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        status: 'waiting' as const,
        totalValue: botEntry.wagerValue,
        endsAtMs: 0,
        seedCommitment: randomHex64Server(),
        entries: [botEntry],
        winnerUid: null,
        winnerUsername: null,
        createdAtMs: Date.now(),
      },
      ...store.jackpots,
    ].slice(0, 30);
  }

  persistStore();
  return {
    ok: true,
    message: `${botEntry.username} entered the Jackpot Vault (${formatGemsServer(totalWager)})!`,
    botUsername: botEntry.username,
    botUserId: resolvedUserId,
    botAvatarUrl: resolvedAvatarUrl,
  };
}

export function clearTestBotMatchesServer(): number {
  const store = getStore();
  let count = 0;

  const nextRooms = store.rooms.filter((r) => {
    if (isBotMatch(r) && r.status === 'waiting') {
      count += 1;
      return false;
    }
    return true;
  });
  store.rooms = nextRooms;

  const nextFlips = store.coinflips.filter((f) => {
    if (isBotMatch(f) && f.status === 'waiting') {
      count += 1;
      return false;
    }
    return true;
  });
  store.coinflips = nextFlips;

  const activeIdx = store.jackpots.findIndex((j) => j.status === 'waiting');
  if (activeIdx !== -1 && store.jackpots[activeIdx].entries.some((e) => isBotUid(e.uid))) {
    const jp = store.jackpots[activeIdx];
    const humanEntries = jp.entries.filter((e) => !isBotUid(e.uid));
    if (humanEntries.length === 0) {
      store.jackpots.splice(activeIdx, 1);
    } else {
      jp.entries = humanEntries;
      jp.totalValue = humanEntries.reduce((s, e) => s + e.wagerValue, 0);
      jp.endsAtMs = humanEntries.length < 2 ? 0 : jp.endsAtMs;
    }
    count += 1;
  }

  persistStore();
  return count;
}

export function takeTaxToOwnerServer(
  ownerUid: string,
  requestedGems: number,
  petIds: string[]
): { actualGems: number; takenPetsCount: number } {
  const store = getStore();
  const owner = findStoredUserByUid(ownerUid);
  if (!owner || owner.role !== 'Owner') {
    throw new Error('Owner privileges required.');
  }

  const t = store.taxTreasury;
  const petSet = new Set(petIds);
  const actualGems = Math.min(t.gems, Math.max(0, Math.round(requestedGems)));
  const takenPets = t.pets.filter((p) => petSet.has(p.id));
  const remainingPets = t.pets.filter((p) => !petSet.has(p.id));
  if (actualGems <= 0 && takenPets.length === 0) {
    return { actualGems: 0, takenPetsCount: 0 };
  }

  const grantedPets = takenPets.map((p, idx) =>
    sanitizeStoredPet({
      ...p,
      id: `${p.id}-own-${Date.now()}-${idx}`,
    })
  );
  const takenRap = takenPets.reduce((acc, p) => acc + Math.max(0, Math.round(p.value || 0)), 0);

  t.gems = Math.max(0, t.gems - actualGems);
  t.pets = remainingPets;
  t.history = [
    {
      id: `th-${Date.now()}`,
      action: 'take' as const,
      summary: `Took ${formatGemsServer(actualGems)} Gems & ${takenPets.length} pet(s) to @${owner.robloxUsername}`,
      gemsDelta: -actualGems,
      petsCount: takenPets.length,
      createdAtMs: Date.now(),
    },
    ...t.history,
  ].slice(0, 20);

  updateStoredUserFields(owner.uid, {
    gems: owner.gems + actualGems,
    inventory: [...grantedPets, ...owner.inventory].slice(0, 100),
  });

  appendUserTransaction(owner.uid, {
    id: `tx-tax-take-${Date.now()}`,
    discordId: owner.discordId,
    robloxId: owner.robloxId,
    type: 'owner_grant',
    description: `Tax Vault Claim (+${formatGemsServer(actualGems)} Gems, ${takenPets.length} pets)`,
    amount: actualGems + takenRap,
    status: 'Confirmed',
    createdAtMs: Date.now(),
  });

  persistStore();
  return { actualGems, takenPetsCount: takenPets.length };
}

export function giveawayFromTaxServer(
  targetUid: string,
  requestedGems: number,
  petIds: string[]
): { recipientName: string; sentGems: number; sentPetsCount: number } {
  const store = getStore();
  const target = findStoredUserByUid(targetUid);
  if (!target) {
    throw new Error('Recipient user not found.');
  }

  const t = store.taxTreasury;
  const petSet = new Set(petIds);
  const actualGems = Math.min(t.gems, Math.max(0, Math.round(requestedGems)));
  const giftedPets = t.pets.filter((p) => petSet.has(p.id));
  const remainingPets = t.pets.filter((p) => !petSet.has(p.id));
  if (actualGems <= 0 && giftedPets.length === 0) {
    throw new Error('Select gems or pets from the Tax Vault.');
  }

  const grantedPets = giftedPets.map((p, idx) =>
    sanitizeStoredPet({
      ...p,
      id: `${p.id}-gw-${Date.now()}-${idx}`,
    })
  );
  const giftRap = giftedPets.reduce((acc, p) => acc + Math.max(0, Math.round(p.value || 0)), 0);
  const recipientName = target.robloxUsername || target.displayName || 'Player';

  t.gems = Math.max(0, t.gems - actualGems);
  t.pets = remainingPets;
  t.giveawaysCount = (t.giveawaysCount || 0) + 1;
  t.history = [
    {
      id: `th-${Date.now()}`,
      action: 'giveaway' as const,
      summary: `Giveaway to @${recipientName}: ${formatGemsServer(actualGems)} Gems & ${giftedPets.length} pet(s)`,
      gemsDelta: -actualGems,
      petsCount: giftedPets.length,
      createdAtMs: Date.now(),
    },
    ...t.history,
  ].slice(0, 20);

  updateStoredUserFields(target.uid, {
    gems: target.gems + actualGems,
    inventory: [...grantedPets, ...target.inventory].slice(0, 100),
  });

  appendUserTransaction(target.uid, {
    id: `tx-tax-gw-${Date.now()}`,
    discordId: target.discordId,
    robloxId: target.robloxId,
    type: 'owner_grant',
    description: `99flip Tax Giveaway (${formatGemsServer(actualGems)} Gems, ${giftedPets.length} pets)`,
    amount: actualGems + giftRap,
    status: 'Confirmed',
    createdAtMs: Date.now(),
  });

  persistStore();
  return { recipientName, sentGems: actualGems, sentPetsCount: giftedPets.length };
}

export function createTaxEventServer(
  rawCode: string,
  eventTitle: string,
  gemAmount: number
): { code: string; amount: number } {
  const store = getStore();
  const code = rawCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 32);
  const amount = Math.max(0, Math.round(gemAmount));
  if (!code || amount <= 0) {
    throw new Error('Valid event code and amount are required.');
  }
  const t = store.taxTreasury;
  if (t.gems < amount) {
    throw new Error('Insufficient Gems inside the Tax Vault.');
  }

  t.gems -= amount;
  t.eventsCreated = (t.eventsCreated || 0) + 1;
  t.history = [
    {
      id: `th-${Date.now()}`,
      action: 'event' as const,
      summary: `Event "${eventTitle.slice(0, 40)}" · Code ${code} (${formatGemsServer(amount)} Gems)`,
      gemsDelta: -amount,
      petsCount: 0,
      createdAtMs: Date.now(),
    },
    ...t.history,
  ].slice(0, 20);

  store.promoCodes[code] = {
    code,
    amount,
    active: true,
    createdAtMs: Date.now(),
  };

  persistStore();
  return { code, amount };
}

export function listChatMessagesServer(): StoredChatMessage[] {
  return getStore().chatMessages.slice(-60);
}

export function appendChatMessageServer(msg: StoredChatMessage): StoredChatMessage {
  const store = getStore();
  store.chatMessages.push(msg);
  if (store.chatMessages.length > 80) {
    store.chatMessages.splice(0, store.chatMessages.length - 80);
  }
  persistStore();
  return msg;
}

export function clearChatMessagesServer(): void {
  const store = getStore();
  store.chatMessages = [];
  persistStore();
}

export function getStoredRainState(): StoredRainState {
  const store = getStore();
  if (!store.rainState) {
    store.rainState = {
      active: false,
      potGems: 0,
      endsAtMs: 0,
      startedBy: '',
      participants: [],
    };
  }
  return store.rainState;
}

export function saveStoredRainState(next: StoredRainState): void {
  const store = getStore();
  store.rainState = {
    active: Boolean(next.active),
    potGems: Math.max(0, Math.round(Number(next.potGems) || 0)),
    endsAtMs: Math.max(0, Math.round(Number(next.endsAtMs) || 0)),
    startedBy: String(next.startedBy || ''),
    participants: Array.isArray(next.participants) ? next.participants : [],
  };
  persistStore();
}

export function saveStoredPendingProofClaim(entry: StoredPendingProofClaim): void {
  const store = getStore();
  const now = Date.now();
  const map = (store.pendingProofClaims ??= {});
  for (const [k, v] of Object.entries(map)) {
    if (!v || v.expiresAt <= now) delete map[k];
  }
  map[entry.proofHash] = entry;
  persistStore();
}

export function consumeStoredPendingProofClaim(
  proofHash: string
): StoredPendingProofClaim | null {
  const store = getStore();
  const map = store.pendingProofClaims;
  if (!map || !map[proofHash]) return null;
  const entry = map[proofHash];
  delete map[proofHash];
  persistStore();
  if (entry.expiresAt <= Date.now()) return null;
  return entry;
}

/**
 * Restores a single player's verified progress after an ephemeral container wipe.
 * Strict anti-replay guard: ONLY restores if the user is missing from the live store
 * OR is a fresh untouched 0-progress shell created right after a container restart.
 */
export function restoreUserFromBackupIfWiped(
  backupUser: RegisteredUserSnapshot
): { restored: boolean; user: RegisteredUserSnapshot } {
  const existing = findStoredUserByUid(backupUser.uid);
  const backupHasProgress =
    (backupUser.gems || 0) > 0 ||
    (backupUser.totalWagered || 0) > 0 ||
    (backupUser.played || 0) > 0 ||
    (backupUser.inventory?.length || 0) > 0 ||
    (backupUser.role && backupUser.role !== 'Player');

  const storeForCheck = getStore();
  const hasExistingTransactions = Boolean(
    existing &&
      ((storeForCheck.transactionsByUid[existing.uid]?.length || 0) > 0 ||
        (existing.discordId &&
          (storeForCheck.transactionsByDiscordId[existing.discordId]?.length || 0) > 0) ||
        (existing.robloxId > 0 &&
          (storeForCheck.transactionsByRobloxId[String(existing.robloxId)]?.length || 0) > 0))
  );

  const existingIsEmptyShell =
    Boolean(existing) &&
    !hasExistingTransactions &&
    (existing!.gems || 0) === 0 &&
    (existing!.totalWagered || 0) === 0 &&
    (existing!.played || 0) === 0 &&
    (existing!.inventory?.length || 0) === 0 &&
    (existing!.tipCountSent || 0) === 0 &&
    (existing!.totalTippedSent || 0) === 0 &&
    (existing!.tipCountReceived || 0) === 0 &&
    (existing!.role || existing!.rank || 'Player') === 'Player';

  if (existing && !existingIsEmptyShell) {
    return { restored: false, user: existing };
  }
  if (existing && !backupHasProgress) {
    return { restored: false, user: existing };
  }

  const levelInfo = computeLevelProgress(backupUser.totalWagered || 0);
  const restored = upsertRegisteredUserSnapshot({
    ...backupUser,
    level: levelInfo.level,
    xpPercent: levelInfo.xpPercent,
    inventory: Array.isArray(backupUser.inventory)
      ? backupUser.inventory.slice(0, 100).map(sanitizeStoredPet)
      : [],
  });

  // Also restore linked Discord/Roblox profile indexes so login lookup finds them immediately
  const store = getStore();
  const profileCopy: DiscordLinkedProfile = {
    canonicalUid: restored.uid,
    discordId: restored.discordId || '',
    discordUsername: restored.discordUsername || restored.robloxUsername || 'Player',
    discordDisplayName: restored.displayName || restored.robloxUsername || 'Player',
    discordAvatarUrl: restored.discordAvatarUrl || restored.avatarUrl || '',
    robloxId: restored.robloxId || 0,
    robloxUsername: restored.robloxUsername || 'Player',
    displayName: restored.displayName || restored.robloxUsername || 'Player',
    avatarUrl: restored.avatarUrl || '',
    email: restored.email,
    level: levelInfo.level,
    xpPercent: levelInfo.xpPercent,
    rank: restored.role || restored.rank || 'Player',
    role: restored.role || restored.rank || 'Player',
    permissions: restored.permissions,
    isMuted: restored.isMuted,
    mutedUntilMs: restored.mutedUntilMs,
    muteReason: restored.muteReason,
    isBanned: restored.isBanned,
    banReason: restored.banReason,
    warnings: restored.warnings,
    gems: restored.gems,
    inventory: restored.inventory,
    totalWagered: restored.totalWagered,
    netProfit: restored.netProfit,
    biggestWin: restored.biggestWin,
    played: restored.played,
    won: restored.won,
    lost: restored.lost,
    isVerified: restored.isVerified,
    verificationMethod: restored.verificationMethod,
    guildJoined: Boolean(restored.discordGuildJoined),
    updatedAtMs: Date.now(),
  };
  syncProfileToStoreRecords(store, profileCopy);
  persistStore();
  return { restored: true, user: restored };
}

export function restoreOwnerDirectoryFromBackupIfWiped(bundle: {
  users: RegisteredUserSnapshot[];
  siteConfig?: SiteConfig;
  promoCodes?: Array<PromoCodeDoc | StoredPromoCode>;
  taxTreasury?: TaxTreasuryState;
}): { restoredUsersCount: number; totalUsers: number } {
  let restoredUsersCount = 0;
  for (const u of bundle.users.slice(0, 400)) {
    if (!u?.uid || isBotUid(u.uid)) continue;
    const res = restoreUserFromBackupIfWiped(u);
    if (res.restored) restoredUsersCount += 1;
  }

  const store = getStore();
  let mutatedMeta = false;
  if (bundle.siteConfig && !store.siteConfig.tradeServerUrl && bundle.siteConfig.tradeServerUrl) {
    store.siteConfig = { ...store.siteConfig, ...bundle.siteConfig };
    mutatedMeta = true;
  }
  if (Array.isArray(bundle.promoCodes)) {
    for (const p of bundle.promoCodes) {
      if (p?.code && !store.promoCodes[p.code]) {
        store.promoCodes[p.code] = {
          code: p.code,
          amount: Math.max(1, Math.round(Number(p.amount) || 1)),
          active: Boolean(p.active),
          createdAtMs: Date.now(),
        };
        mutatedMeta = true;
      }
    }
  }
  if (
    bundle.taxTreasury &&
    (store.taxTreasury.gems || 0) === 0 &&
    (store.taxTreasury.totalTaxGemsCollected || 0) === 0 &&
    ((bundle.taxTreasury.gems || 0) > 0 || (bundle.taxTreasury.pets?.length || 0) > 0)
  ) {
    store.taxTreasury = {
      ...bundle.taxTreasury,
      pets: Array.isArray(bundle.taxTreasury.pets)
        ? bundle.taxTreasury.pets.map(sanitizeStoredPet)
        : [],
      history: Array.isArray(bundle.taxTreasury.history) ? bundle.taxTreasury.history : [],
    };
    mutatedMeta = true;
  }

  if (mutatedMeta) {
    persistStore();
  }

  return {
    restoredUsersCount,
    totalUsers: listAllStoredUsers().length,
  };
}

export function exportFullStoreBackup(): {
  version: 1;
  exportedAtMs: number;
  usersCount: number;
  store: DiscordStoreData;
} {
  const snapshot = structuredClone(getStore());
  // Security: never expose encrypted OAuth member tokens, bot secret, or pending proof claims in client exports
  snapshot.savedOAuthMembersByDiscordId = {};
  snapshot.pendingProofClaims = {};
  if (snapshot.autoBotSettings) {
    snapshot.autoBotSettings.botSecret = '';
    snapshot.autoBotSettings.depositWebhookUrl = '';
  }
  return {
    version: 1,
    exportedAtMs: Date.now(),
    usersCount: listAllStoredUsers().length,
    store: snapshot,
  };
}

export function importAndMergeStoreBackup(raw: unknown): {
  usersCount: number;
  tradesCount: number;
  promoCodesCount: number;
} {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Invalid backup payload.');
  }
  const candidate = (raw as { store?: Partial<DiscordStoreData> }).store ?? (raw as Partial<DiscordStoreData>);
  const incoming = normalizeStoreData(candidate);
  const current = getStore();
  const merged = mergeStoreDataSafely(current, incoming);
  globalStoreRef.__ps99DiscordStore = merged;
  persistStore();
  return {
    usersCount: listAllStoredUsers().length,
    tradesCount: Object.keys(merged.tradesById).length,
    promoCodesCount: Object.keys(merged.promoCodes).length,
  };
}

// --- Zero-Dupe Atomic Player-to-Player Gem Tipping ---

export const MIN_TIP_GEMS = 1_000;
export const MAX_TIP_GEMS = 10_000_000_000_000;
export const TIP_COOLDOWN_MS = 3_000;

export interface SendGemTipInput {
  senderUid: string;
  recipientUid?: string;
  recipientUsername?: string;
  amount: unknown;
  note?: string;
  idempotencyKey?: unknown;
  announceInChat?: boolean;
  nowMs?: number;
}

export type SendGemTipResult =
  | {
      ok: true;
      idempotentReplay: boolean;
      tip: StoredTipRecord;
      sender: RegisteredUserSnapshot;
      recipient: RegisteredUserSnapshot;
    }
  | {
      ok: false;
      status: number;
      error: string;
    };

function formatCompactTipGems(n: number): string {
  if (n >= 1_000_000_000_000) return `${(n / 1_000_000_000_000).toFixed(2).replace(/\.?0+$/, '')}T`;
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(2).replace(/\.?0+$/, '')}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2).replace(/\.?0+$/, '')}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.?0+$/, '')}K`;
  return String(n);
}

function findRecipientForTip(
  recipientUid?: string,
  recipientUsername?: string
): RegisteredUserSnapshot | null {
  if (typeof recipientUid === 'string' && recipientUid.trim()) {
    const byUid = findStoredUserByUid(recipientUid.trim());
    if (byUid) return byUid;
  }
  const cleanName =
    typeof recipientUsername === 'string'
      ? recipientUsername.trim().replace(/^@+/, '').toLowerCase()
      : '';
  if (!cleanName) return null;

  const all = listAllStoredUsers();
  const exact = all.find(
    (u) =>
      u.robloxUsername.trim().toLowerCase() === cleanName ||
      u.displayName.trim().toLowerCase() === cleanName ||
      (u.discordUsername || '').trim().toLowerCase() === cleanName
  );
  return exact || null;
}

/**
 * Executes a strictly synchronous, atomic, idempotent Gem transfer between two real players.
 * Guarantees balance conservation (senderBefore + recipientBefore === senderAfter + recipientAfter),
 * blocks negative/float/NaN/self/linked-alt/banned/bot transfers, blocks replay dupes via persisted
 * idempotency keys, and never inflates totalWagered or levels.
 */
export function sendGemTipServer(input: SendGemTipInput): SendGemTipResult {
  const nowMs = typeof input.nowMs === 'number' && Number.isFinite(input.nowMs) ? input.nowMs : Date.now();
  const store = getStore();
  store.tipHistory ??= [];
  store.processedTipKeys ??= {};

  const sender = findStoredUserByUid(input.senderUid);
  if (!sender) {
    return { ok: false, status: 401, error: 'Sender account not found. Please sign in again.' };
  }
  if (sender.isBanned) {
    return { ok: false, status: 403, error: 'Suspended accounts cannot send tips.' };
  }

  // Strict idempotency key validation to prevent double-click / retry dupes
  const rawKey = typeof input.idempotencyKey === 'string' ? input.idempotencyKey.trim() : '';
  if (!rawKey || !/^[a-zA-Z0-9_-]{8,96}$/.test(rawKey)) {
    return { ok: false, status: 400, error: 'Missing or invalid tip transfer key. Please try again.' };
  }
  const scopedKey = `${sender.uid}::${rawKey}`;
  const existingReplay = store.processedTipKeys[scopedKey];
  if (existingReplay) {
    const latestSender = findStoredUserByUid(sender.uid) || sender;
    const latestRecipient = findStoredUserByUid(existingReplay.toUid);
    if (latestRecipient) {
      return {
        ok: true,
        idempotentReplay: true,
        tip: existingReplay,
        sender: latestSender,
        recipient: latestRecipient,
      };
    }
  }

  // Strict integer amount validation (blocks strings, floats, negative numbers, NaN, Infinity, overflow)
  if (
    typeof input.amount !== 'number' ||
    !Number.isFinite(input.amount) ||
    !Number.isSafeInteger(input.amount)
  ) {
    return { ok: false, status: 400, error: 'Tip amount must be a whole number of Gems.' };
  }
  const amount = input.amount;
  if (amount < MIN_TIP_GEMS) {
    return {
      ok: false,
      status: 400,
      error: `Minimum tip is ${formatCompactTipGems(MIN_TIP_GEMS)} Gems.`,
    };
  }
  if (amount > MAX_TIP_GEMS) {
    return {
      ok: false,
      status: 400,
      error: `Maximum single tip is ${formatCompactTipGems(MAX_TIP_GEMS)} Gems.`,
    };
  }

  // Resolve and validate recipient
  const recipient = findRecipientForTip(input.recipientUid, input.recipientUsername);
  if (!recipient) {
    return { ok: false, status: 404, error: 'Player not found. Check their username and try again.' };
  }
  if (isBotUid(recipient.uid)) {
    return { ok: false, status: 400, error: 'You cannot tip Test Bot accounts.' };
  }
  if (recipient.isBanned) {
    return { ok: false, status: 400, error: 'That player account is suspended and cannot receive tips.' };
  }

  // Block self-tipping across BOTH primary UID and linked Discord/Roblox identities
  const isSameAccount =
    sender.uid === recipient.uid ||
    (Boolean(sender.discordId) && Boolean(recipient.discordId) && sender.discordId === recipient.discordId) ||
    (sender.robloxId > 0 && recipient.robloxId > 0 && sender.robloxId === recipient.robloxId);
  if (isSameAccount) {
    return { ok: false, status: 400, error: 'You cannot tip your own account.' };
  }

  // Per-sender cooldown (prevents spam / flood abuse)
  const lastSentTip = store.tipHistory.find((t) => t.fromUid === sender.uid);
  if (lastSentTip && nowMs - lastSentTip.createdAtMs < TIP_COOLDOWN_MS) {
    const waitSec = Math.max(1, Math.ceil((TIP_COOLDOWN_MS - (nowMs - lastSentTip.createdAtMs)) / 1000));
    return {
      ok: false,
      status: 429,
      error: `Please wait ${waitSec}s before sending another tip.`,
    };
  }

  // Atomic balance verification & safe integer bounds
  const senderBefore = Math.max(0, Math.round(Number(sender.gems) || 0));
  const recipientBefore = Math.max(0, Math.round(Number(recipient.gems) || 0));
  if (amount > senderBefore) {
    return { ok: false, status: 400, error: 'Insufficient Gems balance for this tip.' };
  }
  const senderAfter = senderBefore - amount;
  const recipientAfter = recipientBefore + amount;
  if (
    senderAfter < 0 ||
    !Number.isSafeInteger(senderAfter) ||
    !Number.isSafeInteger(recipientAfter) ||
    senderAfter + recipientAfter !== senderBefore + recipientBefore
  ) {
    return { ok: false, status: 400, error: 'Transfer failed balance safety check.' };
  }

  const sanitizedNote =
    typeof input.note === 'string'
      ? input.note.replace(/[\r\n\t]+/g, ' ').trim().slice(0, 80)
      : '';

  // Execute synchronous atomic debit + credit (does NOT modify totalWagered/level)
  const updatedSender = updateStoredUserFields(sender.uid, {
    gems: senderAfter,
    tipCountSent: (sender.tipCountSent || 0) + 1,
    totalTippedSent: (sender.totalTippedSent || 0) + amount,
  });
  const updatedRecipient = updateStoredUserFields(recipient.uid, {
    gems: recipientAfter,
    tipCountReceived: (recipient.tipCountReceived || 0) + 1,
    totalTippedReceived: (recipient.totalTippedReceived || 0) + amount,
  });

  if (!updatedSender || !updatedRecipient) {
    // Rollback defensively if either write unexpectedly failed
    updateStoredUserFields(sender.uid, { gems: senderBefore });
    updateStoredUserFields(recipient.uid, { gems: recipientBefore });
    return { ok: false, status: 500, error: 'Could not complete tip transfer. Balances unchanged.' };
  }

  const tipId = `tip-${nowMs}-${crypto.randomBytes(4).toString('hex')}`;
  const tipRecord: StoredTipRecord = {
    id: tipId,
    idempotencyKey: rawKey,
    fromUid: updatedSender.uid,
    fromUsername: updatedSender.robloxUsername || updatedSender.displayName || 'Player',
    toUid: updatedRecipient.uid,
    toUsername: updatedRecipient.robloxUsername || updatedRecipient.displayName || 'Player',
    amount,
    note: sanitizedNote || undefined,
    createdAtMs: nowMs,
  };

  store.processedTipKeys[scopedKey] = tipRecord;
  const keyEntries = Object.entries(store.processedTipKeys);
  if (keyEntries.length > 1000) {
    keyEntries
      .sort((a, b) => (a[1].createdAtMs || 0) - (b[1].createdAtMs || 0))
      .slice(0, keyEntries.length - 1000)
      .forEach(([oldKey]) => {
        delete store.processedTipKeys![oldKey];
      });
  }

  store.tipHistory.unshift(tipRecord);
  if (store.tipHistory.length > 500) {
    store.tipHistory = store.tipHistory.slice(0, 500);
  }

  // Record confirmed transactions on both accounts (also blocks any post-tip backup replay)
  const noteSuffix = sanitizedNote ? ` — "${sanitizedNote}"` : '';
  appendUserTransaction(updatedSender.uid, {
    id: `tx-tipsent-${tipId}`,
    discordId: updatedSender.discordId,
    robloxId: updatedSender.robloxId,
    type: 'tip_sent',
    description: `Tipped @${tipRecord.toUsername}${noteSuffix}`,
    amount: -amount,
    status: 'Confirmed',
    createdAtMs: nowMs,
  });
  appendUserTransaction(updatedRecipient.uid, {
    id: `tx-tiprecv-${tipId}`,
    discordId: updatedRecipient.discordId,
    robloxId: updatedRecipient.robloxId,
    type: 'tip_received',
    description: `Tip received from @${tipRecord.fromUsername}${noteSuffix}`,
    amount,
    status: 'Confirmed',
    createdAtMs: nowMs,
  });

  if (input.announceInChat !== false) {
    const senderLvl = computeLevelProgress(updatedSender.totalWagered || 0).level;
    appendChatMessageServer({
      id: `chat-tip-${tipId}`,
      uid: updatedSender.uid,
      userId: updatedSender.robloxId || 0,
      username: tipRecord.fromUsername,
      level: senderLvl,
      rankColor: updatedSender.rank === 'Owner' ? '#fbbf24' : '#34d399',
      avatarUrl: updatedSender.avatarUrl || undefined,
      text: `💎 Tipped ${formatCompactTipGems(amount)} Gems to @${tipRecord.toUsername}${sanitizedNote ? ` — "${sanitizedNote}"` : ''}!`,
      timestampMs: nowMs,
      isOwner: updatedSender.rank === 'Owner',
      isAnnouncement: true,
    });
  }

  persistStore();

  return {
    ok: true,
    idempotentReplay: false,
    tip: tipRecord,
    sender: updatedSender,
    recipient: updatedRecipient,
  };
}

export function listPublicTipRecipients(
  excludeUid?: string,
  query?: string,
  onlineUids?: Set<string>
): Array<{
  uid: string;
  robloxId: number;
  username: string;
  displayName: string;
  avatarUrl: string;
  level: number;
  rank: StoredUserRole;
  isOnline: boolean;
}> {
  const q = (query || '').trim().replace(/^@+/, '').toLowerCase();
  const excluded = excludeUid ? findStoredUserByUid(excludeUid) : null;
  return listAllStoredUsers()
    .filter((u) => {
      if (isBotUid(u.uid) || u.isBanned) return false;
      if (excludeUid && u.uid === excludeUid) return false;
      if (
        excluded &&
        ((excluded.discordId && u.discordId === excluded.discordId) ||
          (excluded.robloxId > 0 && u.robloxId === excluded.robloxId))
      ) {
        return false;
      }
      if (!q) return true;
      return (
        u.robloxUsername.toLowerCase().includes(q) ||
        u.displayName.toLowerCase().includes(q) ||
        (u.discordUsername || '').toLowerCase().includes(q)
      );
    })
    .map((u) => ({
      uid: u.uid,
      robloxId: u.robloxId || 0,
      username: u.robloxUsername || u.displayName || 'Player',
      displayName: u.displayName || u.robloxUsername || 'Player',
      avatarUrl: u.avatarUrl || '',
      level: computeLevelProgress(u.totalWagered || 0).level,
      rank: (u.role || u.rank || 'Player') as StoredUserRole,
      isOnline: Boolean(onlineUids?.has(u.uid)),
    }))
    .sort((a, b) => Number(b.isOnline) - Number(a.isOnline) || b.level - a.level || a.username.localeCompare(b.username))
    .slice(0, 40);
}

export function listUserTipHistory(uid: string): StoredTipRecord[] {
  const store = getStore();
  return (store.tipHistory || [])
    .filter((t) => t.fromUid === uid || t.toUid === uid)
    .slice(0, 30);
}

// --- Encrypted Discord OAuth2 Member Backup Vault (guilds.join Server Restore) ---

export interface DecryptedOAuthMemberBackup {
  discordId: string;
  discordUsername: string;
  discordDisplayName?: string;
  avatarUrl?: string;
  accessToken: string;
  refreshToken: string | null;
  tokenExpiresAtMs: number;
  scope: string;
  sourceGuildId?: string;
  revoked: boolean;
  savedAtMs: number;
  updatedAtMs: number;
  lastRestoreStatus?: 'added' | 'already_member' | 'revoked' | 'failed';
  lastRestoredAtMs?: number;
}

export function saveAuthorizedOAuthMemberBackup(input: {
  discordId: string;
  discordUsername: string;
  discordDisplayName?: string;
  avatarUrl?: string;
  accessToken: string;
  refreshToken?: string | null;
  expiresInSeconds?: number;
  scope?: string;
  sourceGuildId?: string;
}): StoredOAuthMemberBackup | null {
  const discordId = String(input.discordId || '').trim();
  if (!/^\d{15,22}$/.test(discordId) || !input.accessToken) {
    return null;
  }
  const store = getStore();
  if (!store.savedOAuthMembersByDiscordId) {
    store.savedOAuthMembersByDiscordId = {};
  }
  const now = Date.now();
  const prev = store.savedOAuthMembersByDiscordId[discordId];
  const expiresInMs = Math.max(60, Math.round(Number(input.expiresInSeconds) || 604_800)) * 1000;
  const scope = (input.scope || prev?.scope || 'identify email guilds guilds.join').trim();

  const encryptedAccessToken = encryptVaultSecret(input.accessToken);
  const encryptedRefreshToken = input.refreshToken
    ? encryptVaultSecret(input.refreshToken)
    : prev?.encryptedRefreshToken;

  const record: StoredOAuthMemberBackup = {
    discordId,
    discordUsername: String(input.discordUsername || prev?.discordUsername || 'Member').slice(0, 64),
    discordDisplayName: String(
      input.discordDisplayName || prev?.discordDisplayName || input.discordUsername || 'Member'
    ).slice(0, 64),
    avatarUrl: input.avatarUrl || prev?.avatarUrl || '',
    encryptedAccessToken,
    encryptedRefreshToken,
    tokenExpiresAtMs: now + expiresInMs,
    scope,
    sourceGuildId: input.sourceGuildId || prev?.sourceGuildId,
    revoked: false,
    savedAtMs: prev?.savedAtMs || now,
    updatedAtMs: now,
    lastRestoreStatus: prev?.lastRestoreStatus,
    lastRestoredAtMs: prev?.lastRestoredAtMs,
  };

  store.savedOAuthMembersByDiscordId[discordId] = record;
  persistStore();
  return record;
}

export function updateAuthorizedOAuthMemberTokens(
  discordId: string,
  patch: {
    accessToken?: string;
    refreshToken?: string;
    expiresInSeconds?: number;
    revoked?: boolean;
    lastRestoreStatus?: 'added' | 'already_member' | 'revoked' | 'failed';
  }
): void {
  const store = getStore();
  const existing = store.savedOAuthMembersByDiscordId?.[discordId];
  if (!existing) return;
  const now = Date.now();
  if (patch.accessToken) {
    existing.encryptedAccessToken = encryptVaultSecret(patch.accessToken);
    const expiresInMs = Math.max(60, Math.round(Number(patch.expiresInSeconds) || 604_800)) * 1000;
    existing.tokenExpiresAtMs = now + expiresInMs;
  }
  if (patch.refreshToken) {
    existing.encryptedRefreshToken = encryptVaultSecret(patch.refreshToken);
  }
  if (typeof patch.revoked === 'boolean') {
    existing.revoked = patch.revoked;
  }
  if (patch.lastRestoreStatus) {
    existing.lastRestoreStatus = patch.lastRestoreStatus;
    existing.lastRestoredAtMs = now;
  }
  existing.updatedAtMs = now;
  persistStore();
}

export function listAuthorizedOAuthMemberBackups(): DecryptedOAuthMemberBackup[] {
  const store = getStore();
  const map = store.savedOAuthMembersByDiscordId || {};
  const list: DecryptedOAuthMemberBackup[] = [];
  for (const rec of Object.values(map)) {
    const accessToken = decryptVaultSecret(rec.encryptedAccessToken);
    const refreshToken = decryptVaultSecret(rec.encryptedRefreshToken);
    if (!accessToken && !refreshToken) continue;
    list.push({
      discordId: rec.discordId,
      discordUsername: rec.discordUsername,
      discordDisplayName: rec.discordDisplayName,
      avatarUrl: rec.avatarUrl,
      accessToken: accessToken || '',
      refreshToken,
      tokenExpiresAtMs: rec.tokenExpiresAtMs || 0,
      scope: rec.scope || 'guilds.join',
      sourceGuildId: rec.sourceGuildId,
      revoked: Boolean(rec.revoked),
      savedAtMs: rec.savedAtMs || 0,
      updatedAtMs: rec.updatedAtMs || 0,
      lastRestoreStatus: rec.lastRestoreStatus,
      lastRestoredAtMs: rec.lastRestoredAtMs,
    });
  }
  return list.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
}

export function getAuthorizedOAuthMemberVaultStats(): {
  totalSaved: number;
  activeCount: number;
  withRefreshTokenCount: number;
  revokedCount: number;
  linkedDiscordProfilesCount: number;
  lastSnapshot: SavedServerBackupSnapshot | null;
} {
  const store = getStore();
  const all = Object.values(store.savedOAuthMembersByDiscordId || {});
  const active = all.filter((r) => !r.revoked);
  const withRefresh = active.filter((r) => Boolean(r.encryptedRefreshToken));
  const revoked = all.filter((r) => Boolean(r.revoked));
  return {
    totalSaved: all.length,
    activeCount: active.length,
    withRefreshTokenCount: withRefresh.length,
    revokedCount: revoked.length,
    linkedDiscordProfilesCount: Object.keys(store.profilesByDiscordId || {}).length,
    lastSnapshot: store.lastMemberBackupSnapshot || null,
  };
}

export function recordServerBackupSnapshot(snapshot: SavedServerBackupSnapshot): SavedServerBackupSnapshot {
  const store = getStore();
  store.lastMemberBackupSnapshot = snapshot;
  persistStore();
  return snapshot;
}

// --- 4-Hour Launch Countdown, Owner Release Gate & Community Ideas ---

export function getOwnerDiscordIdsFromStore(): string[] {
  const store = getStore();
  const ids = new Set<string>();
  const isOwnerRec = (rec: {
    role?: string;
    rank?: string;
    robloxUsername?: string;
    isVerified?: boolean;
  }): boolean => {
    if (rec.role === 'Owner' || rec.rank === 'Owner') return true;
    if (
      rec.isVerified &&
      typeof rec.robloxUsername === 'string' &&
      rec.robloxUsername.trim().toLowerCase() === OWNER_ROBLOX_USERNAME
    ) {
      return true;
    }
    return false;
  };

  for (const dp of Object.values(store.profilesByDiscordId || {})) {
    if (isOwnerRec(dp) && /^\d{15,22}$/.test(dp.discordId || '')) {
      ids.add(dp.discordId);
    }
  }
  for (const rp of Object.values(store.profilesByRobloxId || {})) {
    if (isOwnerRec(rp) && /^\d{15,22}$/.test(rp.discordId || '')) {
      ids.add(rp.discordId);
    }
  }
  for (const ru of Object.values(store.registeredUsersByUid || {})) {
    if (isOwnerRec(ru) && /^\d{15,22}$/.test(ru.discordId || '')) {
      ids.add(ru.discordId!);
    }
  }
  return Array.from(ids);
}

export function getOrInitLaunchCountdownServer(nowMs: number = Date.now()): {
  state: LaunchCountdownRecord;
  shouldSendStartDm: boolean;
  shouldSendEndDm: boolean;
} {
  const store = getStore();
  let changed = false;
  if (!store.launchCountdown) {
    store.launchCountdown = createInitialLaunchCountdown(nowMs);
    changed = true;
  }

  const evalRes = evaluateLaunchCountdownTick(store.launchCountdown, nowMs);
  if (evalRes.changed) {
    store.launchCountdown = evalRes.nextState;
    changed = true;
  }

  if (changed) {
    persistStore();
  }

  return {
    state: { ...store.launchCountdown },
    shouldSendStartDm: evalRes.shouldSendStartDm,
    shouldSendEndDm: evalRes.shouldSendEndDm,
  };
}

export function markLaunchCountdownDmSentServer(
  kind: 'start' | 'end',
  sentAtMs: number = Date.now()
): LaunchCountdownRecord | null {
  const store = getStore();
  if (!store.launchCountdown) return null;
  if (kind === 'start') {
    store.launchCountdown.startDmSentAtMs = sentAtMs;
  } else {
    store.launchCountdown.endDmSentAtMs = sentAtMs;
  }
  persistStore();
  return { ...store.launchCountdown };
}

export function applyLaunchCountdownDecisionServer(
  decision: OwnerLaunchDecision,
  actorName: string,
  nowMs: number = Date.now()
): LaunchCountdownRecord {
  const store = getStore();
  const base = store.launchCountdown || createInitialLaunchCountdown(nowMs);
  const updated = applyLaunchDecision(base, decision, actorName, nowMs);
  store.launchCountdown = updated;
  if (decision === 'restart_4h' && store.launchAlertSubscribersByDiscordId) {
    for (const sub of Object.values(store.launchAlertSubscribersByDiscordId)) {
      sub.notifiedAtMs = null;
    }
  }
  persistStore();
  return { ...updated };
}

export function subscribeLaunchAlertServer(input: {
  discordId: string;
  discordUsername: string;
  discordDisplayName?: string;
  avatarUrl?: string;
  nowMs?: number;
}): { subscriber: StoredLaunchAlertSubscriber; alreadySubscribed: boolean } {
  const discordId = String(input.discordId || '').trim();
  if (!/^\d{15,22}$/.test(discordId)) {
    throw new Error('Valid Discord verification is required to subscribe for launch alerts.');
  }
  const store = getStore();
  store.launchAlertSubscribersByDiscordId ??= {};
  const existing = store.launchAlertSubscribersByDiscordId[discordId];
  const nowMs = typeof input.nowMs === 'number' ? Math.round(input.nowMs) : Date.now();
  const record: StoredLaunchAlertSubscriber = {
    discordId,
    discordUsername: String(input.discordUsername || existing?.discordUsername || 'Member').slice(0, 64),
    discordDisplayName: String(
      input.discordDisplayName || existing?.discordDisplayName || input.discordUsername || 'Member'
    ).slice(0, 64),
    avatarUrl: input.avatarUrl || existing?.avatarUrl || '',
    subscribedAtMs: existing?.subscribedAtMs || nowMs,
    notifiedAtMs: existing?.notifiedAtMs || null,
  };
  store.launchAlertSubscribersByDiscordId[discordId] = record;
  persistStore();
  return {
    subscriber: { ...record },
    alreadySubscribed: Boolean(existing),
  };
}

export function listPendingLaunchAlertSubscribersServer(): StoredLaunchAlertSubscriber[] {
  const store = getStore();
  return Object.values(store.launchAlertSubscribersByDiscordId || {})
    .filter((s) => !s.notifiedAtMs)
    .sort((a, b) => a.subscribedAtMs - b.subscribedAtMs)
    .map((s) => ({ ...s }));
}

export function markLaunchAlertsNotifiedServer(
  discordIds: string[],
  notifiedAtMs: number = Date.now()
): number {
  const store = getStore();
  const map = store.launchAlertSubscribersByDiscordId;
  if (!map || discordIds.length === 0) return 0;
  let updatedCount = 0;
  for (const id of discordIds) {
    const rec = map[id];
    if (rec && !rec.notifiedAtMs) {
      rec.notifiedAtMs = notifiedAtMs;
      updatedCount += 1;
    }
  }
  if (updatedCount > 0) {
    persistStore();
  }
  return updatedCount;
}

export function getLaunchAlertSummaryServer(viewerDiscordId?: string): {
  subscriberCount: number;
  verifiedCount: number;
  viewerSubscribed: boolean;
} {
  const store = getStore();
  const subMap = store.launchAlertSubscribersByDiscordId || {};
  const subscriberCount = Object.keys(subMap).length;
  const verifiedIds = new Set<string>();
  for (const rec of Object.values(store.savedOAuthMembersByDiscordId || {})) {
    if (!rec.revoked && /^\d{15,22}$/.test(rec.discordId)) {
      verifiedIds.add(rec.discordId);
    }
  }
  for (const id of Object.keys(subMap)) {
    verifiedIds.add(id);
  }
  const cleanViewerDiscord = String(viewerDiscordId || '').trim();
  return {
    subscriberCount,
    verifiedCount: verifiedIds.size,
    viewerSubscribed: Boolean(cleanViewerDiscord && subMap[cleanViewerDiscord]),
  };
}

export function addLaunchIdeaServer(input: {
  author: string;
  authorRole?: string;
  text: string;
  category?: LaunchIdeaCategory;
  voterKey?: string;
  nowMs?: number;
}): StoredLaunchIdea {
  const store = getStore();
  store.launchIdeas ??= [];
  const cleanText = String(input.text || '')
    .replace(/[\r\n\t]+/g, ' ')
    .trim()
    .slice(0, 140);
  if (!cleanText || cleanText.length < 3) {
    throw new Error('Idea must be at least 3 characters.');
  }

  const cleanAuthor = String(input.author || 'Community').trim().slice(0, 32) || 'Community';
  const nowMs = typeof input.nowMs === 'number' ? Math.round(input.nowMs) : Date.now();
  const idea: StoredLaunchIdea = {
    id: `idea-${nowMs}-${crypto.randomBytes(3).toString('hex')}`,
    author: cleanAuthor,
    authorRole: input.authorRole ? String(input.authorRole).slice(0, 20) : undefined,
    text: cleanText,
    category: sanitizeIdeaCategory(input.category),
    createdAtMs: nowMs,
    voterKeys: input.voterKey ? [String(input.voterKey)] : [],
  };

  store.launchIdeas = [idea, ...store.launchIdeas].slice(0, 40);
  persistStore();
  return idea;
}

export function voteLaunchIdeaServer(
  ideaId: string,
  voterKey: string
): { found: boolean; votes: number; viewerVoted: boolean } {
  const store = getStore();
  const ideas = store.launchIdeas || [];
  const target = ideas.find((i) => i.id === ideaId);
  if (!target) {
    return { found: false, votes: 0, viewerVoted: false };
  }
  const cleanKey = String(voterKey || '').trim().slice(0, 128);
  if (!cleanKey) {
    return { found: true, votes: target.voterKeys.length, viewerVoted: false };
  }

  const idx = target.voterKeys.indexOf(cleanKey);
  if (idx >= 0) {
    target.voterKeys.splice(idx, 1);
  } else {
    target.voterKeys.push(cleanKey);
  }
  persistStore();
  return {
    found: true,
    votes: target.voterKeys.length,
    viewerVoted: idx === -1,
  };
}

export function getLaunchCountdownPublicServer(
  viewerKey?: string,
  nowMs: number = Date.now(),
  viewerDiscordId?: string
): LaunchCountdownPublicState {
  const { state } = getOrInitLaunchCountdownServer(nowMs);
  const store = getStore();
  const cleanViewer = String(viewerKey || '').trim();
  const cleanDiscordViewer =
    String(viewerDiscordId || '').trim() ||
    (cleanViewer.startsWith('discord_') ? cleanViewer.slice(8) : '');
  const summary = getLaunchAlertSummaryServer(cleanDiscordViewer);

  const ideas = (store.launchIdeas || []).slice(0, 24).map((i) => ({
    id: i.id,
    author: i.author,
    authorRole: i.authorRole,
    text: i.text,
    category: i.category,
    createdAtMs: i.createdAtMs,
    votes: i.voterKeys.length,
    viewerVoted: cleanViewer ? i.voterKeys.includes(cleanViewer) : false,
  }));

  return {
    ...state,
    discordInviteUrl: OFFICIAL_DISCORD_INVITE_URL,
    ideas,
    alertSubscriberCount: summary.subscriberCount,
    verifiedMemberCount: summary.verifiedCount,
    viewerAlertSubscribed: summary.viewerSubscribed,
  };
}

function serializeLiveGiveaway(
  g: LiveGiveaway | null | undefined,
  viewerUid?: string,
  nowMs: number = Date.now(),
  viewerIsOwner = false
): LiveGiveaway | null {
  if (!g) return null;
  if (g.status === 'ended') {
    const endedAt = g.endedAtMs || g.endsAtMs || 0;
    if (!endedAt || nowMs - endedAt >= GIVEAWAY_ENDED_DISPLAY_MS) {
      return null;
    }
  }
  const cleanViewer = String(viewerUid || '').trim();
  const participants = Array.isArray(g.participants) ? g.participants : [];
  const base: LiveGiveaway = {
    ...g,
    participants: participants.slice(-30),
    participantsCount: participants.length,
    joined: cleanViewer ? participants.some((p) => p.uid === cleanViewer) : false,
  };
  if (viewerIsOwner) {
    base.chosenWinnerUid = g.chosenWinnerUid ?? null;
    base.chosenWinnerUsername = g.chosenWinnerUsername ?? null;
  } else {
    delete base.chosenWinnerUid;
    delete base.chosenWinnerUsername;
  }
  return base;
}

function resolveGiveawayWinnerTarget(
  rawUid?: string | null,
  rawUsername?: string | null,
  participants: readonly GiveawayParticipant[] = []
): { uid: string | null; username: string | null; avatarUrl?: string } {
  const cleanUid = typeof rawUid === 'string' ? rawUid.trim() : '';
  const cleanUsername = typeof rawUsername === 'string' ? rawUsername.trim().replace(/^@+/, '') : '';

  if (!cleanUid && !cleanUsername) {
    return { uid: null, username: null };
  }

  if (cleanUid) {
    const participantMatch = participants.find((p) => p.uid === cleanUid);
    const stored = findStoredUserByUid(cleanUid);
    if (stored || participantMatch) {
      return {
        uid: stored?.uid || participantMatch!.uid,
        username: stored?.robloxUsername || stored?.displayName || participantMatch?.username || cleanUsername || 'Winner',
        avatarUrl: stored?.avatarUrl || participantMatch?.avatarUrl,
      };
    }
  }

  if (cleanUsername) {
    const lower = cleanUsername.toLowerCase();
    const participantMatch = participants.find((p) => p.username.toLowerCase() === lower);
    if (participantMatch) {
      const stored = findStoredUserByUid(participantMatch.uid);
      return {
        uid: participantMatch.uid,
        username: stored?.robloxUsername || participantMatch.username,
        avatarUrl: stored?.avatarUrl || participantMatch.avatarUrl,
      };
    }
    const storedByRoblox = findStoredUserByRobloxAccount(undefined, cleanUsername);
    if (storedByRoblox) {
      return {
        uid: storedByRoblox.uid,
        username: storedByRoblox.robloxUsername || storedByRoblox.displayName || cleanUsername,
        avatarUrl: storedByRoblox.avatarUrl,
      };
    }
    const allUsers = listAllStoredUsers();
    const storedByName = allUsers.find(
      (u) =>
        u.robloxUsername.toLowerCase() === lower ||
        u.displayName.toLowerCase() === lower
    );
    if (storedByName) {
      return {
        uid: storedByName.uid,
        username: storedByName.robloxUsername || storedByName.displayName || cleanUsername,
        avatarUrl: storedByName.avatarUrl,
      };
    }
  }

  return {
    uid: cleanUid || null,
    username: cleanUsername || null,
  };
}

export function setLiveGiveawayWinnerServer(
  target: { winnerUid?: string | null; winnerUsername?: string | null },
  nowMs: number = Date.now()
): LiveGiveaway | null {
  const store = getStore();
  const g = store.liveGiveaway;
  if (!g || g.status !== 'live') {
    return serializeLiveGiveaway(g, undefined, nowMs, true);
  }
  const participants = Array.isArray(g.participants) ? g.participants : [];
  const resolved = resolveGiveawayWinnerTarget(target.winnerUid, target.winnerUsername, participants);
  g.chosenWinnerUid = resolved.uid;
  g.chosenWinnerUsername = resolved.username;
  persistStore();
  return serializeLiveGiveaway(g, undefined, nowMs, true);
}

export function finalizeExpiredGiveawayServer(
  forceDrawNow = false,
  nowMs: number = Date.now(),
  overrideWinner?: { winnerUid?: string | null; winnerUsername?: string | null }
): { finalized: boolean; giveaway: LiveGiveaway | null } {
  const store = getStore();
  const g = store.liveGiveaway;
  if (!g || g.status !== 'live') {
    return { finalized: false, giveaway: serializeLiveGiveaway(g, undefined, nowMs) };
  }
  if (!forceDrawNow && nowMs < g.endsAtMs) {
    return { finalized: false, giveaway: serializeLiveGiveaway(g, undefined, nowMs) };
  }

  const participants = Array.isArray(g.participants) ? g.participants : [];
  const prizeSummary = formatGiveawayPrizeSummary(g.prizeGems, g.prizePets);

  const forceRandom = overrideWinner?.winnerUid === '__random__';
  const candidateUid = forceRandom
    ? null
    : overrideWinner?.winnerUid !== undefined
      ? overrideWinner.winnerUid
      : g.chosenWinnerUid;
  const candidateUsername = forceRandom
    ? null
    : overrideWinner?.winnerUsername !== undefined
      ? overrideWinner.winnerUsername
      : g.chosenWinnerUsername;

  const chosen =
    candidateUid || candidateUsername
      ? resolveGiveawayWinnerTarget(candidateUid, candidateUsername, participants)
      : { uid: null, username: null };

  let winner: { uid: string; username: string; avatarUrl?: string } | null = null;
  if (chosen.uid || chosen.username) {
    winner = {
      uid: chosen.uid || `chosen_${(chosen.username || 'winner').toLowerCase()}`,
      username: chosen.username || chosen.uid || 'Winner',
      avatarUrl: chosen.avatarUrl,
    };
  } else if (participants.length > 0) {
    const winnerIndex = crypto.randomInt(0, participants.length);
    const picked = participants[winnerIndex];
    winner = {
      uid: picked.uid,
      username: picked.username,
      avatarUrl: picked.avatarUrl,
    };
  }

  if (!winner) {
    const ended: LiveGiveaway = {
      ...g,
      status: 'ended',
      winnerUid: null,
      winnerUsername: null,
      winnerAvatarUrl: null,
      chosenWinnerUid: null,
      chosenWinnerUsername: null,
      endedAtMs: nowMs,
    };
    store.liveGiveaway = ended;
    appendChatMessageServer({
      id: `gw_end_${nowMs}_${crypto.randomBytes(2).toString('hex')}`,
      uid: 'system_giveaway',
      userId: 0,
      username: '99flip Giveaway',
      level: 1,
      rankColor: '#34d399',
      text: `Giveaway "${g.title || 'Owner Giveaway'}" (${prizeSummary}) ended with 0 entries.`,
      timestampMs: nowMs,
      isOwner: true,
      isAnnouncement: true,
    });
    persistStore();
    return { finalized: true, giveaway: serializeLiveGiveaway(ended, undefined, nowMs) };
  }

  const winnerProfile =
    findStoredUserByUid(winner.uid) ||
    findStoredUserByRobloxAccount(undefined, winner.username);

  if (winnerProfile) {
    const grantedPets = g.prizePets.map((pet, idx) =>
      sanitizeStoredPet({
        ...pet,
        id: `gw-${g.id}-${idx}-${crypto.randomBytes(3).toString('hex')}`,
      })
    );
    const totalPetRap = grantedPets.reduce((s, p) => s + (Number(p.value) || 0), 0);
    const nextGems = Math.max(0, winnerProfile.gems + Math.max(0, Math.round(g.prizeGems || 0)));
    const nextInventory = [...grantedPets, ...winnerProfile.inventory].slice(0, 100);

    updateStoredUserFields(winnerProfile.uid, {
      gems: nextGems,
      inventory: nextInventory,
    });

    appendUserTransaction(winnerProfile.uid, {
      id: `tx-gw-${nowMs}-${crypto.randomBytes(2).toString('hex')}`,
      discordId: winnerProfile.discordId,
      robloxId: winnerProfile.robloxId,
      type: 'owner_grant',
      description: `Won Giveaway: ${prizeSummary}`,
      amount: Math.max(0, Math.round(g.prizeGems || 0)) + totalPetRap,
      status: 'Confirmed',
      createdAtMs: nowMs,
    });
  }

  const ended: LiveGiveaway = {
    ...g,
    status: 'ended',
    winnerUid: winnerProfile?.uid || winner.uid,
    winnerUsername: winnerProfile?.robloxUsername || winner.username,
    winnerAvatarUrl: winner.avatarUrl || winnerProfile?.avatarUrl || undefined,
    chosenWinnerUid: null,
    chosenWinnerUsername: null,
    endedAtMs: nowMs,
  };
  store.liveGiveaway = ended;

  appendChatMessageServer({
    id: `gw_win_${nowMs}_${crypto.randomBytes(2).toString('hex')}`,
    uid: ended.winnerUid || winner.uid,
    userId: winnerProfile?.robloxId || 0,
    username: '99flip Giveaway',
    level: 1,
    rankColor: '#34d399',
    text: `🏆 GIVEAWAY WINNER: @${ended.winnerUsername} won ${prizeSummary}!`,
    timestampMs: nowMs,
    isOwner: true,
    isAnnouncement: true,
  });

  persistStore();
  return { finalized: true, giveaway: serializeLiveGiveaway(ended, undefined, nowMs) };
}

export function getLiveGiveawayPublicServer(
  viewerUid?: string,
  nowMs: number = Date.now(),
  viewerIsOwner = false
): LiveGiveaway | null {
  finalizeExpiredGiveawayServer(false, nowMs);
  const store = getStore();
  return serializeLiveGiveaway(store.liveGiveaway, viewerUid, nowMs, viewerIsOwner);
}

export function startLiveGiveawayServer(
  host: { uid: string; username: string; avatarUrl?: string },
  payload: {
    title?: string;
    prizeGems?: number;
    prizePets?: PetItem[];
    minWagerGems?: number;
    durationMinutes?: number;
    endsAtMs?: number;
    chosenWinnerUid?: string | null;
    chosenWinnerUsername?: string | null;
  },
  nowMs: number = Date.now()
): LiveGiveaway {
  const store = getStore();
  const safeGems = Math.max(
    0,
    Math.min(100_000_000_000_000, Math.round(Number(payload.prizeGems) || 0))
  );
  const rawPets = Array.isArray(payload.prizePets) ? payload.prizePets.slice(0, 25) : [];
  const cleanPets = rawPets.map((p, idx) =>
    sanitizeStoredPet({
      ...p,
      id: p?.id || `gw-preview-${idx}-${nowMs}`,
    })
  );

  if (safeGems <= 0 && cleanPets.length === 0) {
    throw new Error('Add Gems or select at least 1 PS99 pet to launch a giveaway.');
  }

  const minWagerGems = sanitizeMinWagerGems(payload.minWagerGems);
  let endsAtMs: number;
  let durationMinutes: number;
  const maxMs = 7 * 24 * 60 * 60_000;
  if (typeof payload.endsAtMs === 'number' && Number.isFinite(payload.endsAtMs) && payload.endsAtMs > nowMs + 10_000) {
    endsAtMs = Math.min(nowMs + maxMs, Math.max(nowMs + 60_000, Math.round(payload.endsAtMs)));
    durationMinutes = Math.max(1, Math.round((endsAtMs - nowMs) / 60_000));
  } else {
    durationMinutes = Math.min(
      10_080,
      Math.max(1, Math.round(Number(payload.durationMinutes) || 10))
    );
    endsAtMs = nowMs + durationMinutes * 60_000;
  }

  const cleanTitle =
    String(payload.title || '')
      .trim()
      .slice(0, 64) || 'Owner Giveaway';

  const resolvedChosen = resolveGiveawayWinnerTarget(
    payload.chosenWinnerUid,
    payload.chosenWinnerUsername
  );

  const giveaway: LiveGiveaway = {
    id: `gw-${nowMs}-${crypto.randomBytes(3).toString('hex')}`,
    title: cleanTitle,
    status: 'live',
    hostUid: host.uid,
    hostUsername: host.username,
    hostAvatarUrl: host.avatarUrl,
    prizeGems: safeGems,
    prizePets: cleanPets,
    minWagerGems,
    durationMinutes,
    createdAtMs: nowMs,
    endsAtMs,
    participants: [],
    participantsCount: 0,
    winnerUid: null,
    winnerUsername: null,
    winnerAvatarUrl: null,
    chosenWinnerUid: resolvedChosen.uid,
    chosenWinnerUsername: resolvedChosen.username,
    endedAtMs: null,
  };

  store.liveGiveaway = giveaway;
  const prizeSummary = formatGiveawayPrizeSummary(safeGems, cleanPets);
  const reqNote = minWagerGems > 0 ? ` · Req: ${formatGemsServer(minWagerGems)} Wagered` : '';
  const durationLabel =
    durationMinutes >= 60 && durationMinutes % 60 === 0
      ? `${durationMinutes / 60}h`
      : `${durationMinutes}m`;

  appendChatMessageServer({
    id: `gw_start_${nowMs}_${crypto.randomBytes(2).toString('hex')}`,
    uid: host.uid,
    userId: 0,
    username: host.username,
    avatarUrl: host.avatarUrl,
    level: 1,
    rankColor: '#fbbf24',
    text: `🎉 LIVE GIVEAWAY (${durationLabel}): ${prizeSummary}${reqNote}! Enter on Home or click Join above chat!`,
    timestampMs: nowMs,
    isOwner: true,
    isAnnouncement: true,
  });

  persistStore();
  return serializeLiveGiveaway(giveaway, host.uid, nowMs, true)!;
}

export function joinLiveGiveawayServer(
  participant: { uid: string; username: string; avatarUrl?: string; totalWagered?: number },
  nowMs: number = Date.now()
): { ok: boolean; error?: string; giveaway: LiveGiveaway | null } {
  finalizeExpiredGiveawayServer(false, nowMs);
  const store = getStore();
  const g = store.liveGiveaway;
  if (!g || g.status !== 'live' || nowMs >= g.endsAtMs) {
    return {
      ok: false,
      error: 'No live giveaway is currently running.',
      giveaway: serializeLiveGiveaway(g, participant.uid, nowMs),
    };
  }

  const already = g.participants.some((p) => p.uid === participant.uid);
  if (!already) {
    const storedUser = findStoredUserByUid(participant.uid);
    const effectiveWagered = Math.max(
      0,
      Math.round(Number(storedUser?.totalWagered ?? participant.totalWagered) || 0)
    );
    const elig = checkGiveawayEligibility(g.minWagerGems, effectiveWagered);
    if (!elig.eligible) {
      return {
        ok: false,
        error: `Requires ${formatGemsServer(elig.requiredGems)} Gems wagered to enter (${formatGemsServer(elig.remainingGems)} more needed).`,
        giveaway: serializeLiveGiveaway(g, participant.uid, nowMs),
      };
    }

    const entry: GiveawayParticipant = {
      uid: participant.uid,
      username: String(participant.username || 'Player').slice(0, 32),
      avatarUrl: participant.avatarUrl,
      joinedAtMs: nowMs,
    };
    g.participants.push(entry);
    g.participantsCount = g.participants.length;
    persistStore();
  }

  return {
    ok: true,
    giveaway: serializeLiveGiveaway(g, participant.uid, nowMs),
  };
}

export function cancelOrClearGiveawayServer(): void {
  const store = getStore();
  store.liveGiveaway = null;
  persistStore();
}

// --- Auto-Deposit & Auto-Withdraw Bot Settings, Logs & Idempotency ---

const BOT_ONLINE_WINDOW_MS = 45_000;

function ensureAutoBotSettingsStore(): StoredAutoBotSettings {
  const store = getStore();
  if (!store.autoBotSettings) {
    store.autoBotSettings = {
      enabled: true,
      autoApproveDeposits: true,
      autoFulfillWithdrawals: true,
      maxAutoWithdrawGems: 500_000_000_000,
      botSecret: '',
      lastSeenAtMs: null,
      depositWebhookUrl: '',
      depositChannelId: '',
      lastAnnouncedOnline: false,
    };
  }
  const envSecret = (process.env['AUTO_BOT_SECRET'] || '').trim();
  if (!envSecret && !store.autoBotSettings.botSecret) {
    store.autoBotSettings.botSecret = `99flip_bot_${crypto.randomBytes(24).toString('hex')}`;
    persistStore();
  }
  return store.autoBotSettings;
}

export function getEffectiveAutoBotSecretServer(): string {
  const envSecret = (process.env['AUTO_BOT_SECRET'] || '').trim();
  if (envSecret) return envSecret;
  return ensureAutoBotSettingsStore().botSecret;
}

export function getEffectiveAutoBotWebhookUrlServer(): string {
  const envWebhook = (process.env['DISCORD_DEPOSIT_WEBHOOK_URL'] || '').trim();
  if (envWebhook) return envWebhook;
  return (ensureAutoBotSettingsStore().depositWebhookUrl || '').trim();
}

export function verifyAutoBotSecretServer(candidate: unknown): boolean {
  if (typeof candidate !== 'string') return false;
  const trimmed = candidate.trim();
  const expected = getEffectiveAutoBotSecretServer();
  if (!trimmed || !expected) return false;
  const a = Buffer.from(trimmed, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function sanitizeRobloxPlaceId(raw: unknown): number | null {
  const num = Number(raw);
  if (!Number.isFinite(num)) return null;
  const rounded = Math.floor(num);
  return rounded > 0 && rounded <= Number.MAX_SAFE_INTEGER ? rounded : null;
}

function sanitizeRobloxJobId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!/^[a-zA-Z0-9-]{8,64}$/.test(trimmed)) return null;
  return trimmed;
}

function buildRobloxServerLinks(
  placeId: number | null | undefined,
  jobId: string | null | undefined
): { joinUrl: string | null; deepLinkUrl: string | null } {
  const safePlace = sanitizeRobloxPlaceId(placeId);
  const safeJob = sanitizeRobloxJobId(jobId);
  if (!safePlace || !safeJob) {
    return { joinUrl: null, deepLinkUrl: null };
  }
  return {
    joinUrl: `https://www.roblox.com/games/start?placeId=${safePlace}&gameInstanceId=${encodeURIComponent(safeJob)}`,
    deepLinkUrl: `roblox://experiences/start?placeId=${safePlace}&gameInstanceId=${encodeURIComponent(safeJob)}`,
  };
}

export function getAutoBotConfigServer(nowMs: number = Date.now()): AutoBotConfig {
  const settings = ensureAutoBotSettingsStore();
  const envSecret = (process.env['AUTO_BOT_SECRET'] || '').trim();
  const activeSecret = envSecret || settings.botSecret;
  const preview =
    activeSecret.length > 10
      ? `${activeSecret.slice(0, 6)}••••${activeSecret.slice(-4)}`
      : activeSecret
        ? '••••••'
        : '';
  const activeWebhook = getEffectiveAutoBotWebhookUrlServer();
  const webhookPreview =
    activeWebhook.length > 16
      ? `https://discord.com/api/webhooks/•••${activeWebhook.slice(-8)}`
      : activeWebhook
        ? '••••••'
        : '';
  const lastSeenAtMs = settings.lastSeenAtMs || null;
  const isOnline = Boolean(lastSeenAtMs && nowMs - lastSeenAtMs <= BOT_ONLINE_WINDOW_MS);
  const effectiveMode: 'auto' | 'manual' =
    settings.enabled && settings.autoApproveDeposits && isOnline ? 'auto' : 'manual';
  const activePlaceId = isOnline ? sanitizeRobloxPlaceId(settings.activePlaceId) : null;
  const activeJobId = isOnline ? sanitizeRobloxJobId(settings.activeJobId) : null;
  const links = buildRobloxServerLinks(activePlaceId, activeJobId);
  return {
    enabled: settings.enabled,
    autoApproveDeposits: settings.autoApproveDeposits,
    autoFulfillWithdrawals: settings.autoFulfillWithdrawals,
    maxAutoWithdrawGems: settings.maxAutoWithdrawGems,
    holderRobloxUsername: getSiteConfigServer().holderRobloxUsername,
    lastSeenAtMs,
    isOnline,
    effectiveMode,
    activePlaceId,
    activeJobId,
    activeJoinUrl: links.joinUrl,
    activeDeepLinkUrl: links.deepLinkUrl,
    secretConfiguredViaEnv: Boolean(envSecret),
    hasSecret: Boolean(activeSecret),
    secretPreview: preview,
    depositWebhookConfigured: Boolean(activeWebhook),
    depositWebhookPreview: webhookPreview,
    depositChannelId: settings.depositChannelId || '',
  };
}

export function getPublicAutoBotStatusServer(nowMs: number = Date.now()): {
  isOnline: boolean;
  mode: 'auto' | 'manual';
  autoApproveDeposits: boolean;
  autoFulfillWithdrawals: boolean;
  holderRobloxUsername: string;
  activePlaceId: number | null;
  activeJobId: string | null;
  joinUrl: string | null;
  deepLinkUrl: string | null;
  tradeServerUrl: string;
  lastSeenAtMs: number | null;
} {
  const cfg = getAutoBotConfigServer(nowMs);
  const site = getSiteConfigServer();
  const isOnline = cfg.isOnline && cfg.enabled;
  return {
    isOnline,
    mode: isOnline && cfg.autoApproveDeposits ? 'auto' : 'manual',
    autoApproveDeposits: isOnline && cfg.autoApproveDeposits,
    autoFulfillWithdrawals: isOnline && cfg.autoFulfillWithdrawals,
    holderRobloxUsername: site.holderRobloxUsername || 'littlechimp_og',
    activePlaceId: cfg.activePlaceId ?? null,
    activeJobId: cfg.activeJobId ?? null,
    joinUrl: cfg.activeJoinUrl ?? null,
    deepLinkUrl: cfg.activeDeepLinkUrl ?? null,
    tradeServerUrl: site.tradeServerUrl || '',
    lastSeenAtMs: cfg.lastSeenAtMs,
  };
}

export function updateAutoBotConfigServer(patch: {
  enabled?: boolean;
  autoApproveDeposits?: boolean;
  autoFulfillWithdrawals?: boolean;
  maxAutoWithdrawGems?: number;
  depositWebhookUrl?: string;
  depositChannelId?: string;
}): AutoBotConfig {
  const settings = ensureAutoBotSettingsStore();
  if (typeof patch.enabled === 'boolean') settings.enabled = patch.enabled;
  if (typeof patch.autoApproveDeposits === 'boolean') {
    settings.autoApproveDeposits = patch.autoApproveDeposits;
  }
  if (typeof patch.autoFulfillWithdrawals === 'boolean') {
    settings.autoFulfillWithdrawals = patch.autoFulfillWithdrawals;
  }
  if (typeof patch.maxAutoWithdrawGems === 'number' && Number.isFinite(patch.maxAutoWithdrawGems)) {
    settings.maxAutoWithdrawGems = Math.max(0, Math.round(patch.maxAutoWithdrawGems));
  }
  if (typeof patch.depositWebhookUrl === 'string') {
    settings.depositWebhookUrl = patch.depositWebhookUrl.trim();
  }
  if (typeof patch.depositChannelId === 'string') {
    const cleanChan = patch.depositChannelId.trim();
    settings.depositChannelId = /^\d{15,22}$/.test(cleanChan) ? cleanChan : '';
  }
  persistStore();
  return getAutoBotConfigServer();
}

export function rotateAutoBotSecretServer(): { secret: string; config: AutoBotConfig } {
  const settings = ensureAutoBotSettingsStore();
  const nextSecret = `99flip_bot_${crypto.randomBytes(24).toString('hex')}`;
  settings.botSecret = nextSecret;
  persistStore();
  return {
    secret: getEffectiveAutoBotSecretServer(),
    config: getAutoBotConfigServer(),
  };
}

export function recordAutoBotHeartbeatServer(
  nowMs: number = Date.now(),
  location?: { placeId?: unknown; jobId?: unknown }
): AutoBotConfig {
  const settings = ensureAutoBotSettingsStore();
  settings.lastSeenAtMs = nowMs;
  if (location) {
    const safePlace = sanitizeRobloxPlaceId(location.placeId);
    const safeJob = sanitizeRobloxJobId(location.jobId);
    if (safePlace && safeJob) {
      settings.activePlaceId = safePlace;
      settings.activeJobId = safeJob;
    }
  }
  persistStore();
  return getAutoBotConfigServer(nowMs);
}

export function setAutoBotOfflineServer(): AutoBotConfig {
  const settings = ensureAutoBotSettingsStore();
  settings.lastSeenAtMs = null;
  settings.activePlaceId = null;
  settings.activeJobId = null;
  persistStore();
  return getAutoBotConfigServer();
}

export function consumeAutoBotPresenceTransitionServer(
  nowMs: number = Date.now()
): 'online' | 'offline' | null {
  const settings = ensureAutoBotSettingsStore();
  const isNowOnline = Boolean(
    settings.lastSeenAtMs && nowMs - settings.lastSeenAtMs <= BOT_ONLINE_WINDOW_MS
  );
  const wasAnnouncedOnline = Boolean(settings.lastAnnouncedOnline);
  if (isNowOnline && !wasAnnouncedOnline) {
    settings.lastAnnouncedOnline = true;
    persistStore();
    return 'online';
  }
  if (!isNowOnline && wasAnnouncedOnline) {
    settings.lastAnnouncedOnline = false;
    persistStore();
    return 'offline';
  }
  return null;
}

export function appendAutoBotLogServer(entry: Omit<AutoBotLogEntry, 'id' | 'createdAtMs'> & { createdAtMs?: number }): AutoBotLogEntry {
  const store = getStore();
  store.autoBotLogs ??= [];
  const full: AutoBotLogEntry = {
    id: `botlog-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    action: entry.action,
    robloxUsername: String(entry.robloxUsername || 'Unknown').slice(0, 32),
    summary: String(entry.summary || '').slice(0, 180),
    tradeId: entry.tradeId,
    externalId: entry.externalId,
    createdAtMs: entry.createdAtMs ?? Date.now(),
  };
  store.autoBotLogs.unshift(full);
  store.autoBotLogs = store.autoBotLogs.slice(0, 60);
  persistStore();
  return full;
}

export function listAutoBotLogsServer(): AutoBotLogEntry[] {
  return [...(getStore().autoBotLogs || [])].slice(0, 40);
}

export function getProcessedBotDepositServer(externalId: string): StoredProcessedBotDeposit | null {
  const key = String(externalId || '').trim();
  if (!key) return null;
  return getStore().processedBotDepositIds?.[key] || null;
}

export function markProcessedBotDepositServer(rec: StoredProcessedBotDeposit): void {
  const store = getStore();
  store.processedBotDepositIds ??= {};
  store.processedBotDepositIds[rec.externalId] = rec;
  persistStore();
}

