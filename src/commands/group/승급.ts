import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS } from '../../lib/constants';
import { ensureGuild, ensureStaff, respondError, resolveRobloxTarget } from '../../lib/guards';
import { logEvent } from '../../services/logger';
import { describeError, getRankInGroup, promote } from '../../services/roblox';
import type { BotCommand } from '../../types/command';

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('승급')
    .setDescription('그룹 멤버를 한 직급 올립니다. (관리자)')
    .addStringOption((option) =>
      option.setName('닉네임').setDescription('로블록스 닉네임').setRequired(true).setMaxLength(20),
    ),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;
    const guildId = interaction.guildId;
    if (!guildId) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    if (!(await ensureStaff(interaction))) return;

    const user = await resolveRobloxTarget(interaction);
    if (!user) return;

    const groupId = interaction.client.config.groupId;

    try {
      const before = await getRankInGroup(groupId, user.id);
      await promote(groupId, user.id);
      const after = await getRankInGroup(groupId, user.id);

      // 이미 최고 직급이면 로블록스가 아무 것도 바꾸지 않습니다. 성공으로 표시하지 않습니다.
      if (after <= before) {
        await interaction.editReply({
          embeds: [
            new EmbedBuilder()
              .setColor(COLORS.warning)
              .setDescription(`**${user.name}** 님은 이미 승급할 수 있는 최고 직급(${before})입니다.`),
          ],
        });
        return;
      }

      await interaction.editReply({
        embeds: [
          new EmbedBuilder()
            .setTitle('승급 완료')
            .setColor(COLORS.success)
            .setDescription(`**${user.name}** 님을 승급했습니다.`)
            .addFields(
              { name: '이전', value: String(before), inline: true },
              { name: '이후', value: String(after), inline: true },
            ),
        ],
      });

      await logEvent(interaction.client, guildId, 'group', {
        title: '⬆️ 승급',
        description: `${interaction.user.tag} 님이 **${user.name}** 님을 승급했습니다. (${before} → ${after})`,
        color: COLORS.success,
      });
    } catch (error) {
      await respondError(interaction, describeError(error));
    }
  },
};

export default command;
