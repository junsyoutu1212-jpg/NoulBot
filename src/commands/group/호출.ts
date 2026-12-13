import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS, truncate } from '../../lib/constants';
import { ensureGuild, ensureStaff, respondError } from '../../lib/guards';
import { logEvent } from '../../services/logger';
import { describeError, findRole, getGroupRoles, listRoleMembers } from '../../services/roblox';
import * as store from '../../services/store';
import type { BotCommand } from '../../types/command';

const MAX_MENTIONS = 30;

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('호출')
    .setDescription('특정 그룹 직급의 인증 멤버를 불러 공지를 보냅니다. (관리자)')
    .addStringOption((option) =>
      option.setName('직급').setDescription('부를 그룹 직급 이름 또는 번호').setRequired(true).setMaxLength(50),
    )
    .addStringOption((option) =>
      option.setName('내용').setDescription('전할 내용').setRequired(true).setMaxLength(500),
    ),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;
    const guildId = interaction.guildId;
    if (!guildId) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    if (!(await ensureStaff(interaction))) return;

    const rankQuery = interaction.options.getString('직급', true).trim();
    const content = interaction.options.getString('내용', true).trim();
    const groupId = interaction.client.config.groupId;

    try {
      const role = findRole(await getGroupRoles(groupId), rankQuery);
      if (!role) {
        await respondError(interaction, `직급 \`${rankQuery}\` 을(를) 찾지 못했습니다. \`/직급목록\` 으로 확인해 주세요.`);
        return;
      }

      const { members } = await listRoleMembers(groupId, role.id, 50, role.rank);
      const links = store.listVerified();
      const discordIds = members
        .map((member) => links.find((link) => link.robloxId === member.userId)?.discordId)
        .filter((id): id is string => Boolean(id));

      if (!discordIds.length) {
        await interaction.editReply({
          embeds: [
            new EmbedBuilder()
              .setColor(COLORS.warning)
              .setDescription(
                `**${role.name}** (${role.rank}) 멤버 ${members.length}명 중 이 서버에서 인증한 사람을 찾지 못했습니다.`,
              ),
          ],
        });
        return;
      }

      const mentions = discordIds.slice(0, MAX_MENTIONS).map((id) => `<@${id}>`).join(' ');
      const extra = discordIds.length > MAX_MENTIONS ? `\n-# 외 ${discordIds.length - MAX_MENTIONS}명` : '';

      await interaction.editReply({
        embeds: [
          new EmbedBuilder()
            .setColor(COLORS.info)
            .setDescription(`**${role.name}** (${role.rank}) 호출 — 인원 ${discordIds.length}명`),
        ],
      });

      if (interaction.channel?.isSendable()) {
        await interaction.channel.send({
          content: truncate(`${mentions}\n\n📢 ${content}${extra}`, 2000),
          allowedMentions: { users: discordIds.slice(0, MAX_MENTIONS) },
        });
      }

      await logEvent(interaction.client, guildId, 'group', {
        title: '📢 직급 호출',
        description: `${interaction.user.tag} 님이 **${role.name}** (${role.rank}) ${discordIds.length}명을 호출했습니다.`,
        fields: [{ name: '내용', value: truncate(content, 300), inline: false }],
        color: COLORS.info,
      });
    } catch (error) {
      await respondError(interaction, describeError(error));
    }
  },
};

export default command;
