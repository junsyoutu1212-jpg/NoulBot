import type { Client } from 'discord.js';

import { COLORS, formatNumber, truncate } from '../lib/constants';
import { logEvent } from './logger';
import { getAuditLogEntries, type AuditEntry } from './roblox';
import * as store from './store';

/**
 * 백그라운드 감시
 * - 그룹 감사 로그: 대량 승급/강등, 로벅스 지출 알림
 * 설정은 `/감사로그감시`, `/대량승급감지`, `/로벅스지출알림` 에서 합니다.
 *
 * 512MB 환경을 위해 한 번에 25건만 읽고, 서버별 주기를 지켜 폴링합니다.
 */

export const TICK_MS = 30_000;
let ticker: NodeJS.Timeout | null = null;
let ticking = false;

export function startMonitors(client: Client): void {
  if (ticker) return;
  ticker = setInterval(() => {
    // 로블록스 응답이 느릴 때 다음 주기가 겹쳐 돌면 요청이 두 배로 나갑니다.
    if (ticking) return;
    ticking = true;
    void tick(client)
      .catch((error) => console.error('[감시] 처리 실패:', error))
      .finally(() => {
        ticking = false;
      });
  }, TICK_MS);
  ticker.unref?.();
  console.log('[감시] 백그라운드 감시를 시작했습니다.');
}

export function stopMonitors(): void {
  ticking = false;
  if (ticker) {
    clearInterval(ticker);
    ticker = null;
  }
}

function isMonitoring(client: Client): boolean {
  return Boolean(client?.guilds?.cache);
}

/** 감시 주기가 되었는지 확인합니다. (잘못된 시각이면 즉시 실행) */
export function due(cursorIso: string | undefined, intervalSec: number, now = Date.now()): boolean {
  if (!cursorIso) return true;

  const last = Date.parse(cursorIso);
  if (Number.isNaN(last)) return true;

  const interval = Number.isFinite(intervalSec) ? Math.max(0, intervalSec) : 0;
  return now - last >= interval * 1000;
}

/**
 * 감사 로그 커서 문자열(`${ISO}|${actionType}|${actorId}`)에서 시각만 꺼냅니다.
 * 형식이 깨졌으면 0 을 돌려줘 다음 폴링에서 커서를 새로 잡게 합니다.
 */
export function parseCursorTime(cursorKey: string | undefined): number {
  if (!cursorKey) return 0;
  const iso = cursorKey.split('|')[0] ?? '';
  const parsed = Date.parse(iso);
  return Number.isNaN(parsed) ? 0 : parsed;
}

/** 모든 서버의 감사 로그를 한 번 확인합니다. */
export async function tick(client: Client): Promise<void> {
  if (!isMonitoring(client)) return;

  // 만료된 인증 코드가 저장 파일에 쌓이지 않게 주기적으로 정리합니다.
  try {
    store.pruneExpiredPending();
  } catch (error) {
    console.error('[감시] 만료된 인증 코드를 정리하지 못했습니다:', error);
  }

  for (const guild of client.guilds.cache.values()) {
    try {
      await pollAuditLog(client, guild.id);
    } catch (error) {
      console.error(`[감시] ${guild.id} 처리 실패:`, error);
    }
  }
}

/** 한 서버의 감사 로그를 읽어 설정된 감시를 수행합니다. */
export async function pollAuditLog(client: Client, guildId: string): Promise<void> {
  const settings = store.getGuild(guildId);
  const config = settings.monitors.auditLog;
  if (!config.enabled) return;
  if (!due(settings.monitors.cursor.lastPollAt, config.intervalSec)) return;

  // 폴링 시각을 먼저 적어 두어, 요청이 실패해도 같은 주기에 반복 호출하지 않습니다.
  settings.monitors.cursor.lastPollAt = new Date().toISOString();
  store.save();

  const entries = await getAuditLogEntries(client.config.groupId, 25);
  if (!entries.length) return;

  const cursorTime = parseCursorTime(settings.monitors.cursor.auditKey);
  const fresh = entries
    .filter((entry) => {
      const time = entry.created?.getTime?.() ?? Number.NaN;
      return Number.isFinite(time) && time > cursorTime;
    })
    .sort((a, b) => a.created.getTime() - b.created.getTime());

  if (!fresh.length) return;

  const newest = fresh[fresh.length - 1];
  if (newest) {
    settings.monitors.cursor.auditKey = `${newest.created.toISOString()}|${newest.actionType}|${newest.actorId}`;
    store.save();
  }

  await detectMassRankChanges(client, guildId, fresh, config.massRankThreshold, config.massRankWindowSec);

  if (config.robuxAlertEnabled) {
    await alertRobuxSpend(client, guildId, fresh, config.robuxThreshold);
  }
}

export interface MassRankBurst {
  actorId: number;
  actorName: string;
  /** 창 안에서 가장 많이 몰린 구간의 변경들 */
  entries: AuditEntry[];
}

/**
 * 한 실행자가 `windowSec` 안에 `threshold` 건 이상 직급을 바꾼 구간을 찾습니다.
 *
 * 단순히 "가장 오래된 것과 최신 것의 차이"를 보면, 몇 시간에 걸쳐 조금씩 바뀐 경우를
 * 놓치거나 반대로 한 번에 몰린 경우를 놓칩니다. 그래서 시간순으로 정렬한 뒤
 * 두 포인터로 모든 구간을 확인해 가장 많이 몰린 구간을 찾습니다.
 */
export function findMassRankBursts(
  entries: AuditEntry[],
  threshold: number,
  windowSec: number,
): MassRankBurst[] {
  const limit = Number.isFinite(threshold) ? Math.max(1, Math.trunc(threshold)) : 1;
  const windowMs = (Number.isFinite(windowSec) ? Math.max(1, Math.trunc(windowSec)) : 1) * 1000;

  const byActor = new Map<number, AuditEntry[]>();

  for (const entry of entries) {
    if (entry.actionType !== 'ChangeRank') continue;
    if (!Number.isFinite(entry.created?.getTime?.() ?? Number.NaN)) continue;

    const list = byActor.get(entry.actorId) ?? [];
    list.push(entry);
    byActor.set(entry.actorId, list);
  }

  const bursts: MassRankBurst[] = [];

  for (const [actorId, all] of byActor) {
    const list = all.slice().sort((a, b) => a.created.getTime() - b.created.getTime());

    let bestStart = 0;
    let bestEnd = 0;
    let start = 0;

    for (let end = 0; end < list.length; end += 1) {
      const current = list[end];
      if (!current) continue;

      // 현재 시각 기준으로 창을 벗어난 항목은 앞에서 버립니다.
      while (start <= end) {
        const first = list[start];
        if (!first || current.created.getTime() - first.created.getTime() <= windowMs) break;
        start += 1;
      }

      if (end - start > bestEnd - bestStart) {
        bestStart = start;
        bestEnd = end;
      }
    }

    const window = list.slice(bestStart, bestEnd + 1);
    if (window.length >= limit) {
      bursts.push({
        actorId,
        actorName: window[0]?.actorName ?? '알 수 없음',
        entries: window,
      });
    }
  }

  return bursts;
}

async function detectMassRankChanges(
  client: Client,
  guildId: string,
  entries: AuditEntry[],
  threshold: number,
  windowSec: number,
): Promise<void> {
  const bursts = findMassRankBursts(entries, threshold, windowSec);

  for (const burst of bursts) {
    await logEvent(client, guildId, 'security', {
      title: '⚠️ 대량 직급 변경 감지',
      description: `${windowSec}초 안에 **${burst.entries.length}건**의 직급 변경이 있었습니다.`,
      fields: [
        { name: '실행자', value: `${burst.actorName} (${burst.actorId})`, inline: true },
        { name: '기준', value: `${threshold}건 / ${windowSec}초`, inline: true },
        {
          name: '최근 변경',
          value: truncate(
            burst.entries
              .slice(-5)
              .map((entry) => entry.description || entry.actionType)
              .join('\n'),
          ),
        },
      ],
      color: COLORS.warning,
    });
  }
}

async function alertRobuxSpend(
  client: Client,
  guildId: string,
  entries: AuditEntry[],
  threshold: number,
): Promise<void> {
  const spends = entries.filter(
    (entry) => entry.actionType === 'SpendGroupFunds' || entry.actionType === 'AdjustCurrencyAmounts',
  );

  const limit = Number.isFinite(threshold) ? Math.max(0, Math.trunc(threshold)) : 0;

  for (const entry of spends) {
    const amount = extractAmount(entry.raw);
    const magnitude = Math.abs(amount);
    if (limit > 0 && magnitude < limit) continue;

    await logEvent(client, guildId, 'security', {
      title: '💰 그룹 자금 지출 감지',
      description: '그룹 자금이 사용되었습니다.',
      fields: [
        { name: '실행자', value: `${entry.actorName} (${entry.actorId})`, inline: true },
        { name: '금액', value: magnitude ? `${formatNumber(amount)} R$` : '알 수 없음', inline: true },
        { name: '내용', value: truncate(entry.description || entry.actionType) },
      ],
      color: COLORS.warning,
    });
  }
}

/**
 * 감사 로그 설명 객체에서 금액을 꺼냅니다.
 * 로블록스는 같은 값을 `Amount`, `Robux`, `{ amount }` 등 여러 모양으로 보냅니다.
 */
export function extractAmount(raw: unknown): number {
  if (!raw || typeof raw !== 'object') return 0;
  const record = raw as Record<string, unknown>;

  for (const key of ['Amount', 'amount', 'Robux', 'robux', 'Currency']) {
    const value = record[key];
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (value && typeof value === 'object') {
      const nested = (value as Record<string, unknown>).amount;
      if (typeof nested === 'number' && Number.isFinite(nested)) return nested;
    }
  }

  return 0;
}
