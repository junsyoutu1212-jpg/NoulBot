import { randomInt } from 'node:crypto';

import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS } from '../../lib/constants';
import { ensureGuild } from '../../lib/guards';
import type { BotCommand } from '../../types/command';

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('주사위')
    .setDescription('주사위를 굴립니다.')
    .addIntegerOption((option) =>
      option.setName('면').setDescription('주사위 면 수 (기본 6)').setMinValue(2).setMaxValue(100).setRequired(false),
    )
    .addIntegerOption((option) =>
      option.setName('개수').setDescription('굴릴 개수 (기본 1, 최대 10)').setMinValue(1).setMaxValue(10).setRequired(false),
    ),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;

    await interaction.deferReply();

    const sides = interaction.options.getInteger('면') ?? 6;
    const count = interaction.options.getInteger('개수') ?? 1;

    const rolls = Array.from({ length: count }, () => randomInt(1, sides + 1));
    const total = rolls.reduce((sum, value) => sum + value, 0);

    const embed = new EmbedBuilder()
      .setTitle('주사위')
      .setColor(COLORS.fun)
      .setDescription(`🎲 ${rolls.join(' + ')}`)
      .addFields(
        { name: '합계', value: String(total), inline: true },
        { name: '주사위', value: `d${sides} × ${count}`, inline: true },
      );

    await interaction.editReply({ embeds: [embed] });
  },
};

export default command;
