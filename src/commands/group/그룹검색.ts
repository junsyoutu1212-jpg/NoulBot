import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS, truncate } from '../../lib/constants';
import { ensureGuild, respondError } from '../../lib/guards';
import { describeError, searchGroups } from '../../services/roblox';
import type { BotCommand } from '../../types/command';

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('그룹검색')
    .setDescription('로블록스 그룹을 검색합니다.')
    .addStringOption((option) =>
      option.setName('키워드').setDescription('검색어').setRequired(true).setMaxLength(50),
    ),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const keyword = interaction.options.getString('키워드', true).trim();

    try {
      const groups = await searchGroups(keyword, 5);

      const embed = new EmbedBuilder()
        .setTitle(`그룹 검색: ${keyword}`)
        .setColor(COLORS.info)
        .setDescription(
          groups.length
            ? groups
                .map(
                  (group) =>
                    `• **[${group.name}](https://www.roblox.com/groups/${group.id})** — ${group.memberCount.toLocaleString('ko-KR')}명\n  ${truncate(group.description, 120)}`,
                )
                .join('\n')
            : '검색 결과가 없습니다.',
        );

      await interaction.editReply({ embeds: [embed] });
    } catch (error) {
      await respondError(interaction, describeError(error));
    }
  },
};

export default command;
