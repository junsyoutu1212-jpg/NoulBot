import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS } from '../../lib/constants';
import { ensureGuild, ensureStaff, respondError } from '../../lib/guards';
import { logEvent } from '../../services/logger';
import {
  describeError,
  findRole,
  getGroupRoles,
  getRankInGroup,
  resolveUser,
  setRank,
} from '../../services/roblox';
import * as store from '../../services/store';
import type { BotCommand } from '../../types/command';

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('직급변경')
    .setDescription('그룹 멤버의 로블록스 직급을 변경합니다. (관리자)')
    // 디스코드 규칙: 필수 옵션(직급)이 선택 옵션보다 먼저 와야 등록됩니다.
    .addStringOption((option) =>
      option
        .setName('직급')
        .setDescription('직급 이름 또는 번호 (예: 관리자, 200)')
        .setRequired(true)
        .setMaxLength(50),
    )
    .addUserOption((option) =>
      option.setName('대상').setDescription('디스코드 멤버 (인증된 사용자)').setRequired(false),
    )
    .addStringOption((option) =>
      option
        .setName('로블닉')
        .setDescription('로블록스 닉네임 (인증 안 된 유저도 가능)')
        .setRequired(false)
        .setMaxLength(20),
    ),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;
    const guildId = interaction.guildId;
    if (!guildId) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    if (!(await ensureStaff(interaction))) return;

    const target = interaction.options.getUser('대상');
    const robloxQuery = (interaction.options.getString('로블닉') ?? '').trim();
    const rankQuery = interaction.options.getString('직급', true).trim();

    if (!target && !robloxQuery) {
      await respondError(interaction, '`대상` 또는 `로블닉` 중 하나를 입력해 주세요.');
      return;
    }

    if (target && robloxQuery) {
      await respondError(
        interaction,
        '`대상` 과 `로블닉` 은 함께 쓸 수 없습니다. 둘 중 하나만 입력해 주세요.',
      );
      return;
    }

    // 디스코드 @대상(인증된 사용자) 또는 로블록스 닉네임 중 하나로 로블록스 계정을 정합니다.
    let robloxId: number;
    let robloxName: string;

    if (target) {
      const link = store.getVerified(target.id);

      if (!link) {
        await respondError(
          interaction,
          `${target} 님은 로블록스 계정이 연결되어 있지 않습니다. 본인에게 \`/인증\` 을 먼저 안내해 주세요. (또는 \`로블닉\` 으로 직접 지정할 수 있습니다.)`,
        );
        return;
      }

      robloxId = link.robloxId;
      robloxName = link.robloxName;
    } else {
      try {
        const user = await resolveUser(robloxQuery);
        robloxId = user.id;
        robloxName = user.name;
      } catch (error) {
        await respondError(interaction, describeError(error));
        return;
      }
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

      const currentRank = await getRankInGroup(groupId, robloxId);
      if (currentRank === 0) {
        await respondError(
          interaction,
          `**${robloxName}** 님은 그룹에 가입되어 있지 않습니다. 그룹 가입 후 다시 시도해 주세요.`,
        );
        return;
      }

      if (currentRank === role.rank) {
        await interaction.editReply({
          embeds: [
            new EmbedBuilder()
              .setColor(COLORS.warning)
              .setDescription(`${robloxName} 님은 이미 \`${role.name}\`(${role.rank}) 직급입니다.`),
          ],
        });
        return;
      }

      await setRank(groupId, robloxId, role.rank);

      await interaction.editReply({
        embeds: [
          new EmbedBuilder()
            .setTitle('직급 변경 완료')
            .setColor(COLORS.success)
            .setDescription(
              `**[${robloxName}](https://www.roblox.com/users/${robloxId}/profile)** 님의 직급을 변경했습니다.`,
            )
            .addFields(
              { name: '이전 직급', value: String(currentRank), inline: true },
              { name: '새 직급', value: `${role.name} (${role.rank})`, inline: true },
            ),
        ],
      });

      await logEvent(interaction.client, guildId, 'group', {
        title: '🏅 직급 변경',
        description: `${interaction.user.tag} 님이 **${robloxName}** 님의 직급을 바꿨습니다.`,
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
