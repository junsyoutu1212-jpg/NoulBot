import { randomInt } from 'node:crypto';

import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';
import type { GuildMember } from 'discord.js';

import { COLORS } from '../../lib/constants';
import { ensureGuild } from '../../lib/guards';
import type { BotCommand } from '../../types/command';

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('유저매칭')
    .setDescription('서버에서 같이 놀 상대를 무작위로 골라 줍니다.')
    .addRoleOption((option) =>
      option.setName('역할').setDescription('이 역할을 가진 멤버 중에서 고릅니다.').setRequired(false),
    ),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;
    if (!interaction.guild) return;

    await interaction.deferReply();

    const role = interaction.options.getRole('역할');

    const candidates = [...interaction.guild.members.cache.values()].filter(
      (member: GuildMember) =>
        !member.user.bot && member.id !== interaction.user.id && (!role || member.roles.cache.has(role.id)),
    );

    if (!candidates.length) {
      await interaction.editReply({
        embeds: [new EmbedBuilder().setColor(COLORS.warning).setDescription('매칭할 멤버를 찾지 못했습니다.')],
      });
      return;
    }

    const pick = candidates[randomInt(0, candidates.length)];

    const embed = new EmbedBuilder()
      .setTitle('유저 매칭')
      .setColor(COLORS.fun)
      .setDescription(
        pick
          ? `${interaction.user} 님과 오늘 함께하기 좋은 상대는 **${pick.user.username}** 님입니다! 🎉`
          : '매칭에 실패했습니다.',
      );

    if (pick) embed.setThumbnail(pick.user.displayAvatarURL());

    await interaction.editReply({ embeds: [embed] });
  },
};

export default command;
