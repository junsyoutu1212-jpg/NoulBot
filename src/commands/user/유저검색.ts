import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS, discordTime, formatNumber, truncate } from '../../lib/constants';
import { ensureGuild, respondError } from '../../lib/guards';
import { describeError, getGroupInfo, getGroupMembership, resolveUser } from '../../services/roblox';
import * as store from '../../services/store';
import type { BotCommand } from '../../types/command';

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('유저검색')
    .setDescription('로블록스 닉네임/ID로 프로필·가입일·그룹 직급을 한 번에 조회합니다.')
    .addStringOption((option) =>
      option.setName('닉네임').setDescription('로블록스 닉네임 또는 ID (미인증 유저도 가능)').setRequired(true).setMaxLength(20),
    ),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const input = interaction.options.getString('닉네임', true).trim();
    const groupId = interaction.client.config.groupId;

    try {
      const user = await resolveUser(input);
      const [membership, group] = await Promise.all([
        getGroupMembership(groupId, user.id).catch(() => null),
        getGroupInfo(groupId).catch(() => null),
      ]);

      const link = store.getVerifiedByRoblox(user.id);
      const created = user.created;
      const days = created ? Math.max(0, Math.floor((Date.now() - created.getTime()) / 86_400_000)) : null;

      await interaction.editReply({
        embeds: [
          new EmbedBuilder()
            .setTitle(`${user.displayName} (@${user.name})`)
            .setURL(`https://www.roblox.com/users/${user.id}/profile`)
            .setColor(COLORS.info)
            .setThumbnail(`https://www.roblox.com/headshot-thumbnail/image?userId=${user.id}&width=150&height=150&format=png`)
            .addFields(
              { name: '로블록스 ID', value: String(user.id), inline: true },
              { name: '계정 생성', value: created ? `${discordTime(created, 'd')} (${formatNumber(days ?? 0)}일)` : '알 수 없음', inline: true },
              { name: '차단 여부', value: user.isBanned ? '차단됨' : '정상', inline: true },
              {
                name: `${group?.name ?? '그룹'} 직급`,
                value: membership ? `**${membership.role}** (${membership.rank})` : '미가입 (Guest)',
                inline: true,
              },
              { name: '봇 인증', value: link ? `<@${link.discordId}> 로 연결됨` : '연결된 디스코드 계정 없음', inline: true },
              { name: '소개', value: truncate(user.description || '소개 없음', 1024), inline: false },
            ),
        ],
      });
    } catch (error) {
      await respondError(interaction, describeError(error));
    }
  },
};

export default command;
