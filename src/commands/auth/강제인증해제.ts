import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS } from '../../lib/constants';
import { ensureGuild, ensureStaff, respondError } from '../../lib/guards';
import { logEvent } from '../../services/logger';
import * as store from '../../services/store';
import type { BotCommand } from '../../types/command';

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('강제인증해제')
    .setDescription('관리자가 다른 멤버의 인증 연결을 강제로 해제합니다.')
    .addUserOption((option) => option.setName('대상').setDescription('디스코드 멤버').setRequired(true)),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;
    const guildId = interaction.guildId;
    if (!guildId) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    if (!(await ensureStaff(interaction))) return;

    const target = interaction.options.getUser('대상', true);
    const removed = store.removeVerified(target.id);

    if (!removed) {
      await respondError(interaction, '해당 사용자에게 연결된 로블록스 계정이 없습니다.');
      return;
    }

    const roleId = interaction.client.config.verifiedRoleId;
    const member = await interaction.guild?.members.fetch(target.id).catch(() => null);

    if (roleId && member?.roles.cache.has(roleId)) {
      await member.roles.remove(roleId, '관리자 강제 인증 해제').catch((error: unknown) => {
        console.error('[강제인증해제] 역할 회수 실패:', error);
      });
    }

    const embed = new EmbedBuilder()
      .setTitle('강제 인증 해제 완료')
      .setColor(COLORS.warning)
      .setDescription(`${target} 님의 인증 연결을 해제했습니다.`)
      .addFields({ name: '해제된 계정', value: `${removed.robloxName} (${removed.robloxId})`, inline: true });

    await interaction.editReply({ embeds: [embed] });

    await logEvent(interaction.client, guildId, 'auth', {
      title: '🛠️ 강제 인증 해제',
      description: `${interaction.user.tag} 님이 ${target.tag} 님의 인증을 강제로 해제했습니다.`,
      fields: [{ name: '해제된 로블록스', value: `${removed.robloxName} (${removed.robloxId})`, inline: true }],
      color: COLORS.warning,
    });
  },
};

export default command;
