import { EmbedBuilder, MessageFlags, PermissionFlagsBits, SlashCommandBuilder } from 'discord.js';

import { COLORS, truncate } from '../../lib/constants';
import { ensureGuild, ensureStaff, respondError } from '../../lib/guards';
import { logEvent } from '../../services/logger';
import * as store from '../../services/store';
import type { BotCommand } from '../../types/command';

/** 누적 경고가 이 횟수에 닿으면 10분 타임아웃을 겁니다. */
const TIMEOUT_THRESHOLD = 3;
const TIMEOUT_MS = 10 * 60 * 1000;

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('경고')
    .setDescription('서버 규칙을 어긴 유저에게 경고를 줍니다. (관리자)')
    .addUserOption((option) =>
      option.setName('유저').setDescription('경고할 디스코드 유저').setRequired(true),
    )
    .addStringOption((option) =>
      option.setName('사유').setDescription('경고 사유').setRequired(true).setMaxLength(200),
    ),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;
    const guild = interaction.guild;
    const guildId = interaction.guildId;
    if (!guild || !guildId) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    if (!(await ensureStaff(interaction))) return;

    const user = interaction.options.getUser('유저', true);
    const reason = interaction.options.getString('사유', true).trim();

    if (user.bot) {
      await respondError(interaction, '봇에게는 경고를 줄 수 없습니다.');
      return;
    }

    if (user.id === interaction.user.id) {
      await respondError(interaction, '자기 자신에게는 경고를 줄 수 없습니다.');
      return;
    }

    const member = await guild.members.fetch(user.id).catch(() => null);
    if (!member) {
      await respondError(interaction, '서버에 없는 유저입니다.');
      return;
    }

    const record = store.addWarning(guildId, {
      userId: user.id,
      moderatorId: interaction.user.id,
      reason,
    });
    const total = store.countWarnings(guildId, user.id);

    let timeoutResult = `— (${TIMEOUT_THRESHOLD}회 미만)`;

    if (total >= TIMEOUT_THRESHOLD) {
      const me = guild.members.me;

      if (!me?.permissions.has(PermissionFlagsBits.ModerateMembers)) {
        timeoutResult = '건너뜀 (봇에 "멤버 타임아웃" 권한 없음)';
      } else if (!member.moderatable) {
        timeoutResult = '건너뜀 (대상이 봇보다 높은 역할)';
      } else {
        try {
          await member.timeout(TIMEOUT_MS, `경고 ${total}회 누적`);
          timeoutResult = '10분 타임아웃 적용';
        } catch (error) {
          console.error('[경고] 타임아웃 실패:', error);
          timeoutResult = '타임아웃 실패 (권한·역할 순서 확인)';
        }
      }
    }

    await interaction.editReply({
      embeds: [
        new EmbedBuilder()
          .setTitle('⚠️ 경고')
          .setColor(COLORS.warning)
          .setDescription(`<@${user.id}> 님에게 경고 **#${record.id}** 을(를) 주었습니다.`)
          .addFields(
            { name: '대상', value: `${user.tag} (${user.id})`, inline: true },
            { name: '경고 번호', value: `#${record.id}`, inline: true },
            { name: '누적', value: `${total}회`, inline: true },
            { name: '사유', value: truncate(reason, 1024) },
            { name: '타임아웃', value: timeoutResult, inline: true },
          ),
      ],
    });

    await logEvent(interaction.client, guildId, 'security', {
      title: '⚠️ 경고 부여',
      description: `${interaction.user.tag} 님이 <@${user.id}> 님에게 경고를 주었습니다.`,
      fields: [
        { name: '대상', value: `${user.tag} (${user.id})`, inline: true },
        { name: '경고', value: `#${record.id} (누적 ${total}회)`, inline: true },
        { name: '관리자', value: `${interaction.user.tag} (${interaction.user.id})`, inline: true },
        { name: '사유', value: truncate(reason, 1024) },
        { name: '타임아웃', value: timeoutResult, inline: true },
      ],
      color: COLORS.warning,
    });
  },
};

export default command;
