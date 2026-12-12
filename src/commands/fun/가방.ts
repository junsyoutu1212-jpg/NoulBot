import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS } from '../../lib/constants';
import { ensureGuild } from '../../lib/guards';
import * as store from '../../services/store';
import type { BotCommand } from '../../types/command';

const command: BotCommand = {
  data: new SlashCommandBuilder().setName('가방').setDescription('내가 가진 아이템을 확인합니다.'),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;
    const guildId = interaction.guildId;
    if (!guildId) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const wallet = store.getWallet(guildId, interaction.user.id);
    const items = store.getShopItems(guildId);
    const entries = Object.entries(wallet.inventory).filter(([, count]) => count > 0);

    const lines = entries.map(([id, count]) => {
      const item = items.find((entry) => entry.id === id);
      return `• **${item?.name ?? id}** ×${count} — ${item?.description ?? '설명 없음'}`;
    });

    const embed = new EmbedBuilder()
      .setTitle(`${interaction.user.displayName} 의 가방`)
      .setColor(COLORS.economy)
      .setDescription(lines.length ? lines.join('\n').slice(0, 4000) : '가방이 비어 있습니다. `/상점` 에서 아이템을 사 보세요.')
      .setFooter({ text: `아이템 ${entries.length}종 · 보유 칭호 ${wallet.titles.length}개` });

    await interaction.editReply({ embeds: [embed] });
  },
};

export default command;
