import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS, discordTime, formatNumber } from '../../lib/constants';
import { ensureGuild, respondError } from '../../lib/guards';
import { describeError, getUser, resolveUser } from '../../services/roblox';
import * as store from '../../services/store';
import type { BotCommand } from '../../types/command';

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('계정나이')
    .setDescription('로블록스 계정 생성일과 가입 경과 일수를 확인합니다.')
    .addStringOption((option) =>
      option.setName('닉네임').setDescription('로블록스 닉네임 (비우면 내 인증 계정)').setRequired(false).setMaxLength(20),
    ),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const input = (interaction.options.getString('닉네임') ?? '').trim();

    try {
      let user;
      if (input) {
        user = await resolveUser(input);
      } else {
        const link = store.getVerified(interaction.user.id);
        if (!link) {
          await respondError(interaction, '닉네임을 입력하거나 `/인증` 으로 계정을 먼저 연결해 주세요.');
          return;
        }
        user = await getUser(link.robloxId);
      }

      const created = user.created;
      if (!created || Number.isNaN(created.getTime())) {
        await respondError(interaction, '로블록스에서 계정 생성일을 읽지 못했습니다.');
        return;
      }

      const days = Math.max(0, Math.floor((Date.now() - created.getTime()) / 86_400_000));
      const years = (days / 365).toFixed(1);

      await interaction.editReply({
        embeds: [
          new EmbedBuilder()
            .setTitle(`${user.name} 계정 나이`)
            .setColor(days >= 365 ? COLORS.success : COLORS.info)
            .setDescription(
              `계정 생성: ${discordTime(created, 'D')}\n경과: **${formatNumber(days)}일** (약 ${years}년)`,
            )
            .addFields(
              { name: '생성일', value: created.toISOString().slice(0, 10), inline: true },
              { name: '신규 계정 기준', value: days < 30 ? '30일 미만 · 신규' : '30일 이상', inline: true },
            ),
        ],
      });
    } catch (error) {
      await respondError(interaction, describeError(error));
    }
  },
};

export default command;
