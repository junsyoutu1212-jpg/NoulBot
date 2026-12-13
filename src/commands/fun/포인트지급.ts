import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS, formatNumber } from '../../lib/constants';
import { ensureGuild, ensureStaff, respondError } from '../../lib/guards';
import { grantPoints, MAX_GRANT } from '../../services/economy';
import { logEvent } from '../../services/logger';
import * as store from '../../services/store';
import type { BotCommand } from '../../types/command';

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('포인트지급')
    .setDescription('관리자가 유저에게 포인트를 지급하거나 회수합니다. (관리자)')
    .addUserOption((option) => option.setName('대상').setDescription('포인트를 줄 유저').setRequired(true))
    .addIntegerOption((option) =>
      option
        .setName('금액')
        .setDescription('지급할 포인트 (음수면 회수)')
        .setRequired(true)
        .setMinValue(-MAX_GRANT)
        .setMaxValue(MAX_GRANT),
    )
    .addStringOption((option) =>
      option.setName('사유').setDescription('지급·회수 사유 (기록용)').setRequired(false).setMaxLength(200),
    ),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;
    const guildId = interaction.guildId;
    if (!guildId) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    if (!(await ensureStaff(interaction))) return;

    const target = interaction.options.getUser('대상', true);
    const amount = interaction.options.getInteger('금액', true);
    const reason = (interaction.options.getString('사유') ?? '').trim();

    if (!target || target.bot) {
      await respondError(interaction, '유저를 지정해 주세요. (봇 계정은 제외)');
      return;
    }

    const result = grantPoints(guildId, target.id, amount);
    if (!result.ok) {
      await respondError(interaction, result.message ?? '포인트를 처리하지 못했습니다.');
      return;
    }

    const wallet = store.getWallet(guildId, target.id);
    const gave = amount > 0;

    await interaction.editReply({
      embeds: [
        new EmbedBuilder()
          .setTitle(gave ? '포인트 지급' : '포인트 회수')
          .setColor(gave ? COLORS.success : COLORS.warning)
          .setDescription(`<@${target.id}> 님에게 **${formatNumber(Math.abs(amount))}P** 를 ${gave ? '지급' : '회수'}했습니다.`)
          .addFields({ name: '현재 잔액', value: `${formatNumber(wallet.points)}P`, inline: true })
          .setFooter({ text: reason ? `사유: ${reason}` : `실행: ${interaction.user.tag}` }),
      ],
    });

    await logEvent(interaction.client, guildId, 'economy', {
      title: gave ? '🎁 포인트 지급' : '🧾 포인트 회수',
      description: `${interaction.user.tag} 님이 <@${target.id}> 님의 포인트를 ${gave ? '+' : '-'}${formatNumber(Math.abs(amount))}P 했습니다.`,
      fields: reason ? [{ name: '사유', value: reason, inline: false }] : [],
      color: gave ? COLORS.success : COLORS.warning,
    });
  },
};

export default command;
