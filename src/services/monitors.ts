import type { Client } from 'discord.js';

import { COLORS, formatNumber, truncate } from '../lib/constants';
import { logEvent } from './logger';
import { getAuditLogEntries, type AuditEntry } from './roblox';
import * as store from './store';

/**
 * 백그라운드 감시
 * - 그룹 감사 로그: 대량 승급/강등, 로벅스 지출 알림
 * 설정은 `/감사로그감시`, `/대량승급감지`, `/로벅스지출알림` 에서 합니다.
 */

const TICK_MS = 30_000;
let ticker: NodeJS.Timeout | null = null;

export function startMonitors(client: Client): void {
  if (ticker) return;
  ticker = setInterval(() => {
    void tick(client);
  }, TICK_MS);
  ticker.unref?.();
  console.log('[감시] 백그라운드 감시를 시작했습니다.');
}

export function stopMonitors(): void {
  if (ticker) {
    clearInterval(ticker);
    ticker = null;
  }
}

async function tick(client: Client): Promise<void> {
  for (const guild of client.guilds.cache.values()) {
    try {
      await pollAuditLog(client, guild.id);
    } catch (error) {
      console.error(`[감시] ${guild.id} 처리 실패:`, error);
    }
  }
}

function due(cursorIso: string | undefined, intervalSec: number): boolean {
  if (!cursorIso) return true;
  const last = Date.parse(cursorIso);
  if (Number.isNaN(last)) return true;
  return Date.now() - last >= intervalSec * 1000;
}

async function pollAuditLog(client: Client, guildId: string): Promise<void> {
  const settings = store.getGuild(guildId);
  const config = settings.monitors.auditLog;
  if (!config.enabled) return;
  if (!due(settings.monitors.cursor.lastPollAt, config.intervalSec)) return;

  settings.monitors.cursor.lastPollAt = new Date().toISOString();
  store.save();

  const groupId = client.config.groupId;
  const entries = await getAuditLogEntries(groupId, 25);
  if (!entries.length) return;

  const cursorKey = settings.monitors.cursor.auditKey;
  const cursorTime = cursorKey ? Date.parse(cursorKey.split('|')[0] ?? '') : 0;
  const fresh = entries
    .filter((entry) => {
      const time = entry.created.getTime();
      return Number.isNaN(cursorTime) || time > cursorTime;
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

async function detectMassRankChanges(
  client: Client,
  guildId: string,
  entries: AuditEntry[],
  threshold: number,
  windowSec: number,
): Promise<void> {
  const changes = entries.filter((entry) => entry.actionType === 'ChangeRank');
  if (!changes.length) return;

  const windowMs = windowSec * 1000;
  const byActor = new Map<string, AuditEntry[]>();

  for (const entry of changes) {
    const key = `${entry.actorId}`;
    const list = byActor.get(key) ?? [];
    list.push(entry);
    byActor.set(key, list);
  }

  for (const [actorId, list] of byActor) {
    const times = list.map((entry) => entry.created.getTime()).sort((a, b) => a - b);
    const first = times[0];
    const last = times[times.length - 1];
    if (first === undefined || last === undefined) continue;
    if (last - first > windowMs) continue;

    const actorName = list[0]?.actorName ?? '알 수 없음';
    if (list.length >= threshold) {
      await logEvent(client, guildId, 'security', {
        title: '⚠️ 대량 직급 변경 감지',
        description: `${windowSec}초 안에 **${list.length}건**의 직급 변경이 있었습니다.`,
        fields: [
          { name: '실행자', value: `${actorName} (${actorId})`, inline: true },
          { name: '기준', value: `${threshold}건 / ${windowSec}초`, inline: true },
          {
            name: '최근 변경',
            value: truncate(list.slice(-5).map((entry) => entry.description || entry.actionType).join('\n')),
          },
        ],
        color: COLORS.warning,
      });
    }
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

  for (const entry of spends) {
    const amount = extractAmount(entry.raw);
    if (threshold > 0 && amount < threshold) continue;

    await logEvent(client, guildId, 'security', {
      title: '💰 그룹 자금 지출 감지',
      description: '그룹 자금이 사용되었습니다.',
      fields: [
        { name: '실행자', value: `${entry.actorName} (${entry.actorId})`, inline: true },
        { name: '금액', value: amount ? `${formatNumber(amount)} R$` : '알 수 없음', inline: true },
        { name: '내용', value: truncate(entry.description || entry.actionType) },
      ],
      color: COLORS.warning,
    });
  }
}

function extractAmount(raw: unknown): number {
  if (!raw || typeof raw !== 'object') return 0;
  const record = raw as Record<string, unknown>;
  for (const key of ['Amount', 'amount', 'Robux', 'robux', 'Currency']) {
    const value = record[key];
    if (typeof value === 'number') return value;
    if (typeof value === 'object' && value) {
      const nested = (value as Record<string, unknown>).amount;
      if (typeof nested === 'number') return nested;
    }
  }
  return 0;
}
