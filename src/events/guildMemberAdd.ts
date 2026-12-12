import type { Client, GuildMember } from 'discord.js';

import { COLORS } from '../lib/constants';
import { logEvent } from '../services/logger';
import { getUser } from '../services/roblox';
import { triggerLockdown, registerJoin } from '../services/security';
import * as store from '../services/store';

/**
 * 새 멤버 처리
 * 1) 짧은 시간에 여러 명이 들어오면 레이드로 보고 자동 잠금
 * 2) 이미 인증한 사용자라면 인증 역할을 다시 지급하고 닉네임을 동기화
 */
export async function handleGuildMemberAdd(client: Client, member: GuildMember): Promise<void> {
  const guildId = member.guild.id;
  const settings = store.getGuild(guildId);
  const antiAbuse = settings.antiAbuse;

  const { count, raid } = registerJoin(guildId, antiAbuse);

  if (raid && antiAbuse.raidAutoLockdown) {
    await triggerLockdown(client, member.guild, `${antiAbuse.raidWindowSec}초 안에 ${count}명 입장`);
    return;
  }

  await logEvent(client, guildId, 'auth', {
    title: '👋 새 멤버 입장',
    description: `${member} (${member.user.tag})`,
    fields: [{ name: '현재 인원', value: `${member.guild.memberCount}명`, inline: true }],
    color: COLORS.success,
  });

  const link = store.getVerified(member.id);
  if (!link) return;

  // 로블록스 닉네임이 바뀌었으면 갱신
  try {
    const robloxUser = await getUser(link.robloxId);
    if (robloxUser.name !== link.robloxName) {
      store.setVerified(member.id, robloxUser.id, robloxUser.name);
    }
  } catch (error) {
    console.error('[입장] 로블록스 정보 동기화 실패:', error);
  }

  const roleId = client.config.verifiedRoleId;
  if (!roleId) return;

  if (!member.roles.cache.has(roleId)) {
    await member.roles
      .add(roleId, '이전 인증 기록 동기화')
      .then(async () => {
        await logEvent(client, guildId, 'auth', {
          title: '🔁 인증 역할 자동 동기화',
          description: `${member} 님은 이전에 인증한 기록이 있어 역할을 다시 지급했습니다.`,
          fields: [{ name: '로블록스', value: `${link.robloxName} (${link.robloxId})`, inline: true }],
          color: COLORS.info,
        });
      })
      .catch((error: unknown) => {
        console.error('[입장] 역할 지급 실패:', error);
      });
  }
}
