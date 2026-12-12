import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS, truncate } from '../../lib/constants';
import { ensureGuild, resolveRobloxTarget } from '../../lib/guards';
import * as store from '../../services/store';
import type { BotCommand } from '../../types/command';

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('유저정보')
    .setDescription('로블록스 유저 정보를 보여줍니다.')
    .addStringOption((option) =>
      option.setName('닉네임').setDescription('로블록스 닉네임').setRequired(true).setMaxLength(20),
    ),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const user = await resolveRobloxTarget(interaction);
    if (!user) return;

    const owner = store.getVerifiedByRoblox(user.id);
    const created = user.created ? user.created.toISOString().slice(0, 10) : '알 수 없음';

    const embed = new EmbedBuilder()
      .setTitle(`${user.displayName} (@${user.name})`)
      .setURL(`https://www.roblox.com/users/${user.id}/profile`)
      .setColor(COLORS.info)
      .setDescription(truncate(user.description || '소개가 없습니다.', 1024))
      .addFields(
        { name: '유저 ID', value: String(user.id), inline: true },
        { name: '가입일', value: created, inline: true },
        { name: '차단 여부', value: user.isBanned ? '차단됨' : '정상', inline: true },
        { name: '디스코드 연결', value: owner ? `<@${owner.discordId}>` : '없음', inline: true },
        { name: '인증 배지', value: user.hasVerifiedBadge ? '있음' : '없음', inline: true },
      );

    await interaction.editReply({ embeds: [embed] });
  },
};

export default command;
