import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS, truncate } from '../../lib/constants';
import { ensureGuild, respondError, resolveRobloxTarget } from '../../lib/guards';
import { describeError, getInventorySummary, type InventorySummary } from '../../services/roblox';
import type { BotCommand } from '../../types/command';

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('인벤토리조회')
    .setDescription('유저 인벤토리를 볼 수 있는지 확인하고 요약을 보여줍니다.')
    .addStringOption((option) =>
      option.setName('닉네임').setDescription('로블록스 닉네임').setRequired(true).setMaxLength(20),
    ),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const user = await resolveRobloxTarget(interaction);
    if (!user) return;

    let summary: InventorySummary;
    try {
      summary = await getInventorySummary(user.id);
    } catch (error) {
      await respondError(interaction, describeError(error));
      return;
    }

    const embed = new EmbedBuilder()
      .setTitle(`${user.name} 인벤토리`)
      .setColor(summary.visible ? COLORS.info : COLORS.warning)
      .setDescription(
        summary.visible
          ? truncate(
              summary.items.length
                ? summary.items.map((item) => `• ${item.name} (${item.id})`).join('\n')
                : '표시할 아이템이 없습니다.',
              4000,
            )
          : '비공개 인벤토리입니다. 로블록스 개인정보 설정에서 인벤토리를 공개해야 볼 수 있습니다.',
      );

    await interaction.editReply({ embeds: [embed] });
  },
};

export default command;
