import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS } from '../../lib/constants';
import { ensureGuild, resolveRobloxTarget } from '../../lib/guards';
import { getAvatarImage } from '../../services/roblox';
import type { BotCommand } from '../../types/command';

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('아바타')
    .setDescription('로블록스 유저의 아바타 이미지를 보여줍니다.')
    .addStringOption((option) =>
      option.setName('닉네임').setDescription('로블록스 닉네임').setRequired(true).setMaxLength(20),
    ),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;

    await interaction.deferReply();

    const user = await resolveRobloxTarget(interaction);
    if (!user) return;

    const imageUrl = await getAvatarImage(user.id).catch(() => null);

    const embed = new EmbedBuilder()
      .setTitle(`${user.name} 의 아바타`)
      .setColor(COLORS.info)
      .setURL(`https://www.roblox.com/users/${user.id}/profile`);

    if (imageUrl) embed.setImage(imageUrl);
    else embed.setDescription('아바타 이미지를 불러오지 못했습니다.');

    await interaction.editReply({ embeds: [embed] });
  },
};

export default command;
