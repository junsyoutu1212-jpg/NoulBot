import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS } from '../../lib/constants';
import { ensureGuild, ensureStaff, resolveRobloxTarget } from '../../lib/guards';
import { logEvent } from '../../services/logger';
import { describeError, exile } from '../../services/roblox';
import * as store from '../../services/store';
import type { BotCommand } from '../../types/command';

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('블랙리스트추가')
    .setDescription('로블록스 계정을 블랙리스트에 추가합니다. (관리자)')
    .addStringOption((option) =>
      option.setName('닉네임').setDescription('로블록스 닉네임').setRequired(true).setMaxLength(20),
    )
    .addStringOption((option) =>
      option.setName('사유').setDescription('추가 사유').setRequired(true).setMaxLength(200),
    )
    .addBooleanOption((option) =>
      option.setName('추방').setDescription('그룹에서도 바로 추방할지 (Roblox Open Cloud 미지원으로 기록만 됩니다)').setRequired(false),
    ),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;
    const guildId = interaction.guildId;
    if (!guildId) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    if (!(await ensureStaff(interaction))) return;

    const user = await resolveRobloxTarget(interaction);
    if (!user) return;

    const reason = interaction.options.getString('사유', true).trim();
    const shouldExile = interaction.options.getBoolean('추방') ?? false;

    if (store.isBlacklisted(user.id)) {
      await interaction.editReply({
        embeds: [new EmbedBuilder().setColor(COLORS.warning).setDescription(`${user.name} 은(는) 이미 블랙리스트에 있습니다.`)],
      });
      return;
    }

    store.addBlacklist({
      robloxId: user.id,
      robloxName: user.name,
      reason,
      addedBy: `${interaction.user.tag} (${interaction.user.id})`,
      addedAt: new Date().toISOString(),
    });

    let exiled = false;
    let exileNote = '';
    if (shouldExile) {
      try {
        await exile(interaction.client.config.groupId, user.id);
        exiled = true;
      } catch (error) {
        console.error('[블랙리스트] 추방 실패:', error);
        exileNote = describeError(error);
      }
    }

    await interaction.editReply({
      embeds: [
        new EmbedBuilder()
          .setTitle('블랙리스트 추가')
          .setColor(COLORS.danger)
          .addFields(
            { name: '계정', value: `${user.name} (${user.id})`, inline: true },
            { name: '추방', value: exiled ? '완료' : shouldExile ? `미지원/실패: ${exileNote}` : '안 함', inline: true },
            { name: '사유', value: reason },
          ),
      ],
    });

    await logEvent(interaction.client, guildId, 'security', {
      title: '🚫 블랙리스트 추가',
      description: `${interaction.user.tag} 님이 **${user.name}** 을(를) 블랙리스트에 추가했습니다.`,
      fields: [
        { name: '로블록스', value: `${user.name} (${user.id})`, inline: true },
        { name: '사유', value: reason, inline: true },
      ],
      color: COLORS.danger,
    });
  },
};

export default command;
