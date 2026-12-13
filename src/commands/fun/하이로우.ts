import { randomInt } from 'node:crypto';

import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS, formatNumber } from '../../lib/constants';
import { ensureGuild, respondError } from '../../lib/guards';
import { MAX_BET, payout, placeBet, refundBet } from '../../services/economy';
import * as store from '../../services/store';
import type { BotCommand } from '../../types/command';

const CARD_LABELS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

export function cardLabel(value: number): string {
  const index = Math.max(1, Math.min(13, Math.trunc(value))) - 1;
  return CARD_LABELS[index] ?? '?';
}

/** 다음 카드가 높은지(1) 같은지(0) 낮은지(-1) */
export function compareCards(current: number, next: number): -1 | 0 | 1 {
  if (next > current) return 1;
  if (next === current) return 0;
  return -1;
}

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('하이로우')
    .setDescription('다음 카드가 높을지 낮을지 맞히는 포인트 게임입니다.')
    .addStringOption((option) =>
      option
        .setName('예상')
        .setDescription('다음 카드가 높을지 낮을지')
        .setRequired(true)
        .addChoices({ name: '높음', value: '높음' }, { name: '낮음', value: '낮음' }),
    )
    .addIntegerOption((option) =>
      option.setName('베팅').setDescription('걸 포인트').setRequired(true).setMinValue(1).setMaxValue(MAX_BET),
    ),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;
    const guildId = interaction.guildId;
    if (!guildId) return;

    await interaction.deferReply();

    const guess = interaction.options.getString('예상', true);
    const bet = interaction.options.getInteger('베팅', true);

    const placed = placeBet(guildId, interaction.user.id, bet);
    if (!placed.ok) {
      await respondError(interaction, placed.message ?? '베팅할 수 없습니다.');
      return;
    }

    const current = randomInt(1, 14);
    const next = randomInt(1, 14);
    const diff = compareCards(current, next);

    // 같은 숫자면 무승부로 베팅금을 돌려줍니다. (하루 베팅 한도도 함께 되돌림)
    if (diff === 0) {
      refundBet(guildId, interaction.user.id, bet);
    } else {
      const won = (diff > 0 && guess === '높음') || (diff < 0 && guess === '낮음');
      if (won) payout(guildId, interaction.user.id, bet * 2);
    }

    const wallet = store.getWallet(guildId, interaction.user.id);
    const resultText = diff === 0 ? '무승부 — 베팅금을 돌려받았습니다.' : diff > 0 ? '높음' : '낮음';
    const won = diff === 0 ? null : (diff > 0 && guess === '높음') || (diff < 0 && guess === '낮음');
    const delta = won === true ? bet : won === false ? -bet : 0;

    await interaction.editReply({
      embeds: [
        new EmbedBuilder()
          .setTitle('하이로우')
          .setColor(won === null ? COLORS.warning : won ? COLORS.success : COLORS.danger)
          .addFields(
            { name: '현재 카드', value: cardLabel(current), inline: true },
            { name: '다음 카드', value: cardLabel(next), inline: true },
            { name: '결과', value: resultText, inline: true },
          )
          .setDescription(
            won === null
              ? `나의 예상: **${guess}** → 무승부`
              : `나의 예상: **${guess}** → ${won ? '승리! 🎉' : '패배 😢'}`,
          )
          .setFooter({
            text: `${delta > 0 ? '+' : ''}${formatNumber(delta)}P · 보유 ${formatNumber(wallet.points)}P`,
          }),
      ],
    });
  },
};

export default command;
