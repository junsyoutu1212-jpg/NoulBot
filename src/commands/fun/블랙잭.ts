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

interface Card {
  text: string;
  value: number;
}

function draw(): Card {
  const suit = SUITS[randomInt(0, SUITS.length)] ?? '♠';
  const rank = RANKS[randomInt(0, RANKS.length)] ?? { label: 'A', value: 11 };
  return { text: `${rank.label}${suit}`, value: rank.value };
}

/**
 * 카드 합계를 계산합니다. A 는 11 로 세다가 21 을 넘으면 1 로 낮춥니다.
 * (A 두 장 = 22 → 12, A + K = 21)
 */
export function total(cards: Card[]): number {
  let sum = cards.reduce((acc, card) => acc + card.value, 0);
  let aces = cards.filter((card) => card.value === 11).length;

  while (sum > 21 && aces > 0) {
    sum -= 10;
    aces -= 1;
  }

  return sum;
}

/** 첫 두 장으로 21 을 만든 자연 블랙잭인지 */
export function isNaturalBlackjack(cards: Card[]): boolean {
  return cards.length === 2 && total(cards) === 21;
}

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('블랙잭')
    .setDescription('봇과 블랙잭을 합니다. (포인트 베팅)')
    .addIntegerOption((option) =>
      option.setName('베팅').setDescription('걸 포인트').setRequired(true).setMinValue(1).setMaxValue(MAX_BET),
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

    const player: Card[] = [draw(), draw()];
    const dealer: Card[] = [draw(), draw()];

    // 정산은 한 번만. (버튼 처리와 시간 종료가 겹쳐도 포인트가 두 번 오가지 않게)
    let settled = false;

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

    const finish = async (
      note: string,
      payoutAmount: number,
      color: number,
      options: { refund?: boolean } = {},
    ) => {
      if (settled) return;
      settled = true;

      if (payoutAmount > 0) {
        // 판돈을 그대로 돌려주는 경우(무승부·시간 종료)에는 하루 베팅 한도도 되돌립니다.
        if (options.refund) refundBet(guildId, interaction.user.id, payoutAmount);
        else payout(guildId, interaction.user.id, payoutAmount);
      }
      const wallet = store.getWallet(guildId, interaction.user.id);

      await interaction
        .editReply({
          embeds: [
            embed(false, note).setColor(color).setFooter({
              text: `${payoutAmount > 0 ? `${payoutAmount - bet >= 0 ? '+' : ''}${formatNumber(payoutAmount - bet)}P` : `-${formatNumber(bet)}P`} · 보유 ${formatNumber(wallet.points)}P`,
            }),
          ],
          components: [],
        })
        .catch(() => {});
    };

    // 첫 두 장이 블랙잭(21)이면 히트할 수 없으므로 바로 정산합니다.
    // (지금까지는 자연 블랙잭에도 히트 버튼을 눌러 21을 넘겨 버릴 수 있었습니다.)
    const playerNatural = isNaturalBlackjack(player);
    const dealerNatural = isNaturalBlackjack(dealer);

    if (playerNatural || dealerNatural) {
      const playerTotal = total(player);
      const dealerTotal = total(dealer);

      if (playerNatural && dealerNatural) {
        await finish(`무승부 — 둘 다 블랙잭 (${playerTotal} vs ${dealerTotal})`, bet, COLORS.warning, { refund: true });
      } else if (playerNatural) {
        await finish(
          `블랙잭! ${playerTotal} vs ${dealerTotal}`,
          Math.floor(bet * 2.5),
          COLORS.success,
        );
      } else {
        await finish(`딜러 블랙잭 — 패배 (${playerTotal} vs ${dealerTotal})`, 0, COLORS.danger);
      }
      return;
    }

    const message = await interaction.editReply({ embeds: [embed(true)], components: [buttons()] });
    const collector = message.createMessageComponentCollector({ time: 30_000 });

    collector.on('collect', async (button) => {
      try {
        if (button.user.id !== interaction.user.id) {
          await button.reply({ content: '이 게임은 명령을 실행한 사람만 할 수 있습니다.', flags: MessageFlags.Ephemeral });
          return;
        }

        if (settled) return;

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

        // 스탠드: 딜러가 17 이상이 될 때까지 뽑습니다.
        collector.stop('stand');
        while (total(dealer) < 17) dealer.push(draw());

        const playerTotal = total(player);
        const dealerTotal = total(dealer);
        const playerNatural = isNaturalBlackjack(player);
        const dealerNatural = isNaturalBlackjack(dealer);

        // 양쪽 모두 자연 블랙잭이면 무승부입니다. (2.5배를 주면 안 됩니다)
        if (playerNatural && dealerNatural) {
          await button.update({
            embeds: [embed(false, `무승부! 둘 다 블랙잭 (${playerTotal} vs ${dealerTotal})`).setColor(COLORS.warning)],
            components: [],
          });
          await finish(`무승부 — 블랙잭 대 블랙잭`, bet, COLORS.warning, { refund: true });
          return;
        }

        if (dealerTotal > 21 || playerNatural || playerTotal > dealerTotal) {
          const amount = Math.floor(bet * (playerNatural ? 2.5 : 2));
          await button.update({
            embeds: [
              embed(false, `승리! ${playerTotal} vs ${dealerTotal}${playerNatural ? ' (블랙잭)' : ''}`).setColor(
                COLORS.success,
              ),
            ],
            components: [],
          });
          await finish(`승리! ${playerTotal} vs ${dealerTotal}${playerNatural ? ' (블랙잭)' : ''}`, amount, COLORS.success);
          return;
        }

        if (playerTotal === dealerTotal) {
          await button.update({
            embeds: [embed(false, `무승부 ${playerTotal} vs ${dealerTotal}`).setColor(COLORS.warning)],
            components: [],
          });
          await finish(`무승부 ${playerTotal} vs ${dealerTotal}`, bet, COLORS.warning, { refund: true });
          return;
        }

        await button.update({
          embeds: [embed(false, `패배 ${playerTotal} vs ${dealerTotal}`).setColor(COLORS.danger)],
          components: [],
        });
        await finish(`패배 ${playerTotal} vs ${dealerTotal}`, 0, COLORS.danger);
      } catch (error) {
        console.error('[블랙잭] 처리 실패:', error);

        // 게임이 끝나기 전에 오류가 났다면 베팅을 돌려줍니다.
        if (!settled) {
          settled = true;
          refundBet(guildId, interaction.user.id, bet);
        }
      }
    });

    collector.on('end', async (_collected, reason) => {
      if (reason !== 'time' || settled) return;

      await finish('시간이 끝나 게임이 종료되었습니다. (베팅은 돌려받습니다)', bet, COLORS.warning, { refund: true });
    });
  },
};

export default command;
