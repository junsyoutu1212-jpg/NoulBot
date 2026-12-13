import { randomInt } from 'node:crypto';

import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS, formatNumber } from '../../lib/constants';
import { ensureGuild, respondError } from '../../lib/guards';
import { MAX_BET, payout, placeBet } from '../../services/economy';
import * as store from '../../services/store';
import type { BotCommand } from '../../types/command';

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('홀짝')
    .setDescription('0~99 숫자의 홀/짝을 맞히는 포인트 게임입니다.')
    .addStringOption((option) =>
      option
        .setName('선택')
        .setDescription('홀 또는 짝')
        .setRequired(true)
        .addChoices({ name: '홀', value: '홀' }, { name: '짝', value: '짝' }),
    )
    .addIntegerOption((option) =>
      option.setName('베팅').setDescription('걸 포인트').setRequired(true).setMinValue(1).setMaxValue(MAX_BET),
    ),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;
    const guildId = interaction.guildId;
    if (!guildId) return;

    await interaction.deferReply();

    const choice = interaction.options.getString('선택', true);
    const bet = interaction.options.getInteger('베팅', true);

    const placed = placeBet(guildId, interaction.user.id, bet);
    if (!placed.ok) {
      await respondError(interaction, placed.message ?? '베팅할 수 없습니다.');
      return;
    }

    const number = randomInt(0, 100);
    const parity = number % 2 === 0 ? '짝' : '홀';
    const won = parity === choice;

    // 이기면 2배(베팅금 포함)를 돌려받고, 지면 잃습니다. 무승부는 없습니다.
    if (won) payout(guildId, interaction.user.id, bet * 2);

    const wallet = store.getWallet(guildId, interaction.user.id);

    await interaction.editReply({
      embeds: [
        new EmbedBuilder()
          .setTitle(`홀짝 — ${number}`)
          .setColor(won ? COLORS.success : COLORS.danger)
          .setDescription(`나: **${choice}** · 결과: **${parity}** → ${won ? '승리! 🎉' : '패배 😢'}`)
          .setFooter({
            text: `${won ? `+${formatNumber(bet)}P` : `-${formatNumber(bet)}P`} · 보유 ${formatNumber(wallet.points)}P`,
          }),
      ],
    });
  },
};

export default command;
