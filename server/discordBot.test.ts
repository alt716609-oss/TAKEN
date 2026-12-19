import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, beforeEach, describe, it } from 'node:test';
import {
  checkAndProcessLaunchCountdownLifecycle,
  createDepositTicketChannel,
  handleButtonInteraction,
  handleTicketChannelDeleted,
  notifyAllLaunchAlertSubscribers,
} from './discordBot.ts';
import {
  applyLaunchCountdownDecisionServer,
  findStoredUserByUid,
  getLaunchAlertSummaryServer,
  getLaunchCountdownPublicServer,
  getTradeTicket,
  listPendingLaunchAlertSubscribersServer,
  saveTradeTicket,
  subscribeLaunchAlertServer,
  upsertDiscordProfile,
  type DiscordTicketTrade,
} from './discordStore.ts';
import { FOUR_HOURS_MS } from '../src/lib/launchCountdown.ts';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ps99flip-bot-ticket-test-'));

function makeSampleTrade(overrides: Partial<DiscordTicketTrade> = {}): DiscordTicketTrade {
  return {
    id: 'tr-1700000000-abcd',
    uid: 'discord_555666777888999000',
    discordId: '555666777888999000',
    discordUsername: 'owner_tester',
    robloxId: 777001,
    robloxUsername: 'littlechimp_og',
    type: 'deposit',
    items: [],
    gemAmount: 50_000_000,
    status: 'pending',
    settledInFirebase: true,
    createdAtMs: Date.now(),
    updatedAtMs: Date.now(),
    ...overrides,
  };
}

function makeMockButtonInteraction(customId: string, opts?: { ownerId?: string }) {
  const ownerId = opts?.ownerId || '999000111222333444';
  const replies: Array<{ content: string; ephemeral?: boolean }> = [];
  const updates: unknown[] = [];
  const followUps: Array<{ content: string; ephemeral?: boolean }> = [];
  const messageEdits: unknown[] = [];
  let deletedReason: string | null = null;

  const interaction = {
    customId,
    user: {
      id: ownerId,
      username: 'TicketOwner',
      tag: 'TicketOwner#0001',
    },
    guild: {
      ownerId,
    },
    memberPermissions: {
      has: () => true,
    },
    message: {
      edit: async (payload: unknown) => {
        messageEdits.push(payload);
      },
    },
    channel: {
      delete: async (reason?: string) => {
        deletedReason = reason || 'closed';
      },
    },
    reply: async (payload: { content: string; ephemeral?: boolean }) => {
      replies.push(payload);
    },
    update: async (payload: unknown) => {
      updates.push(payload);
    },
    followUp: async (payload: { content: string; ephemeral?: boolean }) => {
      followUps.push(payload);
    },
  };

  return {
    interaction: interaction as unknown as Parameters<typeof handleButtonInteraction>[0],
    replies,
    updates,
    followUps,
    messageEdits,
    getDeletedReason: () => deletedReason,
  };
}

describe('server/discordBot resilient ticket creation & closing lifecycle', () => {
  const origFetch = globalThis.fetch;

  beforeEach(() => {
    process.env['PS99_DATA_DIR'] = tmpDir;
    process.env['VERCEL'] = '1'; // Force REST path deterministically without Gateway WebSocket
    process.env['DISCORD_BOT_TOKEN'] = 'mock-bot-token-xyz';
    delete process.env['DISCORD_GUILD_ID'];
    delete process.env['DISCORD_TICKET_CATEGORY_ID'];
    delete process.env['DISCORD_OWNER_ROLE_ID'];
    delete process.env['DISCORD_OWNER_USER_IDS'];
    (globalThis as Record<string, unknown>).__ps99DiscordStore = undefined;
  });

  after(() => {
    globalThis.fetch = origFetch;
    delete process.env['VERCEL'];
    delete process.env['DISCORD_BOT_TOKEN'];
    delete process.env['DISCORD_GUILD_ID'];
    delete process.env['DISCORD_TICKET_CATEGORY_ID'];
    delete process.env['DISCORD_OWNER_ROLE_ID'];
    delete process.env['DISCORD_OWNER_USER_IDS'];
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('auto-detects the bot server when DISCORD_GUILD_ID is unset and deduplicates owner+depositor overwrites', async () => {
    process.env['DISCORD_OWNER_USER_IDS'] = '555666777888999000'; // Same as trade.discordId!
    let capturedOverwrites: Array<{ id: string }> = [];

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/users/@me/guilds')) {
        return new Response(JSON.stringify([{ id: '111222333444555666', name: '99flip Server' }]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.endsWith('/users/@me')) {
        return new Response(JSON.stringify({ id: '999888777666555444' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.endsWith('/guilds/111222333444555666')) {
        return new Response(
          JSON.stringify({
            id: '111222333444555666',
            owner_id: '555666777888999000',
            roles: [{ id: '111222333444555666' }],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.endsWith('/guilds/111222333444555666/channels') && init?.method === 'POST') {
        const body = JSON.parse(String(init.body || '{}')) as {
          permission_overwrites?: Array<{ id: string }>;
        };
        capturedOverwrites = body.permission_overwrites || [];
        return new Response(JSON.stringify({ id: '222333444555666777' }), {
          status: 201,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.endsWith('/channels/222333444555666777/messages') && init?.method === 'POST') {
        return new Response(JSON.stringify({ id: '333444555666777888' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response('Not found', { status: 404 });
    }) as typeof fetch;

    const result = await createDepositTicketChannel(makeSampleTrade(), 'littlechimp_og');
    assert.equal(result.error, undefined);
    assert.equal(result.channelId, '222333444555666777');
    assert.equal(result.ticketUrl, 'https://discord.com/channels/111222333444555666/222333444555666777');

    // Every overwrite ID MUST be unique (no duplicate 555666777888999000)
    const ids = capturedOverwrites.map((o) => o.id);
    assert.equal(new Set(ids).size, ids.length);
    assert.equal(ids.includes('555666777888999000'), true);
  });

  it('falls back cleanly when category is invalid and bot lacks Manage Roles (403 on overwrites)', async () => {
    process.env['DISCORD_GUILD_ID'] = '111222333444555666';
    process.env['DISCORD_TICKET_CATEGORY_ID'] = '999999999999999999';
    let channelPostCalls = 0;

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/users/@me/guilds')) {
        return new Response(JSON.stringify([{ id: '111222333444555666' }]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.endsWith('/users/@me')) {
        return new Response(JSON.stringify({ id: '999888777666555444' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.endsWith('/guilds/111222333444555666')) {
        return new Response(JSON.stringify({ id: '111222333444555666', roles: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.endsWith('/guilds/111222333444555666/channels') && init?.method === 'POST') {
        channelPostCalls++;
        const body = JSON.parse(String(init.body || '{}')) as Record<string, unknown>;
        if ('parent_id' in body) {
          return new Response(JSON.stringify({ message: 'Invalid parent_id' }), { status: 400 });
        }
        if ('permission_overwrites' in body) {
          return new Response(JSON.stringify({ message: 'Missing Permissions (Manage Roles)' }), {
            status: 403,
          });
        }
        return new Response(JSON.stringify({ id: '444555666777888999' }), {
          status: 201,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.endsWith('/channels/444555666777888999/messages') && init?.method === 'POST') {
        return new Response(JSON.stringify({ id: '777888999000111222' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response('Not found', { status: 404 });
    }) as typeof fetch;

    const result = await createDepositTicketChannel(makeSampleTrade(), 'littlechimp_og');
    assert.equal(result.error, undefined);
    assert.equal(result.channelId, '444555666777888999');
    assert.equal(channelPostCalls >= 3, true);
  });

  it('closing a pending or in_trade deposit ticket via Close Ticket declines it and NEVER credits inventory or gems', async () => {
    const depositor = upsertDiscordProfile('222333444555666777', {
      discordUsername: 'depositor_one',
      robloxId: 991100,
      robloxUsername: 'DepositorOne',
      gems: 0,
      inventory: [],
      isVerified: true,
    });

    const tradePending = makeSampleTrade({
      id: 'tr-close-pending',
      uid: depositor.canonicalUid!,
      discordId: '222333444555666777',
      discordUsername: 'depositor_one',
      robloxId: 991100,
      robloxUsername: 'DepositorOne',
      items: [
        {
          id: 'huge-rock-1',
          name: 'Huge Hell Rock',
          rarity: 'Huge',
          value: 45_000_000,
          accentColor: '#f43f5e',
        },
      ],
      gemAmount: 25_000_000,
      status: 'pending',
    });
    saveTradeTicket(tradePending);

    const mockClosePending = makeMockButtonInteraction('ps99_close:tr-close-pending');
    await handleButtonInteraction(mockClosePending.interaction, { deleteDelayMs: 0 });

    const afterPendingClose = getTradeTicket('tr-close-pending');
    assert.equal(afterPendingClose?.status, 'declined');
    assert.notEqual(afterPendingClose?.status, 'completed');
    assert.equal(mockClosePending.messageEdits.length, 1);
    assert.ok(mockClosePending.getDeletedReason());

    const userAfterPending = findStoredUserByUid(depositor.canonicalUid!);
    assert.equal(userAfterPending?.gems, 0);
    assert.equal(userAfterPending?.inventory.length, 0);

    // Also verify closing while status === 'in_trade' declines without crediting
    const tradeInTrade = makeSampleTrade({
      id: 'tr-close-intrade',
      uid: depositor.canonicalUid!,
      discordId: '222333444555666777',
      discordUsername: 'depositor_one',
      robloxId: 991100,
      robloxUsername: 'DepositorOne',
      items: [
        {
          id: 'huge-cat-2',
          name: 'Huge Cat',
          rarity: 'Huge',
          value: 60_000_000,
          accentColor: '#38bdf8',
        },
      ],
      gemAmount: 10_000_000,
      status: 'in_trade',
    });
    saveTradeTicket(tradeInTrade);

    const mockCloseInTrade = makeMockButtonInteraction('ps99_close:tr-close-intrade');
    await handleButtonInteraction(mockCloseInTrade.interaction, { deleteDelayMs: 0 });

    assert.equal(getTradeTicket('tr-close-intrade')?.status, 'declined');
    const userAfterInTrade = findStoredUserByUid(depositor.canonicalUid!);
    assert.equal(userAfterInTrade?.gems, 0);
    assert.equal(userAfterInTrade?.inventory.length, 0);
  });

  it('deleting a Discord ticket channel directly marks any pending deposit declined without crediting items or gems', async () => {
    const depositor = upsertDiscordProfile('333444555666777888', {
      discordUsername: 'depositor_two',
      robloxId: 991101,
      robloxUsername: 'DepositorTwo',
      gems: 500_000,
      inventory: [],
      isVerified: true,
    });

    saveTradeTicket(
      makeSampleTrade({
        id: 'tr-channel-delete',
        uid: depositor.canonicalUid!,
        discordId: '333444555666777888',
        discordUsername: 'depositor_two',
        robloxId: 991101,
        robloxUsername: 'DepositorTwo',
        ticketChannelId: '888999000111222333',
        items: [
          {
            id: 'titanic-cat-1',
            name: 'Titanic Cat',
            rarity: 'Titanic',
            value: 2_500_000_000,
            accentColor: '#f59e0b',
          },
        ],
        gemAmount: 100_000_000,
        status: 'pending',
      })
    );

    const handled = await handleTicketChannelDeleted('888999000111222333');
    assert.equal(handled?.status, 'declined');
    assert.equal(getTradeTicket('tr-channel-delete')?.status, 'declined');

    const userAfterDelete = findStoredUserByUid(depositor.canonicalUid!);
    assert.equal(userAfterDelete?.gems, 500_000);
    assert.equal(userAfterDelete?.inventory.length, 0);
  });

  it('credits items and gems ONLY on Confirm & Credit (ps99_approve) and prevents double-credit on close', async () => {
    const depositor = upsertDiscordProfile('444555666777888999', {
      discordUsername: 'depositor_three',
      robloxId: 991102,
      robloxUsername: 'DepositorThree',
      gems: 0,
      inventory: [],
      isVerified: true,
    });

    saveTradeTicket(
      makeSampleTrade({
        id: 'tr-approve-then-close',
        uid: depositor.canonicalUid!,
        discordId: '444555666777888999',
        discordUsername: 'depositor_three',
        robloxId: 991102,
        robloxUsername: 'DepositorThree',
        items: [
          {
            id: 'huge-dragon-1',
            name: 'Huge Dragon',
            rarity: 'Huge',
            value: 55_000_000,
            accentColor: '#10b981',
          },
        ],
        gemAmount: 15_000_000,
        status: 'pending',
      })
    );

    const approveMock = makeMockButtonInteraction('ps99_approve:tr-approve-then-close');
    await handleButtonInteraction(approveMock.interaction, { deleteDelayMs: 0 });
    assert.equal(getTradeTicket('tr-approve-then-close')?.status, 'completed');

    let updatedUser = findStoredUserByUid(depositor.canonicalUid!);
    assert.equal(updatedUser?.gems, 15_000_000);
    assert.equal(updatedUser?.inventory.length, 1);
    assert.equal(updatedUser?.inventory[0].name, 'Huge Dragon');

    // Closing an already completed ticket keeps status completed and does not double-credit
    const closeMock = makeMockButtonInteraction('ps99_close:tr-approve-then-close');
    await handleButtonInteraction(closeMock.interaction, { deleteDelayMs: 0 });
    assert.equal(getTradeTicket('tr-approve-then-close')?.status, 'completed');
    assert.ok(closeMock.getDeletedReason());

    updatedUser = findStoredUserByUid(depositor.canonicalUid!);
    assert.equal(updatedUser?.gems, 15_000_000);
    assert.equal(updatedUser?.inventory.length, 1);
  });

  it('sends Start DM immediately and End release-question DM after 4 hours without duplicates, and honors Owner DM buttons', async () => {
    const ownerDiscordId = '777888999000111222';
    process.env['DISCORD_OWNER_USER_IDS'] = ownerDiscordId;

    const dmMessages: Array<{ content?: string; components?: unknown[] }> = [];
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/users/@me/channels')) {
        return new Response(JSON.stringify({ id: 'dm-chan-owner' }), { status: 200 });
      }
      if (url.includes('/channels/dm-chan-owner/messages')) {
        const parsed = init?.body ? JSON.parse(String(init.body)) : {};
        dmMessages.push(parsed);
        return new Response(JSON.stringify({ id: `dm-msg-${dmMessages.length}` }), { status: 200 });
      }
      return new Response(JSON.stringify({}), { status: 200 });
    }) as typeof fetch;

    const t0 = Date.now();
    // Restart fresh 4h countdown cleanly
    applyLaunchCountdownDecisionServer('restart_4h', 'littlechimp_og', t0);

    // 1. Instant Start DM with interactive buttons asking whether to release or keep locked
    const tick1 = await checkAndProcessLaunchCountdownLifecycle({ nowMs: t0, ignoreThrottle: true });
    assert.equal(tick1.startDmSent, true);
    assert.equal(tick1.endDmSent, false);
    assert.equal(dmMessages.length, 1);
    assert.match(String(dmMessages[0].content || ''), /4-Hour Countdown Started/i);
    assert.ok(Array.isArray(dmMessages[0].components) && dmMessages[0].components.length > 0);

    // Clicking "Not Yet (Keep Locked)" on Start DM leaves status counting and site locked
    const keepClick = makeMockButtonInteraction('ps99_launch_keep_counting', { ownerId: ownerDiscordId });
    Object.assign(keepClick.interaction, { guild: null, memberPermissions: null });
    await handleButtonInteraction(keepClick.interaction);
    assert.equal(getLaunchCountdownPublicServer().status, 'counting');

    // 2. Repeated tick while still counting must NOT re-DM
    const tickMid = await checkAndProcessLaunchCountdownLifecycle({
      nowMs: t0 + 60_000,
      ignoreThrottle: true,
    });
    assert.equal(tickMid.startDmSent, false);
    assert.equal(tickMid.endDmSent, false);
    assert.equal(dmMessages.length, 1);

    // 3. Exact 4 hours later -> transitions to awaiting_release (still locked) and DMs owner asking release vs hold
    const tEnd = t0 + FOUR_HOURS_MS;
    const tickEnd = await checkAndProcessLaunchCountdownLifecycle({
      nowMs: tEnd,
      ignoreThrottle: true,
    });
    assert.equal(tickEnd.startDmSent, false);
    assert.equal(tickEnd.endDmSent, true);
    assert.equal(dmMessages.length, 2);
    assert.match(String(dmMessages[1].content || ''), /Should I release/i);
    assert.ok(Array.isArray(dmMessages[1].components) && dmMessages[1].components.length > 0);
    assert.equal(getLaunchCountdownPublicServer().status, 'awaiting_release');

    // 4. Subsequent tick at end does NOT duplicate End DM
    const tickAfterEnd = await checkAndProcessLaunchCountdownLifecycle({
      nowMs: tEnd + 15_000,
      ignoreThrottle: true,
    });
    assert.equal(tickAfterEnd.endDmSent, false);
    assert.equal(dmMessages.length, 2);

    // 5. Unauthorized user clicking Release button inside DM is rejected
    const rogueDmClick = makeMockButtonInteraction('ps99_launch_release', { ownerId: '111000111000111000' });
    Object.assign(rogueDmClick.interaction, { guild: null, memberPermissions: null });
    await handleButtonInteraction(rogueDmClick.interaction);
    assert.equal(rogueDmClick.replies[0]?.ephemeral, true);
    assert.equal(getLaunchCountdownPublicServer().status, 'awaiting_release');

    // 6. Owner clicking "Not Yet (Hold)" inside DM holds launch
    const holdDmClick = makeMockButtonInteraction('ps99_launch_hold', { ownerId: ownerDiscordId });
    Object.assign(holdDmClick.interaction, { guild: null, memberPermissions: null });
    await handleButtonInteraction(holdDmClick.interaction);
    assert.equal(getLaunchCountdownPublicServer().status, 'held');

    // 7. Owner clicking "Confirm & Release Site" inside DM releases the site and removes countdown lock
    const releaseDmClick = makeMockButtonInteraction('ps99_launch_release', { ownerId: ownerDiscordId });
    Object.assign(releaseDmClick.interaction, { guild: null, memberPermissions: null });
    await handleButtonInteraction(releaseDmClick.interaction);
    assert.equal(getLaunchCountdownPublicServer().status, 'released');
  });

  it('registers verified users for launch alerts and DMs all subscribers when Owner releases the site', async () => {
    const ownerDiscordId = '777888999000111222';
    process.env['DISCORD_OWNER_USER_IDS'] = ownerDiscordId;

    const dmDeliveries: Array<{ recipientId: string; payload: { content?: string; components?: unknown[] } }> = [];
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/users/@me/channels')) {
        const body = init?.body ? JSON.parse(String(init.body)) : {};
        const recipientId = String(body.recipient_id || 'unknown');
        return new Response(JSON.stringify({ id: `dm-chan-${recipientId}` }), { status: 200 });
      }
      const msgMatch = url.match(/\/channels\/(dm-chan-[^/]+)\/messages/);
      if (msgMatch) {
        const recipientId = msgMatch[1].replace('dm-chan-', '');
        const parsed = init?.body ? JSON.parse(String(init.body)) : {};
        dmDeliveries.push({ recipientId, payload: parsed });
        return new Response(JSON.stringify({ id: `msg-${dmDeliveries.length}` }), { status: 200 });
      }
      return new Response(JSON.stringify({}), { status: 200 });
    }) as typeof fetch;

    const t0 = Date.now();
    applyLaunchCountdownDecisionServer('restart_4h', 'littlechimp_og', t0);

    const subA = subscribeLaunchAlertServer({
      discordId: '101010101010101011',
      discordUsername: 'player_alpha',
      discordDisplayName: 'Player Alpha',
    });
    const subB = subscribeLaunchAlertServer({
      discordId: '202020202020202022',
      discordUsername: 'player_beta',
      discordDisplayName: 'Player Beta',
    });
    assert.equal(subA.alreadySubscribed, false);
    assert.equal(subB.alreadySubscribed, false);

    // Duplicate subscription returns alreadySubscribed: true without adding duplicate rows
    const subADup = subscribeLaunchAlertServer({
      discordId: '101010101010101011',
      discordUsername: 'player_alpha',
    });
    assert.equal(subADup.alreadySubscribed, true);

    const summary = getLaunchAlertSummaryServer('101010101010101011');
    assert.equal(summary.subscriberCount, 2);
    assert.equal(summary.viewerSubscribed, true);

    const publicStateForSub = getLaunchCountdownPublicServer('viewer-1', t0, '101010101010101011');
    assert.equal(publicStateForSub.alertSubscriberCount, 2);
    assert.equal(publicStateForSub.viewerAlertSubscribed, true);
    assert.equal(listPendingLaunchAlertSubscribersServer().length, 2);

    // Owner clicks Confirm & Release Site inside DM -> site opens AND both subscribers receive launch DM
    const releaseClick = makeMockButtonInteraction('ps99_launch_release', { ownerId: ownerDiscordId });
    Object.assign(releaseClick.interaction, { guild: null, memberPermissions: null });
    await handleButtonInteraction(releaseClick.interaction);

    assert.equal(getLaunchCountdownPublicServer().status, 'released');
    assert.equal(listPendingLaunchAlertSubscribersServer().length, 0);

    const recipientIds = dmDeliveries.map((d) => d.recipientId).sort();
    assert.deepEqual(recipientIds, ['101010101010101011', '202020202020202022']);
    for (const d of dmDeliveries) {
      assert.match(String(d.payload.content || ''), /99flip IS LIVE/i);
      assert.ok(Array.isArray(d.payload.components) && d.payload.components.length > 0);
    }

    // Subsequent broadcast skips already-notified users
    const secondBroadcast = await notifyAllLaunchAlertSubscribers();
    assert.equal(secondBroadcast.total, 0);
    assert.equal(secondBroadcast.sentCount, 0);
  });
});

