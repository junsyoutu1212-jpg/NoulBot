import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS, formatNumber } from '../../lib/constants';
import { ensureGuild, respondError } from '../../lib/guards';
import { DAILY_TRANSFER_LIMIT, MAX_TRANSFER, MIN_TRANSFER, transferPoints } from '../../services/economy';
import { logEvent } from '../../services/logger';
import * as store from '../../services/store';
import type { BotCommand } from '../../types/command';

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('송금')
    .setDescription('다른 유저에게 포인트를 보냅니다.')
    .addUserOption((option) => option.setName('대상').setDescription('받을 디스코드 유저').setRequired(true))
    .addIntegerOption((option) =>
      option
        .setName('금액')
        .setDescription(`보낼 포인트 (${MIN_TRANSFER} ~ ${MAX_TRANSFER.toLocaleString('ko-KR')}P)`)
        .setRequired(true)
        .setMinValue(MIN_TRANSFER)
        .setMaxValue(MAX_TRANSFER),
    ),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;
    const guildId = interaction.guildId;
    if (!guildId) return;

    await interaction.deferReply();

    const target = interaction.options.getUser('대상', true);
    const amount = interaction.options.getInteger('금액', true);

    if (!target || target.bot) {
      await respondError(interaction, '봇에게는 송금할 수 없습니다. 유저를 지정해 주세요.');
      return;
    }

    if (target.id === interaction.user.id) {
      await respondError(interaction, '자신에게는 송금할 수 없습니다.');
      return;
    }

    const receiver = store.getVerified(target.id);
    if (!receiver) {
      await respondError(
        interaction,
        `${target} 님은 아직 계정을 인증하지 않았습니다. 송금은 인증된 유저에게만 보낼 수 있습니다.`,
      );
      return;
    }

    const result = transferPoints(guildId, interaction.user.id, target.id, amount);
    if (!result.ok) {
      await respondError(interaction, result.message ?? '송금하지 못했습니다.');
      return;
    }

    const wallet = result.wallet ?? store.getWallet(guildId, interaction.user.id);
    const sent = wallet.daily.sent;

    await interaction.editReply({
      embeds: [
        new EmbedBuilder()
          .setTitle('포인트 송금')
          .setColor(COLORS.economy)
          .setDescription(`${interaction.user} → ${target} **${formatNumber(amount)}P** 를 보냈습니다.`)
          .addFields(
            { name: '내 잔액', value: `${formatNumber(wallet.points)}P`, inline: true },
            {
              name: '오늘 보낸 금액',
              value: `${formatNumber(sent)}P / ${formatNumber(DAILY_TRANSFER_LIMIT)}P`,
              inline: true,
            },
          )
          .setFooter({ text: '어뷰징 방지를 위해 하루 송금 한도가 있습니다.' }),
      ],
    });

    await logEvent(interaction.client, guildId, 'economy', {
      title: '💸 송금',
      description: `${interaction.user.tag} → ${target.tag} ${amount}P`,
      color: COLORS.economy,
    });
  },
};

export default command;
