import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS, formatNumber } from '../../lib/constants';
import { ensureGuild } from '../../lib/guards';
import { buyItem } from '../../services/economy';
import { logEvent } from '../../services/logger';
import * as store from '../../services/store';
import type { BotCommand } from '../../types/command';

const PRICE = 300;

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('칭호뽑기')
    .setDescription(`포인트 ${PRICE}P 로 무작위 칭호를 뽑습니다.`),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;
    const guildId = interaction.guildId;
    if (!guildId) return;

    await interaction.deferReply();

    const result = buyItem(guildId, interaction.user.id, 'title_random');

    if (!result.ok) {
      await interaction.editReply({
        embeds: [new EmbedBuilder().setColor(COLORS.warning).setDescription(result.message)],
      });
      return;
    }

    const wallet = store.getWallet(guildId, interaction.user.id);

    const embed = new EmbedBuilder()
      .setTitle('칭호 뽑기')
      .setColor(COLORS.fun)
      .setDescription(`${result.message}\n\n지금 착용 중: 「${wallet.equippedTitle ?? '없음'}」`)
      .setFooter({ text: `보유 포인트: ${formatNumber(wallet.points)}P` });

    await interaction.editReply({ embeds: [embed] });

    await logEvent(interaction.client, guildId, 'shop', {
      title: '🎟️ 칭호 뽑기',
      description: `${interaction.user.tag} 님이 「${result.title ?? ''}」 칭호를 뽑았습니다.`,
      color: COLORS.fun,
    });
  },
};

export default command;
