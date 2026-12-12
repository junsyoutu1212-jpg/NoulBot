import { GuildVerificationLevel } from 'discord.js';
import type { Client, Guild } from 'discord.js';

import { COLORS } from '../lib/constants';
import { logEvent } from './logger';
import * as store from './store';

/**
 * 안티어뷰징 / 안티레이드
 * - 도배(짧은 시간에 많은 메시지)와 매크로(같은 내용 반복) 감지
 * - 여러 명이 한꺼번에 들어오면 레이드로 보고 자동 잠금
 * - 대량 직급 변경·로벅스 지출은 monitors.ts 에서 감지
 */

interface MessageRecord {
  timestamps: number[];
  lastContent: string;
  sameCount: number;
}

const messageHistory = new Map<string, MessageRecord>();
const joinHistory = new Map<string, number[]>();

const MAX_TRACKED_USERS = 5000;

export type SpamReason = 'spam' | 'macro';

export interface SpamCheck {
  allowed: boolean;
  reason?: SpamReason;
}

/** 메시지를 검사합니다. 도배/매크로면 allowed=false. */
export function checkMessage(
  guildId: string,
  userId: string,
  content: string,
  config: store.AntiAbuseConfig,
): SpamCheck {
  const key = `${guildId}:${userId}`;
  const now = Date.now();
  const windowMs = config.spamWindowSec * 1000;

  let record = messageHistory.get(key);
  if (!record) {
    record = { timestamps: [], lastContent: '', sameCount: 0 };
    messageHistory.set(key, record);
  }

  record.timestamps = record.timestamps.filter((time) => now - time <= windowMs);
  record.timestamps.push(now);

  const normalized = content.trim().toLowerCase();
  if (normalized && normalized === record.lastContent) {
    record.sameCount += 1;
  } else {
    record.lastContent = normalized;
    record.sameCount = 1;
  }

  if (messageHistory.size > MAX_TRACKED_USERS) {
    const oldest = messageHistory.keys().next().value;
    if (oldest !== undefined) messageHistory.delete(oldest);
  }

  if (record.sameCount >= config.duplicateLimit) {
    return { allowed: false, reason: 'macro' };
  }

  if (record.timestamps.length >= config.spamMaxMessages) {
    return { allowed: false, reason: 'spam' };
  }

  return { allowed: true };
}

/** 입장을 기록하고 레이드 여부를 돌려줍니다. */
export function registerJoin(
  guildId: string,
  config: store.AntiAbuseConfig,
): { count: number; raid: boolean } {
  const now = Date.now();
  const windowMs = config.raidWindowSec * 1000;
  const history = (joinHistory.get(guildId) ?? []).filter((time) => now - time <= windowMs);
  history.push(now);
  joinHistory.set(guildId, history);

  return { count: history.length, raid: history.length >= config.raidJoinThreshold };
}

const RAID_LOCK_MS = 10 * 60 * 1000;

/** 레이드 자동 잠금: 서버 인증 수준을 높이고 10분 뒤 되돌립니다. */
export async function triggerLockdown(client: Client, guild: Guild, reason: string): Promise<void> {
  const state = store.getRaid(guild.id);
  if (state.locked && state.until > Date.now()) return;

  const previousLevel = guild.verificationLevel;

  try {
    if (guild.verificationLevel < GuildVerificationLevel.High) {
      await guild.setVerificationLevel(GuildVerificationLevel.High, `안티레이드 잠금: ${reason}`);
    }
  } catch (error) {
    console.error('[보안] 잠금 실패:', error);
  }

  store.setRaid(guild.id, { locked: true, until: Date.now() + RAID_LOCK_MS, previousVerificationLevel: previousLevel });

  await logEvent(client, guild.id, 'security', {
    title: '🚨 레이드 자동 잠금',
    description: `${reason}\n서버 인증 수준을 **높음**으로 올렸습니다. 10분 뒤 자동으로 되돌립니다.`,
    color: COLORS.danger,
  });

  const timer = setTimeout(() => {
    void releaseLockdown(client, guild, '잠금 시간 종료');
  }, RAID_LOCK_MS);
  timer.unref?.();
}

/** 레이드 잠금을 해제합니다. */
export async function releaseLockdown(client: Client, guild: Guild, reason: string): Promise<void> {
  const state = store.getRaid(guild.id);
  if (!state.locked) return;

  try {
    if (typeof state.previousVerificationLevel === 'number') {
      await guild.setVerificationLevel(state.previousVerificationLevel, `안티레이드 해제: ${reason}`);
    }
  } catch (error) {
    console.error('[보안] 잠금 해제 실패:', error);
  }

  store.setRaid(guild.id, { locked: false, until: 0 });

  await logEvent(client, guild.id, 'security', {
    title: '🔓 레이드 잠금 해제',
    description: reason,
    color: COLORS.success,
  });
}

/** 블랙리스트에 있는지 확인합니다. */
export function isBlacklisted(robloxId: number): boolean {
  return store.isBlacklisted(robloxId);
}
