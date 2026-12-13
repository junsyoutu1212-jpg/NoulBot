import { randomInt } from 'node:crypto';

import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS, formatNumber, todayKey, truncate } from '../../lib/constants';
import { ensureGuild, respondError } from '../../lib/guards';
import { payout } from '../../services/economy';
import * as store from '../../services/store';
import type { BotCommand } from '../../types/command';

/** 한 장 가격 */
export const TICKET_PRICE = 100;
/** 한 번에 살 수 있는 최대 장수 */
export const MAX_TICKETS = 5;
/** 당첨 번호 자릿수 */
const DIGITS = 3;

/** 당첨금 (맞힌 자릿수) */
export const PRIZES: Record<number, number> = {
  3: 5_000,
  2: 500,
  1: 50,
};

/** 같은 날 같은 서버에서는 항상 같은 당첨 번호가 나오게 하는 해시 (FNV-1a) */
function hash(text: string): number {
  let value = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    value ^= text.charCodeAt(i);
    value = Math.imul(value, 0x01000193) >>> 0;
  }
  return value >>> 0;
}

/** 오늘의 당첨 번호 (예: [4, 1, 7]) */
export function dailyWinningNumbers(guildId: string, dateKey = todayKey()): number[] {
  let seed = hash(`${guildId}:${dateKey}`);
  const numbers: number[] = [];
  for (let i = 0; i < DIGITS; i += 1) {
    numbers.push(seed % 10);
    seed = Math.floor(seed / 10) + hash(`${seed}:${i}`);
  }
  return numbers;
}

/** 산 번호와 당첨 번호가 자리까지 맞는 개수 */
export function countMatches(ticket: number[], winning: number[]): number {
  let matches = 0;
  for (let i = 0; i < DIGITS; i += 1) {
    if (ticket[i] === winning[i]) matches += 1;
  }
  return matches;
}

export function prizeFor(matches: number): number {
  return PRIZES[matches] ?? 0;
}

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('복권')
    .setDescription(`${TICKET_PRICE}P 로 복권을 사서 오늘의 당첨 번호와 맞혀 봅니다.`)
    .addIntegerOption((option) =>
      option
        .setName('개수')
        .setDescription(`살 장수 (1~${MAX_TICKETS}, 기본 1)`)
        .setRequired(false)
        .setMinValue(1)
        .setMaxValue(MAX_TICKETS),
    ),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;
    const guildId = interaction.guildId;
    if (!guildId) return;

    await interaction.deferReply();

    const count = interaction.options.getInteger('개수') ?? 1;
    const cost = count * TICKET_PRICE;

    if (!store.spendPoints(guildId, interaction.user.id, cost)) {
      await respondError(
        interaction,
        `포인트가 부족합니다. (필요: ${formatNumber(cost)}P, 보유: ${formatNumber(store.getWallet(guildId, interaction.user.id).points)}P)`,
      );
      return;
    }

    store.recordGame(guildId, interaction.user.id);

    const winning = dailyWinningNumbers(guildId);
    const tickets: number[][] = [];
    let totalPrize = 0;

    for (let i = 0; i < count; i += 1) {
      const ticket = [randomInt(0, 10), randomInt(0, 10), randomInt(0, 10)];
      tickets.push(ticket);
      totalPrize += prizeFor(countMatches(ticket, winning));
    }

    if (totalPrize > 0) payout(guildId, interaction.user.id, totalPrize);

    const wallet = store.getWallet(guildId, interaction.user.id);
    const lines = tickets.map((ticket, index) => {
      const matches = countMatches(ticket, winning);
      const prize = prizeFor(matches);
      return `${index + 1}. \`${ticket.join(' ')}\` — ${matches}개 일치 ${prize ? `· **+${formatNumber(prize)}P**` : '· 꽝'}`;
    });

    await interaction.editReply({
      embeds: [
        new EmbedBuilder()
          .setTitle('🎟️ 복권')
          .setColor(totalPrize > 0 ? COLORS.success : COLORS.warning)
          .setDescription(
            truncate(
              [
                `오늘의 당첨 번호: **${winning.join(' ')}**`,
                '',
                ...lines,
                '',
                totalPrize > 0 ? `당첨금 **${formatNumber(totalPrize)}P** 를 받았습니다!` : '아쉽지만 꽝입니다. 내일 다시 도전!',
              ].join('\n'),
              4000,
            ),
          )
          .setFooter({
            text: `${count}장 구매 (-${formatNumber(cost)}P) · 보유 ${formatNumber(wallet.points)}P · 자리까지 맞아야 당첨`,
          }),
      ],
    });
  },
};

export default command;
