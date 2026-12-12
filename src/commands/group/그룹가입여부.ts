import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS } from '../../lib/constants';
import { ensureGuild, respondError, resolveRobloxTarget } from '../../lib/guards';
import { describeError, getGroupInfo, getRankInGroup, getRankName } from '../../services/roblox';
import type { BotCommand } from '../../types/command';

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('그룹가입여부')
    .setDescription('유저가 그룹에 가입했는지 확인합니다.')
    .addStringOption((option) =>
      option.setName('닉네임').setDescription('로블록스 닉네임').setRequired(true).setMaxLength(20),
    ),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const user = await resolveRobloxTarget(interaction);
    if (!user) return;

    const groupId = interaction.client.config.groupId;

    try {
      const rank = await getRankInGroup(groupId, user.id);
      const joined = rank > 0;
      const [roleName, group] = await Promise.all([
        joined ? getRankName(groupId, user.id).catch(() => '-') : Promise.resolve('Guest'),
        getGroupInfo(groupId).catch(() => null),
      ]);

      const embed = new EmbedBuilder()
        .setTitle(`${user.name} 그룹 가입 여부`)
        .setColor(joined ? COLORS.success : COLORS.warning)
        .setDescription(
          joined
            ? `✅ **${group?.name ?? '그룹'}** 에 가입되어 있습니다. (직급: **${roleName}**, ${rank})`
            : `❌ **${group?.name ?? '그룹'}** 에 가입되어 있지 않습니다.`,
        )
        .addFields(
          { name: '로블록스', value: `${user.name} (${user.id})`, inline: true },
          { name: '가입', value: joined ? '예' : '아니오', inline: true },
          { name: '직급 번호', value: String(rank), inline: true },
        );

      await interaction.editReply({ embeds: [embed] });
    } catch (error) {
      await respondError(interaction, describeError(error));
    }
  },
};

export default command;
