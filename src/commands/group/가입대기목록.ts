import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS } from '../../lib/constants';
import { ensureGuild, ensureStaff, respondError } from '../../lib/guards';
import { describeError, getJoinRequests } from '../../services/roblox';
import type { BotCommand } from '../../types/command';

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('가입대기목록')
    .setDescription('그룹 가입 요청 목록을 보여줍니다. (관리자)'),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    if (!(await ensureStaff(interaction))) return;

    try {
      const requests = await getJoinRequests(interaction.client.config.groupId, 25);

      const embed = new EmbedBuilder()
        .setTitle('가입 대기 목록')
        .setColor(COLORS.info)
        .setDescription(
          requests.length
            ? requests.map((request, index) => `${index + 1}. **${request.username}** (${request.userId})`).join('\n')
            : '대기 중인 가입 요청이 없습니다.',
        )
        .setFooter({ text: '로블록스 그룹 페이지에서 직접 승인·거절할 수 있습니다.' });

      await interaction.editReply({ embeds: [embed] });
    } catch (error) {
      await respondError(interaction, describeError(error));
    }
  },
};

export default command;
