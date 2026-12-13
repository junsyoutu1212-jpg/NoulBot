import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS, formatNumber } from '../../lib/constants';
import { ensureGuild, ensureStaff, respondError } from '../../lib/guards';
import { describeError, getGroupFunds } from '../../services/roblox';
import type { BotCommand } from '../../types/command';

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('그룹자금')
    .setDescription('그룹 자금(로벅스) 잔액을 확인합니다. (관리자 · Roblox Open Cloud 미지원 안내)'),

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
        .setFooter({ text: 'Open Cloud 에는 그룹 자금 API 가 없습니다. 그룹 페이지의 Payouts 화면에서 확인해 주세요.' });

      await interaction.editReply({ embeds: [embed] });
    } catch (error) {
      await respondError(interaction, describeError(error));
    }
  },
};

export default command;
