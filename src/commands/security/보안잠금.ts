import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS, discordTime, truncate } from '../../lib/constants';
import { ensureGuild, ensureStaff, respondError } from '../../lib/guards';
import { logEvent } from '../../services/logger';
import * as store from '../../services/store';
import type { BotCommand } from '../../types/command';

/** 잠금 중에 막히는 기능 안내 (events/interactionCreate 와 같은 목록) */
const BLOCKED = '직급변경 · 승급 · 강등 · 대량직급변경 · 그룹직급초기화 · 인증 · 재인증 · 인증해제 · 강제인증 · 강제인증해제 · 상점 · 칭호뽑기 · 송금 · 포인트지급';

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('보안잠금')
    .setDescription('비상 시 직급·인증·경제 명령을 잠급니다. (관리자)')
    .addBooleanOption((option) =>
      option.setName('해제').setDescription('잠금을 풀려면 true (기본: 잠그기)').setRequired(false),
    )
    .addStringOption((option) =>
      option.setName('사유').setDescription('잠그는 이유 (기록용)').setRequired(false).setMaxLength(200),
    ),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;
    const guildId = interaction.guildId;
    if (!guildId) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    if (!(await ensureStaff(interaction))) return;

    const unlock = interaction.options.getBoolean('해제') ?? false;
    const reason = (interaction.options.getString('사유') ?? '').trim();

    try {
      const before = store.getLockdown(guildId);

      if (unlock && !before.active) {
        await interaction.editReply({
          embeds: [new EmbedBuilder().setColor(COLORS.warning).setDescription('지금은 잠겨 있지 않습니다.')],
        });
        return;
      }

      if (!unlock && before.active) {
        await interaction.editReply({
          embeds: [
            new EmbedBuilder()
              .setColor(COLORS.warning)
              .setDescription(
                `이미 잠겨 있습니다. (${before.at ? discordTime(new Date(before.at), 'R') : '시각 미상'}${before.reason ? ` · ${before.reason}` : ''})`,
              ),
          ],
        });
        return;
      }

      const state = store.setLockdown(guildId, {
        active: !unlock,
        by: interaction.user.tag,
        ...(reason ? { reason } : {}),
      });

      await interaction.editReply({
        embeds: [
          new EmbedBuilder()
            .setTitle(state.active ? '🔒 보안 잠금' : '🔓 보안 잠금 해제')
            .setColor(state.active ? COLORS.danger : COLORS.success)
            .setDescription(
              state.active
                ? `민감한 명령을 잠갔습니다.\n막히는 기능: ${BLOCKED}`
                : '민감한 명령을 다시 쓸 수 있습니다.',
            )
            .setFooter({ text: reason ? `사유: ${truncate(reason, 100)}` : `실행: ${interaction.user.tag}` }),
        ],
      });

      await logEvent(interaction.client, guildId, 'security', {
        title: state.active ? '🔒 보안 잠금' : '🔓 보안 잠금 해제',
        description: `${interaction.user.tag} 님이 보안 잠금을 ${state.active ? '켰습니다' : '껐습니다'}.`,
        fields: reason ? [{ name: '사유', value: reason, inline: false }] : [],
        color: state.active ? COLORS.danger : COLORS.success,
      });
    } catch (error) {
      await respondError(interaction, error instanceof Error ? error.message : '보안 잠금을 바꾸지 못했습니다.');
    }
  },
};

export default command;
