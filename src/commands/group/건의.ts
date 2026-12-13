import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS } from '../../lib/constants';
import { ensureGuild, respondError } from '../../lib/guards';
import { logEvent } from '../../services/logger';
import type { BotCommand } from '../../types/command';

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('건의')
    .setDescription('관리진에게 건의사항을 접수합니다.')
    .addStringOption((option) =>
      option.setName('내용').setDescription('건의할 내용').setRequired(true).setMaxLength(1000),
    )
    .addBooleanOption((option) =>
      option.setName('익명').setDescription('작성자를 숨깁니다 (기본: 아니오)').setRequired(false),
    ),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;
    const guildId = interaction.guildId;
    if (!guildId) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const content = interaction.options.getString('내용', true).trim();
    const anonymous = interaction.options.getBoolean('익명') ?? false;

    if (!content) {
      await respondError(interaction, '건의 내용을 적어 주세요.');
      return;
    }

    try {
      await logEvent(interaction.client, guildId, 'system', {
        title: anonymous ? '📮 익명 건의' : '📮 건의',
        description: content,
        fields: [
          {
            name: '작성자',
            value: anonymous ? '익명' : `${interaction.user.tag} (${interaction.user.id})`,
            inline: true,
          },
          { name: '채널', value: `<#${interaction.channelId}>`, inline: true },
        ],
        color: COLORS.info,
      });

      await interaction.editReply({
        embeds: [
          new EmbedBuilder()
            .setColor(COLORS.success)
            .setDescription(
              `건의를 접수했습니다. (${anonymous ? '익명' : '실명'})\n관리진이 확인할 수 있도록 로그 채널에 기록했습니다.`,
            ),
        ],
      });
    } catch (error) {
      await respondError(interaction, error instanceof Error ? error.message : '건의를 접수하지 못했습니다.');
    }
  },
};

export default command;
