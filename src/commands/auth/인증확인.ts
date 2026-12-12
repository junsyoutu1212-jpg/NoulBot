import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';
import type { GuildMember } from 'discord.js';

import { COLORS } from '../../lib/constants';
import { ensureGuild, respondError } from '../../lib/guards';
import { logEvent } from '../../services/logger';
import { confirmCode } from '../../services/verification';
import type { BotCommand } from '../../types/command';

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('인증확인')
    .setDescription('발급받은 코드가 프로필 소개에 있는지 확인하고 인증을 마칩니다.'),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;
    const guildId = interaction.guildId;
    if (!guildId) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const outcome = await confirmCode(interaction.user.id, guildId);
    if (!outcome.ok) {
      await respondError(interaction, outcome.message);
      return;
    }

    const roleId = interaction.client.config.verifiedRoleId;
    const member = interaction.member as GuildMember | null;

    if (roleId && member && !member.roles.cache.has(roleId)) {
      await member.roles.add(roleId, '로블록스 계정 인증').catch((error: unknown) => {
        console.error('[인증확인] 역할 지급 실패:', error);
      });
    }

    const embed = new EmbedBuilder()
      .setTitle('인증 완료')
      .setColor(COLORS.success)
      .setDescription(
        `${interaction.user} 님과 **[${outcome.user.name}](https://www.roblox.com/users/${outcome.user.id}/profile)** 연결이 확인되었습니다.`,
      );

    await interaction.editReply({ embeds: [embed] });

    await logEvent(interaction.client, guildId, 'auth', {
      title: '✅ 인증 확인',
      description: `${interaction.user.tag} 님이 코드 확인으로 인증을 마쳤습니다.`,
      fields: [{ name: '로블록스', value: `${outcome.user.name} (${outcome.user.id})`, inline: true }],
      color: COLORS.success,
    });
  },
};

export default command;
