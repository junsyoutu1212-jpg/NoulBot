import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';
import type { GuildMember } from 'discord.js';

import { COLORS } from '../../lib/constants';
import { ensureGuild, ensureStaff, respondError } from '../../lib/guards';
import { logEvent } from '../../services/logger';
import { describeError, resolveUser } from '../../services/roblox';
import * as store from '../../services/store';
import type { BotCommand } from '../../types/command';

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('강제인증')
    .setDescription('관리자가 멤버를 로블록스 계정에 직접 연결합니다.')
    .addUserOption((option) => option.setName('대상').setDescription('디스코드 멤버').setRequired(true))
    .addStringOption((option) =>
      option.setName('닉네임').setDescription('로블록스 닉네임').setRequired(true).setMaxLength(20),
    ),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;
    const guildId = interaction.guildId;
    if (!guildId) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    if (!(await ensureStaff(interaction))) return;

    const target = interaction.options.getUser('대상', true);
    const username = interaction.options.getString('닉네임', true).trim();

    let user;
    try {
      user = await resolveUser(username);
    } catch (error) {
      await respondError(interaction, describeError(error));
      return;
    }

    if (store.isBlacklisted(user.id)) {
      await respondError(interaction, '블랙리스트에 등록된 로블록스 계정입니다. 먼저 블랙리스트에서 해제해 주세요.');
      return;
    }

    const previous = store.getVerifiedByRoblox(user.id);
    if (previous && previous.discordId !== target.id) {
      await respondError(
        interaction,
        `이 로블록스 계정은 이미 <@${previous.discordId}> 님에게 연결되어 있습니다. 그쪽 인증을 먼저 해제해 주세요.`,
      );
      return;
    }

    store.setVerified(target.id, user.id, user.name);

    const roleId = interaction.client.config.verifiedRoleId;
    const member = await interaction.guild?.members.fetch(target.id).catch(() => null);

    if (roleId && member && !member.roles.cache.has(roleId)) {
      await (member as GuildMember).roles.add(roleId, '관리자 강제 인증').catch((error: unknown) => {
        console.error('[강제인증] 역할 지급 실패:', error);
      });
    }

    const embed = new EmbedBuilder()
      .setTitle('강제 인증 완료')
      .setColor(COLORS.success)
      .setDescription(`${target} 님을 로블록스 **${user.name}** 계정에 연결했습니다.`);

    await interaction.editReply({ embeds: [embed] });

    await logEvent(interaction.client, guildId, 'auth', {
      title: '🛠️ 강제 인증',
      description: `${interaction.user.tag} 님이 ${target.tag} 님을 강제로 인증했습니다.`,
      fields: [
        { name: '로블록스', value: `${user.name} (${user.id})`, inline: true },
        { name: '대상', value: `${target.tag} (${target.id})`, inline: true },
      ],
      color: COLORS.warning,
    });
  },
};

export default command;
