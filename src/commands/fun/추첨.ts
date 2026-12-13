import { randomInt } from 'node:crypto';

import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS, truncate } from '../../lib/constants';
import { ensureGuild, respondError } from '../../lib/guards';
import type { BotCommand } from '../../types/command';

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('추첨')
    .setDescription('목록에서 무작위로 당첨자를 뽑습니다.')
    .addStringOption((option) =>
      option
        .setName('후보')
        .setDescription('후보들 (쉼표로 구분, 예: 철수,영희,민수)')
        .setRequired(true)
        .setMaxLength(500),
    )
    .addIntegerOption((option) =>
      option.setName('인원').setDescription('뽑을 인원 (기본 1)').setMinValue(1).setMaxValue(10).setRequired(false),
    ),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;

    await interaction.deferReply();

    const raw = interaction.options.getString('후보', true);
    const count = interaction.options.getInteger('인원') ?? 1;
    const pool = [...new Set(raw.split(',').map((name) => name.trim()).filter(Boolean))];

    if (pool.length < count) {
      await respondError(interaction, `후보가 ${pool.length}명인데 ${count}명을 뽑을 수 없습니다.`);
      return;
    }

    const winners: string[] = [];
    const remaining = [...pool];
    for (let i = 0; i < count; i += 1) {
      const index = randomInt(0, remaining.length);
      const [picked] = remaining.splice(index, 1);
      if (picked) winners.push(picked);
    }

    const embed = new EmbedBuilder()
      .setTitle('🎉 추첨 결과')
      .setColor(COLORS.fun)
      .setDescription(truncate(winners.map((winner, index) => `${index + 1}. **${winner}**`).join('\n'), 4000))
      .setFooter({ text: `후보 ${pool.length}명 중 ${count}명` });

    await interaction.editReply({ embeds: [embed] });
  },
};

export default command;
