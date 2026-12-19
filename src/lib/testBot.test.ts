import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildTestBotCoinflipPayload,
  buildTestBotDicePayload,
  buildTestBotJackpotEntry,
  canCallStreamerBot,
  computeTestBotGemGrant,
  filterCoinflipsForViewer,
  filterJackpotForViewer,
  filterRoomsForViewer,
  isBotMatch,
  isBotMatchVisibleToViewer,
  isBotUid,
  pickRandomRobloxBotSeed,
  RANDOM_ROBLOX_BOT_ROSTER,
} from './testBot.ts';
import type { CoinflipGame, DiceRoom, JackpotRound, PetItem } from '../types.ts';

const SAMPLE_PET: PetItem = {
  id: 'huge-cat',
  name: 'Huge Hell Rock',
  rarity: 'Huge',
  value: 55_000_000,
  accentColor: '#f43f5e',
};

test('isBotUid and isBotMatch identify test bot accounts accurately', () => {
  assert.equal(isBotUid('bot_testbot_123'), true);
  assert.equal(isBotUid('firebase_uid_123'), false);
  assert.equal(isBotUid(undefined), false);

  assert.equal(isBotMatch({ leftPlayer: { uid: 'bot_testbot_1' }, rightPlayer: null }), true);
  assert.equal(isBotMatch({ leftPlayer: { uid: 'user_1' }, rightPlayer: { uid: 'bot_2' } }), true);
  assert.equal(isBotMatch({ leftPlayer: { uid: 'user_1' }, rightPlayer: { uid: 'user_2' } }), false);
});

test('filterRoomsForViewer and filterCoinflipsForViewer hide bot matches from non-owners', () => {
  const humanRoom = {
    id: 'r1',
    createdByUid: 'user_1',
    status: 'waiting',
    firstTo: 3,
    leftScore: 0,
    rightScore: 0,
    totalValue: 100,
    seedCommitment: 'abc',
    clientSeed: 'def',
    createdAtMs: 1,
    leftPlayer: { uid: 'user_1', userId: 1, username: 'Alice', level: 1, rank: 'Player', colors: ['Red', 'Green'], wagerValue: 100, pets: [] },
    rightPlayer: null,
    rounds: [],
  } satisfies DiceRoom;

  const botRoom = {
    ...humanRoom,
    id: 'r2',
    createdByUid: 'owner_1',
    leftPlayer: { ...humanRoom.leftPlayer, uid: 'bot_testbot_99', username: 'TestBot' },
  } satisfies DiceRoom;

  assert.equal(filterRoomsForViewer([humanRoom, botRoom], false).length, 1);
  assert.equal(filterRoomsForViewer([humanRoom, botRoom], false)[0].id, 'r1');
  assert.equal(filterRoomsForViewer([humanRoom, botRoom], true).length, 2);

  const humanFlip = {
    id: 'cf1',
    createdByUid: 'user_1',
    status: 'waiting',
    creatorSide: 'Ruby',
    totalValue: 100,
    seedCommitment: 'abc',
    clientSeed: 'def',
    createdAtMs: 1,
    leftPlayer: { uid: 'user_1', userId: 1, username: 'Alice', level: 1, rank: 'Player', side: 'Ruby', wagerValue: 100, pets: [], gemAmount: 100 },
    rightPlayer: null,
    winnerSide: null,
    winnerUid: null,
  } satisfies CoinflipGame;

  const botFlip = {
    ...humanFlip,
    id: 'cf2',
    createdByUid: 'owner_1',
    leftPlayer: { ...humanFlip.leftPlayer, uid: 'bot_testbot_77', username: 'Bot' },
  } satisfies CoinflipGame;

  assert.equal(filterCoinflipsForViewer([humanFlip, botFlip], false).length, 1);
  assert.equal(filterCoinflipsForViewer([humanFlip, botFlip], true).length, 2);
});

test('filterJackpotForViewer hides bot-only pots from non-owners', () => {
  const round: JackpotRound = {
    id: 'jp-1',
    status: 'waiting',
    totalValue: 150_000_000,
    endsAtMs: 0,
    seedCommitment: 'hash',
    winnerUid: null,
    winnerUsername: null,
    createdAtMs: 1,
    entries: [
      { uid: 'bot_testbot_1', userId: 0, username: 'Bot', color: '#f59e0b', wagerValue: 100_000_000, pets: [], gemAmount: 100_000_000 },
    ],
  };

  assert.equal(filterJackpotForViewer(round, false), null);
  assert.equal(filterJackpotForViewer(round, true)?.entries.length, 1);

  const mixedRound: JackpotRound = {
    ...round,
    entries: [
      ...round.entries,
      { uid: 'user_2', userId: 2, username: 'Bob', color: '#38bdf8', wagerValue: 50_000_000, pets: [], gemAmount: 50_000_000 },
    ],
  };
  const nonOwnerFiltered = filterJackpotForViewer(mixedRound, false);
  assert.ok(nonOwnerFiltered);
  assert.equal(nonOwnerFiltered.entries.length, 1);
  assert.equal(nonOwnerFiltered.totalValue, 50_000_000);
});

test('computeTestBotGemGrant and payload builders produce valid wagers', () => {
  assert.equal(computeTestBotGemGrant(155_000_000, true), 155_000_000);
  assert.equal(computeTestBotGemGrant(155_000_000, false), 0);
  assert.equal(computeTestBotGemGrant(100_000_000, true, 50_000_000), 150_000_000);

  const cf = buildTestBotCoinflipPayload({
    ownerUid: 'owner_uid',
    botName: '  Mega Flip Bot  ',
    side: 'Sapphire',
    gemAmount: 45_000_000,
    pets: [SAMPLE_PET],
    seedCommitment: 'seed64',
  });
  assert.equal(cf.createdByUid, 'owner_uid');
  assert.equal(isBotUid(cf.leftPlayer.uid), true);
  assert.equal(cf.leftPlayer.username, 'Mega Flip Bot');
  assert.equal(cf.totalValue, 100_000_000);
  assert.equal(cf.creatorSide, 'Sapphire');

  const dice = buildTestBotDicePayload({
    ownerUid: 'owner_uid',
    botName: '',
    mode: 'color',
    firstTo: 5,
    gemAmount: 200_000_000,
    pets: [],
    seedCommitment: 'seed64',
  });
  assert.equal(dice.leftPlayer.username, '99flip TestBot');
  assert.equal(dice.mode, 'color');
  assert.equal(dice.firstTo, 5);
  assert.notEqual(dice.leftPlayer.colors[0], dice.leftPlayer.colors[1]);

  const jpEntry = buildTestBotJackpotEntry({
    botName: 'Pot Bot',
    gemAmount: 10_000_000,
    pets: [SAMPLE_PET],
  });
  assert.equal(isBotUid(jpEntry.uid), true);
  assert.equal(jpEntry.wagerValue, 65_000_000);
});

test('canCallStreamerBot strictly allows only Streamer Mode and Owner', () => {
  assert.equal(canCallStreamerBot(null), false);
  assert.equal(canCallStreamerBot(undefined), false);
  assert.equal(canCallStreamerBot({ rank: 'Player', role: 'Player', isStreamer: false }), false);
  assert.equal(canCallStreamerBot({ rank: 'Admin', role: 'Admin', isStreamer: false }), false);
  assert.equal(canCallStreamerBot({ rank: 'Player', role: 'Player', isStreamer: true }), true);
  assert.equal(canCallStreamerBot({ rank: 'Owner', role: 'Owner', isStreamer: false }), true);
});

test('pickRandomRobloxBotSeed picks realistic Roblox accounts with valid IDs and respects exclusions', () => {
  assert.ok(RANDOM_ROBLOX_BOT_ROSTER.length >= 10);
  const first = pickRandomRobloxBotSeed([], () => 0);
  assert.ok(first.username.length >= 3);
  assert.ok(first.robloxId > 0);
  const second = pickRandomRobloxBotSeed([first.username], () => 0);
  assert.notEqual(second.username, first.username);
});

test('isBotMatchVisibleToViewer keeps bot matches private to Owner and calling Streamer', () => {
  const streamerBotMatch = {
    createdByUid: 'streamer_1',
    leftPlayer: { uid: 'bot_testbot_1' },
    rightPlayer: null,
  };
  assert.equal(isBotMatchVisibleToViewer(streamerBotMatch, false, 'player_1', false), false);
  assert.equal(isBotMatchVisibleToViewer(streamerBotMatch, false, 'streamer_2', true), false);
  assert.equal(isBotMatchVisibleToViewer(streamerBotMatch, false, 'streamer_1', true), true);
  assert.equal(isBotMatchVisibleToViewer(streamerBotMatch, true, 'owner_1', false), true);
});
