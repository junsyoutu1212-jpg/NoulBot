import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS, formatNumber, truncate } from '../../lib/constants';
import { ensureGuild } from '../../lib/guards';
import * as store from '../../services/store';
import type { BotCommand } from '../../types/command';

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('명예의전당')
    .setDescription('포인트가 많은 멤버 순위를 보여줍니다.'),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;
    const guildId = interaction.guildId;
    if (!guildId) return;

    await interaction.deferReply();

    const top = store.getTopWallets(guildId, 10);

    const embed = new EmbedBuilder()
      .setTitle('🏆 명예의 전당')
      .setColor(COLORS.economy)
      .setDescription(
        truncate(
        top.length
          ? top
              .map((wallet, index) => {
                const medal = ['🥇', '🥈', '🥉'][index] ?? `${index + 1}.`;
                const title = wallet.equippedTitle ? ` 「${wallet.equippedTitle}」` : '';
                // 명예의 휘장(상점 아이템)을 가진 멤버는 이름 옆에 표식을 붙입니다.
                const badge = (wallet.inventory.name_badge ?? 0) > 0 ? ' 🎖️' : '';
                return `${medal} <@${wallet.userId}>${title}${badge} — ${formatNumber(wallet.points)}P`;
              })
              .join('\n')
          : '아직 포인트를 모은 멤버가 없습니다. `/출석체크` 로 시작해 보세요!',
        4000,
        ),
      )
      .setFooter({ text: '채팅·출석·게임으로 포인트를 모을 수 있습니다.' });

    await interaction.editReply({ embeds: [embed] });
  },
};

export default command;
