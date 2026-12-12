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
import { payout, placeBet } from '../../services/economy';
import * as store from '../../services/store';
import type { BotCommand } from '../../types/command';

const SUITS = ['♠', '♥', '♦', '♣'];
const RANKS: { label: string; value: number }[] = [
  { label: 'A', value: 11 },
  { label: '2', value: 2 },
  { label: '3', value: 3 },
  { label: '4', value: 4 },
  { label: '5', value: 5 },
  { label: '6', value: 6 },
  { label: '7', value: 7 },
  { label: '8', value: 8 },
  { label: '9', value: 9 },
  { label: '10', value: 10 },
  { label: 'J', value: 10 },
  { label: 'Q', value: 10 },
  { label: 'K', value: 10 },
];

function draw(): { text: string; value: number } {
  const suit = SUITS[randomInt(0, SUITS.length)] ?? '♠';
  const rank = RANKS[randomInt(0, RANKS.length)] ?? { label: 'A', value: 11 };
  return { text: `${rank.label}${suit}`, value: rank.value };
}

function total(cards: { value: number }[]): number {
  let sum = cards.reduce((acc, card) => acc + card.value, 0);
  let aces = cards.filter((card) => card.value === 11).length;

  while (sum > 21 && aces > 0) {
    sum -= 10;
    aces -= 1;
  }

  return sum;
}

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('블랙잭')
    .setDescription('봇과 블랙잭을 합니다. (포인트 베팅)')
    .addIntegerOption((option) =>
      option.setName('베팅').setDescription('걸 포인트').setRequired(true).setMinValue(1).setMaxValue(100000),
    ),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;
    const guildId = interaction.guildId;
    if (!guildId) return;

    await interaction.deferReply();

    const bet = interaction.options.getInteger('베팅', true);

    const placed = placeBet(guildId, interaction.user.id, bet);
    if (!placed.ok) {
      await respondError(interaction, placed.message ?? '베팅할 수 없습니다.');
      return;
    }

    const player = [draw(), draw()];
    const dealer = [draw(), draw()];

    const buttons = () =>
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder().setCustomId('bj_hit').setLabel('히트').setStyle(ButtonStyle.Primary),
        new ButtonBuilder().setCustomId('bj_stand').setLabel('스탠드').setStyle(ButtonStyle.Secondary),
      );

    const embed = (hideDealer: boolean, note?: string) =>
      new EmbedBuilder()
        .setTitle('블랙잭')
        .setColor(COLORS.fun)
        .addFields(
          { name: `내 패 (${total(player)})`, value: player.map((card) => card.text).join(' '), inline: true },
          {
            name: `딜러 패 (${hideDealer ? '?' : total(dealer)})`,
            value: dealer.map((card, index) => (hideDealer && index === 1 ? '❔' : card.text)).join(' '),
            inline: true,
          },
        )
        .setDescription(note ?? `베팅: ${formatNumber(bet)}P\n히트 또는 스탠드를 골라 주세요. (30초)`)
        .setFooter({ text: '21에 가까운 쪽이 이깁니다. 블랙잭은 2.5배' });

    const message = await interaction.editReply({ embeds: [embed(true)], components: [buttons()] });

    const finish = async (note: string, payoutAmount: number, color: number) => {
      if (payoutAmount > 0) payout(guildId, interaction.user.id, payoutAmount);
      const wallet = store.getWallet(guildId, interaction.user.id);

      await interaction.editReply({
        embeds: [
          embed(false, note).setColor(color).setFooter({
            text: `${payoutAmount > 0 ? `+${formatNumber(payoutAmount - bet)}P` : `-${formatNumber(bet)}P`} · 보유 ${formatNumber(wallet.points)}P`,
          }),
        ],
        components: [],
      });
    };

    const collector = message.createMessageComponentCollector({ time: 30_000 });

    collector.on('collect', async (button) => {
      if (button.user.id !== interaction.user.id) {
        await button.reply({ content: '이 게임은 명령을 실행한 사람만 할 수 있습니다.', flags: MessageFlags.Ephemeral });
        return;
      }

      if (button.customId === 'bj_hit') {
        player.push(draw());
        const playerTotal = total(player);

        if (playerTotal > 21) {
          collector.stop('bust');
          await button.update({
            embeds: [embed(false, `버스트! ${playerTotal} 로 21을 넘었습니다.`).setColor(COLORS.danger)],
            components: [],
          });
          await finish(`버스트! ${playerTotal} — 패배`, 0, COLORS.danger);
          return;
        }

        await button.update({ embeds: [embed(true)], components: [buttons()] });
        return;
      }

      collector.stop('stand');

      while (total(dealer) < 17) dealer.push(draw());

      const playerTotal = total(player);
      const dealerTotal = total(dealer);

      if (dealerTotal > 21 || playerTotal > dealerTotal) {
        const blackjack = player.length === 2 && playerTotal === 21;
        const amount = Math.floor(bet * (blackjack ? 2.5 : 2));
        await button.update({
          embeds: [embed(false, `승리! ${playerTotal} vs ${dealerTotal}`).setColor(COLORS.success)],
          components: [],
        });
        await finish(`승리! ${playerTotal} vs ${dealerTotal}${blackjack ? ' (블랙잭)' : ''}`, amount, COLORS.success);
        return;
      }

      if (playerTotal === dealerTotal) {
        await button.update({
          embeds: [embed(false, `무승부 ${playerTotal} vs ${dealerTotal}`).setColor(COLORS.warning)],
          components: [],
        });
        await finish(`무승부 ${playerTotal} vs ${dealerTotal}`, bet, COLORS.warning);
        return;
      }

      await button.update({
        embeds: [embed(false, `패배 ${playerTotal} vs ${dealerTotal}`).setColor(COLORS.danger)],
        components: [],
      });
      await finish(`패배 ${playerTotal} vs ${dealerTotal}`, 0, COLORS.danger);
    });

    collector.on('end', async (_collected, reason) => {
      if (reason === 'time') {
        await interaction
          .editReply({
            embeds: [embed(false, '시간이 끝나 게임이 종료되었습니다. (베팅은 돌려받습니다)').setColor(COLORS.warning)],
            components: [],
          })
          .catch(() => {});
        payout(guildId, interaction.user.id, bet);
      }
    });
  },
};

export default command;
