import { randomInt } from 'node:crypto';

import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS } from '../../lib/constants';
import { ensureGuild, respondError } from '../../lib/guards';
import { describeError, getAvatarImage, resolveUser } from '../../services/roblox';
import type { BotCommand } from '../../types/command';

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('아바타배틀')
    .setDescription('두 로블록스 아바타를 붙여 가상의 대결을 해 봅니다.')
    .addStringOption((option) =>
      option.setName('대상1').setDescription('첫 번째 로블록스 닉네임').setRequired(true).setMaxLength(20),
    )
    .addStringOption((option) =>
      option.setName('대상2').setDescription('두 번째 로블록스 닉네임').setRequired(true).setMaxLength(20),
    ),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;

    await interaction.deferReply();

    const name1 = interaction.options.getString('대상1', true).trim();
    const name2 = interaction.options.getString('대상2', true).trim();

    try {
      const [first, second] = await Promise.all([resolveUser(name1), resolveUser(name2)]);
      const firstPower = (first.id % 70) + randomInt(20, 60);
      const secondPower = (second.id % 70) + randomInt(20, 60);
      const winner = firstPower >= secondPower ? first : second;
      const loser = firstPower >= secondPower ? second : first;
      const winnerPower = Math.max(firstPower, secondPower);
      const loserPower = Math.min(firstPower, secondPower);

      const avatar = await getAvatarImage(winner.id).catch(() => null);

      const embed = new EmbedBuilder()
        .setTitle('아바타 배틀')
        .setColor(COLORS.fun)
        .setDescription(
          `**${first.name}** ${firstPower} ⚔️ ${secondPower} **${second.name}**\n\n🏆 승자: **${winner.name}** (${winnerPower} vs ${loserPower})`,
        )
        .addFields(
          { name: loser.name, value: `패배 · ${loserPower}`, inline: true },
          { name: winner.name, value: `승리 · ${winnerPower}`, inline: true },
        );

      if (avatar) embed.setThumbnail(avatar);

      await interaction.editReply({ embeds: [embed] });
    } catch (error) {
      await respondError(interaction, describeError(error));
    }
  },
};

export default command;
