import { randomInt } from 'node:crypto';

import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS, formatNumber } from '../../lib/constants';
import { ensureGuild, respondError } from '../../lib/guards';
import { consumeItem, payout, placeBet } from '../../services/economy';
import * as store from '../../services/store';
import type { BotCommand } from '../../types/command';

const SYMBOLS = ['🍒', '🍋', '🔔', '💎', '7️⃣'];

function spin(): string[] {
  return Array.from({ length: 3 }, () => SYMBOLS[randomInt(0, SYMBOLS.length)] ?? '🍒');
}

function payoutRate(reels: string[]): number {
  const [a, b, c] = reels;
  if (a && a === b && b === c) return a === '7️⃣' ? 10 : 5;
  if (a === b || b === c || a === c) return 1.5;
  return 0;
}

/** 같은 그림 3개/2개에 따른 배율 (테스트·표시용 공개) */
export { payoutRate };

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('슬롯머신')
    .setDescription('포인트를 걸고 슬롯머신을 돌립니다.')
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

    let reels = spin();
    let usedCharm = false;

    if (payoutRate(reels) === 0 && consumeItem(guildId, interaction.user.id, 'lucky_charm')) {
      usedCharm = true;
      reels = spin();
    }

    const rate = payoutRate(reels);
    const reward = Math.floor(bet * rate);
    if (reward > 0) payout(guildId, interaction.user.id, reward);

    const wallet = store.getWallet(guildId, interaction.user.id);
    const net = reward - bet;

    const embed = new EmbedBuilder()
      .setTitle('슬롯머신')
      .setColor(rate >= 5 ? COLORS.success : rate > 0 ? COLORS.warning : COLORS.danger)
      .setDescription(`## ${reels.join(' | ')}`)
      .addFields(
        { name: '베팅', value: `${formatNumber(bet)}P`, inline: true },
        { name: '결과', value: net > 0 ? `+${formatNumber(net)}P` : net === 0 ? '본전' : `${formatNumber(net)}P`, inline: true },
        { name: '보유', value: `${formatNumber(wallet.points)}P`, inline: true },
      )
      .setFooter({
        text: usedCharm
          ? '행운의 부적을 사용해 한 번 더 돌렸습니다.'
          : '같은 그림 3개: 5배(7️⃣는 10배) · 2개: 1.5배',
      });

    await interaction.editReply({ embeds: [embed] });
  },
};

export default command;
