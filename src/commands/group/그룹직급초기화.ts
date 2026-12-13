import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS } from '../../lib/constants';
import { ensureGuild, ensureStaff, respondError, resolveRobloxTarget } from '../../lib/guards';
import { logEvent } from '../../services/logger';
import { describeError, getGroupRoles, getRankInGroup, isDividerRole, setRank } from '../../services/roblox';
import type { BotCommand } from '../../types/command';

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('그룹직급초기화')
    .setDescription('멤버의 직급을 가장 낮은 정식 직급으로 되돌립니다. (관리자)')
    .addStringOption((option) =>
      option.setName('닉네임').setDescription('로블록스 닉네임').setRequired(true).setMaxLength(20),
    ),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;
    const guildId = interaction.guildId;
    if (!guildId) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    if (!(await ensureStaff(interaction))) return;

    const user = await resolveRobloxTarget(interaction);
    if (!user) return;

    const groupId = interaction.client.config.groupId;

    try {
      const roles = await getGroupRoles(groupId);
      // Guest(0) 와 구분선 역할을 제외한 가장 낮은 직급
      const lowest = roles
        .filter((role) => role.rank > 0 && !isDividerRole(role.name))
        .sort((a, b) => a.rank - b.rank)[0];

      if (!lowest) {
        await respondError(interaction, '그룹에 Guest 외의 직급이 없습니다.');
        return;
      }

      const before = await getRankInGroup(groupId, user.id);
      if (before === 0) {
        await respondError(interaction, `${user.name} 님은 그룹에 가입되어 있지 않습니다.`);
        return;
      }

      if (before === lowest.rank) {
        await interaction.editReply({
          embeds: [
            new EmbedBuilder()
              .setColor(COLORS.warning)
              .setDescription(`${user.name} 님은 이미 가장 낮은 직급 **${lowest.name}** (${lowest.rank}) 입니다.`),
          ],
        });
        return;
      }

      await setRank(groupId, user.id, lowest.rank);

      await interaction.editReply({
        embeds: [
          new EmbedBuilder()
            .setTitle('직급 초기화 완료')
            .setColor(COLORS.success)
            .setDescription(`**${user.name}** 님의 직급을 가장 낮은 직급으로 되돌렸습니다.`)
            .addFields(
              { name: '이전', value: String(before), inline: true },
              { name: '이후', value: `${lowest.name} (${lowest.rank})`, inline: true },
            ),
        ],
      });

      await logEvent(interaction.client, guildId, 'group', {
        title: '🧹 직급 초기화',
        description: `${interaction.user.tag} 님이 **${user.name}** 님의 직급을 초기화했습니다. (${before} → ${lowest.rank})`,
        color: COLORS.warning,
      });
    } catch (error) {
      await respondError(interaction, describeError(error));
    }
  },
};

export default command;
