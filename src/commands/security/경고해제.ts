import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS, truncate } from '../../lib/constants';
import { ensureGuild, ensureStaff, respondError } from '../../lib/guards';
import { logEvent } from '../../services/logger';
import * as store from '../../services/store';
import type { BotCommand } from '../../types/command';

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('경고해제')
    .setDescription('유저의 경고를 하나 지우거나 모두 지웁니다. (관리자)')
    .addUserOption((option) =>
      option.setName('유저').setDescription('경고를 지울 디스코드 유저').setRequired(true),
    )
    .addIntegerOption((option) =>
      option
        .setName('번호')
        .setDescription('지울 경고 번호 (`/경고목록` 에서 확인)')
        .setMinValue(1)
        .setRequired(false),
    )
    .addBooleanOption((option) =>
      option.setName('전체').setDescription('번호를 비우고 이 값을 켜면 경고를 모두 지웁니다').setRequired(false),
    ),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;
    const guildId = interaction.guildId;
    if (!guildId) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    if (!(await ensureStaff(interaction))) return;

    const user = interaction.options.getUser('유저', true);
    const warningId = interaction.options.getInteger('번호');
    const clearAll = interaction.options.getBoolean('전체') ?? false;

    if (warningId !== null) {
      const removed = store.removeWarning(guildId, user.id, warningId);

      if (!removed) {
        await respondError(interaction, `<@${user.id}> 님의 경고 중 **#${warningId}** 을(를) 찾지 못했습니다.`);
        return;
      }

      const total = store.countWarnings(guildId, user.id);

      await interaction.editReply({
        embeds: [
          new EmbedBuilder()
            .setTitle('🧹 경고 해제')
            .setColor(COLORS.success)
            .setDescription(`<@${user.id}> 님의 경고 **#${removed.id}** 을(를) 지웠습니다.`)
            .addFields(
              { name: '지운 사유', value: truncate(removed.reason, 1024) },
              { name: '남은 경고', value: `${total}회`, inline: true },
            ),
        ],
      });

      await logEvent(interaction.client, guildId, 'security', {
        title: '🧹 경고 해제',
        description: `${interaction.user.tag} 님이 <@${user.id}> 님의 경고 #${removed.id} 을(를) 지웠습니다.`,
        fields: [
          { name: '대상', value: `${user.tag} (${user.id})`, inline: true },
          { name: '경고', value: `#${removed.id}`, inline: true },
          { name: '관리자', value: `${interaction.user.tag} (${interaction.user.id})`, inline: true },
          { name: '지운 사유', value: truncate(removed.reason, 1024) },
        ],
        color: COLORS.success,
      });
      return;
    }

    if (clearAll) {
      const removedCount = store.clearWarnings(guildId, user.id);

      if (removedCount === 0) {
        await respondError(interaction, `<@${user.id}> 님에게 등록된 경고가 없습니다.`);
        return;
      }

      await interaction.editReply({
        embeds: [
          new EmbedBuilder()
            .setTitle('🧹 경고 전체 해제')
            .setColor(COLORS.success)
            .setDescription(`<@${user.id}> 님의 경고 **${removedCount}건** 을(를) 모두 지웠습니다.`),
        ],
      });

      await logEvent(interaction.client, guildId, 'security', {
        title: '🧹 경고 전체 해제',
        description: `${interaction.user.tag} 님이 <@${user.id}> 님의 경고 ${removedCount}건을 모두 지웠습니다.`,
        fields: [
          { name: '대상', value: `${user.tag} (${user.id})`, inline: true },
          { name: '지운 경고', value: `${removedCount}건`, inline: true },
          { name: '관리자', value: `${interaction.user.tag} (${interaction.user.id})`, inline: true },
        ],
        color: COLORS.success,
      });
      return;
    }

    const warnings = store.listWarnings(guildId, user.id);

    if (!warnings.length) {
      await interaction.editReply({
        embeds: [new EmbedBuilder().setColor(COLORS.info).setDescription(`<@${user.id}> 님에게 등록된 경고가 없습니다.`)],
      });
      return;
    }

    const lines = warnings.map((warning) => `• **#${warning.id}** — ${truncate(warning.reason, 80)}`);

    await interaction.editReply({
      embeds: [
        new EmbedBuilder()
          .setTitle('경고 해제 방법')
          .setColor(COLORS.info)
          .setDescription(
            [
              `<@${user.id}> 님의 경고 **${warnings.length}건** 입니다.`,
              '',
              lines.join('\n').slice(0, 3000),
              '',
              '`번호` 를 지정하면 그 경고 하나를, `전체` 를 켜면 모두 지웁니다.',
            ].join('\n'),
          ),
      ],
    });
  },
};

export default command;
