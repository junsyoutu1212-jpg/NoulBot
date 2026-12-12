import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS, formatNumber, truncate } from '../../lib/constants';
import { ensureGuild, respondError } from '../../lib/guards';
import { describeError, getGroupInfo, getGroupRoles } from '../../services/roblox';
import type { BotCommand } from '../../types/command';

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('그룹통계')
    .setDescription('직급별 인원과 비율을 보여줍니다.'),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;

    await interaction.deferReply();

    const groupId = interaction.client.config.groupId;

    try {
      const [group, roles] = await Promise.all([getGroupInfo(groupId), getGroupRoles(groupId)]);

      const total = roles.reduce((sum, role) => sum + (role.memberCount ?? 0), 0) || group.memberCount;
      const sorted = roles.slice().sort((a, b) => b.rank - a.rank);

      const lines = sorted.slice(0, 15).map((role) => {
        const count = role.memberCount ?? 0;
        const percent = total > 0 ? ((count / total) * 100).toFixed(1) : '0.0';
        const bar = '█'.repeat(Math.min(10, Math.round((count / Math.max(1, total)) * 10)));
        return `\`${String(role.rank).padStart(3, ' ')}\` **${role.name}** — ${formatNumber(count)}명 (${percent}%) ${bar}`;
      });

      const embed = new EmbedBuilder()
        .setTitle(`${group.name} 직급 통계`)
        .setColor(COLORS.info)
        .setURL(`https://www.roblox.com/groups/${group.id}`)
        .setDescription(truncate(lines.join('\n'), 4000) || '직급이 없습니다.')
        .addFields(
          { name: '전체 멤버', value: `${formatNumber(group.memberCount)}명`, inline: true },
          { name: '직급 수', value: `${roles.length}개`, inline: true },
          { name: '집계 인원', value: `${formatNumber(total)}명`, inline: true },
        )
        .setFooter({
          text:
            sorted.length > 15
              ? `상위 15개 직급만 표시 (전체 ${sorted.length}개)`
              : '직급별 인원은 로블록스 그룹 API 기준입니다.',
        });

      await interaction.editReply({ embeds: [embed] });
    } catch (error) {
      await respondError(interaction, describeError(error));
    }
  },
};

export default command;
