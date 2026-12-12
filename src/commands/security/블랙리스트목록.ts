import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS, truncate } from '../../lib/constants';
import { ensureGuild, ensureStaff } from '../../lib/guards';
import * as store from '../../services/store';
import type { BotCommand } from '../../types/command';

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('블랙리스트목록')
    .setDescription('블랙리스트에 등록된 계정을 보여줍니다. (관리자)'),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;
    const guildId = interaction.guildId;
    if (!guildId) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    if (!(await ensureStaff(interaction))) return;

    const entries = store.listBlacklist();

    if (!entries.length) {
      await interaction.editReply({
        embeds: [new EmbedBuilder().setColor(COLORS.success).setDescription('블랙리스트가 비어 있습니다.')],
      });
      return;
    }

    const lines = entries
      .slice(-20)
      .map(
        (entry) =>
          `• **${entry.robloxName}** (${entry.robloxId}) — ${truncate(entry.reason, 80)} _(${entry.addedAt.slice(0, 10)})_`,
      );

    const embed = new EmbedBuilder()
      .setTitle('블랙리스트')
      .setColor(COLORS.danger)
      .setDescription(lines.join('\n').slice(0, 4000))
      .setFooter({ text: `총 ${entries.length}개` });

    await interaction.editReply({ embeds: [embed] });
  },
};

export default command;
