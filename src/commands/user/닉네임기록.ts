import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS, truncate } from '../../lib/constants';
import { ensureGuild, respondError, resolveRobloxTarget } from '../../lib/guards';
import { describeError, getNameHistory } from '../../services/roblox';
import type { BotCommand } from '../../types/command';

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('닉네임기록')
    .setDescription('유저의 이전 닉네임 기록을 보여줍니다.')
    .addStringOption((option) =>
      option.setName('닉네임').setDescription('로블록스 닉네임').setRequired(true).setMaxLength(20),
    ),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const user = await resolveRobloxTarget(interaction);
    if (!user) return;

    try {
      const names = await getNameHistory(user.id, 10);

      const embed = new EmbedBuilder()
        .setTitle(`${user.name} 닉네임 기록`)
        .setColor(COLORS.info)
        .setDescription(
          names.length
            ? truncate(names.map((name, index) => `${index + 1}. ${name}`).join('\n'), 4000)
            : '이전 닉네임 기록이 없습니다.',
        )
        .setFooter({ text: '최근 순 · 최대 10개' });

      await interaction.editReply({ embeds: [embed] });
    } catch (error) {
      await respondError(interaction, describeError(error));
    }
  },
};

export default command;
