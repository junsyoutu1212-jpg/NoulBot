import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS, truncate } from '../../lib/constants';
import { ensureGuild, respondError } from '../../lib/guards';
import { describeError, findRole, getGroupRoles, listRoleMembers } from '../../services/roblox';
import type { BotCommand } from '../../types/command';

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('직급별멤버')
    .setDescription('특정 직급에 속한 그룹 멤버를 보여줍니다.')
    .addStringOption((option) =>
      option
        .setName('직급')
        .setDescription('직급 이름 또는 번호 (예: 관리자, 200)')
        .setRequired(true)
        .setMaxLength(50),
    )
    .addIntegerOption((option) =>
      option.setName('개수').setDescription('표시할 인원 (기본 20, 최대 50)').setMinValue(1).setMaxValue(50).setRequired(false),
    ),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const rankQuery = interaction.options.getString('직급', true).trim();
    const limit = interaction.options.getInteger('개수') ?? 20;
    const groupId = interaction.client.config.groupId;

    try {
      const roles = await getGroupRoles(groupId);
      const role = findRole(roles, rankQuery);

      if (!role) {
        const rankList = roles
          .slice()
          .sort((a, b) => b.rank - a.rank)
          .map((item) => `\`${item.rank}\` ${item.name}`)
          .join(', ');
        await respondError(interaction, `직급 \`${rankQuery}\` 을(를) 찾지 못했습니다.\n사용 가능: ${truncate(rankList, 1500)}`);
        return;
      }

      const { members, complete } = await listRoleMembers(groupId, role.id, limit, role.rank);

      const lines = members.map(
        (member, index) =>
          `${index + 1}. **${member.displayName || member.username}** (@${member.username}) — [프로필](https://www.roblox.com/users/${member.userId}/profile)`,
      );

      const embed = new EmbedBuilder()
        .setTitle(`${role.name} (${role.rank}) 멤버`)
        .setColor(COLORS.info)
        .setDescription(
          members.length
            ? truncate(lines.join('\n'), 4000)
            : role.memberCount
              ? '이 직급의 멤버를 찾지 못했습니다. 잠시 후 다시 시도해 주세요.'
              : '이 직급에 표시할 멤버가 없습니다.',
        )
        .setFooter({
          text: `표시 ${members.length}명${
            typeof role.memberCount === 'number' ? ` / 전체 ${role.memberCount.toLocaleString('ko-KR')}명` : ''
          }${complete ? '' : ' · 일부만 확인'}`,
        });

      await interaction.editReply({ embeds: [embed] });
    } catch (error) {
      await respondError(interaction, describeError(error));
    }
  },
};

export default command;
