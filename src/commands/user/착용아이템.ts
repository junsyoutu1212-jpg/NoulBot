import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS, truncate } from '../../lib/constants';
import { ensureGuild, respondError, resolveRobloxTarget } from '../../lib/guards';
import { describeError, getWearingItems } from '../../services/roblox';
import type { BotCommand } from '../../types/command';

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('착용아이템')
    .setDescription('유저가 착용 중인 아이템을 보여줍니다.')
    .addStringOption((option) =>
      option.setName('닉네임').setDescription('로블록스 닉네임').setRequired(true).setMaxLength(20),
    ),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const user = await resolveRobloxTarget(interaction);
    if (!user) return;

    try {
      const items = await getWearingItems(user.id);

      const embed = new EmbedBuilder()
        .setTitle(`${user.name} 착용 아이템`)
        .setColor(COLORS.info)
        .setDescription(
          items.length
            ? truncate(items.map((item) => `• ${item.name} _(${item.type})_`).join('\n'), 4000)
            : '착용 중인 아이템을 불러오지 못했습니다.',
        )
        .setFooter({ text: `총 ${items.length}개` });

      await interaction.editReply({ embeds: [embed] });
    } catch (error) {
      await respondError(interaction, describeError(error));
    }
  },
};

export default command;
