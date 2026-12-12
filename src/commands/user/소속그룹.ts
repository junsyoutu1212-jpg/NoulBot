import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS, truncate } from '../../lib/constants';
import { ensureGuild, respondError, resolveRobloxTarget } from '../../lib/guards';
import { describeError, getUserGroups } from '../../services/roblox';
import type { BotCommand } from '../../types/command';

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('소속그룹')
    .setDescription('유저가 가입한 로블록스 그룹을 보여줍니다.')
    .addStringOption((option) =>
      option.setName('닉네임').setDescription('로블록스 닉네임').setRequired(true).setMaxLength(20),
    ),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const user = await resolveRobloxTarget(interaction);
    if (!user) return;

    try {
      const groups = await getUserGroups(user.id);
      const sorted = groups.slice().sort((a, b) => b.rank - a.rank);

      const embed = new EmbedBuilder()
        .setTitle(`${user.name} 소속 그룹`)
        .setColor(COLORS.info)
        .setDescription(
          sorted.length
            ? truncate(
                sorted
                  .slice(0, 20)
                  .map((group) => `• **${group.name}** — ${group.role} (${group.rank})`)
                  .join('\n'),
                4000,
              )
            : '가입한 그룹이 없습니다.',
        )
        .setFooter({ text: `총 ${groups.length}개 그룹` });

      await interaction.editReply({ embeds: [embed] });
    } catch (error) {
      await respondError(interaction, describeError(error));
    }
  },
};

export default command;
