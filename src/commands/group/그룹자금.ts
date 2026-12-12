import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS, formatNumber } from '../../lib/constants';
import { ensureGuild, ensureStaff, respondError } from '../../lib/guards';
import { describeError, getGroupFunds } from '../../services/roblox';
import type { BotCommand } from '../../types/command';

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('그룹자금')
    .setDescription('그룹 자금(로벅스) 잔액을 확인합니다. (관리자)'),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    if (!(await ensureStaff(interaction))) return;

    try {
      const funds = await getGroupFunds(interaction.client.config.groupId);

      const embed = new EmbedBuilder()
        .setTitle('그룹 자금')
        .setColor(COLORS.economy)
        .setDescription(`현재 잔액: **${formatNumber(funds)} R$**`)
        .setFooter({ text: '로블록스 봇 계정에 자금 조회 권한이 있어야 합니다.' });

      await interaction.editReply({ embeds: [embed] });
    } catch (error) {
      await respondError(interaction, describeError(error));
    }
  },
};

export default command;
