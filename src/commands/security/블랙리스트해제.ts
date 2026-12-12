import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS } from '../../lib/constants';
import { ensureGuild, ensureStaff, respondError, resolveRobloxTarget } from '../../lib/guards';
import { logEvent } from '../../services/logger';
import * as store from '../../services/store';
import type { BotCommand } from '../../types/command';

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('블랙리스트해제')
    .setDescription('블랙리스트에서 계정을 제거합니다. (관리자)')
    .addStringOption((option) =>
      option.setName('닉네임').setDescription('로블록스 닉네임').setRequired(true).setMaxLength(20),
    ),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;
    const guildId = interaction.guildId;
    if (!guildId) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    if (!(await ensureStaff(interaction))) return;

    const user = await resolveRobloxTarget(interaction);
    if (!user) return;

    const removed = store.removeBlacklist(user.id);
    if (!removed) {
      await respondError(interaction, `${user.name} 은(는) 블랙리스트에 없습니다.`);
      return;
    }

    await interaction.editReply({
      embeds: [
        new EmbedBuilder()
          .setTitle('블랙리스트 해제')
          .setColor(COLORS.success)
          .setDescription(`**${user.name}** (${user.id}) 을(를) 블랙리스트에서 제거했습니다.`),
      ],
    });

    await logEvent(interaction.client, guildId, 'security', {
      title: '✅ 블랙리스트 해제',
      description: `${interaction.user.tag} 님이 **${user.name}** 을(를) 블랙리스트에서 제거했습니다.`,
      fields: [{ name: '사유(등록 당시)', value: removed.reason, inline: true }],
      color: COLORS.success,
    });
  },
};

export default command;
