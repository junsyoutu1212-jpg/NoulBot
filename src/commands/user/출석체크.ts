import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS, formatNumber } from '../../lib/constants';
import { ensureGuild } from '../../lib/guards';
import { logEvent } from '../../services/logger';
import * as store from '../../services/store';
import type { BotCommand } from '../../types/command';

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('출석체크')
    .setDescription('하루 한 번 출석하고 포인트를 받습니다.'),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;
    const guildId = interaction.guildId;
    if (!guildId) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const { wallet, reward, streak } = store.checkIn(guildId, interaction.user.id);

    if (reward === 0) {
      await interaction.editReply({
        embeds: [
          new EmbedBuilder()
            .setColor(COLORS.warning)
            .setDescription(`오늘은 이미 출석했습니다. 내일 다시 만나요! (연속 ${streak}일, ${formatNumber(wallet.points)}P)`),
        ],
      });
      return;
    }

    const embed = new EmbedBuilder()
      .setTitle('출석 체크')
      .setColor(COLORS.economy)
      .setDescription(
        `${interaction.user} 님, **${streak}일 연속 출석**입니다!\n보상 **${formatNumber(reward)}P** 를 받았습니다.`,
      )
      .addFields({ name: '보유 포인트', value: `${formatNumber(wallet.points)}P`, inline: true });

    await interaction.editReply({ embeds: [embed] });

    await logEvent(interaction.client, guildId, 'economy', {
      title: '📅 출석 체크',
      description: `${interaction.user.tag} 님이 ${streak}일 연속 출석으로 ${reward}P 를 받았습니다.`,
      color: COLORS.economy,
    });
  },
};

export default command;
