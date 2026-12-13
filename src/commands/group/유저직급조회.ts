import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS } from '../../lib/constants';
import { ensureGuild, respondError, resolveRobloxTarget } from '../../lib/guards';
import { describeError, getGroupInfo, getGroupMembership } from '../../services/roblox';
import type { BotCommand } from '../../types/command';

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('유저직급조회')
    .setDescription('유저의 이 그룹 직급 번호와 이름을 조회합니다.')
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
      // 소속 정보를 한 번만 읽어 직급 번호·이름을 함께 씁니다. (요청 절반으로 줄임)
      const [membership, group] = await Promise.all([
        getGroupMembership(groupId, user.id),
        getGroupInfo(groupId).catch(() => null),
      ]);

      const rank = membership?.rank ?? 0;
      const roleName = membership?.role ?? 'Guest';

      const embed = new EmbedBuilder()
        .setTitle(`${user.name} 그룹 직급`)
        .setColor(rank > 0 ? COLORS.info : COLORS.warning)
        .setDescription(
          rank > 0
            ? `**${roleName}** (\`${rank}\`)\n${group ? `${group.name} 그룹 기준` : ''}`
            : `${group ? group.name : '그룹'} 에 가입되어 있지 않거나 직급이 없습니다. (\`Guest\`)`,
        )
        .addFields(
          { name: '로블록스', value: `${user.name} (${user.id})`, inline: true },
          { name: '직급 번호', value: String(rank), inline: true },
          { name: '직급 이름', value: roleName, inline: true },
        );

      await interaction.editReply({ embeds: [embed] });
    } catch (error) {
      await respondError(interaction, describeError(error));
    }
  },
};

export default command;
