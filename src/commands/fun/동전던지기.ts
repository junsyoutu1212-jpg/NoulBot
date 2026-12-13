import { randomInt } from 'node:crypto';

import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS, formatNumber } from '../../lib/constants';
import { ensureGuild, respondError } from '../../lib/guards';
import { payout, placeBet, refundBet } from '../../services/economy';
import * as store from '../../services/store';
import type { BotCommand } from '../../types/command';

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('동전던지기')
    .setDescription('동전을 던집니다. (포인트 베팅 가능)')
    .addStringOption((option) =>
      option
        .setName('선택')
        .setDescription('앞면 또는 뒷면')
        .setRequired(false)
        .addChoices({ name: '앞면', value: '앞면' }, { name: '뒷면', value: '뒷면' }),
    )
    .addIntegerOption((option) =>
      option.setName('베팅').setDescription('걸 포인트 (기본 0)').setMinValue(0).setMaxValue(100000).setRequired(false),
    ),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;
    const guildId = interaction.guildId;
    if (!guildId) return;

    await interaction.deferReply();

    const choice = interaction.options.getString('선택');
    const bet = interaction.options.getInteger('베팅') ?? 0;

    if (bet > 0) {
      const placed = placeBet(guildId, interaction.user.id, bet);
      if (!placed.ok) {
        await respondError(interaction, placed.message ?? '베팅할 수 없습니다.');
        return;
      }
    }

    const result = randomInt(0, 2) === 0 ? '앞면' : '뒷면';
    const won = choice ? choice === result : null;
    const reward = won && bet > 0 ? bet * 2 : 0;

    // 선택 없이 걸었거나 맞힌 경우가 아니면 판돈을 돌려줍니다.
    if (won === null && bet > 0) refundBet(guildId, interaction.user.id, bet);
    if (reward > 0) payout(guildId, interaction.user.id, reward);

    const wallet = store.getWallet(guildId, interaction.user.id);

    const embed = new EmbedBuilder()
      .setTitle(`동전: ${result}`)
      .setColor(won === null ? COLORS.fun : won ? COLORS.success : COLORS.danger)
      .setDescription(
        choice
          ? `내 선택: **${choice}** → ${won ? '맞혔습니다! 🎉' : '틀렸습니다 😢'}`
          : '동전을 던졌습니다. (`선택` 을 넣으면 베팅 게임이 됩니다)',
      )
      .setFooter({
        text:
          bet > 0
            ? choice
              ? `${won ? `+${formatNumber(reward - bet)}P` : `-${formatNumber(bet)}P`} · 보유 ${formatNumber(wallet.points)}P`
              : `베팅 반환 (${formatNumber(bet)}P) · 보유 ${formatNumber(wallet.points)}P`
            : `보유 ${formatNumber(wallet.points)}P`,
      });

    await interaction.editReply({ embeds: [embed] });
  },
};

export default command;
