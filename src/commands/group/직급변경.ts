import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS } from '../../lib/constants';
import { ensureGuild, ensureStaff, respondError } from '../../lib/guards';
import { logEvent } from '../../services/logger';
import {
  describeError,
  findRole,
  getGroupRoles,
  getRankInGroup,
  setRank,
} from '../../services/roblox';
import * as store from '../../services/store';
import type { BotCommand } from '../../types/command';

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('직급변경')
    .setDescription('그룹 멤버의 로블록스 직급을 변경합니다. (관리자)')
    .addUserOption((option) =>
      option.setName('대상').setDescription('디스코드 멤버 (인증된 사용자)').setRequired(true),
    )
    .addStringOption((option) =>
      option
        .setName('직급')
        .setDescription('직급 이름 또는 번호 (예: 관리자, 200)')
        .setRequired(true)
        .setMaxLength(50),
    ),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;
    const guildId = interaction.guildId;
    if (!guildId) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    if (!(await ensureStaff(interaction))) return;

    const target = interaction.options.getUser('대상', true);
    const rankQuery = interaction.options.getString('직급', true).trim();
    const link = store.getVerified(target.id);

    if (!link) {
      await respondError(
        interaction,
        `${target} 님은 로블록스 계정이 연결되어 있지 않습니다. 본인에게 \`/인증\` 을 먼저 안내해 주세요.`,
      );
      return;
    }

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
        await respondError(interaction, `그룹에서 \`${rankQuery}\` 직급을 찾지 못했습니다.\n사용 가능: ${rankList}`);
        return;
      }

      // 소유자 직급(255)은 로블록스 API 로도 바꿀 수 없습니다.
      if (role.rank >= 255) {
        await respondError(interaction, `**${role.name}** 은(는) 그룹 소유자 직급이라 봇이 바꿀 수 없습니다.`);
        return;
      }

      const currentRank = await getRankInGroup(groupId, link.robloxId);
      if (currentRank === role.rank) {
        await interaction.editReply({
          embeds: [
            new EmbedBuilder()
              .setColor(COLORS.warning)
              .setDescription(`${link.robloxName} 님은 이미 \`${role.name}\`(${role.rank}) 직급입니다.`),
          ],
        });
        return;
      }

      await setRank(groupId, link.robloxId, role.rank);

      await interaction.editReply({
        embeds: [
          new EmbedBuilder()
            .setTitle('직급 변경 완료')
            .setColor(COLORS.success)
            .setDescription(
              `**[${link.robloxName}](https://www.roblox.com/users/${link.robloxId}/profile)** 님의 직급을 변경했습니다.`,
            )
            .addFields(
              { name: '이전 직급', value: String(currentRank), inline: true },
              { name: '새 직급', value: `${role.name} (${role.rank})`, inline: true },
            ),
        ],
      });

      await logEvent(interaction.client, guildId, 'group', {
        title: '🏅 직급 변경',
        description: `${interaction.user.tag} 님이 **${link.robloxName}** 님의 직급을 바꿨습니다.`,
        fields: [
          { name: '이전', value: String(currentRank), inline: true },
          { name: '이후', value: `${role.name} (${role.rank})`, inline: true },
        ],
        color: COLORS.success,
      });
    } catch (error) {
      await respondError(interaction, describeError(error));
    }
  },
};

export default command;
