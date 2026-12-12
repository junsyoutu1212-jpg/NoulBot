import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';
import type { GuildMember } from 'discord.js';

import { COLORS, formatNumber } from '../../lib/constants';
import { ensureGuild, respondError } from '../../lib/guards';
import { logEvent } from '../../services/logger';
import { describeError, getRankInGroup, getUser } from '../../services/roblox';
import * as store from '../../services/store';
import type { BotCommand } from '../../types/command';

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('동기화')
    .setDescription('내 인증 정보를 로블록스 계정과 다시 맞춥니다. (닉네임·그룹 확인·역할)'),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;
    const guildId = interaction.guildId;
    if (!guildId) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const link = store.getVerified(interaction.user.id);
    if (!link) {
      await respondError(interaction, '인증 기록이 없습니다. `/인증 시작 닉네임` 으로 먼저 인증해 주세요.');
      return;
    }

    let name = link.robloxName;
    let rank = 0;

    try {
      const user = await getUser(link.robloxId);
      name = user.name;
      rank = await getRankInGroup(interaction.client.config.groupId, link.robloxId);
    } catch (error) {
      await respondError(interaction, describeError(error));
      return;
    }

    if (name !== link.robloxName) {
      store.setVerified(interaction.user.id, link.robloxId, name);
    }

    const roleId = interaction.client.config.verifiedRoleId;
    const member = interaction.member as GuildMember | null;
    let roleAdded = false;

    if (roleId && member && !member.roles.cache.has(roleId)) {
      const added = await member.roles
        .add(roleId, '인증 동기화')
        .then(() => true)
        .catch((error: unknown) => {
          console.error('[동기화] 역할 지급 실패:', error);
          return false;
        });
      roleAdded = added;
    }

    const embed = new EmbedBuilder()
      .setTitle('인증 동기화 완료')
      .setColor(COLORS.success)
      .addFields(
        { name: '로블록스', value: `${name} (${link.robloxId})`, inline: true },
        { name: '그룹 직급', value: rank > 0 ? `${formatNumber(rank)}` : '그룹 미가입', inline: true },
        { name: '인증 역할', value: roleAdded ? '다시 지급함' : '이미 있음', inline: true },
      );

    await interaction.editReply({ embeds: [embed] });

    await logEvent(interaction.client, guildId, 'auth', {
      title: '🔁 인증 동기화',
      description: `${interaction.user.tag} 님이 인증 정보를 동기화했습니다.`,
      fields: [
        { name: '로블록스', value: `${name} (${link.robloxId})`, inline: true },
        { name: '그룹 직급', value: String(rank), inline: true },
      ],
      color: COLORS.info,
    });
  },
};

export default command;
