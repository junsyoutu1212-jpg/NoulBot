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
 *
 * 추적 기록은 메모리에만 두고, 512MB 환경에서도 무한히 늘지 않도록 상한을 둡니다.
 */

interface MessageRecord {
  timestamps: number[];
  lastContent: string;
  sameCount: number;
}

const messageHistory = new Map<string, MessageRecord>();
const joinHistory = new Map<string, number[]>();

const MAX_TRACKED_USERS = 5000;
const MAX_JOIN_HISTORY = 1000;

export type SpamReason = 'spam' | 'macro';

export interface SpamCheck {
  allowed: boolean;
  reason?: SpamReason;
}

/** 설정값이 손상되어도 감지가 무력화되지 않게 최소값을 보장합니다. */
function safeInt(value: unknown, fallback: number, min: number, max: number): number {
  const parsed = typeof value === 'number' && Number.isFinite(value) ? Math.trunc(value) : fallback;
  return Math.min(max, Math.max(min, parsed));
}

/** 도배/매크로 설정을 실제 판정에 쓸 수 있는 값으로 정리합니다. */
export function normalizeSpamConfig(config: Partial<store.AntiAbuseConfig> = {}): {
  windowSec: number;
  maxMessages: number;
  duplicateLimit: number;
} {
  return {
    windowSec: safeInt(config.spamWindowSec, store.DEFAULT_ANTI_ABUSE.spamWindowSec, 1, 3600),
    maxMessages: safeInt(config.spamMaxMessages, store.DEFAULT_ANTI_ABUSE.spamMaxMessages, 2, 1000),
    duplicateLimit: safeInt(config.duplicateLimit, store.DEFAULT_ANTI_ABUSE.duplicateLimit, 2, 1000),
  };
}

/** 레이드 판정 설정을 정리합니다. */
export function normalizeRaidConfig(config: Partial<store.AntiAbuseConfig> = {}): {
  windowSec: number;
  threshold: number;
} {
  return {
    windowSec: safeInt(config.raidWindowSec, store.DEFAULT_ANTI_ABUSE.raidWindowSec, 1, 3600),
    threshold: safeInt(config.raidJoinThreshold, store.DEFAULT_ANTI_ABUSE.raidJoinThreshold, 2, 1000),
  };
}

/** 메시지를 검사합니다. 도배/매크로면 allowed=false. */
export function checkMessage(
  guildId: string,
  userId: string,
  content: string,
  config: store.AntiAbuseConfig,
): SpamCheck {
  const { windowSec, maxMessages, duplicateLimit } = normalizeSpamConfig(config);
  const key = `${guildId}:${userId}`;
  const now = Date.now();
  const windowMs = windowSec * 1000;

  let record = messageHistory.get(key);
  if (!record) {
    record = { timestamps: [], lastContent: '', sameCount: 0 };
  }

  record.timestamps = record.timestamps.filter((time) => now - time <= windowMs);
  record.timestamps.push(now);

  // 방금 쓴 사용자를 Map 의 맨 뒤로 옮깁니다. (Map 은 삽입 순서를 유지합니다)
  // 그래야 아래에서 가장 오래된 키를 지울 때 이 사용자의 기록이 지워져
  // 도배 카운트가 초기화되는 일이 없습니다.
  messageHistory.delete(key);
  messageHistory.set(key, record);

  const normalized = (content ?? '').trim().toLowerCase();
  if (normalized && normalized === record.lastContent) {
    record.sameCount += 1;
  } else {
    record.lastContent = normalized;
    record.sameCount = 1;
  }

  // Map 은 삽입 순서를 유지하므로, 가장 오래된 키를 지우면 LRU 에 가깝게 동작합니다.
  while (messageHistory.size > MAX_TRACKED_USERS) {
    const oldest = messageHistory.keys().next().value;
    if (oldest === undefined || oldest === key) break;
    messageHistory.delete(oldest);
  }

  if (record.sameCount >= duplicateLimit) {
    return { allowed: false, reason: 'macro' };
  }

  // maxMessages 개까지는 허용하고, 그 다음 메시지부터 차단합니다.
  if (record.timestamps.length > maxMessages) {
    return { allowed: false, reason: 'spam' };
  }

  return { allowed: true };
}

/** 입장을 기록하고 레이드 여부를 돌려줍니다. */
export function registerJoin(
  guildId: string,
  config: store.AntiAbuseConfig,
): { count: number; raid: boolean } {
  const { windowSec, threshold } = normalizeRaidConfig(config);
  const now = Date.now();
  const windowMs = windowSec * 1000;

  const history = (joinHistory.get(guildId) ?? []).filter((time) => now - time <= windowMs);
  history.push(now);

  // 판정 기준이 매우 높게 설정되어도 기록이 무한히 쌓이지 않게 합니다.
  if (history.length > MAX_JOIN_HISTORY) history.splice(0, history.length - MAX_JOIN_HISTORY);
  joinHistory.set(guildId, history);

  return { count: history.length, raid: history.length >= threshold };
}

/** 테스트·재시작 준비용: 메모리 추적 기록을 비웁니다. */
export function resetTracking(): void {
  messageHistory.clear();
  joinHistory.clear();
  lockdownInFlight.clear();
  clearRaidTimers();
}

export const RAID_LOCK_MS = 10 * 60 * 1000;

/**
 * 같은 서버에서 잠금 요청이 동시에 들어오면(레이드 중 입장 이벤트가 겹칠 때)
 * 인증 수준을 두 번 올리고 로그를 두 번 남기는 일이 생깁니다. 진행 중인 요청을 표시해 막습니다.
 */
const lockdownInFlight = new Set<string>();

/** 서버별 자동 해제 타이머 (재시작 뒤 `resumeRaidLocks` 로 다시 예약됩니다) */
const raidTimers = new Map<string, NodeJS.Timeout>();

function scheduleRelease(client: Client, guild: Guild, delayMs: number): void {
  const existing = raidTimers.get(guild.id);
  if (existing) clearTimeout(existing);

  const timer = setTimeout(() => {
    raidTimers.delete(guild.id);
    void releaseLockdown(client, guild, '잠금 시간 종료');
  }, Math.max(0, delayMs));
  timer.unref?.();
  raidTimers.set(guild.id, timer);
}

/**
 * 봇이 다시 켜졌을 때 남아 있는 레이드 잠금을 이어서 처리합니다.
 *
 * 잠금 상태는 저장되지만 타이머는 메모리에만 있어, 이 과정이 없으면
 * 재시작 뒤 서버 인증 수준이 '높음'으로 영원히 남습니다.
 */
export async function resumeRaidLocks(client: Client): Promise<void> {
  if (!client?.guilds?.cache) return;

  for (const guild of client.guilds.cache.values()) {
    try {
      const state = store.getRaid(guild.id);
      if (!state.locked) continue;

      const remaining = state.until - Date.now();
      if (remaining > 0) {
        scheduleRelease(client, guild, remaining);
        continue;
      }

      await releaseLockdown(client, guild, '잠금 시간이 지나 해제했습니다.');
    } catch (error) {
      console.error(`[보안] ${guild.id} 레이드 잠금 복구 실패:`, error);
    }
  }
}

/** 테스트용: 예약된 레이드 해제 타이머를 모두 취소합니다. */
export function clearRaidTimers(): void {
  for (const timer of raidTimers.values()) clearTimeout(timer);
  raidTimers.clear();
}

/** 레이드 자동 잠금: 서버 인증 수준을 높이고 10분 뒤 되돌립니다. */
export async function triggerLockdown(client: Client, guild: Guild, reason: string): Promise<void> {
  if (lockdownInFlight.has(guild.id)) return;

  const state = store.getRaid(guild.id);
  if (state.locked && state.until > Date.now()) return;

  lockdownInFlight.add(guild.id);

  try {
    const previousLevel = guild.verificationLevel;

    try {
      if (guild.verificationLevel < GuildVerificationLevel.High) {
        await guild.setVerificationLevel(GuildVerificationLevel.High, `안티레이드 잠금: ${reason}`);
      }
    } catch (error) {
      console.error('[보안] 잠금 실패:', error);
    }

    store.setRaid(guild.id, {
      locked: true,
      until: Date.now() + RAID_LOCK_MS,
      previousVerificationLevel: previousLevel,
    });

    await logEvent(client, guild.id, 'security', {
      title: '🚨 레이드 자동 잠금',
      description: `${reason}\n서버 인증 수준을 **높음**으로 올렸습니다. 10분 뒤 자동으로 되돌립니다.`,
      color: COLORS.danger,
    });

    scheduleRelease(client, guild, RAID_LOCK_MS);
  } finally {
    lockdownInFlight.delete(guild.id);
  }
}

/** 레이드 잠금을 해제합니다. (잠겨 있지 않으면 아무 것도 하지 않습니다) */
export async function releaseLockdown(client: Client, guild: Guild, reason: string): Promise<void> {
  const state = store.getRaid(guild.id);
  if (!state.locked) {
    const timer = raidTimers.get(guild.id);
    if (timer) {
      clearTimeout(timer);
      raidTimers.delete(guild.id);
    }
    return;
  }

  const timer = raidTimers.get(guild.id);
  if (timer) {
    clearTimeout(timer);
    raidTimers.delete(guild.id);
  }

  try {
    const previous = state.previousVerificationLevel;
    const restorable =
      typeof previous === 'number' &&
      Number.isInteger(previous) &&
      previous >= GuildVerificationLevel.None &&
      previous <= GuildVerificationLevel.VeryHigh;

    if (restorable && guild.verificationLevel !== previous) {
      await guild.setVerificationLevel(previous, `안티레이드 해제: ${reason}`);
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
