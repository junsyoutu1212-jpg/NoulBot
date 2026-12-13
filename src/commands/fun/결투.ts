import { randomInt } from 'node:crypto';

import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  MessageFlags,
  SlashCommandBuilder,
} from 'discord.js';

import { COLORS, formatNumber } from '../../lib/constants';
import { ensureGuild, respondError } from '../../lib/guards';
import { MAX_BET, payout, placeBet, refundBet } from '../../services/economy';
import * as store from '../../services/store';
import type { BotCommand } from '../../types/command';

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('결투')
    .setDescription('다른 유저에게 포인트를 걸고 1:1 대결을 신청합니다.')
    .addUserOption((option) => option.setName('대상').setDescription('대결 상대').setRequired(true))
    .addIntegerOption((option) =>
      option.setName('베팅').setDescription('양쪽이 거는 포인트').setRequired(true).setMinValue(1).setMaxValue(MAX_BET),
    ),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;
    const guildId = interaction.guildId;
    if (!guildId) return;

    await interaction.deferReply();

    const target = interaction.options.getUser('대상', true);
    const bet = interaction.options.getInteger('베팅', true);

    if (!target || target.bot) {
      await respondError(interaction, '봇과는 결투할 수 없습니다. 유저를 지정해 주세요.');
      return;
    }
    if (target.id === interaction.user.id) {
      await respondError(interaction, '자신과는 결투할 수 없습니다.');
      return;
    }

    const challengerWallet = store.getWallet(guildId, interaction.user.id);
    const targetWallet = store.getWallet(guildId, target.id);

    if (challengerWallet.points < bet) {
      await respondError(interaction, `포인트가 부족합니다. (필요: ${formatNumber(bet)}P, 보유: ${formatNumber(challengerWallet.points)}P)`);
      return;
    }
    if (targetWallet.points < bet) {
      await respondError(interaction, `${target} 님의 포인트가 부족합니다. (보유: ${formatNumber(targetWallet.points)}P)`);
      return;
    }

    let settled = false;

    const buttons = (disabled = false) =>
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId('duel_accept')
          .setLabel('수락')
          .setStyle(ButtonStyle.Success)
          .setDisabled(disabled),
        new ButtonBuilder()
          .setCustomId('duel_decline')
          .setLabel('거절')
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(disabled),
      );

    const base = new EmbedBuilder()
      .setTitle('⚔️ 1:1 결투 신청')
      .setColor(COLORS.warning)
      .setDescription(
        `${interaction.user} 님이 ${target} 님에게 결투를 신청했습니다.\n베팅: **${formatNumber(bet)}P** (양쪽 동일)\n\n${target} 님, 30초 안에 수락해 주세요.`,
      )
      .setFooter({ text: '수락하면 양쪽 포인트가 걸리고, 이긴 쪽이 2배를 가져갑니다.' });

    const message = await interaction.editReply({ embeds: [base], components: [buttons()] });
    const collector = message.createMessageComponentCollector({ time: 30_000 });

    collector.on('collect', async (button) => {
      try {
        if (button.user.id !== target.id) {
          await button.reply({ content: '이 결투는 신청받은 사람만 수락할 수 있습니다.', flags: MessageFlags.Ephemeral });
          return;
        }

        if (settled) return;

        if (button.customId === 'duel_decline') {
          settled = true;
          collector.stop('decline');

          await button.update({
            embeds: [base.setColor(COLORS.danger).setDescription(`${target} 님이 결투를 거절했습니다.`)],
            components: [buttons(true)],
          });
          return;
        }

        // 수락: 이때 양쪽 포인트를 실제로 차감합니다.
        const challengerBet = placeBet(guildId, interaction.user.id, bet);
        if (!challengerBet.ok) {
          settled = true;
          collector.stop('failed');
          await button.update({
            embeds: [base.setColor(COLORS.danger).setDescription(`신청자의 베팅이 실패했습니다: ${challengerBet.message ?? ''}`)],
            components: [buttons(true)],
          });
          return;
        }

        const targetBet = placeBet(guildId, target.id, bet);
        if (!targetBet.ok) {
          // 상대 베팅이 실패하면 신청자 베팅을 돌려줍니다. (하루 베팅 한도도 함께 되돌림)
          refundBet(guildId, interaction.user.id, bet);
          settled = true;
          collector.stop('failed');
          await button.update({
            embeds: [base.setColor(COLORS.danger).setDescription(`상대의 베팅이 실패했습니다: ${targetBet.message ?? ''}`)],
            components: [buttons(true)],
          });
          return;
        }

        settled = true;
        collector.stop('resolved');

        store.recordGame(guildId, interaction.user.id);
        store.recordGame(guildId, target.id);

        const challengerWins = randomInt(0, 2) === 0;
        const winner = challengerWins ? interaction.user : target;
        payout(guildId, winner.id, bet * 2);

        const wallet = store.getWallet(guildId, interaction.user.id);

        await button.update({
          embeds: [
            base
              .setColor(COLORS.success)
              .setDescription(
                `⚔️ **${winner.displayName}** 님이 승리했습니다!\n상금 **${formatNumber(bet * 2)}P** 를 가져갑니다.`,
              )
              .setFooter({ text: `내 잔액: ${formatNumber(wallet.points)}P` }),
          ],
          components: [buttons(true)],
        });
      } catch (error) {
        console.error('[결투] 처리 실패:', error);

        if (!settled) {
          settled = true;
          refundBet(guildId, interaction.user.id, bet);
        }
      }
    });

    collector.on('end', async (_collected, reason) => {
      if (reason !== 'time' || settled) return;

      await interaction
        .editReply({
          embeds: [base.setColor(COLORS.warning).setDescription('시간이 끝나 결투가 취소되었습니다. (포인트는 그대로입니다)')],
          components: [buttons(true)],
        })
        .catch(() => {});
    });
  },
};

export default command;
