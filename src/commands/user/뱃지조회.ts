import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS, truncate } from '../../lib/constants';
import { ensureGuild, respondError, resolveRobloxTarget } from '../../lib/guards';
import { describeError, getBadges } from '../../services/roblox';
import type { BotCommand } from '../../types/command';

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('뱃지조회')
    .setDescription('유저가 보유한 로블록스 뱃지를 보여줍니다.')
    .addStringOption((option) =>
      option.setName('닉네임').setDescription('로블록스 닉네임').setRequired(true).setMaxLength(20),
    ),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const user = await resolveRobloxTarget(interaction);
    if (!user) return;

    try {
      const badges = await getBadges(user.id, 10);

      const embed = new EmbedBuilder()
        .setTitle(`${user.name} 뱃지`)
        .setColor(COLORS.info)
        .setDescription(
          badges.length
            ? truncate(badges.map((badge) => `• ${badge.name} (${badge.id})`).join('\n'), 4000)
            : '표시할 뱃지가 없습니다.',
        )
        .setFooter({ text: `최근 ${badges.length}개` });

      await interaction.editReply({ embeds: [embed] });
    } catch (error) {
      await respondError(interaction, describeError(error));
    }
  },
};

export default command;
