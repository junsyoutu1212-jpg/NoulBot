import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS, discordTime } from '../../lib/constants';
import { ensureGuild, respondError, resolveRobloxTarget } from '../../lib/guards';
import { describeError, getPresence } from '../../services/roblox';
import type { BotCommand } from '../../types/command';

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('온라인상태')
    .setDescription('유저의 로블록스 접속 상태를 보여줍니다.')
    .addStringOption((option) =>
      option.setName('닉네임').setDescription('로블록스 닉네임').setRequired(true).setMaxLength(20),
    ),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const user = await resolveRobloxTarget(interaction);
    if (!user) return;

    try {
      const presence = await getPresence(user.id);

      const embed = new EmbedBuilder()
        .setTitle(`${user.name} 접속 상태`)
        .setColor(presence.label.includes('오프라인') ? COLORS.warning : COLORS.success)
        .addFields(
          { name: '상태', value: presence.label, inline: true },
          { name: '위치', value: presence.location ?? '-', inline: true },
          {
            name: '마지막 접속',
            value: presence.lastOnline ? discordTime(new Date(presence.lastOnline), 'R') : '-',
            inline: true,
          },
        );

      await interaction.editReply({ embeds: [embed] });
    } catch (error) {
      await respondError(interaction, describeError(error));
    }
  },
};

export default command;
