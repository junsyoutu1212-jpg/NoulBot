import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS, truncate } from '../../lib/constants';
import { ensureGuild, ensureStaff, respondError } from '../../lib/guards';
import { logEvent } from '../../services/logger';
import { describeError, findRole, getGroupRoles, resolveUser, setRank } from '../../services/roblox';
import type { BotCommand } from '../../types/command';

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('대량직급변경')
    .setDescription('여러 멤버의 직급을 한 번에 바꿉니다. (관리자)')
    .addStringOption((option) =>
      option
        .setName('닉네임들')
        .setDescription('로블록스 닉네임 여러 개 (쉼표 또는 공백으로 구분)')
        .setRequired(true)
        .setMaxLength(500),
    )
    .addStringOption((option) =>
      option.setName('직급').setDescription('직급 이름 또는 번호').setRequired(true).setMaxLength(50),
    ),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;
    const guildId = interaction.guildId;
    if (!guildId) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    if (!(await ensureStaff(interaction))) return;

    const raw = interaction.options.getString('닉네임들', true);
    const rankQuery = interaction.options.getString('직급', true).trim();
    const names = [...new Set(raw.split(/[,\s]+/).map((name) => name.trim()).filter(Boolean))].slice(0, 20);

    if (!names.length) {
      await respondError(interaction, '닉네임을 하나 이상 적어 주세요.');
      return;
    }

    const groupId = interaction.client.config.groupId;
    const lines: string[] = [];
    let success = 0;

    let role;
    try {
      role = findRole(await getGroupRoles(groupId), rankQuery);
    } catch {
      role = null;
    }

    if (!role) {
      await respondError(interaction, `직급 \`${rankQuery}\` 을(를) 찾지 못했습니다. \`/직급목록\` 으로 확인해 주세요.`);
      return;
    }

    if (role.rank >= 255) {
      await respondError(interaction, `**${role.name}** 은(는) 그룹 소유자 직급이라 봇이 바꿀 수 없습니다.`);
      return;
    }

    for (const name of names) {
      try {
        const user = await resolveUser(name);
        await setRank(groupId, user.id, role.rank);
        success += 1;
        lines.push(`✅ ${user.name} → ${role.name} (${role.rank})`);
      } catch (error) {
        lines.push(`❌ ${name}: ${describeError(error).slice(0, 80)}`);
      }
    }

    await interaction.editReply({
      embeds: [
        new EmbedBuilder()
          .setTitle('대량 직급 변경 결과')
          .setColor(success ? COLORS.success : COLORS.danger)
          .setDescription(truncate(lines.join('\n'), 4000))
          .setFooter({ text: `성공 ${success} / 시도 ${names.length}` }),
      ],
    });

    await logEvent(interaction.client, guildId, 'group', {
      title: '🏅 대량 직급 변경',
      description: `${interaction.user.tag} 님이 ${names.length}명의 직급을 **${role.name}** 으로 바꿨습니다. (성공 ${success})`,
      color: COLORS.success,
    });
  },
};

export default command;
