import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildGiveawayAnnouncementPayload,
  buildRainAnnouncementPayload,
  pickFeaturedGiveawayPet,
  resolvePublicPs99ImageUrl,
} from './discordEmbeds.ts';
import type { LiveGiveaway } from '../src/types.ts';

test('resolvePublicPs99ImageUrl converts internal proxy paths to public BigGames image URLs', () => {
  assert.equal(
    resolvePublicPs99ImageUrl('/api/ps99/image/15281989079', 'https://99flip.gg'),
    'https://ps99.biggamesapi.io/image/15281989079'
  );
  assert.equal(
    resolvePublicPs99ImageUrl('https://cdn.example.com/pet.png', 'https://99flip.gg'),
    'https://cdn.example.com/pet.png'
  );
  assert.equal(
    resolvePublicPs99ImageUrl('/custom/banner.jpg', 'https://99flip.gg/'),
    'https://99flip.gg/custom/banner.jpg'
  );
});

test('pickFeaturedGiveawayPet prioritizes Gargantuan > Titanic > Huge > Exclusive', () => {
  const chosen = pickFeaturedGiveawayPet([
    {
      id: 'h1',
      name: 'Huge Happy Rock',
      rarity: 'Huge',
      value: 60_000_000,
      accentColor: '#f59e0b',
      imageUrl: '/api/ps99/image/111',
    },
    {
      id: 'g1',
      name: 'Gargantuan Dragon',
      rarity: 'Gargantuan',
      value: 45_000_000_000,
      accentColor: '#f43f5e',
      imageUrl: '/api/ps99/image/222',
    },
    {
      id: 't1',
      name: 'Titanic Cat',
      rarity: 'Titanic',
      value: 9_000_000_000,
      accentColor: '#a855f7',
      imageUrl: '/api/ps99/image/333',
    },
  ]);
  assert.equal(chosen?.id, 'g1');
});

test('buildGiveawayAnnouncementPayload pings @everyone and showcases Gargantuan pet image + minWager', () => {
  const gw: LiveGiveaway = {
    id: 'gw_1',
    title: 'Weekend Gargantuan Drop',
    hostUid: 'owner_1',
    hostUsername: 'littlechimp_og',
    prizeGems: 500_000_000,
    minWagerGems: 100_000_000,
    prizePets: [
      {
        id: 'pet_garg',
        name: 'Gargantuan Hydra',
        rarity: 'Gargantuan',
        value: 50_000_000_000,
        accentColor: '#f43f5e',
        imageUrl: '/api/ps99/image/999888777',
      },
    ],
    durationMinutes: 15,
    createdAtMs: 1_700_000_000_000,
    endsAtMs: 1_700_000_900_000,
    status: 'live',
    participantsCount: 0,
    participants: [],
    joined: false,
  };

  const payload = buildGiveawayAnnouncementPayload(gw, 'https://99flip.gg');
  assert.ok(payload.content.includes('@everyone'));
  assert.deepEqual(payload.allowed_mentions, { parse: ['everyone'] });

  const embed = payload.embeds[0] as any;
  assert.equal(embed.color, 0xf43f5e);
  assert.equal(embed.image.url, 'https://ps99.biggamesapi.io/image/999888777');
  assert.ok(embed.thumbnail?.url);
  assert.ok(embed.fields.some((f: any) => f.name.includes('Min Wager') && f.value.includes('100.00M')));
});

test('buildGiveawayAnnouncementPayload uses Gems artwork when giveaway is Gems-only', () => {
  const gw: LiveGiveaway = {
    id: 'gw_2',
    title: 'Gems Drop',
    hostUid: 'owner_1',
    hostUsername: 'littlechimp_og',
    prizeGems: 2_500_000_000,
    minWagerGems: 0,
    prizePets: [],
    durationMinutes: 10,
    createdAtMs: 1_700_000_000_000,
    endsAtMs: 1_700_000_600_000,
    status: 'live',
    participantsCount: 0,
    participants: [],
    joined: false,
  };

  const payload = buildGiveawayAnnouncementPayload(gw, 'https://99flip.gg');
  const embed = payload.embeds[0] as any;
  assert.ok(payload.content.includes('@everyone'));
  assert.equal(embed.color, 0x06b6d4);
  assert.ok(String(embed.image?.url || '').includes('ps99-gems-drop') || String(embed.image?.url || '').includes('ps99_gems_drop'));
});

test('buildRainAnnouncementPayload pings @everyone and includes Gems image', () => {
  const payload = buildRainAnnouncementPayload(
    {
      potGems: 750_000_000,
      endsAtMs: 1_700_000_900_000,
      durationMinutes: 15,
      startedBy: 'littlechimp_og',
    },
    'https://99flip.gg'
  );
  assert.ok(payload.content.includes('@everyone'));
  assert.deepEqual(payload.allowed_mentions, { parse: ['everyone'] });
  const embed = payload.embeds[0] as any;
  assert.ok(embed.title.includes('750.00M'));
  assert.ok(String(embed.image?.url || '').includes('ps99-gems-drop') || String(embed.image?.url || '').includes('ps99_gems_drop'));
});
