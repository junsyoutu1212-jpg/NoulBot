import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS, formatNumber, truncate } from '../../lib/constants';
import { levelFromXp } from '../../lib/level';
import { ensureGuild } from '../../lib/guards';
import * as store from '../../services/store';
import type { BotCommand } from '../../types/command';

const MEDALS = ['🥇', '🥈', '🥉'];

const command: BotCommand = {
  data: new SlashCommandBuilder().setName('레벨랭킹').setDescription('서버 활동 레벨 순위 TOP 10 을 보여줍니다.'),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;
    const guildId = interaction.guildId;
    if (!guildId) return;

    await interaction.deferReply();

    const ranked = store
      .listWallets(guildId)
      .filter((wallet) => wallet.xp > 0)
      .sort((a, b) => b.xp - a.xp)
      .slice(0, 10);

    if (!ranked.length) {
      await interaction.editReply({
        embeds: [
          new EmbedBuilder()
            .setColor(COLORS.warning)
            .setDescription('아직 활동 기록이 없습니다. 채팅·출석·미니게임으로 경험치를 쌓아 보세요.'),
        ],
      });
      return;
    }

    const lines = ranked.map((wallet, index) => {
      const medal = MEDALS[index] ?? `${index + 1}.`;
      return `${medal} <@${wallet.userId}> — **Lv.${levelFromXp(wallet.xp)}** (${formatNumber(wallet.xp)}XP)`;
    });

    const mine = store.getWallet(guildId, interaction.user.id);
    const myRank = store
      .listWallets(guildId)
      .filter((wallet) => wallet.xp > mine.xp)
      .length;

    await interaction.editReply({
      embeds: [
        new EmbedBuilder()
          .setTitle('활동 레벨 랭킹')
          .setColor(COLORS.economy)
          .setDescription(truncate(lines.join('\n'), 4000))
          .setFooter({
            text: `내 순위: ${myRank + 1}위 · Lv.${levelFromXp(mine.xp)} (${formatNumber(mine.xp)}XP)`,
          }),
      ],
    });
  },
};

export default command;
