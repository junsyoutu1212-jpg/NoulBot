import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS, truncate } from '../../lib/constants';
import { ensureGuild, respondError, resolveRobloxTarget } from '../../lib/guards';
import { describeError, getFriends } from '../../services/roblox';
import type { BotCommand } from '../../types/command';

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('친구목록')
    .setDescription('유저의 로블록스 친구 목록을 보여줍니다.')
    .addStringOption((option) =>
      option.setName('닉네임').setDescription('로블록스 닉네임').setRequired(true).setMaxLength(20),
    ),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const user = await resolveRobloxTarget(interaction);
    if (!user) return;

    try {
      const friends = await getFriends(user.id);

      const embed = new EmbedBuilder()
        .setTitle(`${user.name} 친구 목록`)
        .setColor(COLORS.info)
        .setDescription(
          friends.length
            ? truncate(
                friends
                  .slice(0, 20)
                  .map((friend) => `• [${friend.name}](https://www.roblox.com/users/${friend.id}/profile)`)
                  .join('\n'),
                4000,
              )
            : '친구가 없거나 친구 목록을 볼 수 없습니다.',
        )
        .setFooter({ text: `친구 ${friends.length}명 (최대 20명 표시)` });

      await interaction.editReply({ embeds: [embed] });
    } catch (error) {
      await respondError(interaction, describeError(error));
    }
  },
};

export default command;
