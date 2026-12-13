import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS } from '../../lib/constants';
import { ensureGuild, ensureStaff, respondError, resolveRobloxTarget } from '../../lib/guards';
import { logEvent } from '../../services/logger';
import { describeError, exile } from '../../services/roblox';
import * as store from '../../services/store';
import type { BotCommand } from '../../types/command';

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('그룹추방')
    .setDescription('그룹에서 멤버를 추방합니다. (관리자 · Roblox Open Cloud 미지원 안내)')
    .addStringOption((option) =>
      option.setName('닉네임').setDescription('로블록스 닉네임').setRequired(true).setMaxLength(20),
    )
    .addStringOption((option) => option.setName('사유').setDescription('추방 사유').setRequired(false).setMaxLength(200))
    .addBooleanOption((option) =>
      option.setName('블랙리스트').setDescription('추방과 함께 블랙리스트에 추가할지').setRequired(false),
    ),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;
    const guildId = interaction.guildId;
    if (!guildId) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    if (!(await ensureStaff(interaction))) return;

    const user = await resolveRobloxTarget(interaction);
    if (!user) return;

    const reason = interaction.options.getString('사유')?.trim() || '관리자 추방';
    const blacklist = interaction.options.getBoolean('블랙리스트') ?? false;

    try {
      await exile(interaction.client.config.groupId, user.id);
    } catch (error) {
      await respondError(
        interaction,
        `${describeError(error)}\n-# 추방 대신 \`/블랙리스트추가\` 로 계정을 기록해 둘 수 있습니다.`,
      );
      return;
    }

    if (blacklist) {
      store.addBlacklist({
        robloxId: user.id,
        robloxName: user.name,
        reason,
        addedBy: `${interaction.user.tag} (${interaction.user.id})`,
        addedAt: new Date().toISOString(),
      });
    }

    await interaction.editReply({
      embeds: [
        new EmbedBuilder()
          .setTitle('그룹 추방 완료')
          .setColor(COLORS.warning)
          .addFields(
            { name: '계정', value: `${user.name} (${user.id})`, inline: true },
            { name: '블랙리스트', value: blacklist ? '추가됨' : '안 함', inline: true },
            { name: '사유', value: reason },
          ),
      ],
    });

    await logEvent(interaction.client, guildId, 'security', {
      title: '👢 그룹 추방',
      description: `${interaction.user.tag} 님이 **${user.name}** 을(를) 그룹에서 추방했습니다.`,
      fields: [
        { name: '로블록스', value: `${user.name} (${user.id})`, inline: true },
        { name: '사유', value: reason, inline: true },
      ],
      color: COLORS.warning,
    });
  },
};

export default command;
