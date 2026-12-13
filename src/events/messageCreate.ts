import type { Client, Message } from 'discord.js';
// 자동 이모지 반응을 다시 켤 때 함께 되살릴 타입 import 입니다.
// import type { GuildEmoji } from 'discord.js';

import { COLORS } from '../lib/constants';
import { logEvent } from '../services/logger';
import { checkMessage } from '../services/security';
import * as store from '../services/store';

/* ============================================================
 * [비활성화 2026-12-14] 지정 사용자 자동 이모지 반응
 * 요청에 따라 아래 로직과 handleMessage 안의 호출부를 주석 처리했습니다.
 * 다시 켜려면 아래 블록, 호출부, 맨 위의 GuildEmoji 타입 import 주석을
 * 모두 해제하면 됩니다.
 * ============================================================ */

// /** 자동 이모지 반응을 붙일 사용자 (지정된 한 명만) */
// export const AUTO_REACT_USER_ID = '1024272755786518529';
//
// /** 위 사용자의 메시지에 순서대로 붙일 길드 커스텀 이모지 이름 */
// export const AUTO_REACT_EMOJI_NAMES = ['emoji_10', 'emoji_11'] as const;
//
// /**
//  * 길드 커스텀 이모지를 이름으로 찾습니다.
//  * - 먼저 캐시에서 찾고, 없으면 길드 이모지 목록을 새로 받아 다시 찾습니다.
//  * - 없는 이모지·권한 부족 등으로 실패하면 null 을 돌려줍니다.
//  */
// async function findGuildEmoji(message: Message, name: string): Promise<GuildEmoji | null> {
//   const guild = message.guild;
//   if (!guild) return null;
//
//   const cached = guild.emojis.cache.find((emoji) => emoji.name === name);
//   if (cached) return cached;
//
//   try {
//     const fetched = await guild.emojis.fetch();
//     return fetched.find((emoji) => emoji.name === name) ?? null;
//   } catch {
//     return null;
//   }
// }
//
// /**
//  * 지정 사용자의 메시지에 emoji_10, emoji_11 을 순서대로 반응합니다.
//  * - 이모지가 없거나 반응 권한이 없어도 봇이 죽지 않도록 조용히 넘어갑니다.
//  */
// async function autoReact(message: Message): Promise<void> {
//   for (const name of AUTO_REACT_EMOJI_NAMES) {
//     const emoji = await findGuildEmoji(message, name);
//     if (!emoji) continue;
//
//     try {
//       await message.react(emoji);
//     } catch {
//       // 권한 부족·메시지 삭제·이모지 삭제 등으로 실패해도 무시합니다.
//     }
//   }
// }

/**
 * 채팅 포인트 자동 적립
 * - 쿨타임마다 메시지 1개당 정해진 포인트를 지급합니다.
 * - 도배/매크로가 감지되면 포인트를 주지 않고 보안 로그만 남깁니다. (메시지 삭제는 하지 않습니다)
 */
export async function handleMessage(client: Client, message: Message): Promise<void> {
  if (!message.inGuild() || message.author.bot || message.system) return;

  // [비활성화 2026-12-14] 지정 사용자의 메시지에는 포인트 설정과 상관없이 자동 이모지 반응을 붙입니다.
  // if (message.author.id === AUTO_REACT_USER_ID) {
  //   await autoReact(message);
  // }

  const guildId = message.guildId;
  const settings = store.getGuild(guildId);
  const antiAbuse = settings.antiAbuse;

  if (!antiAbuse.chatPointsEnabled) return;

  const content = message.content ?? '';

  // 블랙리스트에 연결된 사용자는 적립 제외
  const link = store.getVerified(message.author.id);
  if (link && store.isBlacklisted(link.robloxId)) return;

  const check = checkMessage(guildId, message.author.id, content, antiAbuse);
  if (!check.allowed) {
    await logEvent(client, guildId, 'security', {
      title: check.reason === 'macro' ? '🤖 매크로 의심 메시지' : '🌊 도배 감지',
      description: `${message.author} (${message.author.tag}) 님의 메시지가 감지되었습니다.`,
      fields: [
        { name: '채널', value: `<#${message.channelId}>`, inline: true },
        {
          name: '기준',
          value:
            check.reason === 'macro'
              ? `같은 내용 ${antiAbuse.duplicateLimit}회 반복`
              : `${antiAbuse.spamWindowSec}초 안에 ${antiAbuse.spamMaxMessages}개`,
          inline: true,
        },
        { name: '내용', value: content.slice(0, 300) || '(내용 없음)', inline: false },
      ],
      color: COLORS.warning,
    });
    return;
  }

  const wallet = store.getWallet(guildId, message.author.id);
  const now = Date.now();

  const cooldownSec = Number.isFinite(antiAbuse.pointCooldownSec)
    ? Math.max(0, Math.trunc(antiAbuse.pointCooldownSec))
    : 0;
  const cooldownMs = cooldownSec * 1000;
  const last = wallet.lastMessageAt;

  // 메시지 수·경험치는 쿨타임과 상관없이 기록합니다. (도배는 위에서 이미 걸러졌습니다)
  store.recordMessage(guildId, message.author.id);

  // 서버 시계가 뒤로 가 lastMessageAt 이 미래가 된 경우에는 쿨타임을 무시합니다.
  if (cooldownMs > 0 && typeof last === 'number' && last <= now && now - last < cooldownMs) {
    return;
  }

  const points = Number.isFinite(antiAbuse.pointsPerMessage)
    ? Math.max(1, Math.trunc(antiAbuse.pointsPerMessage))
    : 2;
  store.addPoints(guildId, message.author.id, points);
}
