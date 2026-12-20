import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { LiveGiveaway, PetItem } from '../src/types.ts';
import { OFFICIAL_DISCORD_INVITE_URL } from '../src/lib/launchCountdown.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const GEMS_DROP_IMAGE_FILE = path.join(
  ROOT_DIR,
  'src',
  'assets',
  'images',
  'ps99_gems_drop_1797577900351.jpg'
);
const GEMS_DROP_ATTACHMENT_NAME = 'ps99-gems-drop.jpg';

export interface DiscordEmbedAttachmentFile {
  name: string;
  mimeType: string;
  data: Buffer;
}

export interface DiscordAnnouncementPayload {
  content: string;
  allowed_mentions: { parse: ['everyone'] };
  embeds: Array<Record<string, unknown>>;
  components: Array<Record<string, unknown>>;
  files: DiscordEmbedAttachmentFile[];
}

export function formatCompactDiscordGems(val: number): string {
  const n = Math.max(0, Number(val) || 0);
  if (n >= 1_000_000_000_000) return `${(n / 1_000_000_000_000).toFixed(2)}T`;
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(Math.round(n));
}

const RARITY_PRIORITY: Record<PetItem['rarity'], number> = {
  Gargantuan: 4,
  Titanic: 3,
  Huge: 2,
  Exclusive: 1,
};

export function pickFeaturedGiveawayPet(pets: PetItem[]): PetItem | null {
  if (!Array.isArray(pets) || pets.length === 0) return null;
  const sorted = [...pets].sort((a, b) => {
    const tierDiff = (RARITY_PRIORITY[b.rarity] || 0) - (RARITY_PRIORITY[a.rarity] || 0);
    if (tierDiff !== 0) return tierDiff;
    return (Number(b.value) || 0) - (Number(a.value) || 0);
  });
  return sorted[0] || null;
}

export function resolvePublicPs99ImageUrl(
  imageUrl?: string,
  publicSiteUrl?: string
): string | null {
  const raw = (imageUrl || '').trim();
  if (!raw) return null;

  const ps99ProxyMatch = raw.match(/^\/api\/ps99\/image\/(\d+)(?:\?.*)?$/i);
  if (ps99ProxyMatch) {
    return `https://ps99.biggamesapi.io/image/${ps99ProxyMatch[1]}`;
  }

  if (/^https?:\/\//i.test(raw)) {
    return raw;
  }

  if (raw.startsWith('/') && publicSiteUrl && /^https?:\/\//i.test(publicSiteUrl)) {
    return `${publicSiteUrl.replace(/\/+$/, '')}${raw}`;
  }

  return null;
}

function tryReadLocalAssetImage(
  assetRelativeOrWebPath: string,
  attachmentName: string
): DiscordEmbedAttachmentFile | null {
  try {
    const clean = assetRelativeOrWebPath.replace(/^\/+/, '').split('?')[0];
    const resolved = path.resolve(ROOT_DIR, clean);
    if (!resolved.startsWith(ROOT_DIR)) return null;
    if (!fs.existsSync(resolved)) return null;
    const ext = path.extname(resolved).toLowerCase();
    if (ext !== '.jpg' && ext !== '.jpeg' && ext !== '.png' && ext !== '.webp') return null;
    const mimeType =
      ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
    const data = fs.readFileSync(resolved);
    return { name: attachmentName, mimeType, data };
  } catch {
    return null;
  }
}

function resolveGemsImageMedia(publicSiteUrl?: string): {
  url: string;
  file: DiscordEmbedAttachmentFile | null;
} {
  try {
    if (fs.existsSync(GEMS_DROP_IMAGE_FILE)) {
      return {
        url: `attachment://${GEMS_DROP_ATTACHMENT_NAME}`,
        file: {
          name: GEMS_DROP_ATTACHMENT_NAME,
          mimeType: 'image/jpeg',
          data: fs.readFileSync(GEMS_DROP_IMAGE_FILE),
        },
      };
    }
  } catch {
    // Fall back to public HTTP path if disk read fails
  }
  const base =
    publicSiteUrl && /^https?:\/\//i.test(publicSiteUrl)
      ? publicSiteUrl.replace(/\/+$/, '')
      : 'https://nine9flip.onrender.com';
  return {
    url: `${base}/src/assets/images/ps99_gems_drop_1797577900351.jpg`,
    file: null,
  };
}

function resolvePetEmbedMedia(
  pet: PetItem,
  attachmentName: string,
  publicSiteUrl?: string
): { url: string | null; file: DiscordEmbedAttachmentFile | null } {
  const raw = (pet.imageUrl || '').trim();
  const publicUrl = resolvePublicPs99ImageUrl(raw, publicSiteUrl);
  if (publicUrl && !raw.startsWith('/src/assets/')) {
    return { url: publicUrl, file: null };
  }

  if (raw.startsWith('/src/assets/') || raw.startsWith('src/assets/')) {
    const localFile = tryReadLocalAssetImage(raw, attachmentName);
    if (localFile) {
      return { url: `attachment://${localFile.name}`, file: localFile };
    }
  }

  if (publicUrl) {
    return { url: publicUrl, file: null };
  }

  return { url: null, file: null };
}

export function buildGiveawayAnnouncementPayload(
  giveaway: LiveGiveaway,
  publicSiteUrl: string
): DiscordAnnouncementPayload {
  const cleanSiteUrl =
    publicSiteUrl && /^https?:\/\//i.test(publicSiteUrl)
      ? publicSiteUrl.replace(/\/+$/, '')
      : 'https://nine9flip.onrender.com';

  const featuredPet = pickFeaturedGiveawayPet(giveaway.prizePets || []);
  const totalPetValue = (giveaway.prizePets || []).reduce(
    (sum, pet) => sum + Math.max(0, Number(pet.value) || 0),
    0
  );
  const totalPrizeValue = Math.max(0, Number(giveaway.prizeGems) || 0) + totalPetValue;
  const endUnix = Math.max(1, Math.floor((Number(giveaway.endsAtMs) || Date.now()) / 1000));
  const minWagerGems = Math.max(0, Math.round(Number(giveaway.minWagerGems) || 0));

  const files: DiscordEmbedAttachmentFile[] = [];
  let heroImageUrl: string | undefined;
  let thumbnailImageUrl: string | undefined;

  if (featuredPet) {
    const petMedia = resolvePetEmbedMedia(featuredPet, 'giveaway-pet.jpg', cleanSiteUrl);
    if (petMedia.url) {
      heroImageUrl = petMedia.url;
      if (petMedia.file) files.push(petMedia.file);
    }
    if ((giveaway.prizeGems || 0) > 0) {
      const gemsMedia = resolveGemsImageMedia(cleanSiteUrl);
      thumbnailImageUrl = gemsMedia.url;
      if (gemsMedia.file) files.push(gemsMedia.file);
    } else if ((giveaway.prizePets || []).length > 1) {
      const secondaryPet = (giveaway.prizePets || []).find((p) => p.id !== featuredPet.id);
      if (secondaryPet) {
        const secondMedia = resolvePetEmbedMedia(
          secondaryPet,
          'giveaway-pet-secondary.jpg',
          cleanSiteUrl
        );
        if (secondMedia.url) {
          thumbnailImageUrl = secondMedia.url;
          if (secondMedia.file) files.push(secondMedia.file);
        }
      }
    }
  } else {
    const gemsMedia = resolveGemsImageMedia(cleanSiteUrl);
    heroImageUrl = gemsMedia.url;
    if (gemsMedia.file) files.push(gemsMedia.file);
  }

  let color = 0x06b6d4; // cyan for Gems / Exclusive
  let tierBadge = '💎 GEMS GIVEAWAY';
  if (featuredPet?.rarity === 'Gargantuan') {
    color = 0xf43f5e;
    tierBadge = '🔥 GARGANTUAN GIVEAWAY';
  } else if (featuredPet?.rarity === 'Titanic') {
    color = 0xa855f7;
    tierBadge = '👑 TITANIC GIVEAWAY';
  } else if (featuredPet?.rarity === 'Huge') {
    color = 0xf59e0b;
    tierBadge = '✨ HUGE PET GIVEAWAY';
  } else if (featuredPet?.rarity === 'Exclusive') {
    color = 0x10b981;
    tierBadge = '⭐ EXCLUSIVE GIVEAWAY';
  }

  const petLines = (giveaway.prizePets || []).slice(0, 6).map(
    (p) => `• **[${p.rarity}] ${p.name}** (${formatCompactDiscordGems(p.value)} RAP)`
  );
  if ((giveaway.prizePets || []).length > 6) {
    petLines.push(`• *+${giveaway.prizePets.length - 6} more pet(s)*`);
  }

  const prizeSummaryParts: string[] = [];
  if (petLines.length > 0) {
    prizeSummaryParts.push(petLines.join('\n'));
  }
  if ((giveaway.prizeGems || 0) > 0) {
    prizeSummaryParts.push(
      `💎 **${Math.round(giveaway.prizeGems).toLocaleString()} Gems** (${formatCompactDiscordGems(giveaway.prizeGems)})`
    );
  }

  const headlineTitle = featuredPet
    ? `${tierBadge} — ${featuredPet.name}${giveaway.prizePets.length > 1 ? ` +${giveaway.prizePets.length - 1} More` : ''}`
    : `💎 ${formatCompactDiscordGems(giveaway.prizeGems)} GEMS GIVEAWAY`;

  const customHeading =
    giveaway.title && giveaway.title.trim() && giveaway.title.trim() !== 'Owner Giveaway'
      ? `**${giveaway.title.trim()}**\n\n`
      : '';

  const embed: Record<string, unknown> = {
    color,
    author: {
      name: '99flip • LIVE GIVEAWAY DROP',
      url: cleanSiteUrl,
    },
    title: headlineTitle.slice(0, 256),
    url: cleanSiteUrl,
    description:
      `${customHeading}A brand-new giveaway just went **LIVE** on **99flip**!\n` +
      `Verify on site to lock in your spot before the timer hits **00:00**.\n\n` +
      `**🎁 Prize Showcase:**\n${prizeSummaryParts.join('\n') || '💎 Mystery Drop'}`,
    fields: [
      {
        name: '💰 Total Value',
        value: `**${formatCompactDiscordGems(totalPrizeValue)}** Gems / RAP`,
        inline: true,
      },
      {
        name: '🎯 Min Wager',
        value:
          minWagerGems > 0
            ? `**${formatCompactDiscordGems(minWagerGems)}** Gems Wagered`
            : '**Free Entry** (0 Wager)',
        inline: true,
      },
      {
        name: '⏱️ Draws In',
        value: `<t:${endUnix}:R> (<t:${endUnix}:t>)`,
        inline: true,
      },
      {
        name: '👑 Hosted By',
        value: `@${giveaway.hostUsername || 'Owner'}`,
        inline: true,
      },
      {
        name: '🛡️ Entry Check',
        value: 'Anti-Bot Human Verification',
        inline: true,
      },
    ],
    footer: {
      text: `99flip Giveaways • ID: ${giveaway.id}`,
    },
    timestamp: new Date(giveaway.createdAtMs || Date.now()).toISOString(),
  };

  if (heroImageUrl) {
    embed.image = { url: heroImageUrl };
  }
  if (thumbnailImageUrl) {
    embed.thumbnail = { url: thumbnailImageUrl };
  }

  return {
    content: `@everyone 🎁 **NEW GIVEAWAY LIVE ON 99FLIP!**`,
    allowed_mentions: { parse: ['everyone'] },
    embeds: [embed],
    components: [
      {
        type: 1,
        components: [
          {
            type: 2,
            style: 5,
            label: '🎁 Enter Giveaway Now',
            url: cleanSiteUrl,
          },
          {
            type: 2,
            style: 5,
            label: '💬 99flip Discord',
            url: OFFICIAL_DISCORD_INVITE_URL,
          },
        ],
      },
    ],
    files,
  };
}

export function buildRainAnnouncementPayload(
  opts: {
    potGems: number;
    endsAtMs: number;
    durationMinutes: number;
    startedBy: string;
  },
  publicSiteUrl: string
): DiscordAnnouncementPayload {
  const cleanSiteUrl =
    publicSiteUrl && /^https?:\/\//i.test(publicSiteUrl)
      ? publicSiteUrl.replace(/\/+$/, '')
      : 'https://nine9flip.onrender.com';

  const potGems = Math.max(0, Math.round(Number(opts.potGems) || 0));
  const endUnix = Math.max(1, Math.floor((Number(opts.endsAtMs) || Date.now()) / 1000));
  const gemsMedia = resolveGemsImageMedia(cleanSiteUrl);
  const files: DiscordEmbedAttachmentFile[] = gemsMedia.file ? [gemsMedia.file] : [];

  const embed: Record<string, unknown> = {
    color: 0x0ea5e9,
    author: {
      name: '99flip • LIVE GEM RAIN POOL',
      url: cleanSiteUrl,
    },
    title: `🌧️ ${formatCompactDiscordGems(potGems)} GEMS RAIN POOL IS LIVE!`,
    url: cleanSiteUrl,
    description:
      `An Owner **Gem Rain** just dropped in **99flip Live Chat**!\n` +
      `Head onto the site and press **Join Rain** above the chat feed before <t:${endUnix}:t> to claim your chance at the pot!`,
    fields: [
      {
        name: '💎 Rain Pot',
        value: `**${potGems.toLocaleString()} Gems** (${formatCompactDiscordGems(potGems)})`,
        inline: true,
      },
      {
        name: '⏱️ Draws In',
        value: `<t:${endUnix}:R> (${Math.max(1, Math.round(opts.durationMinutes || 15))}m)`,
        inline: true,
      },
      {
        name: '👑 Sponsored By',
        value: `@${opts.startedBy || 'Owner'}`,
        inline: true,
      },
    ],
    image: {
      url: gemsMedia.url,
    },
    footer: {
      text: '99flip Rain Pool • Click Join Rain above Live Chat',
    },
    timestamp: new Date().toISOString(),
  };

  return {
    content: `@everyone 🌧️ **${formatCompactDiscordGems(potGems)} GEMS RAIN POOL JUST STARTED ON 99FLIP!**`,
    allowed_mentions: { parse: ['everyone'] },
    embeds: [embed],
    components: [
      {
        type: 1,
        components: [
          {
            type: 2,
            style: 5,
            label: '🌧️ Join Rain on 99flip',
            url: cleanSiteUrl,
          },
          {
            type: 2,
            style: 5,
            label: '💬 99flip Discord',
            url: OFFICIAL_DISCORD_INVITE_URL,
          },
        ],
      },
    ],
    files,
  };
}

export function isValidDiscordWebhookUrl(raw: unknown): boolean {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  return /^https:\/\/(?:ptb\.|canary\.)?discord(?:app)?\.com\/api\/webhooks\/\d{15,22}\/[A-Za-z0-9._-]{20,160}$/.test(
    trimmed
  );
}

export interface AutoDepositEmbedInput {
  robloxUsername: string;
  robloxAvatarUrl?: string;
  pets: PetItem[];
  gemAmount: number;
  newBalanceGems: number;
  source: 'mailbox' | 'trade';
  tradeId: string;
  holderRobloxUsername: string;
  isTest?: boolean;
  timestampMs?: number;
}

export function buildAutoDepositEmbedPayload(
  input: AutoDepositEmbedInput,
  publicSiteUrl?: string
): {
  content: string;
  embeds: Array<Record<string, unknown>>;
  files: DiscordEmbedAttachmentFile[];
} {
  const cleanSiteUrl =
    publicSiteUrl && /^https?:\/\//i.test(publicSiteUrl)
      ? publicSiteUrl.replace(/\/+$/, '')
      : 'https://nine9flip.onrender.com';

  const pets = Array.isArray(input.pets) ? input.pets : [];
  const gemAmount = Math.max(0, Math.round(Number(input.gemAmount) || 0));
  const petRapTotal = pets.reduce((sum, p) => sum + Math.max(0, Number(p.value) || 0), 0);
  const totalValue = petRapTotal + gemAmount;
  const featuredPet = pickFeaturedGiveawayPet(pets);

  const files: DiscordEmbedAttachmentFile[] = [];
  let heroImageUrl: string | undefined;

  if (featuredPet) {
    const petMedia = resolvePetEmbedMedia(featuredPet, 'auto-deposit-pet.jpg', cleanSiteUrl);
    if (petMedia.url) {
      heroImageUrl = petMedia.url;
      if (petMedia.file) files.push(petMedia.file);
    }
  } else {
    const gemsMedia = resolveGemsImageMedia(cleanSiteUrl);
    heroImageUrl = gemsMedia.url;
    if (gemsMedia.file) files.push(gemsMedia.file);
  }

  let color = 0x10b981; // emerald for pure gems
  let badge = '💎 GEMS DEPOSIT CREDITED';
  if (featuredPet?.rarity === 'Gargantuan') {
    color = 0xf43f5e;
    badge = '🔥 GARGANTUAN DEPOSIT!';
  } else if (featuredPet?.rarity === 'Titanic') {
    color = 0x38bdf8;
    badge = '👑 TITANIC DEPOSIT!';
  } else if (featuredPet?.rarity === 'Huge') {
    color = 0xf59e0b;
    badge = '✨ HUGE DEPOSIT!';
  } else if (featuredPet?.rarity === 'Exclusive') {
    color = 0xa855f7;
    badge = '⭐ EXCLUSIVE DEPOSIT!';
  }

  const petLines = pets.slice(0, 8).map(
    (p) => `• **[${p.rarity}] ${p.name}** — \`${formatCompactDiscordGems(p.value)} RAP\``
  );
  if (pets.length > 8) {
    petLines.push(`• *+${pets.length - 8} more pet(s)*`);
  }

  const titlePrefix = input.isTest ? '[TEST] ' : '';
  const headline = featuredPet
    ? `${titlePrefix}${badge} — ${featuredPet.name}${pets.length > 1 ? ` (+${pets.length - 1} more)` : ''}`
    : `${titlePrefix}${badge} — ${formatCompactDiscordGems(gemAmount)} Gems`;

  const descriptionParts: string[] = [
    `**@${input.robloxUsername || 'Player'}** deposited into **@${input.holderRobloxUsername || 'littlechimp_og'}** via **${input.source === 'trade' ? 'In-Game Trade' : 'PS99 Mailbox'}** and was credited **instantly**!`,
  ];
  if (petLines.length > 0) {
    descriptionParts.push(`\n**🐾 Deposited Pet${pets.length === 1 ? '' : 's'}:**\n${petLines.join('\n')}`);
  }

  const embed: Record<string, unknown> = {
    color,
    author: {
      name: input.isTest
        ? '99flip • AUTO-DEPOSIT TEST ALERT'
        : '99flip • AUTO-DEPOSIT BOT (INSTANT)',
      url: cleanSiteUrl,
    },
    title: headline.slice(0, 256),
    url: cleanSiteUrl,
    description: descriptionParts.join('\n').slice(0, 3800),
    fields: [
      {
        name: '💰 Total Value',
        value: `**${formatCompactDiscordGems(totalValue)}** Gems/RAP`,
        inline: true,
      },
      {
        name: '💎 Gems Sent',
        value: gemAmount > 0 ? `**${gemAmount.toLocaleString()}**` : '`0`',
        inline: true,
      },
      {
        name: '🏦 New Vault Balance',
        value: `**${formatCompactDiscordGems(input.newBalanceGems)}** Gems`,
        inline: true,
      },
      {
        name: '📦 Source',
        value: input.source === 'trade' ? 'PS99 Trade' : 'PS99 Mailbox',
        inline: true,
      },
      {
        name: '🧾 Ticket ID',
        value: `\`#${String(input.tradeId || '').slice(-8) || 'AUTO'}\``,
        inline: true,
      },
      {
        name: '⚡ Mode',
        value: 'Auto-Deposit (Instant)',
        inline: true,
      },
    ],
    footer: {
      text: `99flip Auto-Deposit Bot • Holder @${input.holderRobloxUsername || 'littlechimp_og'}`,
    },
    timestamp: new Date(input.timestampMs || Date.now()).toISOString(),
  };

  if (heroImageUrl) {
    embed.image = { url: heroImageUrl };
  }
  if (input.robloxAvatarUrl && /^https?:\/\//i.test(input.robloxAvatarUrl)) {
    embed.thumbnail = { url: input.robloxAvatarUrl };
  }

  const highlightNote =
    featuredPet?.rarity === 'Gargantuan' || featuredPet?.rarity === 'Titanic'
      ? `🚨 **HIGH-TIER ${featuredPet.rarity.toUpperCase()} DEPOSIT** by **@${input.robloxUsername}**!`
      : `🤖 **Auto-Deposit Credited** — **@${input.robloxUsername}** (+${formatCompactDiscordGems(totalValue)})`;

  return {
    content: input.isTest ? `🧪 **Test Embed Preview** — ${highlightNote}` : highlightNote,
    embeds: [embed],
    files,
  };
}

export function buildAutoBotStatusEmbedPayload(
  status: 'online' | 'offline',
  holderRobloxUsername: string,
  publicSiteUrl?: string
): {
  content: string;
  embeds: Array<Record<string, unknown>>;
} {
  const cleanSiteUrl =
    publicSiteUrl && /^https?:\/\//i.test(publicSiteUrl)
      ? publicSiteUrl.replace(/\/+$/, '')
      : 'https://nine9flip.onrender.com';
  const online = status === 'online';
  return {
    content: online
      ? `🟢 **Auto-Deposit Bot is ONLINE** — Instant mailbox deposits active!`
      : `🟡 **Auto-Deposit Bot is OFFLINE** — Switched automatically to **Manual Ticket Mode**.`,
    embeds: [
      {
        color: online ? 0x10b981 : 0xf59e0b,
        title: online
          ? '🟢 Auto-Deposit Mode: ONLINE'
          : '🟡 Auto-Deposit Mode: OFFLINE (Manual Fallback)',
        url: cleanSiteUrl,
        description: online
          ? `Your PC holder bot (**@${holderRobloxUsername}**) just connected. Incoming PS99 Mailbox deposits are now credited **automatically** with live Discord embed alerts.`
          : `No heartbeat received from **@${holderRobloxUsername}** (PC turned off or script closed). The site has automatically switched back to **Manual Mode** — deposits now open Discord tickets for Owner review.`,
        footer: {
          text: '99flip Auto-Deposit Monitor',
        },
        timestamp: new Date().toISOString(),
      },
    ],
  };
}
