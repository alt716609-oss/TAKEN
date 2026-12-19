import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  Client,
  EmbedBuilder,
  GatewayIntentBits,
  PermissionFlagsBits,
  SlashCommandBuilder,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
  type OverwriteResolvable,
  type TextChannel,
} from 'discord.js';
import {
  appendChatMessageServer,
  applyLaunchCountdownDecisionServer,
  applyTradeStatusChange,
  ensureStoreHydrated,
  flushStoreToRemote,
  getAuthorizedOAuthMemberVaultStats,
  getBotSettings,
  getLaunchAlertSummaryServer,
  getOrInitLaunchCountdownServer,
  getOwnerDiscordIdsFromStore,
  getStorageDiagnostics,
  getTradeByTicketChannelId,
  getTradeTicket,
  listAuthorizedOAuthMemberBackups,
  listPendingLaunchAlertSubscribersServer,
  markLaunchAlertsNotifiedServer,
  markLaunchCountdownDmSentServer,
  recordServerBackupSnapshot,
  saveTradeTicket,
  updateAuthorizedOAuthMemberTokens,
  type DiscordTicketTrade,
} from './discordStore.ts';
import {
  OFFICIAL_DISCORD_INVITE_URL,
  type LaunchCountdownRecord,
  type OwnerLaunchDecision,
} from '../src/lib/launchCountdown.ts';
import type { LiveGiveaway } from '../src/types.ts';
import {
  buildGiveawayAnnouncementPayload,
  buildRainAnnouncementPayload,
  type DiscordAnnouncementPayload,
} from './discordEmbeds.ts';

const globalBotRef = globalThis as typeof globalThis & {
  __ps99DiscordClient?: Client;
  __ps99DiscordBooting?: Promise<void> | null;
  __ps99DiscordError?: string | null;
  __ps99RestoreInProgress?: boolean;
  __ps99ResolvedGuildOwnerId?: string | null;
  __ps99CountdownLifecyclePromise?: Promise<{ startDmSent: boolean; endDmSent: boolean }> | null;
  __ps99LastStartDmAttemptMs?: number;
  __ps99LastEndDmAttemptMs?: number;
};

function formatCompactGems(val: number): string {
  const abs = Math.abs(val);
  if (abs >= 1_000_000_000_000) return `${(val / 1_000_000_000_000).toFixed(2)}T`;
  if (abs >= 1_000_000_000) return `${(val / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) return `${(val / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${(val / 1_000).toFixed(1)}K`;
  return String(Math.round(val));
}

function readCleanEnv(name: string): string {
  const raw = (process.env[name] || '').trim();
  if (
    (raw.startsWith('"') && raw.endsWith('"')) ||
    (raw.startsWith("'") && raw.endsWith("'"))
  ) {
    return raw.slice(1, -1).trim();
  }
  return raw;
}

function getCleanBotToken(): string {
  return readCleanEnv('DISCORD_BOT_TOKEN').replace(/^Bot\s+/i, '').trim();
}

function getOwnerIdsFromEnv(): string[] {
  const raw = readCleanEnv('DISCORD_OWNER_USER_IDS');
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter((s) => /^\d{15,22}$/.test(s));
}

function getOwnerRoleIdFromEnv(): string | null {
  const raw = readCleanEnv('DISCORD_OWNER_ROLE_ID');
  return /^\d{15,22}$/.test(raw) ? raw : null;
}

function getGuildIdFromEnv(): string | null {
  const raw = readCleanEnv('DISCORD_GUILD_ID');
  return /^\d{15,22}$/.test(raw) ? raw : null;
}

function getCategoryIdFromEnv(): string | null {
  const raw = readCleanEnv('DISCORD_TICKET_CATEGORY_ID');
  return /^\d{15,22}$/.test(raw) ? raw : null;
}

function buildTicketEmbed(trade: DiscordTicketTrade, holderUsername: string): EmbedBuilder {
  const petRap = trade.items.reduce((acc, p) => acc + p.value, 0);
  const totalValue = petRap + Math.max(0, trade.gemAmount);

  const colorMap: Record<DiscordTicketTrade['status'], number> = {
    pending: 0xf59e0b,
    in_trade: 0x38bdf8,
    completed: 0x10b981,
    declined: 0xf43f5e,
  };

  const statusTextMap: Record<DiscordTicketTrade['status'], string> = {
    pending: '⏳ Pending Owner Verification',
    in_trade: '🔄 In-Trade / Checking Mail',
    completed: `✅ Confirmed & Credited (${trade.handledVia === 'discord' ? 'via Discord' : 'Onsite'}${trade.handledBy ? ` by ${trade.handledBy}` : ''})`,
    declined: `❌ Declined / Closed (${trade.handledVia === 'discord' ? 'via Discord' : 'Onsite'}${trade.handledBy ? ` by ${trade.handledBy}` : ''})`,
  };

  const itemLines =
    trade.items.length > 0
      ? trade.items
          .slice(0, 12)
          .map((p) => `• **${p.name}** — ${formatCompactGems(p.value)} RAP`)
          .join('\n')
      : 'None';

  const typeLabel =
    trade.type === 'deposit'
      ? 'PS99 Deposit Ticket'
      : trade.type === 'withdraw_gems'
        ? 'PS99 Gem Withdrawal Ticket'
        : 'PS99 Pet Withdrawal Ticket';

  const embed = new EmbedBuilder()
    .setColor(colorMap[trade.status])
    .setTitle(`💎 ${typeLabel}`)
    .setDescription(
      `Private Owner ticket for **@${trade.robloxUsername}** (<@${trade.discordId}>).\n` +
        `Holder Account: **@${holderUsername}**`
    )
    .addFields(
      { name: 'Roblox Account', value: `@${trade.robloxUsername} (ID: ${trade.robloxId || 'Unlinked'})`, inline: true },
      { name: 'Discord Account', value: `<@${trade.discordId}> (@${trade.discordUsername})`, inline: true },
      { name: 'Status', value: statusTextMap[trade.status], inline: false },
      { name: 'PS99 Gems', value: trade.gemAmount > 0 ? `${formatCompactGems(trade.gemAmount)} Gems` : '0 Gems', inline: true },
      { name: 'Total Ticket Value', value: `${formatCompactGems(totalValue)} Value`, inline: true },
      { name: `Selected Pets (${trade.items.length})`, value: itemLines.slice(0, 1000), inline: false }
    )
    .setFooter({ text: `Ticket ID: ${trade.id}` })
    .setTimestamp(trade.updatedAtMs);

  if (trade.note) {
    embed.addFields({ name: 'Player Note', value: trade.note.slice(0, 200), inline: false });
  }

  return embed;
}

function buildTicketActionRow(trade: DiscordTicketTrade): ActionRowBuilder<ButtonBuilder> {
  const isFinished = trade.status === 'completed' || trade.status === 'declined';

  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`ps99_approve:${trade.id}`)
      .setLabel(trade.type === 'deposit' ? 'Confirm & Credit' : 'Mark Sent & Complete')
      .setStyle(ButtonStyle.Success)
      .setEmoji('✅')
      .setDisabled(isFinished),
    new ButtonBuilder()
      .setCustomId(`ps99_intrade:${trade.id}`)
      .setLabel('In-Trade')
      .setStyle(ButtonStyle.Primary)
      .setEmoji('🔄')
      .setDisabled(isFinished || trade.status === 'in_trade'),
    new ButtonBuilder()
      .setCustomId(`ps99_decline:${trade.id}`)
      .setLabel('Decline')
      .setStyle(ButtonStyle.Danger)
      .setEmoji('❌')
      .setDisabled(isFinished),
    new ButtonBuilder()
      .setCustomId(`ps99_close:${trade.id}`)
      .setLabel('Close Ticket')
      .setStyle(ButtonStyle.Secondary)
      .setEmoji('🔒')
  );

  return row;
}

function isInteractionOwner(
  interaction: ButtonInteraction | ChatInputCommandInteraction
): boolean {
  const ownerIds = getOwnerIdsFromEnv();
  if (ownerIds.includes(interaction.user.id)) return true;

  const storeOwnerIds = getOwnerDiscordIdsFromStore();
  if (storeOwnerIds.includes(interaction.user.id)) return true;

  if (
    globalBotRef.__ps99ResolvedGuildOwnerId &&
    globalBotRef.__ps99ResolvedGuildOwnerId === interaction.user.id
  ) {
    return true;
  }

  if (interaction.guild?.ownerId && interaction.guild.ownerId === interaction.user.id) {
    return true;
  }

  const client = globalBotRef.__ps99DiscordClient;
  if (client?.isReady()) {
    for (const g of client.guilds.cache.values()) {
      if (g.ownerId === interaction.user.id) return true;
    }
  }

  if (interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) return true;
  if (interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) return true;

  const ownerRoleId = getOwnerRoleIdFromEnv();
  if (ownerRoleId && interaction.member && 'roles' in interaction.member) {
    const roles = interaction.member.roles;
    if (Array.isArray(roles) && roles.includes(ownerRoleId)) return true;
    if ('cache' in roles && roles.cache.has(ownerRoleId)) return true;
  }

  return false;
}

function getAppPublicUrl(): string {
  const raw = readCleanEnv('APP_URL') || readCleanEnv('RENDER_EXTERNAL_URL');
  if (raw && /^https?:\/\//i.test(raw)) {
    return raw.replace(/\/+$/, '');
  }
  return 'https://nine9flip.onrender.com';
}

function buildSlashCommandDefinitions() {
  return [
    new SlashCommandBuilder()
      .setName('backup-save')
      .setDescription('Owner only: Snapshot and save all verified members into persistent backup storage')
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
    new SlashCommandBuilder()
      .setName('backup-status')
      .setDescription('Owner only: Check how many verified members are saved and ready to restore')
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
    new SlashCommandBuilder()
      .setName('backup-restore')
      .setDescription('Owner only: Move/restore all saved verified members into this or another server')
      .addStringOption((opt) =>
        opt
          .setName('server_id')
          .setDescription('Target Discord Server ID (leave blank to restore into THIS server)')
          .setRequired(false)
      )
      .addIntegerOption((opt) =>
        opt
          .setName('limit')
          .setDescription('Optional maximum number of members to move in this run (1–5000)')
          .setMinValue(1)
          .setMaxValue(5000)
          .setRequired(false)
      )
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
    new SlashCommandBuilder()
      .setName('verify-panel')
      .setDescription('Owner only: Post a 99flip Verify button so server members get saved into your backup vault')
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
  ].map((cmd) => cmd.toJSON());
}

async function registerBotSlashCommands(client: Client): Promise<void> {
  if (!client.application) return;
  const payload = buildSlashCommandDefinitions();
  try {
    await client.application.commands.set(payload);
  } catch (err) {
    console.warn('Global slash command sync warning:', err instanceof Error ? err.message : err);
  }

  // Also sync directly to every guild the bot is currently in so commands appear instantly
  for (const guild of client.guilds.cache.values()) {
    try {
      await guild.commands.set(payload);
    } catch (err) {
      console.warn(
        `Guild slash command sync warning (${guild.id}):`,
        err instanceof Error ? err.message : err
      );
    }
  }
}

function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function refreshDiscordOAuthToken(refreshToken: string): Promise<{
  ok: true;
  accessToken: string;
  refreshToken?: string;
  expiresInSeconds: number;
} | {
  ok: false;
  revoked: boolean;
  error: string;
}> {
  const clientId = readCleanEnv('DISCORD_CLIENT_ID');
  const clientSecret = readCleanEnv('DISCORD_CLIENT_SECRET');
  if (!clientId || !clientSecret) {
    return { ok: false, revoked: false, error: 'DISCORD_CLIENT_ID or DISCORD_CLIENT_SECRET missing.' };
  }

  try {
    const res = await fetch('https://discord.com/api/v10/oauth2/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        grant_type: 'refresh_token',
        refresh_token: refreshToken,
      }),
    });

    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      const revoked = res.status === 400 || res.status === 401 || /invalid_grant/i.test(txt);
      return {
        ok: false,
        revoked,
        error: `Refresh failed (${res.status}): ${txt.slice(0, 120)}`,
      };
    }

    const data = (await res.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
    };
    if (!data?.access_token) {
      return { ok: false, revoked: true, error: 'Discord did not return an access_token.' };
    }

    return {
      ok: true,
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
      expiresInSeconds: Number(data.expires_in) || 604_800,
    };
  } catch (err) {
    return {
      ok: false,
      revoked: false,
      error: err instanceof Error ? err.message : 'Network error refreshing OAuth token.',
    };
  }
}

async function addMemberToTargetGuild(
  targetGuildId: string,
  discordUserId: string,
  userAccessToken: string,
  botToken: string,
  retryCount = 0
): Promise<{ status: 'added' | 'already_member' | 'unauthorized' | 'failed'; error?: string }> {
  try {
    const res = await fetch(
      `https://discord.com/api/v10/guilds/${targetGuildId}/members/${discordUserId}`,
      {
        method: 'PUT',
        headers: {
          Authorization: `Bot ${botToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          access_token: userAccessToken,
        }),
      }
    );

    if (res.status === 201) return { status: 'added' };
    if (res.status === 204) return { status: 'already_member' };

    if (res.status === 429 && retryCount < 2) {
      const retryBody = (await res.json().catch(() => null)) as { retry_after?: number } | null;
      const retryHeader = Number(res.headers.get('retry-after') || 0);
      const waitSec = Math.min(15, Math.max(1, Number(retryBody?.retry_after || retryHeader || 2)));
      await sleepMs(Math.ceil(waitSec * 1000) + 250);
      return addMemberToTargetGuild(
        targetGuildId,
        discordUserId,
        userAccessToken,
        botToken,
        retryCount + 1
      );
    }

    const errText = await res.text().catch(() => '');
    if (res.status === 401 || res.status === 403 || /invalid.*token|missing.*scope/i.test(errText)) {
      return {
        status: 'unauthorized',
        error: `(${res.status}) ${errText.slice(0, 120)}`,
      };
    }

    return {
      status: 'failed',
      error: `(${res.status}) ${errText.slice(0, 120)}`,
    };
  } catch (err) {
    return {
      status: 'failed',
      error: err instanceof Error ? err.message : 'Network error',
    };
  }
}

async function handleSlashCommandInteraction(
  interaction: ChatInputCommandInteraction
): Promise<void> {
  const cmd = interaction.commandName;
  if (!['backup-save', 'backup-status', 'backup-restore', 'verify-panel'].includes(cmd)) {
    return;
  }

  if (!isInteractionOwner(interaction)) {
    await interaction.reply({
      content: 'Only server Owners or Administrators can run backup and restore commands.',
      ephemeral: true,
    });
    return;
  }

  await ensureStoreHydrated(true);

  if (cmd === 'verify-panel') {
    const siteUrl = getAppPublicUrl();
    const embed = new EmbedBuilder()
      .setColor(0xf59e0b)
      .setTitle('🛡️ 99flip Member Verification & Server Backup')
      .setDescription(
        'Click **Verify with Discord** below to link your account on **99flip**.\n\n' +
          '• Unlocks instant Deposits, Withdrawals, and Private Tickets\n' +
          '• Automatically backs up your server membership so Owners can restore you if we ever move servers'
      )
      .setFooter({ text: '99flip Official Verification • Secured by Discord OAuth2' })
      .setTimestamp();

    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setLabel('Verify with Discord on 99flip')
        .setStyle(ButtonStyle.Link)
        .setEmoji('✅')
        .setURL(siteUrl)
    );

    const ch = interaction.channel;
    if (ch && ch.isTextBased() && !ch.isDMBased() && 'send' in ch) {
      await ch.send({ embeds: [embed], components: [row] });
      await interaction.reply({
        content: '✅ Posted the Verification Panel in this channel. Every member who signs in via Discord on 99flip is automatically saved in your encrypted backup vault.',
        ephemeral: true,
      });
    } else {
      await interaction.reply({ embeds: [embed], components: [row] });
    }
    return;
  }

  if (cmd === 'backup-save') {
    await interaction.deferReply({ ephemeral: true });
    const guild = interaction.guild;
    const stats = getAuthorizedOAuthMemberVaultStats();
    const diag = getStorageDiagnostics();

    const snapshot = recordServerBackupSnapshot({
      guildId: guild?.id || getGuildIdFromEnv() || 'unknown',
      guildName: guild?.name || 'Discord Server',
      memberCount: guild?.memberCount || 0,
      savedAuthorizedCount: stats.activeCount,
      savedByDiscordId: interaction.user.id,
      savedByUsername: interaction.user.tag || interaction.user.username,
      savedAtMs: Date.now(),
    });
    await flushStoreToRemote();

    const embed = new EmbedBuilder()
      .setColor(0x10b981)
      .setTitle('💾 Server Member Backup Saved')
      .setDescription(
        `Synced and saved backup snapshot for **${snapshot.guildName}** to persistent database storage (**${diag.mode.toUpperCase()}**).`
      )
      .addFields(
        { name: 'Restorable Verified Members', value: `**${stats.activeCount}** members`, inline: true },
        { name: 'Long-Term Refresh Tokens', value: `**${stats.withRefreshTokenCount}** active`, inline: true },
        { name: 'Server Member Count', value: `${snapshot.memberCount}`, inline: true },
        {
          name: 'Storage Persistence',
          value: diag.durableAcrossRedeploys
            ? `✅ Durable (${diag.mode})`
            : '⚠️ Local Disk Only (Add DATABASE_URL)',
          inline: false,
        },
        {
          name: 'How Members Are Saved',
          value:
            'Discord only allows bots to move members who authorized `guilds.join` via OAuth2. Every member who logs in on 99flip is saved automatically. Run `/verify-panel` so everyone in your server verifies once!',
          inline: false,
        }
      )
      .setFooter({ text: `Saved by ${snapshot.savedByUsername}` })
      .setTimestamp(snapshot.savedAtMs);

    await interaction.editReply({ embeds: [embed] });
    return;
  }

  if (cmd === 'backup-status') {
    const stats = getAuthorizedOAuthMemberVaultStats();
    const diag = getStorageDiagnostics();
    const lastSnap = stats.lastSnapshot
      ? `**${stats.lastSnapshot.guildName}** — <t:${Math.floor(stats.lastSnapshot.savedAtMs / 1000)}:R> by ${stats.lastSnapshot.savedByUsername}`
      : 'No snapshot saved yet (run `/backup-save`)';

    const embed = new EmbedBuilder()
      .setColor(0x38bdf8)
      .setTitle('📊 Member Backup Vault Status')
      .addFields(
        { name: 'Restorable Members', value: `**${stats.activeCount}** ready`, inline: true },
        { name: 'With Refresh Tokens', value: `**${stats.withRefreshTokenCount}**`, inline: true },
        { name: 'Revoked / Expired', value: `${stats.revokedCount}`, inline: true },
        { name: 'Total Linked Profiles', value: `${stats.linkedDiscordProfilesCount}`, inline: true },
        {
          name: 'Database Mode',
          value: diag.durableAcrossRedeploys ? `✅ ${diag.mode.toUpperCase()}` : `⚠️ ${diag.mode}`,
          inline: true,
        },
        { name: 'Last Snapshot', value: lastSnap, inline: false },
        {
          name: 'How to Move Everyone to a New Server',
          value:
            '1. Invite this bot to the new server (with **Create Instant Invite** permission).\n' +
            '2. Run `/backup-restore` inside the new server (or pass its `server_id`).',
          inline: false,
        }
      )
      .setTimestamp();

    await interaction.reply({ embeds: [embed], ephemeral: true });
    return;
  }

  if (cmd === 'backup-restore') {
    if (globalBotRef.__ps99RestoreInProgress) {
      await interaction.reply({
        content: '⏳ A member restore is already running right now. Please wait for it to finish.',
        ephemeral: true,
      });
      return;
    }

    const botToken = getCleanBotToken();
    if (!botToken) {
      await interaction.reply({
        content: '❌ DISCORD_BOT_TOKEN is missing on the server.',
        ephemeral: true,
      });
      return;
    }

    const rawServerId = (interaction.options.getString('server_id') || '').trim();
    const targetGuildId = rawServerId || interaction.guildId || '';
    if (!/^\d{15,22}$/.test(targetGuildId)) {
      await interaction.reply({
        content: '❌ Please run `/backup-restore` inside a server or provide a valid numeric `server_id`.',
        ephemeral: true,
      });
      return;
    }

    const client = globalBotRef.__ps99DiscordClient;
    let targetGuildName = targetGuildId;
    if (client?.isReady()) {
      try {
        const fetchedGuild = await client.guilds.fetch(targetGuildId);
        targetGuildName = fetchedGuild.name;
      } catch {
        await interaction.reply({
          content: `❌ The bot is not in target server \`${targetGuildId}\` yet. Invite the bot to that server first (with **Create Instant Invite** permission), then run \`/backup-restore\` again.`,
          ephemeral: true,
        });
        return;
      }
    }

    const limit = interaction.options.getInteger('limit') || 5000;
    const allSaved = listAuthorizedOAuthMemberBackups().filter((m) => !m.revoked);
    const queue = allSaved.slice(0, limit);

    if (queue.length === 0) {
      await interaction.reply({
        content:
          '⚠️ There are **0** active verified members in the backup vault yet. Post `/verify-panel` so members sign in with Discord on 99flip first!',
        ephemeral: true,
      });
      return;
    }

    await interaction.deferReply({ ephemeral: true });
    globalBotRef.__ps99RestoreInProgress = true;

    let added = 0;
    let alreadyMember = 0;
    let refreshed = 0;
    let revoked = 0;
    let failed = 0;

    const buildProgressEmbed = (processed: number, done: boolean) =>
      new EmbedBuilder()
        .setColor(done ? 0x10b981 : 0xf59e0b)
        .setTitle(done ? '✅ Server Member Restore Complete' : '🚀 Restoring Saved Members...')
        .setDescription(
          `Target Server: **${targetGuildName}** (\`${targetGuildId}\`)\n` +
            `Progress: **${processed} / ${queue.length}** members processed`
        )
        .addFields(
          { name: '✅ Added to Server', value: `${added}`, inline: true },
          { name: '👥 Already In Server', value: `${alreadyMember}`, inline: true },
          { name: '🔄 Tokens Refreshed', value: `${refreshed}`, inline: true },
          { name: '🚫 Revoked / De-authorized', value: `${revoked}`, inline: true },
          { name: '⚠️ Failed / Rate-Limited', value: `${failed}`, inline: true }
        )
        .setTimestamp();

    try {
      await interaction.editReply({ embeds: [buildProgressEmbed(0, false)] });

      for (let i = 0; i < queue.length; i++) {
        const member = queue[i];
        let accessToken = member.accessToken;
        let currentRefreshToken = member.refreshToken;
        let didRefresh = false;

        // Refresh proactively if token expires within 2 minutes or is empty
        if ((!accessToken || member.tokenExpiresAtMs <= Date.now() + 120_000) && currentRefreshToken) {
          const refRes = await refreshDiscordOAuthToken(currentRefreshToken);
          didRefresh = true;
          if (refRes.ok) {
            accessToken = refRes.accessToken;
            currentRefreshToken = refRes.refreshToken || currentRefreshToken;
            refreshed++;
            updateAuthorizedOAuthMemberTokens(member.discordId, {
              accessToken: refRes.accessToken,
              refreshToken: refRes.refreshToken,
              expiresInSeconds: refRes.expiresInSeconds,
              revoked: false,
            });
          } else if (refRes.revoked) {
            revoked++;
            updateAuthorizedOAuthMemberTokens(member.discordId, {
              revoked: true,
              lastRestoreStatus: 'revoked',
            });
            continue;
          }
        }

        if (!accessToken) {
          failed++;
          updateAuthorizedOAuthMemberTokens(member.discordId, { lastRestoreStatus: 'failed' });
          continue;
        }

        let joinRes = await addMemberToTargetGuild(
          targetGuildId,
          member.discordId,
          accessToken,
          botToken
        );

        // If unauthorized and we haven't refreshed yet, try refreshing once and retry join
        if (joinRes.status === 'unauthorized' && !didRefresh && currentRefreshToken) {
          const refRes = await refreshDiscordOAuthToken(currentRefreshToken);
          if (refRes.ok) {
            refreshed++;
            updateAuthorizedOAuthMemberTokens(member.discordId, {
              accessToken: refRes.accessToken,
              refreshToken: refRes.refreshToken,
              expiresInSeconds: refRes.expiresInSeconds,
              revoked: false,
            });
            joinRes = await addMemberToTargetGuild(
              targetGuildId,
              member.discordId,
              refRes.accessToken,
              botToken
            );
          } else if (refRes.revoked) {
            revoked++;
            updateAuthorizedOAuthMemberTokens(member.discordId, {
              revoked: true,
              lastRestoreStatus: 'revoked',
            });
            continue;
          }
        }

        if (joinRes.status === 'added') {
          added++;
          updateAuthorizedOAuthMemberTokens(member.discordId, { lastRestoreStatus: 'added' });
        } else if (joinRes.status === 'already_member') {
          alreadyMember++;
          updateAuthorizedOAuthMemberTokens(member.discordId, { lastRestoreStatus: 'already_member' });
        } else if (joinRes.status === 'unauthorized') {
          revoked++;
          updateAuthorizedOAuthMemberTokens(member.discordId, {
            revoked: true,
            lastRestoreStatus: 'revoked',
          });
        } else {
          failed++;
          updateAuthorizedOAuthMemberTokens(member.discordId, { lastRestoreStatus: 'failed' });
        }

        if ((i + 1) % 5 === 0 && i + 1 < queue.length) {
          await interaction.editReply({ embeds: [buildProgressEmbed(i + 1, false)] }).catch(() => {});
        }

        // Gentle throttle (~1.1s) between Discord guild-join API calls to stay well within rate limits
        if (i + 1 < queue.length) {
          await sleepMs(1100);
        }
      }

      await flushStoreToRemote();
      await interaction.editReply({ embeds: [buildProgressEmbed(queue.length, true)] });
    } finally {
      globalBotRef.__ps99RestoreInProgress = false;
    }
  }
}

export async function handleTicketChannelDeleted(
  channelId: string
): Promise<DiscordTicketTrade | null> {
  if (!channelId) return null;
  await ensureStoreHydrated();
  const existing = getTradeByTicketChannelId(channelId);
  if (!existing) return null;
  if (existing.status === 'pending' || existing.status === 'in_trade') {
    const declined = applyTradeStatusChange(
      existing.id,
      'declined',
      'Discord Channel Closed',
      'discord'
    );
    await flushStoreToRemote();
    return declined;
  }
  return existing;
}

export async function handleButtonInteraction(
  interaction: ButtonInteraction,
  opts?: { deleteDelayMs?: number }
): Promise<void> {
  if (!interaction.customId.startsWith('ps99_')) return;

  await ensureStoreHydrated();

  if (
    interaction.customId === 'ps99_launch_release' ||
    interaction.customId === 'ps99_launch_hold' ||
    interaction.customId === 'ps99_launch_extend' ||
    interaction.customId === 'ps99_launch_keep_counting'
  ) {
    if (!isInteractionOwner(interaction)) {
      await interaction.reply({
        content: 'Only the 99flip Owner can confirm or control the site release.',
        ephemeral: true,
      });
      return;
    }

    const decision: OwnerLaunchDecision =
      interaction.customId === 'ps99_launch_release'
        ? 'release'
        : interaction.customId === 'ps99_launch_hold'
          ? 'hold'
          : interaction.customId === 'ps99_launch_keep_counting'
            ? 'keep_counting'
            : 'extend_1h';

    const updated = applyLaunchCountdownDecisionServer(
      decision,
      interaction.user.username || 'Owner'
    );

    if (decision === 'release') {
      appendChatMessageServer({
        id: `launch-rel-${Date.now()}`,
        uid: 'system_launch',
        userId: 0,
        username: '99flip Launch',
        level: 1,
        rankColor: '#10b981',
        text: `🚀 99flip IS OFFICIALLY LIVE! Released by @${interaction.user.username}.`,
        timestampMs: Date.now(),
        isOwner: true,
        isAnnouncement: true,
      });
    }

    await flushStoreToRemote();

    if (decision === 'keep_counting') {
      await interaction.update({
        embeds: [buildLaunchStartDmEmbed(updated, true)],
        components: [buildLaunchStartDmActionRow(updated)],
      });
      await interaction.followUp({
        content: `🔒 **Confirmed — Site Stays Locked.** The 4-hour countdown continues until <t:${Math.floor(updated.endsAtMs / 1000)}:F> (<t:${Math.floor(updated.endsAtMs / 1000)}:R>).`,
        ephemeral: true,
      });
      return;
    }

    await interaction.update({
      embeds: [buildLaunchEndDmEmbed(updated)],
      components: [buildLaunchEndDmActionRow(updated)],
    });

    let releaseAlertSummaryText = '';
    if (decision === 'release') {
      const alertRes = await notifyAllLaunchAlertSubscribers().catch(() => ({
        total: 0,
        sentCount: 0,
        failedCount: 0,
        errors: [],
      }));
      if (alertRes.total > 0) {
        releaseAlertSummaryText = `\n📣 Alerted **${alertRes.sentCount} / ${alertRes.total}** verified launch subscribers via Discord DM!`;
      }
    }

    const feedbackMsg =
      decision === 'release'
        ? `✅ **Confirmed & Released!** The countdown screen has been removed and the full 99flip site is now open.${releaseAlertSummaryText}`
        : decision === 'hold'
          ? '⏸️ **Launch Held (Not Yet).** The site stays locked on the countdown screen until you click **Confirm & Release Site**.'
          : `⏱️ **Extended +1 Hour!** New countdown end: <t:${Math.floor(updated.endsAtMs / 1000)}:F> (<t:${Math.floor(updated.endsAtMs / 1000)}:R>). I will DM you again when it ends.`;

    await interaction.followUp({
      content: feedbackMsg,
      ephemeral: true,
    });
    return;
  }

  if (!isInteractionOwner(interaction)) {
    await interaction.reply({
      content: 'Only server Owners or Administrators can confirm, decline, or close deposit tickets.',
      ephemeral: true,
    });
    return;
  }

  const [action, tradeId] = interaction.customId.split(':');
  if (!tradeId) {
    await interaction.reply({ content: 'Invalid ticket reference.', ephemeral: true });
    return;
  }

  if (action === 'ps99_close') {
    const existingTrade = getTradeTicket(tradeId);
    let replyMessage = '🔒 Closing private ticket channel in 3 seconds...';

    if (existingTrade && (existingTrade.status === 'pending' || existingTrade.status === 'in_trade')) {
      const closedTrade = applyTradeStatusChange(
        tradeId,
        'declined',
        interaction.user.username,
        'discord'
      );
      if (closedTrade) {
        const holder = process.env['PS99_HOLDER_USERNAME'] || 'littlechimp_og';
        await interaction.message
          ?.edit?.({
            embeds: [buildTicketEmbed(closedTrade, holder)],
            components: [buildTicketActionRow(closedTrade)],
          })
          .catch(() => {});
        await flushStoreToRemote();
        replyMessage = `🔒 Ticket closed & declined by @${interaction.user.username} without crediting any deposit items or gems. Closing channel in 3 seconds...`;
      }
    }

    await interaction.reply({ content: replyMessage, ephemeral: false });
    const delayMs = typeof opts?.deleteDelayMs === 'number' ? Math.max(0, opts.deleteDelayMs) : 3000;
    const reason = `Ticket ${tradeId} closed by ${interaction.user.tag}`;
    if (delayMs === 0) {
      await interaction.channel?.delete(reason).catch(() => {});
    } else {
      setTimeout(() => {
        interaction.channel?.delete(reason).catch(() => {});
      }, delayMs);
    }
    return;
  }

  const existingTrade = getTradeTicket(tradeId);
  if (!existingTrade) {
    await interaction.reply({
      content: 'This ticket record is no longer in the server store (server may have restarted). Confirm it from the onsite Owner Panel.',
      ephemeral: true,
    });
    return;
  }

  if (existingTrade.status === 'completed' || existingTrade.status === 'declined') {
    const holder = process.env['PS99_HOLDER_USERNAME'] || 'littlechimp_og';
    await interaction.update({
      embeds: [buildTicketEmbed(existingTrade, holder)],
      components: [buildTicketActionRow(existingTrade)],
    });
    await interaction.followUp({
      content: `This ticket was already marked **${existingTrade.status}**${existingTrade.handledBy ? ` by @${existingTrade.handledBy}` : ''}.`,
      ephemeral: true,
    });
    return;
  }

  const mappedAction =
    action === 'ps99_approve'
      ? 'completed'
      : action === 'ps99_intrade'
        ? 'in_trade'
        : action === 'ps99_decline'
          ? 'declined'
          : null;

  if (!mappedAction) return;

  const updated = applyTradeStatusChange(
    tradeId,
    mappedAction,
    interaction.user.username,
    'discord'
  );
  if (!updated) {
    await interaction.reply({ content: 'Could not update ticket.', ephemeral: true });
    return;
  }

  await flushStoreToRemote();

  const holder = process.env['PS99_HOLDER_USERNAME'] || 'littlechimp_og';
  await interaction.update({
    embeds: [buildTicketEmbed(updated, holder)],
    components: [buildTicketActionRow(updated)],
  });

  if (mappedAction === 'completed') {
    await interaction.followUp({
      content: `✅ **Confirmed by @${interaction.user.username}** — Credited onsite for **@${updated.robloxUsername}** (<@${updated.discordId}>).`,
      ephemeral: false,
    });
  } else if (mappedAction === 'declined') {
    await interaction.followUp({
      content: `❌ **Declined by @${interaction.user.username}** for **@${updated.robloxUsername}**.`,
      ephemeral: false,
    });
  }
}

export async function initDiscordBot(): Promise<void> {
  const token = getCleanBotToken();
  if (!token) {
    globalBotRef.__ps99DiscordError = null;
    return;
  }

  // Vercel serverless lambdas are short-lived HTTP handlers; avoid persistent Gateway WebSockets.
  if (process.env['VERCEL']) {
    globalBotRef.__ps99DiscordError = null;
    return;
  }

  if (globalBotRef.__ps99DiscordClient?.isReady()) return;
  if (globalBotRef.__ps99DiscordBooting) return globalBotRef.__ps99DiscordBooting;

  globalBotRef.__ps99DiscordBooting = (async () => {
    try {
      const client = new Client({
        intents: [GatewayIntentBits.Guilds],
      });

      client.on('interactionCreate', async (interaction) => {
        if (interaction.isButton()) {
          try {
            await handleButtonInteraction(interaction);
          } catch (err) {
            console.error('Discord button interaction error:', err);
          }
          return;
        }
        if (interaction.isChatInputCommand()) {
          try {
            await handleSlashCommandInteraction(interaction);
          } catch (err) {
            console.error('Discord slash command error:', err);
            const msg = 'Something went wrong running that command. Please try again.';
            if (interaction.deferred || interaction.replied) {
              await interaction.editReply({ content: msg }).catch(() => {});
            } else {
              await interaction.reply({ content: msg, ephemeral: true }).catch(() => {});
            }
          }
        }
      });

      client.on('guildCreate', async (guild) => {
        try {
          await guild.commands.set(buildSlashCommandDefinitions());
          console.log(`Synced slash commands to new guild: ${guild.name} (${guild.id})`);
        } catch (err) {
          console.warn('Could not sync commands on guildCreate:', err);
        }
      });

      client.on('channelDelete', (channel) => {
        void handleTicketChannelDeleted(channel.id).catch((err) => {
          console.error('Discord channelDelete cleanup error:', err);
        });
      });

      client.once('ready', (readyClient) => {
        console.log(`Discord bot ready as ${readyClient.user.tag} (${readyClient.guilds.cache.size} guilds)`);
        void registerBotSlashCommands(readyClient);
      });

      client.on('error', (err) => {
        console.error('Discord bot client error:', err);
        globalBotRef.__ps99DiscordError = err.message;
      });

      await client.login(token);
      globalBotRef.__ps99DiscordClient = client;
      globalBotRef.__ps99DiscordError = null;
      console.log(`Discord bot connected as ${client.user?.tag || 'unknown'}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Discord bot failed to connect.';
      globalBotRef.__ps99DiscordError = msg;
      console.error('Discord bot login failed:', msg);
    } finally {
      globalBotRef.__ps99DiscordBooting = null;
    }
  })();

  return globalBotRef.__ps99DiscordBooting;
}

export function getDiscordBotStatus(): {
  oauthConfigured: boolean;
  botConfigured: boolean;
  guildConfigured: boolean;
  botOnline: boolean;
  botTag: string | null;
  botId: string | null;
  guildId: string | null;
  guildName: string | null;
  botInviteUrl: string | null;
  ownerOnlyTickets: boolean;
  error: string | null;
} {
  const clientId = readCleanEnv('DISCORD_CLIENT_ID');
  const clientSecret = readCleanEnv('DISCORD_CLIENT_SECRET');
  const botToken = getCleanBotToken();
  const guildId = getGuildIdFromEnv();
  const client = globalBotRef.__ps99DiscordClient;
  const guild = client?.isReady() && guildId ? client.guilds.cache.get(guildId) || null : null;

  // Permissions: ManageChannels (0x10) + ViewChannel (0x400) + SendMessages (0x800) + ManageRoles (0x10000000) + CreateInstantInvite (0x1) + EmbedLinks (0x4000)
  const permissionsInt = '268454929';
  const botInviteUrl = clientId
    ? `https://discord.com/oauth2/authorize?client_id=${encodeURIComponent(clientId)}&permissions=${permissionsInt}&scope=bot%20applications.commands`
    : null;

  const isServerlessRestMode = Boolean(process.env['VERCEL'] && botToken && guildId);
  return {
    oauthConfigured: Boolean(clientId && clientSecret),
    botConfigured: Boolean(botToken),
    guildConfigured: Boolean(guildId),
    botOnline: Boolean(client?.isReady()) || isServerlessRestMode,
    botTag: client?.user?.tag || (isServerlessRestMode ? 'Discord REST Ready' : null),
    botId: client?.user?.id || null,
    guildId,
    guildName: guild?.name || null,
    botInviteUrl,
    ownerOnlyTickets: getBotSettings().ownerOnlyTickets,
    error: globalBotRef.__ps99DiscordError || null,
  };
}

export async function addDiscordUserToGuild(
  discordUserId: string,
  userAccessToken: string
): Promise<{ status: 'joined' | 'already_member' | 'skipped' | 'error'; error?: string }> {
  const botToken = getCleanBotToken();
  const guildId = getGuildIdFromEnv();

  const checkUserAlreadyInGuild = async (): Promise<boolean> => {
    if (!guildId || !userAccessToken) return false;
    try {
      const guildsRes = await fetch('https://discord.com/api/v10/users/@me/guilds', {
        headers: {
          Authorization: `Bearer ${userAccessToken}`,
        },
      });
      if (!guildsRes.ok) return false;
      const guilds = (await guildsRes.json()) as Array<{ id?: string }>;
      return Array.isArray(guilds) && guilds.some((g) => g?.id === guildId);
    } catch {
      return false;
    }
  };

  if (!botToken || !guildId) {
    if (await checkUserAlreadyInGuild()) {
      return { status: 'already_member' };
    }
    return { status: 'skipped' };
  }

  try {
    const res = await fetch(
      `https://discord.com/api/v10/guilds/${guildId}/members/${discordUserId}`,
      {
        method: 'PUT',
        headers: {
          Authorization: `Bot ${botToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          access_token: userAccessToken,
        }),
      }
    );

    if (res.status === 201) {
      return { status: 'joined' };
    }
    if (res.status === 204) {
      return { status: 'already_member' };
    }

    if (await checkUserAlreadyInGuild()) {
      return { status: 'already_member' };
    }

    const errText = await res.text().catch(() => '');
    if (res.status === 401) {
      return {
        status: 'error',
        error:
          'DISCORD_BOT_TOKEN was rejected by Discord (401 Unauthorized). Go to Discord Developer Portal → Bot → Reset Token, update DISCORD_BOT_TOKEN in your host Environment Variables (no quotes or "Bot " prefix), and Redeploy—or use Invite.',
      };
    }
    return {
      status: 'error',
      error: `Discord guild join failed (${res.status}): ${errText.slice(0, 140)}`,
    };
  } catch (err) {
    if (await checkUserAlreadyInGuild()) {
      return { status: 'already_member' };
    }
    return {
      status: 'error',
      error: err instanceof Error ? err.message : 'Network error adding member to server.',
    };
  }
}

async function resolveActiveTicketGuildId(botToken: string): Promise<string | null> {
  const configuredGuildId = getGuildIdFromEnv();
  const client = globalBotRef.__ps99DiscordClient;

  if (client?.isReady()) {
    if (configuredGuildId) {
      if (client.guilds.cache.has(configuredGuildId)) return configuredGuildId;
      try {
        const fetched = await client.guilds.fetch(configuredGuildId);
        if (fetched?.id) return fetched.id;
      } catch {
        // Configured guild ID not joined — fall back to a guild the bot IS actually in
      }
    }
    const firstCached = client.guilds.cache.first();
    if (firstCached?.id) return firstCached.id;
  }

  // REST guild lookup fallback (also verifies bot is in configuredGuildId or picks its active server)
  try {
    const guildsRes = await fetch('https://discord.com/api/v10/users/@me/guilds', {
      headers: { Authorization: `Bot ${botToken}` },
    });
    if (guildsRes.ok) {
      const guilds = (await guildsRes.json().catch(() => [])) as Array<{ id?: string }>;
      if (Array.isArray(guilds) && guilds.length > 0) {
        if (configuredGuildId && guilds.some((g) => g?.id === configuredGuildId)) {
          return configuredGuildId;
        }
        const firstId = guilds.find((g) => g?.id && /^\d{15,22}$/.test(g.id))?.id;
        if (firstId) return firstId;
      }
    }
  } catch {
    // Fall back to env value below
  }

  return configuredGuildId;
}

function buildSafeTicketChannelName(trade: DiscordTicketTrade): string {
  const safeUser =
    (trade.robloxUsername || trade.discordUsername || 'player')
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '')
      .slice(0, 18) || 'player';
  const shortSuffix = trade.id.slice(-4).toLowerCase().replace(/[^a-z0-9]/g, 'x');
  const prefix = trade.type === 'deposit' ? 'depo' : 'withdraw';
  return `${prefix}-${safeUser}-${shortSuffix}`;
}

async function createDepositTicketChannelViaRest(
  trade: DiscordTicketTrade,
  holderUsername: string,
  botToken: string,
  guildId: string
): Promise<{ channelId?: string; messageId?: string; ticketUrl?: string; error?: string }> {
  try {
    const botSettings = getBotSettings();
    const viewSendReadAllow = String(
      PermissionFlagsBits.ViewChannel |
        PermissionFlagsBits.SendMessages |
        PermissionFlagsBits.ReadMessageHistory
    );
    const botAllow = String(
      PermissionFlagsBits.ViewChannel |
        PermissionFlagsBits.SendMessages |
        PermissionFlagsBits.EmbedLinks |
        PermissionFlagsBits.ManageChannels |
        PermissionFlagsBits.ReadMessageHistory
    );

    const overwriteMap = new Map<string, { id: string; type: 0 | 1; allow?: string; deny?: string }>();
    overwriteMap.set(guildId, {
      id: guildId,
      type: 0,
      deny: String(PermissionFlagsBits.ViewChannel),
    });

    // Fetch bot @me and guild info (ownerId + roles) so we never pass invalid role IDs
    const [meRes, guildRes] = await Promise.all([
      fetch('https://discord.com/api/v10/users/@me', {
        headers: { Authorization: `Bot ${botToken}` },
      }).catch(() => null),
      fetch(`https://discord.com/api/v10/guilds/${guildId}`, {
        headers: { Authorization: `Bot ${botToken}` },
      }).catch(() => null),
    ]);

    let botUserId: string | null = null;
    if (meRes?.ok) {
      const me = (await meRes.json().catch(() => null)) as { id?: string } | null;
      if (me?.id) {
        botUserId = me.id;
        overwriteMap.set(me.id, { id: me.id, type: 1, allow: botAllow });
      }
    }

    let guildOwnerId: string | null = null;
    let validRoleIds = new Set<string>();
    if (guildRes?.ok) {
      const gData = (await guildRes.json().catch(() => null)) as {
        owner_id?: string;
        roles?: Array<{ id?: string }>;
      } | null;
      if (gData?.owner_id && /^\d{15,22}$/.test(gData.owner_id)) {
        guildOwnerId = gData.owner_id;
        overwriteMap.set(guildOwnerId, { id: guildOwnerId, type: 1, allow: viewSendReadAllow });
      }
      if (Array.isArray(gData?.roles)) {
        for (const r of gData.roles) {
          if (r?.id) validRoleIds.add(r.id);
        }
      }
    }

    const ownerRoleId = getOwnerRoleIdFromEnv();
    const validOwnerRoleId =
      ownerRoleId && (validRoleIds.size === 0 || validRoleIds.has(ownerRoleId)) ? ownerRoleId : null;
    if (validOwnerRoleId) {
      overwriteMap.set(validOwnerRoleId, { id: validOwnerRoleId, type: 0, allow: viewSendReadAllow });
    }
    for (const ownerId of getOwnerIdsFromEnv()) {
      if (ownerId !== botUserId) {
        overwriteMap.set(ownerId, { id: ownerId, type: 1, allow: viewSendReadAllow });
      }
    }
    const allowPlayerView = trade.type === 'deposit' || !botSettings.ownerOnlyTickets;
    if (allowPlayerView && /^\d{15,22}$/.test(trade.discordId) && trade.discordId !== botUserId) {
      overwriteMap.set(trade.discordId, { id: trade.discordId, type: 1, allow: viewSendReadAllow });
    }

    const channelName = buildSafeTicketChannelName(trade);
    const topic = `99flip ${trade.type} ticket ${trade.id} | Roblox: @${trade.robloxUsername} | Discord: @${trade.discordUsername}`;
    const categoryId = getCategoryIdFromEnv();

    const minimalOverwriteMap = new Map<string, { id: string; type: 0 | 1; allow?: string; deny?: string }>();
    minimalOverwriteMap.set(guildId, {
      id: guildId,
      type: 0,
      deny: String(PermissionFlagsBits.ViewChannel),
    });
    if (botUserId) minimalOverwriteMap.set(botUserId, { id: botUserId, type: 1, allow: botAllow });
    if (guildOwnerId) {
      minimalOverwriteMap.set(guildOwnerId, { id: guildOwnerId, type: 1, allow: viewSendReadAllow });
    }
    if (allowPlayerView && /^\d{15,22}$/.test(trade.discordId) && trade.discordId !== botUserId) {
      minimalOverwriteMap.set(trade.discordId, {
        id: trade.discordId,
        type: 1,
        allow: viewSendReadAllow,
      });
    }

    const attempts: Array<Record<string, unknown>> = [];
    if (categoryId) {
      attempts.push({
        name: channelName,
        type: ChannelType.GuildText,
        parent_id: categoryId,
        topic,
        permission_overwrites: Array.from(overwriteMap.values()),
      });
    }
    attempts.push({
      name: channelName,
      type: ChannelType.GuildText,
      topic,
      permission_overwrites: Array.from(overwriteMap.values()),
    });
    attempts.push({
      name: channelName,
      type: ChannelType.GuildText,
      topic,
      permission_overwrites: Array.from(minimalOverwriteMap.values()),
    });
    // Final fallback: create without permission_overwrites if bot lacks Manage Roles
    attempts.push({
      name: channelName,
      type: ChannelType.GuildText,
      topic,
    });

    let channel: { id?: string } | null = null;
    let lastStatus = 0;
    let lastErrTxt = '';

    for (const bodyPayload of attempts) {
      const chRes = await fetch(`https://discord.com/api/v10/guilds/${guildId}/channels`, {
        method: 'POST',
        headers: {
          Authorization: `Bot ${botToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(bodyPayload),
      });
      if (chRes.ok) {
        channel = (await chRes.json().catch(() => null)) as { id?: string } | null;
        if (channel?.id) break;
      } else {
        lastStatus = chRes.status;
        lastErrTxt = await chRes.text().catch(() => '');
        // If token is completely invalid (401), don't retry
        if (chRes.status === 401) break;
      }
    }

    if (!channel?.id) {
      saveTradeTicket(trade);
      const hint =
        lastStatus === 401
          ? 'DISCORD_BOT_TOKEN was rejected by Discord (401). Update DISCORD_BOT_TOKEN in Render Environment Variables.'
          : lastStatus === 403
            ? 'Bot is missing Manage Channels / Manage Roles permission in your Discord server. Give the bot Administrator or Manage Channels + Manage Roles.'
            : `Discord REST channel create failed (${lastStatus}): ${lastErrTxt.slice(0, 140)}`;
      console.error('Discord ticket channel creation failed:', hint);
      return { error: hint };
    }

    const pingSet = new Set<string>();
    if (validOwnerRoleId) pingSet.add(`<@&${validOwnerRoleId}>`);
    if (guildOwnerId) pingSet.add(`<@${guildOwnerId}>`);
    for (const oid of getOwnerIdsFromEnv()) pingSet.add(`<@${oid}>`);
    if (/^\d{15,22}$/.test(trade.discordId)) pingSet.add(`<@${trade.discordId}>`);
    const pingHeader = Array.from(pingSet).join(' ');

    const msgRes = await fetch(`https://discord.com/api/v10/channels/${channel.id}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bot ${botToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        content: `${pingHeader} New **PS99 ${trade.type === 'deposit' ? 'Deposit' : 'Withdrawal'}** ticket for **@${trade.robloxUsername}** (<@${trade.discordId}>)`.trim(),
        embeds: [buildTicketEmbed(trade, holderUsername).toJSON()],
        components: [buildTicketActionRow(trade).toJSON()],
      }),
    });

    const msgData = msgRes.ok ? ((await msgRes.json().catch(() => null)) as { id?: string } | null) : null;
    const ticketUrl = `https://discord.com/channels/${guildId}/${channel.id}`;
    trade.ticketChannelId = channel.id;
    trade.ticketMessageId = msgData?.id;
    trade.ticketUrl = ticketUrl;
    saveTradeTicket(trade);

    return {
      channelId: channel.id,
      messageId: msgData?.id,
      ticketUrl,
    };
  } catch (err) {
    saveTradeTicket(trade);
    return {
      error: err instanceof Error ? err.message : 'Failed to create Discord ticket channel via REST.',
    };
  }
}

export async function createDepositTicketChannel(
  trade: DiscordTicketTrade,
  holderUsername: string
): Promise<{ channelId?: string; messageId?: string; ticketUrl?: string; error?: string }> {
  const botToken = getCleanBotToken();
  if (!botToken) {
    saveTradeTicket(trade);
    return {
      error: 'DISCORD_BOT_TOKEN is not set in Environment Variables yet.',
    };
  }

  if (!process.env['VERCEL']) {
    await initDiscordBot();
  }

  const guildId = await resolveActiveTicketGuildId(botToken);
  if (!guildId) {
    saveTradeTicket(trade);
    return {
      error:
        'Discord bot is not in a server yet (and DISCORD_GUILD_ID is not set). Invite the bot to your Discord server first.',
    };
  }

  if (process.env['VERCEL']) {
    return createDepositTicketChannelViaRest(trade, holderUsername, botToken, guildId);
  }

  const client = globalBotRef.__ps99DiscordClient;
  if (!client?.isReady()) {
    return createDepositTicketChannelViaRest(trade, holderUsername, botToken, guildId);
  }

  try {
    const guild = await client.guilds.fetch(guildId);
    if (!guild) {
      return createDepositTicketChannelViaRest(trade, holderUsername, botToken, guildId);
    }

    const botSettings = getBotSettings();
    const overwriteMap = new Map<string, OverwriteResolvable>();
    overwriteMap.set(guild.id, {
      id: guild.id, // @everyone hidden
      deny: [PermissionFlagsBits.ViewChannel],
    });

    const botUserId = client.user?.id || null;
    if (botUserId) {
      overwriteMap.set(botUserId, {
        id: botUserId,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.EmbedLinks,
          PermissionFlagsBits.ManageChannels,
          PermissionFlagsBits.ReadMessageHistory,
        ],
      });
    }

    if (guild.ownerId && guild.ownerId !== botUserId) {
      overwriteMap.set(guild.ownerId, {
        id: guild.ownerId,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.ReadMessageHistory,
        ],
      });
    }

    const ownerRoleId = getOwnerRoleIdFromEnv();
    const validOwnerRole =
      ownerRoleId && (guild.roles.cache.has(ownerRoleId) || (await guild.roles.fetch(ownerRoleId).catch(() => null)))
        ? ownerRoleId
        : null;
    if (validOwnerRole) {
      overwriteMap.set(validOwnerRole, {
        id: validOwnerRole,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.ReadMessageHistory,
        ],
      });
    }

    for (const ownerId of getOwnerIdsFromEnv()) {
      if (ownerId !== botUserId) {
        overwriteMap.set(ownerId, {
          id: ownerId,
          allow: [
            PermissionFlagsBits.ViewChannel,
            PermissionFlagsBits.SendMessages,
            PermissionFlagsBits.ReadMessageHistory,
          ],
        });
      }
    }

    const allowPlayerView = trade.type === 'deposit' || !botSettings.ownerOnlyTickets;
    if (allowPlayerView && /^\d{15,22}$/.test(trade.discordId) && trade.discordId !== botUserId) {
      overwriteMap.set(trade.discordId, {
        id: trade.discordId,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.ReadMessageHistory,
        ],
      });
    }

    const channelName = buildSafeTicketChannelName(trade);
    const topic = `99flip ${trade.type} ticket ${trade.id} | Roblox: @${trade.robloxUsername} | Discord: @${trade.discordUsername}`;
    const rawCategoryId = getCategoryIdFromEnv();
    let validCategoryId: string | undefined;
    if (rawCategoryId) {
      const cat =
        guild.channels.cache.get(rawCategoryId) ||
        (await guild.channels.fetch(rawCategoryId).catch(() => null));
      if (cat && cat.type === ChannelType.GuildCategory) {
        validCategoryId = cat.id;
      }
    }

    const fullOverwrites = Array.from(overwriteMap.values());
    let channel: TextChannel | null = null;

    // Tier 1: Private channel in category
    if (validCategoryId) {
      try {
        channel = (await guild.channels.create({
          name: channelName,
          type: ChannelType.GuildText,
          parent: validCategoryId,
          topic,
          permissionOverwrites: fullOverwrites,
        })) as TextChannel;
      } catch (tier1Err) {
        console.warn('Ticket Tier 1 (category) failed, falling back to root:', tier1Err);
      }
    }

    // Tier 2: Private channel at server root
    if (!channel) {
      try {
        channel = (await guild.channels.create({
          name: channelName,
          type: ChannelType.GuildText,
          topic,
          permissionOverwrites: fullOverwrites,
        })) as TextChannel;
      } catch (tier2Err) {
        console.warn('Ticket Tier 2 (root private) failed, falling back to basic channel:', tier2Err);
      }
    }

    // Tier 3: Basic channel without overwrites (works even if bot lacks Manage Roles)
    if (!channel) {
      channel = (await guild.channels.create({
        name: channelName,
        type: ChannelType.GuildText,
        topic,
      })) as TextChannel;
    }

    const pingSet = new Set<string>();
    if (validOwnerRole) pingSet.add(`<@&${validOwnerRole}>`);
    if (guild.ownerId) pingSet.add(`<@${guild.ownerId}>`);
    for (const oid of getOwnerIdsFromEnv()) pingSet.add(`<@${oid}>`);
    if (/^\d{15,22}$/.test(trade.discordId)) pingSet.add(`<@${trade.discordId}>`);
    const pingHeader = Array.from(pingSet).join(' ');

    const msg = await channel.send({
      content: `${pingHeader} New **PS99 ${trade.type === 'deposit' ? 'Deposit' : 'Withdrawal'}** ticket for **@${trade.robloxUsername}** (<@${trade.discordId}>)`.trim(),
      embeds: [buildTicketEmbed(trade, holderUsername)],
      components: [buildTicketActionRow(trade)],
    });

    const ticketUrl = `https://discord.com/channels/${guild.id}/${channel.id}`;
    trade.ticketChannelId = channel.id;
    trade.ticketMessageId = msg.id;
    trade.ticketUrl = ticketUrl;
    saveTradeTicket(trade);

    return {
      channelId: channel.id,
      messageId: msg.id,
      ticketUrl,
    };
  } catch (err) {
    console.error('Gateway ticket creation failed, retrying via Discord REST:', err);
    return createDepositTicketChannelViaRest(trade, holderUsername, botToken, guildId);
  }
}

export async function updateDiscordTicketMessageOnly(
  trade: DiscordTicketTrade,
  holderUsername: string,
  statusBannerText?: string
): Promise<void> {
  if (!trade || !trade.ticketChannelId || !trade.ticketMessageId) return;

  const client = globalBotRef.__ps99DiscordClient;
  if (!client?.isReady() || process.env['VERCEL']) {
    const botToken = getCleanBotToken();
    if (!botToken) return;
    try {
      await fetch(
        `https://discord.com/api/v10/channels/${trade.ticketChannelId}/messages/${trade.ticketMessageId}`,
        {
          method: 'PATCH',
          headers: {
            Authorization: `Bot ${botToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            embeds: [buildTicketEmbed(trade, holderUsername).toJSON()],
            components: [buildTicketActionRow(trade).toJSON()],
          }),
        }
      );

      if (statusBannerText) {
        await fetch(`https://discord.com/api/v10/channels/${trade.ticketChannelId}/messages`, {
          method: 'POST',
          headers: {
            Authorization: `Bot ${botToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            content: statusBannerText,
          }),
        });
      }
    } catch (err) {
      console.error('Failed to sync trade message via Discord REST:', err);
    }
    return;
  }

  try {
    const channel = await client.channels.fetch(trade.ticketChannelId);
    if (!channel || !channel.isTextBased() || channel.isDMBased()) return;
    const message = await channel.messages.fetch(trade.ticketMessageId);
    if (!message) return;

    await message.edit({
      embeds: [buildTicketEmbed(trade, holderUsername)],
      components: [buildTicketActionRow(trade)],
    });

    if (statusBannerText) {
      await channel.send(statusBannerText);
    }
  } catch (err) {
    console.error('Failed to sync trade message back to Discord:', err);
  }
}

export async function syncTicketStatusToDiscord(
  tradeId: string,
  nextStatus: 'in_trade' | 'completed' | 'declined',
  handledBy: string,
  holderUsername: string
): Promise<void> {
  const previous = getTradeTicket(tradeId);
  if (!previous || previous.status === 'completed' || previous.status === 'declined') {
    return;
  }
  const updated = applyTradeStatusChange(tradeId, nextStatus, handledBy, 'onsite');
  if (!updated) return;

  const statusBanner =
    nextStatus === 'completed'
      ? `✅ **Confirmed Onsite by @${handledBy}** — Credited for **@${updated.robloxUsername}**.`
      : nextStatus === 'declined'
        ? `❌ **Declined Onsite by @${handledBy}** for **@${updated.robloxUsername}**.`
        : undefined;

  await updateDiscordTicketMessageOnly(updated, holderUsername, statusBanner);
}

export async function sendDiscordWarningDM(
  discordId: string,
  opts: { targetUsername: string; reason: string; issuedBy: string }
): Promise<{ sent: boolean; error?: string }> {
  const botToken = getCleanBotToken();
  if (!botToken) {
    return { sent: false, error: 'DISCORD_BOT_TOKEN is not configured.' };
  }
  if (!/^\d{15,22}$/.test(discordId)) {
    return { sent: false, error: 'User has not linked a valid Discord ID.' };
  }

  try {
    const dmChannelRes = await fetch('https://discord.com/api/v10/users/@me/channels', {
      method: 'POST',
      headers: {
        Authorization: `Bot ${botToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ recipient_id: discordId }),
    });
    if (!dmChannelRes.ok) {
      const txt = await dmChannelRes.text().catch(() => '');
      return {
        sent: false,
        error: `Could not open Discord DM (${dmChannelRes.status}): ${txt.slice(0, 120)}`,
      };
    }

    const dmChannel = (await dmChannelRes.json()) as { id?: string };
    if (!dmChannel?.id) {
      return { sent: false, error: 'Discord did not return a DM channel ID.' };
    }

    const msgRes = await fetch(`https://discord.com/api/v10/channels/${dmChannel.id}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bot ${botToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        embeds: [
          {
            color: 0xf59e0b,
            title: '⚠️ Official Warning from 99flip Staff',
            description: `Account **@${opts.targetUsername}** received a moderation warning.`,
            fields: [
              { name: 'Reason', value: opts.reason.slice(0, 400), inline: false },
              { name: 'Issued By', value: `@${opts.issuedBy}`, inline: true },
            ],
            timestamp: new Date().toISOString(),
          },
        ],
      }),
    });

    if (!msgRes.ok) {
      const txt = await msgRes.text().catch(() => '');
      return {
        sent: false,
        error:
          msgRes.status === 403
            ? 'User has Discord DMs disabled from server bots.'
            : `Discord DM send failed (${msgRes.status}): ${txt.slice(0, 120)}`,
      };
    }

    return { sent: true };
  } catch (err) {
    return {
      sent: false,
      error: err instanceof Error ? err.message : 'Network error sending Discord DM.',
    };
  }
}

// --- 4-Hour Launch Countdown Owner DMs (Start + End Release Gate) ---

function buildLaunchStartDmEmbed(
  countdown: LaunchCountdownRecord,
  keptLockedConfirmed = false
): EmbedBuilder {
  const startUnix = Math.floor(countdown.startedAtMs / 1000);
  const endUnix = Math.floor(countdown.endsAtMs / 1000);
  const siteUrl = getAppPublicUrl();

  if (countdown.status === 'released') {
    return buildLaunchEndDmEmbed(countdown);
  }

  return new EmbedBuilder()
    .setColor(keptLockedConfirmed ? 0x10b981 : 0x38bdf8)
    .setTitle(
      keptLockedConfirmed
        ? '🔒 Confirmed — Staying Locked on Countdown Until 00:00:00'
        : '⏳ 99flip 4-Hour Countdown Started (Site Locked)'
    )
    .setDescription(
      keptLockedConfirmed
        ? `The site remains **locked** on the countdown screen until <t:${endUnix}:F> (<t:${endUnix}:R>). I will DM you again when the timer ends to ask if you want to release the site.`
        : `The **4-hour countdown** on **99flip** has started. The site is **locked** on the countdown-only screen — it will **never** open automatically.\n\n**Should I keep it locked for the 4-hour countdown, or release the site right now?**`
    )
    .addFields(
      { name: 'Site Access', value: '🔒 Locked (Countdown Only)', inline: true },
      { name: 'Duration', value: '04:00:00 (4 Hours Exact)', inline: true },
      { name: 'Ends At', value: `<t:${endUnix}:F> (<t:${endUnix}:R>)`, inline: false },
      { name: 'Started', value: `<t:${startUnix}:F>`, inline: true },
      { name: 'Discord Server', value: OFFICIAL_DISCORD_INVITE_URL, inline: true },
      { name: 'Site URL', value: siteUrl, inline: false }
    )
    .setFooter({ text: '99flip Launch Bot • Site stays locked until you click Confirm' })
    .setTimestamp(countdown.startedAtMs);
}

export function buildLaunchStartDmActionRow(
  countdown: LaunchCountdownRecord
): ActionRowBuilder<ButtonBuilder> {
  const isReleased = countdown.status === 'released';
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId('ps99_launch_release')
      .setLabel(isReleased ? 'Confirmed & Live' : 'Confirm & Release Site')
      .setStyle(ButtonStyle.Success)
      .setEmoji('✅')
      .setDisabled(isReleased),
    new ButtonBuilder()
      .setCustomId('ps99_launch_keep_counting')
      .setLabel('Not Yet (Keep Locked)')
      .setStyle(ButtonStyle.Secondary)
      .setEmoji('🔒')
      .setDisabled(isReleased)
  );
}

export function buildLaunchEndDmEmbed(countdown: LaunchCountdownRecord): EmbedBuilder {
  const endUnix = Math.floor(countdown.endsAtMs / 1000);
  const siteUrl = getAppPublicUrl();

  const statusMeta: Record<LaunchCountdownRecord['status'], { color: number; title: string; statusLine: string; desc: string }> = {
    awaiting_release: {
      color: 0xf59e0b,
      title: '⏰ 4-Hour Countdown Ended — Release the Site?',
      statusLine: '🔒 Site Still Locked — Waiting for Confirmation',
      desc:
        `The **4-hour countdown** on **99flip** just reached **00:00:00**. The site is still **locked** so nothing opens without you.\n\n` +
        `**Click Confirm below to remove the countdown and open the site live!**`,
    },
    released: {
      color: 0x10b981,
      title: '✅ Confirmed — Countdown Removed & Site Is Open!',
      statusLine: `🚀 Officially Live (Confirmed by ${countdown.releaseDecisionBy || 'Owner'})`,
      desc: `The countdown screen has been **removed** and the full **99flip** site is now **open** for everyone!`,
    },
    held: {
      color: 0xf43f5e,
      title: '🔒 99flip Site Held — Still Locked',
      statusLine: `⏸️ On Hold (${countdown.releaseDecisionBy || 'Owner'})`,
      desc:
        `Launch is **on hold** and the site remains locked on the countdown screen. Whenever you're ready, click **Confirm & Release Site** below to remove the countdown and open the site.`,
    },
    counting: {
      color: 0x38bdf8,
      title: '⏱️ 99flip Countdown Extended!',
      statusLine: `🔒 Locked · Counting Until <t:${endUnix}:R>`,
      desc: `Countdown extended! The site remains locked and I will DM you again at <t:${endUnix}:F>.`,
    },
  };

  const meta = statusMeta[countdown.status];
  const alertSummary = getLaunchAlertSummaryServer();
  return new EmbedBuilder()
    .setColor(meta.color)
    .setTitle(meta.title)
    .setDescription(meta.desc)
    .addFields(
      { name: 'Launch Gate Status', value: meta.statusLine, inline: false },
      { name: 'Target Drop Time', value: `<t:${endUnix}:F>`, inline: true },
      {
        name: 'Verified Launch Alerts',
        value: `${alertSummary.subscriberCount} subscribed (${alertSummary.verifiedCount} verified)`,
        inline: true,
      },
      { name: 'Discord Server', value: OFFICIAL_DISCORD_INVITE_URL, inline: true },
      { name: 'Site URL', value: siteUrl, inline: false }
    )
    .setFooter({ text: '99flip Launch Bot • Click Confirm to remove countdown & alert everyone' })
    .setTimestamp();
}

export function buildLaunchEndDmActionRow(
  countdown: LaunchCountdownRecord
): ActionRowBuilder<ButtonBuilder> {
  const isReleased = countdown.status === 'released';
  const isHeld = countdown.status === 'held';
  const isCounting = countdown.status === 'counting';

  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId('ps99_launch_release')
      .setLabel(isReleased ? 'Confirmed & Open' : 'Confirm & Release Site')
      .setStyle(ButtonStyle.Success)
      .setEmoji('✅')
      .setDisabled(isReleased),
    new ButtonBuilder()
      .setCustomId('ps99_launch_hold')
      .setLabel(isHeld ? 'Held (Not Yet)' : 'Not Yet (Hold)')
      .setStyle(ButtonStyle.Danger)
      .setEmoji('⏸️')
      .setDisabled(isReleased || isHeld || isCounting),
    new ButtonBuilder()
      .setCustomId('ps99_launch_extend')
      .setLabel('Add +1 Hour')
      .setStyle(ButtonStyle.Secondary)
      .setEmoji('⏱️')
      .setDisabled(isReleased)
  );
}

async function resolveOwnerDiscordRecipientsForDM(botToken: string): Promise<string[]> {
  const ids = new Set<string>();
  for (const envId of getOwnerIdsFromEnv()) ids.add(envId);
  for (const storeId of getOwnerDiscordIdsFromStore()) ids.add(storeId);

  const client = globalBotRef.__ps99DiscordClient;
  const guildId = getGuildIdFromEnv();
  if (client?.isReady()) {
    if (guildId) {
      const g = client.guilds.cache.get(guildId);
      if (g?.ownerId && /^\d{15,22}$/.test(g.ownerId)) {
        globalBotRef.__ps99ResolvedGuildOwnerId = g.ownerId;
        ids.add(g.ownerId);
      }
    }
    for (const g of client.guilds.cache.values()) {
      if (g.ownerId && /^\d{15,22}$/.test(g.ownerId)) {
        ids.add(g.ownerId);
      }
    }
  }

  if (globalBotRef.__ps99ResolvedGuildOwnerId && /^\d{15,22}$/.test(globalBotRef.__ps99ResolvedGuildOwnerId)) {
    ids.add(globalBotRef.__ps99ResolvedGuildOwnerId);
  }

  // Fallback REST lookup for guild owner ID so DM works even before Gateway ready or when DISCORD_OWNER_USER_IDS isn't explicitly set
  const targetGuildId = guildId || (await resolveActiveTicketGuildId(botToken));
  if (targetGuildId && botToken) {
    try {
      const gRes = await fetch(`https://discord.com/api/v10/guilds/${targetGuildId}`, {
        headers: { Authorization: `Bot ${botToken}` },
      });
      if (gRes.ok) {
        const gData = (await gRes.json().catch(() => null)) as { owner_id?: string } | null;
        if (gData?.owner_id && /^\d{15,22}$/.test(gData.owner_id)) {
          globalBotRef.__ps99ResolvedGuildOwnerId = gData.owner_id;
          ids.add(gData.owner_id);
        }
      }
    } catch {
      // Ignore transient REST error
    }
  }

  return Array.from(ids);
}

async function sendDiscordPayloadDM(
  botToken: string,
  discordId: string,
  payload: Record<string, unknown>
): Promise<{ sent: boolean; error?: string }> {
  try {
    const dmChRes = await fetch('https://discord.com/api/v10/users/@me/channels', {
      method: 'POST',
      headers: {
        Authorization: `Bot ${botToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ recipient_id: discordId }),
    });
    if (!dmChRes.ok) {
      const txt = await dmChRes.text().catch(() => '');
      return { sent: false, error: `DM channel open failed (${dmChRes.status}): ${txt.slice(0, 100)}` };
    }
    const ch = (await dmChRes.json().catch(() => null)) as { id?: string } | null;
    if (!ch?.id) {
      return { sent: false, error: 'Missing DM channel ID.' };
    }
    const msgRes = await fetch(`https://discord.com/api/v10/channels/${ch.id}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bot ${botToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
    if (!msgRes.ok) {
      const txt = await msgRes.text().catch(() => '');
      return { sent: false, error: `DM send failed (${msgRes.status}): ${txt.slice(0, 100)}` };
    }
    return { sent: true };
  } catch (err) {
    return { sent: false, error: err instanceof Error ? err.message : 'DM network error.' };
  }
}

export async function sendLaunchCountdownStartDM(
  countdown: LaunchCountdownRecord
): Promise<{ sentCount: number; errors: string[] }> {
  const botToken = getCleanBotToken();
  if (!botToken) {
    return { sentCount: 0, errors: ['DISCORD_BOT_TOKEN missing'] };
  }
  const recipients = await resolveOwnerDiscordRecipientsForDM(botToken);
  if (recipients.length === 0) {
    return { sentCount: 0, errors: ['No owner Discord user ID resolved yet'] };
  }

  let sentCount = 0;
  const errors: string[] = [];
  const embedJson = buildLaunchStartDmEmbed(countdown).toJSON();
  const rowJson = buildLaunchStartDmActionRow(countdown).toJSON();

  for (const recipientId of recipients) {
    const res = await sendDiscordPayloadDM(botToken, recipientId, {
      content: `⏳ **99flip 4-Hour Countdown Started!** Site is **locked** (<t:${Math.floor(countdown.endsAtMs / 1000)}:R>). Should I release it now or keep locked?`,
      embeds: [embedJson],
      components: [rowJson],
    });
    if (res.sent) sentCount += 1;
    else if (res.error) errors.push(res.error);
  }
  return { sentCount, errors };
}

export async function sendLaunchCountdownEndDM(
  countdown: LaunchCountdownRecord
): Promise<{ sentCount: number; errors: string[] }> {
  const botToken = getCleanBotToken();
  if (!botToken) {
    return { sentCount: 0, errors: ['DISCORD_BOT_TOKEN missing'] };
  }
  const recipients = await resolveOwnerDiscordRecipientsForDM(botToken);
  if (recipients.length === 0) {
    return { sentCount: 0, errors: ['No owner Discord user ID resolved yet'] };
  }

  let sentCount = 0;
  const errors: string[] = [];
  const embedJson = buildLaunchEndDmEmbed(countdown).toJSON();
  const rowJson = buildLaunchEndDmActionRow(countdown).toJSON();

  for (const recipientId of recipients) {
    const res = await sendDiscordPayloadDM(botToken, recipientId, {
      content: `⏰ **4-Hour Countdown Ended!** Should I release **99flip** live now, or not yet?`,
      embeds: [embedJson],
      components: [rowJson],
    });
    if (res.sent) sentCount += 1;
    else if (res.error) errors.push(res.error);
  }
  return { sentCount, errors };
}

export async function checkAndProcessLaunchCountdownLifecycle(opts?: {
  nowMs?: number;
  ignoreThrottle?: boolean;
}): Promise<{ startDmSent: boolean; endDmSent: boolean }> {
  if (globalBotRef.__ps99CountdownLifecyclePromise) {
    return globalBotRef.__ps99CountdownLifecyclePromise;
  }

  const run = async (): Promise<{ startDmSent: boolean; endDmSent: boolean }> => {
    await ensureStoreHydrated();
    const now = typeof opts?.nowMs === 'number' ? opts.nowMs : Date.now();
    const { state, shouldSendStartDm, shouldSendEndDm } = getOrInitLaunchCountdownServer(now);
    let startDmSent = false;
    let endDmSent = false;

    if (shouldSendStartDm) {
      const lastTry = globalBotRef.__ps99LastStartDmAttemptMs || 0;
      if (opts?.ignoreThrottle || now - lastTry >= 30_000) {
        globalBotRef.__ps99LastStartDmAttemptMs = now;
        const res = await sendLaunchCountdownStartDM(state);
        if (res.sentCount > 0) {
          markLaunchCountdownDmSentServer('start', now);
          startDmSent = true;
        }
      }
    }

    if (shouldSendEndDm) {
      const lastTry = globalBotRef.__ps99LastEndDmAttemptMs || 0;
      if (opts?.ignoreThrottle || now - lastTry >= 30_000) {
        globalBotRef.__ps99LastEndDmAttemptMs = now;
        const res = await sendLaunchCountdownEndDM(state);
        if (res.sentCount > 0) {
          markLaunchCountdownDmSentServer('end', now);
          endDmSent = true;
        }
      }
    }

    if (startDmSent || endDmSent) {
      await flushStoreToRemote();
    }

    return { startDmSent, endDmSent };
  };

  globalBotRef.__ps99CountdownLifecyclePromise = run().finally(() => {
    globalBotRef.__ps99CountdownLifecyclePromise = null;
  });

  return globalBotRef.__ps99CountdownLifecyclePromise;
}

export async function notifyAllLaunchAlertSubscribers(): Promise<{
  total: number;
  sentCount: number;
  failedCount: number;
  errors: string[];
}> {
  await ensureStoreHydrated();
  const subscribers = listPendingLaunchAlertSubscribersServer();
  const total = subscribers.length;
  if (total === 0) {
    return { total: 0, sentCount: 0, failedCount: 0, errors: [] };
  }

  const botToken = getCleanBotToken();
  if (!botToken) {
    return {
      total,
      sentCount: 0,
      failedCount: total,
      errors: ['DISCORD_BOT_TOKEN missing'],
    };
  }

  const siteUrl = getAppPublicUrl();
  const embedJson = new EmbedBuilder()
    .setColor(0x10b981)
    .setTitle('🚀 99flip IS OFFICIALLY LIVE!')
    .setDescription(
      `You asked to be alerted when **99flip** launches — the countdown just ended and the site is now **OPEN**!\n\n` +
        `Jump in now for the **1T Christmas Wager Race**, **PvP Dice Duels**, **Heads vs Tails Coinflip**, and **Jackpot Vault**!`
    )
    .addFields(
      { name: 'Play Now', value: siteUrl, inline: false },
      { name: 'Official Discord', value: OFFICIAL_DISCORD_INVITE_URL, inline: false }
    )
    .setFooter({ text: '99flip Launch Alert • Verified Member Notification' })
    .setTimestamp()
    .toJSON();

  const rowJson = new ActionRowBuilder<ButtonBuilder>()
    .addComponents(
      new ButtonBuilder()
        .setLabel('Open 99flip Now')
        .setStyle(ButtonStyle.Link)
        .setURL(siteUrl),
      new ButtonBuilder()
        .setLabel('Join Official Discord')
        .setStyle(ButtonStyle.Link)
        .setURL(OFFICIAL_DISCORD_INVITE_URL)
    )
    .toJSON();

  let sentCount = 0;
  let failedCount = 0;
  const sentIds: string[] = [];
  const errors: string[] = [];

  for (let i = 0; i < subscribers.length; i += 5) {
    const batch = subscribers.slice(i, i + 5);
    const results = await Promise.all(
      batch.map(async (sub) => {
        const res = await sendDiscordPayloadDM(botToken, sub.discordId, {
          content: `🚀 **99flip IS LIVE!** <@${sub.discordId}> — the site just opened: ${siteUrl}`,
          embeds: [embedJson],
          components: [rowJson],
        });
        return { discordId: sub.discordId, res };
      })
    );

    for (const item of results) {
      if (item.res.sent) {
        sentCount += 1;
        sentIds.push(item.discordId);
      } else {
        failedCount += 1;
        if (item.res.error && errors.length < 10) {
          errors.push(item.res.error);
        }
      }
    }
  }

  if (sentIds.length > 0) {
    markLaunchAlertsNotifiedServer(sentIds);
    await flushStoreToRemote();
  }

  return { total, sentCount, failedCount, errors };
}

async function resolveAnnouncementChannelId(
  botToken: string,
  preferredChannelId?: string | null
): Promise<string | null> {
  const candidates = [
    preferredChannelId,
    getBotSettings().announcementChannelId,
    readCleanEnv('DISCORD_ANNOUNCEMENT_CHANNEL_ID'),
    readCleanEnv('DISCORD_GIVEAWAY_CHANNEL_ID'),
  ];
  for (const cand of candidates) {
    if (typeof cand === 'string' && /^\d{15,22}$/.test(cand.trim())) {
      return cand.trim();
    }
  }

  const client = globalBotRef.__ps99DiscordClient;
  const scoreChannelName = (name: string): number => {
    const n = name.toLowerCase();
    if (/giveaway|drop|rain/.test(n)) return 100;
    if (/announcement|event|alert|update/.test(n)) return 80;
    if (/general|chat|lobby|main/.test(n)) return 50;
    if (/ticket|depo-|withdraw-|log|staff|admin|mod/.test(n)) return -100;
    return 10;
  };

  if (client?.isReady()) {
    const guildId = getGuildIdFromEnv();
    const guild = (guildId ? client.guilds.cache.get(guildId) : null) || client.guilds.cache.first();
    if (guild) {
      const channels = Array.from(guild.channels.cache.values())
        .filter(
          (c) =>
            c.type === ChannelType.GuildText || c.type === ChannelType.GuildAnnouncement
        )
        .map((c) => ({
          id: c.id,
          name: c.name || '',
          score: scoreChannelName(c.name || ''),
        }))
        .filter((c) => c.score > 0)
        .sort((a, b) => b.score - a.score);
      if (channels[0]?.id) return channels[0].id;
    }
  }

  const guildId = await resolveActiveTicketGuildId(botToken);
  if (!guildId) return null;

  try {
    const chRes = await fetch(`https://discord.com/api/v10/guilds/${guildId}/channels`, {
      headers: { Authorization: `Bot ${botToken}` },
    });
    if (!chRes.ok) return null;
    const rawChannels = (await chRes.json().catch(() => [])) as Array<{
      id?: string;
      name?: string;
      type?: number;
    }>;
    const ranked = rawChannels
      .filter(
        (c) =>
          c?.id &&
          /^\d{15,22}$/.test(c.id) &&
          (c.type === 0 || c.type === 5) &&
          scoreChannelName(c.name || '') > 0
      )
      .sort((a, b) => scoreChannelName(b.name || '') - scoreChannelName(a.name || ''));
    return ranked[0]?.id || null;
  } catch {
    return null;
  }
}

async function sendDiscordAnnouncementPayload(
  payload: DiscordAnnouncementPayload,
  preferredChannelId?: string | null
): Promise<{ sent: boolean; channelId?: string; error?: string }> {
  const botToken = getCleanBotToken();
  if (!botToken) {
    return { sent: false, error: 'DISCORD_BOT_TOKEN missing' };
  }

  const channelId = await resolveAnnouncementChannelId(botToken, preferredChannelId);
  if (!channelId) {
    return { sent: false, error: 'No Discord announcement channel resolved' };
  }

  const client = globalBotRef.__ps99DiscordClient;
  if (client?.isReady() && !process.env['VERCEL']) {
    try {
      const ch = await client.channels.fetch(channelId);
      if (ch && ch.isTextBased() && !ch.isDMBased()) {
        await ch.send({
          content: payload.content,
          allowedMentions: { parse: ['everyone'] },
          embeds: payload.embeds as unknown as EmbedBuilder[],
          components: payload.components as unknown as ActionRowBuilder<ButtonBuilder>[],
          files: payload.files.map((f) => ({ attachment: f.data, name: f.name })),
        });
        return { sent: true, channelId };
      }
    } catch (err) {
      console.warn('Gateway Discord announcement send failed, trying REST fallback:', err);
    }
  }

  try {
    const jsonBody = {
      content: payload.content,
      allowed_mentions: payload.allowed_mentions,
      embeds: payload.embeds,
      components: payload.components,
    };

    let res: Response;
    if (payload.files.length > 0) {
      const form = new FormData();
      form.append('payload_json', JSON.stringify(jsonBody));
      payload.files.forEach((f, index) => {
        const bytes = new Uint8Array(f.data);
        form.append(`files[${index}]`, new Blob([bytes], { type: f.mimeType }), f.name);
      });
      res = await fetch(`https://discord.com/api/v10/channels/${channelId}/messages`, {
        method: 'POST',
        headers: {
          Authorization: `Bot ${botToken}`,
        },
        body: form,
      });
    } else {
      res = await fetch(`https://discord.com/api/v10/channels/${channelId}/messages`, {
        method: 'POST',
        headers: {
          Authorization: `Bot ${botToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(jsonBody),
      });
    }

    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      return {
        sent: false,
        channelId,
        error: `Discord announcement REST failed (${res.status}): ${txt.slice(0, 140)}`,
      };
    }

    return { sent: true, channelId };
  } catch (err) {
    return {
      sent: false,
      channelId,
      error: err instanceof Error ? err.message : 'Discord announcement network error',
    };
  }
}

export async function announceGiveawayLaunchToDiscord(
  giveaway: LiveGiveaway,
  publicSiteUrl?: string
): Promise<{ sent: boolean; channelId?: string; error?: string }> {
  const siteUrl = publicSiteUrl && /^https?:\/\//i.test(publicSiteUrl)
    ? publicSiteUrl
    : getAppPublicUrl();
  const payload = buildGiveawayAnnouncementPayload(giveaway, siteUrl);
  return sendDiscordAnnouncementPayload(payload);
}

export async function announceRainPoolToDiscord(
  opts: {
    potGems: number;
    endsAtMs: number;
    durationMinutes: number;
    startedBy: string;
  },
  publicSiteUrl?: string
): Promise<{ sent: boolean; channelId?: string; error?: string }> {
  const siteUrl = publicSiteUrl && /^https?:\/\//i.test(publicSiteUrl)
    ? publicSiteUrl
    : getAppPublicUrl();
  const payload = buildRainAnnouncementPayload(opts, siteUrl);
  return sendDiscordAnnouncementPayload(payload);
}




