import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS } from '../../lib/constants';
import { ensureGuild, respondError } from '../../lib/guards';
import { describeError, getGroupRoles } from '../../services/roblox';
import type { BotCommand } from '../../types/command';

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('직급목록')
    .setDescription('그룹의 직급 목록을 번호와 함께 보여줍니다.'),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    try {
      const roles = await getGroupRoles(interaction.client.config.groupId);

      const lines = roles
        .slice()
        .sort((a, b) => b.rank - a.rank)
        .map((role) => `\`${String(role.rank).padStart(3, ' ')}\` ${role.name}`);

      const embed = new EmbedBuilder()
        .setTitle('직급 목록')
        .setColor(COLORS.info)
        .setDescription(lines.join('\n').slice(0, 4000) || '직급이 없습니다.')
        .setFooter({ text: `/직급변경 닉네임:<닉네임> 직급:<이름 또는 번호>` });

      await interaction.editReply({ embeds: [embed] });
    } catch (error) {
      await respondError(interaction, describeError(error));
    }
  },
};

export default command;
