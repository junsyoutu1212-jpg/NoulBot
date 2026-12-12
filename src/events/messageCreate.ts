import type { Client, Message } from 'discord.js';

import { COLORS } from '../lib/constants';
import { logEvent } from '../services/logger';
import { checkMessage } from '../services/security';
import * as store from '../services/store';

/**
 * 채팅 포인트 자동 적립
 * - 쿨타임마다 메시지 1개당 정해진 포인트를 지급합니다.
 * - 도배/매크로가 감지되면 포인트를 주지 않고 보안 로그만 남깁니다. (메시지 삭제는 하지 않습니다)
 */
export async function handleMessage(client: Client, message: Message): Promise<void> {
  if (!message.inGuild() || message.author.bot || message.system) return;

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
  wallet.messages += 1;

  if (wallet.lastMessageAt && now - wallet.lastMessageAt < antiAbuse.pointCooldownSec * 1000) {
    store.saveWallet(wallet, guildId);
    return;
  }

  wallet.lastMessageAt = now;
  wallet.points += Math.max(1, antiAbuse.pointsPerMessage);
  store.saveWallet(wallet, guildId);
}
