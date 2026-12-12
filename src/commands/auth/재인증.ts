import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS } from '../../lib/constants';
import { ensureGuild, respondError } from '../../lib/guards';
import { logEvent } from '../../services/logger';
import * as store from '../../services/store';
import { issueCode } from '../../services/verification';
import type { BotCommand } from '../../types/command';

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('재인증')
    .setDescription('새 로블록스 계정으로 다시 인증합니다.')
    .addStringOption((option) =>
      option.setName('닉네임').setDescription('새 로블록스 닉네임').setRequired(true).setMaxLength(20),
    ),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;
    const guildId = interaction.guildId;
    if (!guildId) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const current = store.getVerified(interaction.user.id);
    if (!current) {
      await respondError(interaction, '아직 인증한 기록이 없습니다. `/인증 시작 닉네임` 으로 먼저 인증해 주세요.');
      return;
    }

    const username = interaction.options.getString('닉네임', true).trim();
    const outcome = await issueCode(interaction.user.id, username, guildId);

    if (!outcome.ok) {
      await respondError(interaction, outcome.message);
      return;
    }

    const expiresAt = Math.floor(outcome.expiresAt / 1000);

    const embed = new EmbedBuilder()
      .setTitle('재인증 시작')
      .setColor(COLORS.primary)
      .setDescription(
        [
          `현재 연결: **${current.robloxName}** (${current.robloxId})`,
          '',
          '새 계정의 프로필 소개에 아래 코드를 넣고 `/인증 확인` 을 실행해 주세요.',
          '```',
          outcome.code,
          '```',
          `-# 만료: <t:${expiresAt}:R>`,
        ].join('\n'),
      );

    await interaction.editReply({ embeds: [embed] });

    await logEvent(interaction.client, guildId, 'auth', {
      title: '🔄 재인증 시작',
      description: `${interaction.user.tag} 님이 새 계정으로 재인증을 시작했습니다.`,
      fields: [
        { name: '이전 계정', value: `${current.robloxName} (${current.robloxId})`, inline: true },
        { name: '새 계정', value: `${outcome.user.name} (${outcome.user.id})`, inline: true },
      ],
      color: COLORS.primary,
    });
  },
};

export default command;
