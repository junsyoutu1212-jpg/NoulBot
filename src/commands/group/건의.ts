import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS } from '../../lib/constants';
import { ensureGuild, respondError } from '../../lib/guards';
import { logEvent } from '../../services/logger';
import * as store from '../../services/store';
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
      // 로그 채널이 없으면 logEvent 는 저장만 하고 전송하지 않습니다.
      // 안내 문구가 사실과 달라지지 않도록 채널 설정을 먼저 확인합니다.
      const hasLogChannel = Boolean(store.getLogChannel(guildId, 'system'));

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
            .setColor(hasLogChannel ? COLORS.success : COLORS.warning)
            .setDescription(
              [
                `건의를 접수했습니다. (${anonymous ? '익명' : '실명'})`,
                hasLogChannel
                  ? '관리진이 확인할 수 있도록 로그 채널에 기록했습니다.'
                  : '다만 시스템 로그 채널이 설정되지 않아 관리자 알림은 가지 않습니다. `/상세로그설정` 으로 채널을 지정해 주세요.',
              ].join('\n'),
            ),
        ],
      });
    } catch (error) {
      await respondError(interaction, error instanceof Error ? error.message : '건의를 접수하지 못했습니다.');
    }
  },
};

export default command;
