import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';
import type { GuildMember } from 'discord.js';

import { COLORS } from '../../lib/constants';
import { ensureGuild, ensureStaff, respondError } from '../../lib/guards';
import { logEvent } from '../../services/logger';
import * as store from '../../services/store';
import type { BotCommand } from '../../types/command';

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('인증해제')
    .setDescription('인증 연결을 해제합니다. (대상 지정은 관리자만)')
    .addUserOption((option) =>
      option.setName('대상').setDescription('관리자가 다른 멤버의 인증을 해제할 때 지정').setRequired(false),
    ),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;
    const guildId = interaction.guildId;
    if (!guildId) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const target = interaction.options.getUser('대상');
    const isSelf = !target || target.id === interaction.user.id;

    if (!isSelf && !(await ensureStaff(interaction))) return;

    const targetId = target?.id ?? interaction.user.id;
    const removed = store.removeVerified(targetId);

    if (!removed) {
      await respondError(interaction, '해당 사용자에게 연결된 로블록스 계정이 없습니다.');
      return;
    }

    const roleId = interaction.client.config.verifiedRoleId;
    const member = (isSelf ? interaction.member : await interaction.guild?.members.fetch(targetId).catch(() => null)) as
      | GuildMember
      | null;

    if (roleId && member?.roles.cache.has(roleId)) {
      await member.roles.remove(roleId, '인증 해제').catch((error: unknown) => {
        console.error('[인증해제] 역할 회수 실패:', error);
      });
    }

    const embed = new EmbedBuilder()
      .setTitle('인증 해제 완료')
      .setColor(COLORS.warning)
      .setDescription(`<@${targetId}> 님의 인증 연결을 해제했습니다.`)
      .addFields({ name: '해제된 계정', value: `${removed.robloxName} (${removed.robloxId})`, inline: true });

    await interaction.editReply({ embeds: [embed] });

    await logEvent(interaction.client, guildId, 'auth', {
      title: '🔓 인증 해제',
      description: `${interaction.user.tag} 님이 <@${targetId}> 님의 인증을 해제했습니다.`,
      fields: [{ name: '해제된 로블록스', value: `${removed.robloxName} (${removed.robloxId})`, inline: true }],
      color: COLORS.warning,
    });
  },
};

export default command;
