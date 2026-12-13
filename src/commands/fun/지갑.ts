import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS, formatNumber, truncate } from '../../lib/constants';
import { ensureGuild } from '../../lib/guards';
import * as store from '../../services/store';
import type { BotCommand } from '../../types/command';

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('지갑')
    .setDescription('내 포인트·출석·칭호를 확인합니다.'),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;
    const guildId = interaction.guildId;
    if (!guildId) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const wallet = store.getWallet(guildId, interaction.user.id);
    const items = Object.entries(wallet.inventory).filter(([, count]) => count > 0);
    const { antiAbuse } = store.getGuild(guildId);
    const todayBet = store.getBetTotal(guildId, interaction.user.id);

    const embed = new EmbedBuilder()
      .setTitle(`${interaction.user.displayName} 의 지갑`)
      .setColor(COLORS.economy)
      .addFields(
        { name: '포인트', value: `${formatNumber(wallet.points)}P`, inline: true },
        { name: '연속 출석', value: `${wallet.streak}일`, inline: true },
        { name: '메시지', value: `${formatNumber(wallet.messages)}개`, inline: true },
        { name: '착용 칭호', value: wallet.equippedTitle ? `「${wallet.equippedTitle}」` : '없음', inline: true },
        {
          name: '오늘 베팅',
          value: `${formatNumber(todayBet)}P${antiAbuse.betDailyLimit ? ` / ${formatNumber(antiAbuse.betDailyLimit)}P` : ''}`,
          inline: true,
        },
        {
          name: '가방',
          value: items.length ? truncate(items.map(([id, count]) => `${id} ×${count}`).join(', ')) : '비어 있음',
          inline: true,
        },
      )
      .setFooter({ text: '포인트는 채팅·출석·게임으로 모을 수 있습니다.' });

    await interaction.editReply({ embeds: [embed] });
  },
};

export default command;
