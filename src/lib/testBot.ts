import type {
  CoinSide,
  CoinflipGame,
  DiceColor,
  DiceDuelMode,
  DiceRoom,
  JackpotEntry,
  JackpotRound,
  PetItem,
} from '../types';

export const TEST_BOT_PREFIX = 'bot_';

export type TestBotGameType = 'coinflip' | 'classic-dice' | 'color-dice' | 'jackpot';

export function isBotUid(uid?: string | null): boolean {
  return typeof uid === 'string' && uid.startsWith(TEST_BOT_PREFIX);
}

export function isBotMatch(
  match:
    | {
        leftPlayer?: { uid?: string | null } | null;
        rightPlayer?: { uid?: string | null } | null;
      }
    | null
    | undefined
): boolean {
  if (!match) return false;
  return isBotUid(match.leftPlayer?.uid) || isBotUid(match.rightPlayer?.uid);
}

export function filterRoomsForViewer(rooms: DiceRoom[], viewerIsOwner: boolean): DiceRoom[] {
  if (viewerIsOwner) return rooms;
  return rooms.filter((r) => !isBotMatch(r));
}

export function filterCoinflipsForViewer(
  games: CoinflipGame[],
  viewerIsOwner: boolean
): CoinflipGame[] {
  if (viewerIsOwner) return games;
  return games.filter((g) => !isBotMatch(g));
}

export function filterJackpotForViewer(
  round: JackpotRound | null,
  viewerIsOwner: boolean
): JackpotRound | null {
  if (!round) return null;
  if (viewerIsOwner) return round;
  const humanEntries = round.entries.filter((e) => !isBotUid(e.uid));
  if (humanEntries.length === 0) return null;
  if (humanEntries.length === round.entries.length) return round;
  return {
    ...round,
    entries: humanEntries,
    totalValue: humanEntries.reduce((sum, e) => sum + Math.max(0, Math.round(e.wagerValue || 0)), 0),
  };
}

export function computeTestBotGemGrant(
  wagerValue: number,
  giveMatchingGems: boolean,
  extraGems = 0
): number {
  const safeWager = Math.max(0, Math.round(Number(wagerValue) || 0));
  const safeExtra = Math.max(0, Math.round(Number(extraGems) || 0));
  return (giveMatchingGems ? safeWager : 0) + safeExtra;
}

export function sanitizeBotDisplayName(rawName: string): string {
  const cleaned = (rawName || '').trim().replace(/\s+/g, ' ').slice(0, 28);
  return cleaned || '99flip TestBot';
}

export function createTestBotUid(seedNum = Date.now()): string {
  return `${TEST_BOT_PREFIX}testbot_${seedNum}`;
}

export interface RobloxBotSeed {
  username: string;
  robloxId: number;
}

export const RANDOM_ROBLOX_BOT_ROSTER: readonly RobloxBotSeed[] = [
  { username: 'xX_FrostBite99_Xx', robloxId: 156 },
  { username: 'KaydenPS99', robloxId: 261 },
  { username: 'LuvsPetSim', robloxId: 916 },
  { username: 'ZayFlipz_RBX', robloxId: 1 },
  { username: 'MiloVibezzz', robloxId: 123 },
  { username: 'NovaDropz', robloxId: 157 },
  { username: 'RileyTrades', robloxId: 223 },
  { username: 'JaxonGemz', robloxId: 288 },
  { username: 'TobyLucky_07', robloxId: 333 },
  { username: 'SiennaPlays99', robloxId: 405 },
  { username: 'CalebSnipes', robloxId: 512 },
  { username: 'ChloeHype_X', robloxId: 681 },
  { username: 'EthanClutch99', robloxId: 777 },
  { username: 'MayaGems_OG', robloxId: 842 },
  { username: 'LucasRollz', robloxId: 1024 },
  { username: 'AriaVortex', robloxId: 1337 },
  { username: 'NoahHugeLuck', robloxId: 2048 },
  { username: 'BrodyStacks', robloxId: 3141 },
  { username: 'ZoeSparkz', robloxId: 4200 },
  { username: 'HunterFlipz', robloxId: 5555 },
] as const;

export function pickRandomRobloxBotSeed(
  excludeUsernames: readonly string[] = [],
  rng: () => number = Math.random
): RobloxBotSeed {
  const excluded = new Set(excludeUsernames.map((u) => u.trim().toLowerCase()));
  const pool = RANDOM_ROBLOX_BOT_ROSTER.filter(
    (entry) => !excluded.has(entry.username.toLowerCase())
  );
  const source = pool.length > 0 ? pool : RANDOM_ROBLOX_BOT_ROSTER;
  const idx = Math.min(source.length - 1, Math.max(0, Math.floor(rng() * source.length)));
  return source[idx];
}

export function canCallStreamerBot(
  user?: { rank?: string | null; role?: string | null; isStreamer?: boolean } | null
): boolean {
  if (!user) return false;
  if (user.role === 'Owner' || user.rank === 'Owner') return true;
  return user.isStreamer === true;
}

export function isBotMatchVisibleToViewer(
  match:
    | {
        createdByUid?: string | null;
        leftPlayer?: { uid?: string | null } | null;
        rightPlayer?: { uid?: string | null } | null;
      }
    | null
    | undefined,
  viewerIsOwner: boolean,
  viewerUid?: string | null,
  viewerIsStreamer = false
): boolean {
  if (!match) return false;
  if (!isBotMatch(match)) return true;
  if (viewerIsOwner) return true;
  if (viewerIsStreamer && viewerUid) {
    return (
      match.createdByUid === viewerUid ||
      match.leftPlayer?.uid === viewerUid ||
      match.rightPlayer?.uid === viewerUid
    );
  }
  return false;
}

export function buildTestBotCoinflipPayload(params: {
  ownerUid: string;
  botName: string;
  side: CoinSide;
  gemAmount: number;
  pets: PetItem[];
  seedCommitment: string;
  flipId?: string;
  botUid?: string;
  userId?: number;
  avatarUrl?: string;
}): {
  id: string;
  createdByUid: string;
  status: 'waiting';
  creatorSide: CoinSide;
  totalValue: number;
  seedCommitment: string;
  clientSeed: string;
  leftPlayer: {
    uid: string;
    userId: number;
    username: string;
    level: number;
    rank: 'Player';
    avatarUrl: string;
    side: CoinSide;
    wagerValue: number;
    pets: PetItem[];
    gemAmount: number;
  };
  rightPlayer: null;
  winnerSide: null;
  winnerUid: null;
} {
  const cleanGems = Math.max(0, Math.round(Number(params.gemAmount) || 0));
  const cleanPets = Array.isArray(params.pets) ? params.pets : [];
  const petsValue = cleanPets.reduce((sum, p) => sum + Math.max(0, Math.round(p.value || 0)), 0);
  const wagerValue = cleanGems + petsValue;
  if (wagerValue <= 0) {
    throw new Error('Test bot wager must be greater than 0.');
  }

  const now = Date.now();
  const flipId = params.flipId || `cf-${now}-${Math.floor(Math.random() * 9999)}`;
  const botUid = params.botUid || createTestBotUid(now);
  const botUsername = sanitizeBotDisplayName(params.botName);

  return {
    id: flipId,
    createdByUid: params.ownerUid,
    status: 'waiting',
    creatorSide: params.side,
    totalValue: wagerValue,
    seedCommitment: params.seedCommitment,
    clientSeed: `botcf-${Math.floor(Math.random() * 99999)}`,
    leftPlayer: {
      uid: botUid,
      userId: Number(params.userId) || 0,
      username: botUsername,
      level: 0,
      rank: 'Player',
      avatarUrl: params.avatarUrl || '',
      side: params.side,
      wagerValue,
      pets: cleanPets,
      gemAmount: cleanGems,
    },
    rightPlayer: null,
    winnerSide: null,
    winnerUid: null,
  };
}

export function buildTestBotDicePayload(params: {
  ownerUid: string;
  botName: string;
  mode: DiceDuelMode;
  firstTo: 3 | 5;
  colors?: [DiceColor, DiceColor];
  gemAmount: number;
  pets: PetItem[];
  seedCommitment: string;
  roomId?: string;
  botUid?: string;
  userId?: number;
  avatarUrl?: string;
}): {
  id: string;
  createdByUid: string;
  status: 'waiting';
  mode: DiceDuelMode;
  firstTo: 3 | 5;
  leftScore: 0;
  rightScore: 0;
  totalValue: number;
  seedCommitment: string;
  clientSeed: string;
  leftPlayer: {
    uid: string;
    userId: number;
    username: string;
    level: number;
    rank: 'Player';
    avatarUrl: string;
    colors: [DiceColor, DiceColor];
    wagerValue: number;
    pets: PetItem[];
    gemAmount: number;
  };
  rightPlayer: null;
  rounds: [];
} {
  const cleanGems = Math.max(0, Math.round(Number(params.gemAmount) || 0));
  const cleanPets = Array.isArray(params.pets) ? params.pets : [];
  const petsValue = cleanPets.reduce((sum, p) => sum + Math.max(0, Math.round(p.value || 0)), 0);
  const wagerValue = cleanGems + petsValue;
  if (wagerValue <= 0) {
    throw new Error('Test bot wager must be greater than 0.');
  }

  const now = Date.now();
  const roomId = params.roomId || `room-${now}-${Math.floor(Math.random() * 9999)}`;
  const botUid = params.botUid || createTestBotUid(now);
  const botUsername = sanitizeBotDisplayName(params.botName);
  const colors: [DiceColor, DiceColor] =
    params.colors && params.colors[0] !== params.colors[1]
      ? params.colors
      : ['Red', 'Gold'];

  return {
    id: roomId,
    createdByUid: params.ownerUid,
    status: 'waiting',
    mode: params.mode,
    firstTo: params.firstTo === 5 ? 5 : 3,
    leftScore: 0,
    rightScore: 0,
    totalValue: wagerValue,
    seedCommitment: params.seedCommitment,
    clientSeed: `botdice-${Math.floor(Math.random() * 99999)}`,
    leftPlayer: {
      uid: botUid,
      userId: Number(params.userId) || 0,
      username: botUsername,
      level: 0,
      rank: 'Player',
      avatarUrl: params.avatarUrl || '',
      colors,
      wagerValue,
      pets: cleanPets,
      gemAmount: cleanGems,
    },
    rightPlayer: null,
    rounds: [],
  };
}

export function buildTestBotJackpotEntry(params: {
  botName: string;
  gemAmount: number;
  pets: PetItem[];
  color?: string;
  botUid?: string;
  userId?: number;
  avatarUrl?: string;
}): JackpotEntry {
  const cleanGems = Math.max(0, Math.round(Number(params.gemAmount) || 0));
  const cleanPets = Array.isArray(params.pets) ? params.pets : [];
  const petsValue = cleanPets.reduce((sum, p) => sum + Math.max(0, Math.round(p.value || 0)), 0);
  const wagerValue = cleanGems + petsValue;
  if (wagerValue <= 0) {
    throw new Error('Test bot jackpot wager must be greater than 0.');
  }

  return {
    uid: params.botUid || createTestBotUid(Date.now()),
    userId: Number(params.userId) || 0,
    username: sanitizeBotDisplayName(params.botName),
    avatarUrl: params.avatarUrl || '',
    color: params.color || '#f59e0b',
    wagerValue,
    pets: cleanPets,
    gemAmount: cleanGems,
  };
}
