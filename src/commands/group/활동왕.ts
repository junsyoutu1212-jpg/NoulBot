import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS, formatNumber, truncate } from '../../lib/constants';
import { ensureGuild } from '../../lib/guards';
import * as store from '../../services/store';
import type { BotCommand } from '../../types/command';

/** 주간 점수: 대화 1점, 출석 3점, 게임 2점, 100P 당 1점 */
export function activityScore(stats: store.WeeklyStats): number {
  const messages = Number.isFinite(stats.messages) ? stats.messages : 0;
  const games = Number.isFinite(stats.games) ? stats.games : 0;
  const checkIns = Number.isFinite(stats.checkIns) ? stats.checkIns : 0;
  const earned = Number.isFinite(stats.earned) ? stats.earned : 0;

  return messages * 1 + checkIns * 3 + games * 2 + Math.floor(earned / 100);
}

const MEDALS = ['🥇', '🥈', '🥉'];

const command: BotCommand = {
  data: new SlashCommandBuilder().setName('활동왕').setDescription('이번 주 채팅·출석·포인트 활동 순위 TOP 10 을 보여줍니다.'),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;
    const guildId = interaction.guildId;
    if (!guildId) return;

    await interaction.deferReply();

    const wallets = store.listWallets(guildId);
    const ranked = wallets
      .map((wallet) => ({ wallet, score: activityScore(wallet.weekly) }))
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 10);

    if (!ranked.length) {
      await interaction.editReply({
        embeds: [
          new EmbedBuilder()
            .setColor(COLORS.warning)
            .setDescription('이번 주 활동 기록이 아직 없습니다. 채팅·출석·미니게임을 즐기면 순위가 쌓입니다.'),
        ],
      });
      return;
    }

    const lines = ranked.map((entry, index) => {
      const medal = MEDALS[index] ?? `${index + 1}.`;
      const weekly = entry.wallet.weekly;
      return `${medal} <@${entry.wallet.userId}> — **${formatNumber(entry.score)}점** (대화 ${formatNumber(weekly.messages)} · 출석 ${weekly.checkIns} · 게임 ${formatNumber(weekly.games)})`;
    });

    await interaction.editReply({
      embeds: [
        new EmbedBuilder()
          .setTitle('이번 주 활동왕')
          .setColor(COLORS.economy)
          .setDescription(truncate(lines.join('\n'), 4000))
          .setFooter({ text: `참가 ${formatNumber(wallets.length)}명 · 점수 = 대화1 + 출석3 + 게임2 + 100P당1` }),
      ],
    });
  },
};

export default command;
