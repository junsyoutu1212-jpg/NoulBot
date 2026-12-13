import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS, formatNumber, truncate } from '../../lib/constants';
import { ensureGuild, ensureStaff, respondError } from '../../lib/guards';
import { getGroupMembership, getUser } from '../../services/roblox';
import * as store from '../../services/store';
import type { BotCommand } from '../../types/command';

/** 경고 누적 위험 기준 */
const WARNING_THRESHOLD = 3;
/** 신규 계정 위험 기준 (일) */
const NEW_ACCOUNT_DAYS = 30;

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('위험유저조회')
    .setDescription('경고 누적·다중계정·신규 계정 의심 유저를 찾아 보여줍니다. (관리자)'),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;
    const guildId = interaction.guildId;
    if (!guildId) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    if (!(await ensureStaff(interaction))) return;

    const links = store.listVerified();
    const warnings = store.listWarnings(guildId);
    const tally = new Map<string, number>();
    for (const warning of warnings) tally.set(warning.userId, (tally.get(warning.userId) ?? 0) + 1);

    const findings: string[] = [];

    // 1) 경고 누적
    for (const [userId, count] of tally) {
      if (count >= WARNING_THRESHOLD) findings.push(`⚠️ <@${userId}> — 경고 ${count}건 누적`);
    }

    // 2) 한 로블록스 계정에 여러 디스코드 계정 (재인증 이력 포함)
    const byRoblox = new Map<number, Set<string>>();
    for (const link of links) {
      const set = byRoblox.get(link.robloxId) ?? new Set<string>();
      set.add(link.discordId);
      byRoblox.set(link.robloxId, set);
      for (const previous of link.previous) {
        const prevSet = byRoblox.get(previous.robloxId) ?? new Set<string>();
        prevSet.add(link.discordId);
        byRoblox.set(previous.robloxId, prevSet);
      }
    }
    for (const [robloxId, discordIds] of byRoblox) {
      if (discordIds.size > 1) {
        findings.push(
          `👥 로블록스 ${robloxId} — 디스코드 ${discordIds.size}개 계정 (${[...discordIds].map((id) => `<@${id}>`).join(', ')})`,
        );
      }
    }

    // 3) 신규 로블록스 계정 (최대 10명만 실제 조회)
    let checked = 0;
    for (const link of links.slice(0, 10)) {
      try {
        const user = await getUser(link.robloxId);
        const created = user.created?.getTime() ?? NaN;
        if (Number.isFinite(created) && Date.now() - created < NEW_ACCOUNT_DAYS * 24 * 60 * 60 * 1000) {
          const days = Math.max(0, Math.floor((Date.now() - created) / 86_400_000));
          findings.push(`🆕 <@${link.discordId}> — 로블록스 계정 생성 ${days}일 (${user.name})`);
        }
        checked += 1;
      } catch {
        // 조회 실패는 위험 판정에서 건너뜁니다.
      }
    }

    try {
      // 그룹 미가입 인증자도 위험 신호로 남깁니다. (한 명씩 확인)
      const groupId = interaction.client.config.groupId;
      for (const link of links.slice(0, 5)) {
        const membership = await getGroupMembership(groupId, link.robloxId).catch(() => undefined);
        if (membership === null) findings.push(`🚪 <@${link.discordId}> — 인증했지만 그룹 미가입 (${link.robloxName})`);
      }
    } catch {
      // 무시
    }

    await interaction.editReply({
      embeds: [
        new EmbedBuilder()
          .setTitle('위험 유저 점검')
          .setColor(findings.length ? COLORS.danger : COLORS.success)
          .setDescription(
            truncate(
              findings.slice(0, 20).join('\n') || '의심스러운 유저를 찾지 못했습니다. 🎉',
              4000,
            ),
          )
          .setFooter({
            text: `경고 기준 ${WARNING_THRESHOLD}건 · 신규 계정 ${NEW_ACCOUNT_DAYS}일 · 인증 ${formatNumber(links.length)}명 중 계정 나이 ${checked}명 확인`,
          }),
      ],
    });
  },
};

export default command;
