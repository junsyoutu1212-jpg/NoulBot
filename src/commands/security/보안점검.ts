import { EmbedBuilder, MessageFlags, PermissionFlagsBits, SlashCommandBuilder } from 'discord.js';
import type { GuildMember } from 'discord.js';

import { COLORS } from '../../lib/constants';
import { ensureGuild, ensureStaff } from '../../lib/guards';
import { checkGroupAccess, getGroupInfo } from '../../services/roblox';
import * as store from '../../services/store';
import type { BotCommand } from '../../types/command';

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('보안점검')
    .setDescription('봇·그룹·서버 설정 상태를 점검합니다. (관리자)'),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;
    const guildId = interaction.guildId;
    if (!guildId) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    if (!(await ensureStaff(interaction))) return;

    const checks: string[] = [];
    const settings = store.getGuild(guildId);

    // 1) Open Cloud API 키(그룹 접근)
    try {
      const cloudGroup = await checkGroupAccess(interaction.client.config.groupId);
      checks.push(`✅ Open Cloud API 키: ${cloudGroup.name} 그룹 접근 성공`);
    } catch {
      checks.push(
        '❌ Open Cloud API 키 접근 실패 — `ROBLOX_API_KEY` 와 권한 스코프(group:read·group:write·legacy-group:manage) 확인',
      );
    }

    // 2) 그룹 접근
    try {
      const group = await getGroupInfo(interaction.client.config.groupId);
      checks.push(`✅ 그룹: ${group.name} (${group.memberCount.toLocaleString('ko-KR')}명)`);
    } catch {
      checks.push('⚠️ 그룹 정보를 불러오지 못했습니다.');
    }

    // 3) 디스코드 권한
    const me = interaction.guild?.members.me as GuildMember | null | undefined;
    if (me) {
      const canRoles = me.permissions.has(PermissionFlagsBits.ManageRoles);
      checks.push(`${canRoles ? '✅' : '⚠️'} 역할 관리 권한: ${canRoles ? '있음' : '없음'}`);
    }

    // 4) 감시 상태
    const audit = settings.monitors.auditLog;
    checks.push(
      `${audit.enabled ? '✅' : '⚠️'} 감사 로그 감시: ${audit.enabled ? `${audit.intervalSec}초 주기` : '꺼짐'}`,
    );
    checks.push(
      `${audit.robuxAlertEnabled ? '✅' : '⚠️'} 로벅스 지출 알림: ${audit.robuxAlertEnabled ? '켜짐' : '꺼짐'}`,
    );

    // 5) 인증·보안 설정
    checks.push(`${settings.blockAltAccounts ? '✅' : '⚠️'} 부계정 차단: ${settings.blockAltAccounts ? '켜짐' : '꺼짐'}`);
    checks.push(`ℹ️ 블랙리스트: ${store.listBlacklist().length}개`);
    checks.push(`ℹ️ 잠긴 역할: ${store.listLockedRoles(guildId).length}개`);
    checks.push(`ℹ️ 인증 인원: ${store.listVerified().length}명`);

    // 6) 레이드 상태
    const raid = store.getRaid(guildId);
    const raidActive = raid.locked && raid.until > Date.now();
    checks.push(
      `${raidActive ? '🚨' : '✅'} 레이드 잠금: ${raidActive ? `<t:${Math.floor(raid.until / 1000)}:R> 까지` : '없음'}`,
    );

    const logChannels = Object.keys(settings.logChannels).length;
    checks.push(`ℹ️ 상세 로그 채널: ${logChannels}개 설정됨`);

    const embed = new EmbedBuilder()
      .setTitle('보안 점검 결과')
      .setColor(COLORS.info)
      .setDescription(checks.join('\n').slice(0, 4000))
      .setFooter({ text: '⚠️ 항목은 설정을 권장합니다.' });

    await interaction.editReply({ embeds: [embed] });
  },
};

export default command;
