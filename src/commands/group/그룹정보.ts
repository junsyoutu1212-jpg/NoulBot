import { EmbedBuilder, SlashCommandBuilder } from 'discord.js';

import { COLORS, truncate } from '../../lib/constants';
import { ensureGuild, respondError } from '../../lib/guards';
import { describeError, getGroupInfo, getGroupRoles } from '../../services/roblox';
import type { BotCommand } from '../../types/command';

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('그룹정보')
    .setDescription('연결된 로블록스 그룹의 요약 정보를 보여줍니다.'),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;

    await interaction.deferReply();

    const groupId = interaction.client.config.groupId;

    try {
      const [group, roles] = await Promise.all([getGroupInfo(groupId), getGroupRoles(groupId)]);

      const topRoles = roles
        .slice()
        .sort((a, b) => b.rank - a.rank)
        .slice(0, 10)
        .map((role) => `\`${role.rank}\` ${role.name}`)
        .join('\n');

      const embed = new EmbedBuilder()
        .setTitle(group.name)
        .setURL(`https://www.roblox.com/groups/${group.id}`)
        .setColor(COLORS.info)
        .setDescription(truncate(group.description, 1024))
        .addFields(
          { name: '소유자', value: group.ownerName, inline: true },
          { name: '멤버 수', value: `${group.memberCount.toLocaleString('ko-KR')}명`, inline: true },
          { name: '직급 수', value: `${roles.length}개`, inline: true },
          { name: '상위 직급', value: topRoles || '직급이 없습니다.' },
        );

      await interaction.editReply({ embeds: [embed] });
    } catch (error) {
      await respondError(interaction, describeError(error));
    }
  },
};

export default command;
