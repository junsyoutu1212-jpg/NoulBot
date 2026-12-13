import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS, formatNumber, truncate } from '../../lib/constants';
import { ensureGuild } from '../../lib/guards';
import { FISH_TABLE, RARITY_LABELS, sortedFish } from '../../lib/fishing';
import * as store from '../../services/store';
import type { BotCommand } from '../../types/command';

const command: BotCommand = {
  data: new SlashCommandBuilder().setName('도감').setDescription('낚시로 모은 수집품 도감을 확인합니다.'),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;
    const guildId = interaction.guildId;
    if (!guildId) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const wallet = store.getWallet(guildId, interaction.user.id);
    const owned = wallet.collection;
    const found = Object.keys(owned).length;

    const lines = sortedFish().map((fish) => {
      const count = owned[fish.id] ?? 0;
      const name = count ? `**${fish.name}** ×${formatNumber(count)}` : '???';
      return `${count ? fish.emoji : '❔'} ${name} — ${RARITY_LABELS[fish.rarity]}`;
    });

    await interaction.editReply({
      embeds: [
        new EmbedBuilder()
          .setTitle(`${interaction.user.displayName} 님의 낚시 도감`)
          .setColor(COLORS.info)
          .setDescription(truncate(lines.join('\n'), 4000))
          .setFooter({
            text: `수집 ${found}/${FISH_TABLE.length}종 (${Math.round((found / FISH_TABLE.length) * 100)}%) · /낚시 로 수집`,
          }),
      ],
    });
  },
};

export default command;
