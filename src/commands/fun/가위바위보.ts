import { randomInt } from 'node:crypto';

import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS, formatNumber } from '../../lib/constants';
import { ensureGuild, respondError } from '../../lib/guards';
import { payout, placeBet, refundBet } from '../../services/economy';
import * as store from '../../services/store';
import type { BotCommand } from '../../types/command';

const HANDS = ['가위', '바위', '보'] as const;
type Hand = (typeof HANDS)[number];

const BEATS: Record<Hand, Hand> = { 가위: '보', 바위: '가위', 보: '바위' };

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('가위바위보')
    .setDescription('봇과 가위바위보를 합니다. (포인트 베팅 가능)')
    .addStringOption((option) =>
      option
        .setName('선택')
        .setDescription('낼 손')
        .setRequired(true)
        .addChoices({ name: '가위', value: '가위' }, { name: '바위', value: '바위' }, { name: '보', value: '보' }),
    )
    .addIntegerOption((option) =>
      option.setName('베팅').setDescription('걸 포인트 (기본 0)').setMinValue(0).setMaxValue(100000).setRequired(false),
    ),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;
    const guildId = interaction.guildId;
    if (!guildId) return;

    await interaction.deferReply();

    const mine = interaction.options.getString('선택', true) as Hand;
    const bet = interaction.options.getInteger('베팅') ?? 0;

    if (bet > 0) {
      const placed = placeBet(guildId, interaction.user.id, bet);
      if (!placed.ok) {
        await respondError(interaction, placed.message ?? '베팅할 수 없습니다.');
        return;
      }
    }

    const botHand = HANDS[randomInt(0, HANDS.length)] ?? '바위';
    const outcome = mine === botHand ? 'tie' : BEATS[mine] === botHand ? 'win' : 'lose';

    let reward = 0;
    if (outcome === 'win' && bet > 0) reward = bet * 2;
    if (outcome === 'tie' && bet > 0) refundBet(guildId, interaction.user.id, bet);
    if (reward > 0) payout(guildId, interaction.user.id, reward);

    const wallet = store.getWallet(guildId, interaction.user.id);
    const label = outcome === 'win' ? '승리! 🎉' : outcome === 'tie' ? '무승부 🤝' : '패배 😢';

    const embed = new EmbedBuilder()
      .setTitle(`가위바위보 — ${label}`)
      .setColor(outcome === 'win' ? COLORS.success : outcome === 'tie' ? COLORS.warning : COLORS.danger)
      .addFields(
        { name: '내 선택', value: mine, inline: true },
        { name: '봇 선택', value: botHand, inline: true },
        { name: '베팅', value: bet ? `${formatNumber(bet)}P` : '없음', inline: true },
      )
      .setFooter({
        text:
          bet === 0
            ? '베팅 없이 즐긴 판입니다.'
            : `${outcome === 'win' ? `+${formatNumber(reward)}P` : outcome === 'tie' ? '베팅 반환' : `-${formatNumber(bet)}P`} · 보유 ${formatNumber(wallet.points)}P`,
      });

    await interaction.editReply({ embeds: [embed] });
  },
};

export default command;
