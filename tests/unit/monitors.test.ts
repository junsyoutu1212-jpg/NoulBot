import assert from 'node:assert/strict';
import fs from 'node:fs';
import { after, afterEach, beforeEach, describe, test } from 'node:test';

import {
  due,
  extractAmount,
  findMassRankBursts,
  parseCursorTime,
  pollAuditLog,
  startMonitors,
  stopMonitors,
  tick,
  type MassRankBurst,
} from '../../src/services/monitors';
import type { AuditEntry } from '../../src/services/roblox';
import * as store from '../../src/services/store';
import { createClient, createGuild } from '../helpers/fakes';
import { dataFilePath, removeTempDataDir, useTempDataDir } from '../helpers/sandbox';

const dataDir = useTempDataDir('monitors');
const GUILD = 'guild-monitors';

const noblox = require('noblox.js') as Record<string, any>;
const restores: (() => void)[] = [];

function stubAuditLog(entries: any[] | (() => any[])): any[] {
  const calls: any[] = [];
  const original = noblox.getAuditLog;
  noblox.getAuditLog = async (...args: any[]) => {
    calls.push(args);
    const data = typeof entries === 'function' ? entries() : entries;
    return { data };
  };
  restores.push(() => {
    noblox.getAuditLog = original;
  });
  return calls;
}

function resetStore(): void {
  store.saveNow();
  fs.rmSync(dataFilePath(dataDir), { force: true });
  store.reloadFromDisk();
}

beforeEach(() => {
  while (restores.length) restores.pop()!();
  resetStore();
});

afterEach(() => {
  while (restores.length) restores.pop()!();
});

after(() => {
  stopMonitors();
  removeTempDataDir(dataDir);
});

function auditEntry(options: {
  actionType?: string;
  actorId?: number;
  actorName?: string;
  created?: Date;
  description?: any;
} = {}) {
  return {
    actionType: options.actionType ?? 'ChangeRank',
    actor: { user: { username: options.actorName ?? 'Moderator', userId: options.actorId ?? 7 } },
    created: options.created ?? new Date('2026-01-01T00:00:00Z'),
    description: options.description ?? { TargetId: 1 },
  };
}

function entryAt(seconds: number, options: Parameters<typeof auditEntry>[0] = {}): AuditEntry {
  return {
    actionType: options.actionType ?? 'ChangeRank',
    actorName: options.actorName ?? 'Moderator',
    actorId: options.actorId ?? 7,
    created: new Date(Date.UTC(2026, 0, 1, 0, 0, 0) + seconds * 1000),
    description: '대상 직급 변경',
    raw: options.description ?? { TargetId: 1 },
  };
}

describe('폴링 주기', () => {
  test('기록이 없으면 바로 실행', () => {
    assert.equal(due(undefined, 60), true);
  });

  test('주기 전이면 실행하지 않는다', () => {
    const now = Date.parse('2026-01-01T00:00:30Z');
    assert.equal(due('2026-01-01T00:00:00Z', 60, now), false);
  });

  test('주기가 지나면 실행', () => {
    const now = Date.parse('2026-01-01T00:01:00Z');
    assert.equal(due('2026-01-01T00:00:00Z', 60, now), true);
  });

  test('잘못된 시각은 실행으로 본다', () => {
    assert.equal(due('nope', 60), true);
  });

  test('주기가 0 이면 항상 실행', () => {
    assert.equal(due(new Date().toISOString(), 0), true);
  });
});

describe('커서 파싱', () => {
  test('ISO|action|actor 형식에서 시각을 꺼낸다', () => {
    assert.equal(
      parseCursorTime('2026-01-01T00:00:00.000Z|ChangeRank|7'),
      Date.parse('2026-01-01T00:00:00.000Z'),
    );
  });

  test('없거나 깨졌으면 0', () => {
    assert.equal(parseCursorTime(undefined), 0);
    assert.equal(parseCursorTime('깨진값'), 0);
  });
});

describe('금액 추출', () => {
  test('여러 키 모양을 지원한다', () => {
    assert.equal(extractAmount({ Amount: 500 }), 500);
    assert.equal(extractAmount({ amount: 300 }), 300);
    assert.equal(extractAmount({ Robux: 100 }), 100);
    assert.equal(extractAmount({ Currency: { amount: 42 } }), 42);
  });

  test('숫자가 아니면 0', () => {
    assert.equal(extractAmount({ Amount: '500' }), 0);
    assert.equal(extractAmount({ Amount: Number.NaN }), 0);
    assert.equal(extractAmount(null), 0);
    assert.equal(extractAmount('500'), 0);
    assert.equal(extractAmount({}), 0);
  });
});

describe('대량 직급 변경 탐지', () => {
  test('창 안의 건수가 기준에 닿으면 잡는다', () => {
    const entries = [entryAt(0), entryAt(10), entryAt(20), entryAt(30), entryAt(40), entryAt(50)];
    const bursts = findMassRankBursts(entries, 5, 300);

    assert.equal(bursts.length, 1);
    assert.equal(bursts[0]?.entries.length, 6);
    assert.equal(bursts[0]?.actorId, 7);
  });

  test('오래 흩어져 있으면 잡지 않는다', () => {
    const entries = [entryAt(0), entryAt(400), entryAt(800), entryAt(1200), entryAt(1600)];
    assert.deepEqual(findMassRankBursts(entries, 5, 300), []);
  });

  test('가장 많이 몰린 구간을 고른다', () => {
    const entries = [entryAt(0), entryAt(5), entryAt(10), entryAt(1000), entryAt(1005)];
    const bursts = findMassRankBursts(entries, 3, 30);

    assert.equal(bursts.length, 1);
    assert.equal(bursts[0]?.entries.length, 3);
  });

  test('실행자별로 따로 판정한다', () => {
    const a = [entryAt(0, { actorId: 1 }), entryAt(1, { actorId: 1 }), entryAt(2, { actorId: 1 })];
    const b = [entryAt(0, { actorId: 2 }), entryAt(1, { actorId: 2 })];
    const bursts = findMassRankBursts([...a, ...b], 3, 60);

    assert.equal(bursts.length, 1);
    assert.equal(bursts[0]?.actorId, 1);
  });

  test('직급 변경이 아닌 감사 로그는 무시한다', () => {
    const entries = [
      entryAt(0, { actionType: 'SpendGroupFunds' }),
      entryAt(1, { actionType: 'SpendGroupFunds' }),
      entryAt(2, { actionType: 'SpendGroupFunds' }),
    ];

    assert.deepEqual(findMassRankBursts(entries, 2, 60), []);
  });

  test('잘못된 날짜는 무시한다', () => {
    const bad = { ...entryAt(0), created: new Date('nope') };
    assert.deepEqual(findMassRankBursts([bad, bad, bad], 2, 60), []);
  });

  test('기준이 1 이면 한 건도 잡는다', () => {
    const bursts = findMassRankBursts([entryAt(0)], 1, 60);
    assert.equal(bursts.length, 1);
  });

  test('이름은 구간의 첫 실행자 이름', () => {
    const burst: MassRankBurst | undefined = findMassRankBursts(
      [entryAt(0, { actorName: '첫사람' }), entryAt(1, { actorName: '둘째' })],
      2,
      60,
    )[0];

    assert.equal(burst?.actorName, '첫사람');
  });
});

describe('감사 로그 폴링', () => {
  test('감시가 꺼져 있으면 아무 것도 하지 않는다', async () => {
    const calls = stubAuditLog([]);
    const client = createClient({ guild: createGuild({ id: GUILD }) });

    await pollAuditLog(client, GUILD);
    assert.equal(calls.length, 0);
  });

  test('주기 전이면 로블록스를 부르지 않는다', async () => {
    const settings = store.getGuild(GUILD);
    settings.monitors.auditLog.enabled = true;
    settings.monitors.cursor.lastPollAt = new Date().toISOString();
    store.save();

    const calls = stubAuditLog([]);
    await pollAuditLog(createClient(), GUILD);
    assert.equal(calls.length, 0);
  });

  test('로그를 읽고 커서를 저장한다', async () => {
    const settings = store.getGuild(GUILD);
    settings.monitors.auditLog.enabled = true;
    settings.monitors.auditLog.massRankThreshold = 10;
    store.save();

    stubAuditLog([auditEntry({ created: new Date('2026-01-01T00:00:00Z') })]);
    await pollAuditLog(createClient(), GUILD);

    assert.match(store.getGuild(GUILD).monitors.cursor.auditKey ?? '', /^\d{4}-\d{2}-\d{2}T/);
    assert.ok(store.getGuild(GUILD).monitors.cursor.lastPollAt);
  });

  test('대량 직급 변경을 보안 로그로 남긴다', async () => {
    const settings = store.getGuild(GUILD);
    settings.monitors.auditLog.enabled = true;
    settings.monitors.auditLog.massRankThreshold = 3;
    settings.monitors.auditLog.massRankWindowSec = 300;
    store.save();

    stubAuditLog([
      auditEntry({ created: new Date('2026-01-01T00:00:00Z') }),
      auditEntry({ created: new Date('2026-01-01T00:00:10Z') }),
      auditEntry({ created: new Date('2026-01-01T00:00:20Z') }),
    ]);

    await pollAuditLog(createClient(), GUILD);

    const logs = store.getLogs(GUILD, 'security');
    assert.equal(logs.length, 1);
    assert.match(logs[0]?.title ?? '', /대량 직급 변경/);
    assert.match(logs[0]?.description ?? '', /3건/);
  });

  test('같은 로그를 두 번 알리지 않는다 (커서)', async () => {
    const settings = store.getGuild(GUILD);
    settings.monitors.auditLog.enabled = true;
    settings.monitors.auditLog.intervalSec = 0;
    settings.monitors.auditLog.robuxAlertEnabled = true;
    settings.monitors.auditLog.robuxThreshold = 0;
    store.save();

    stubAuditLog([
      auditEntry({
        actionType: 'SpendGroupFunds',
        created: new Date('2026-01-01T00:00:00Z'),
        description: { Amount: 100 },
      }),
    ]);

    const client = createClient();
    await pollAuditLog(client, GUILD);
    await pollAuditLog(client, GUILD);

    const logs = store.getLogs(GUILD, 'security').filter((log) => log.title.includes('그룹 자금'));
    assert.equal(logs.length, 1);
  });

  test('새 로그만 처리한다', async () => {
    const settings = store.getGuild(GUILD);
    settings.monitors.auditLog.enabled = true;
    settings.monitors.auditLog.intervalSec = 0;
    settings.monitors.auditLog.robuxAlertEnabled = true;
    settings.monitors.auditLog.robuxThreshold = 0;
    settings.monitors.cursor.auditKey = '2026-01-01T00:00:10.000Z|SpendGroupFunds|7';
    store.save();

    stubAuditLog([
      auditEntry({
        actionType: 'SpendGroupFunds',
        created: new Date('2026-01-01T00:00:05Z'),
        description: { Amount: 10 },
      }),
      auditEntry({
        actionType: 'SpendGroupFunds',
        created: new Date('2026-01-01T00:00:20Z'),
        description: { Amount: 20 },
      }),
    ]);

    await pollAuditLog(createClient(), GUILD);

    const logs = store.getLogs(GUILD, 'security').filter((log) => log.title.includes('그룹 자금'));
    assert.equal(logs.length, 1);
    assert.match(logs[0]?.fields?.map((field) => field.value).join(' ') ?? '', /20 R\$/);
  });

  test('임계값보다 작은 지출은 알리지 않는다', async () => {
    const settings = store.getGuild(GUILD);
    settings.monitors.auditLog.enabled = true;
    settings.monitors.auditLog.robuxAlertEnabled = true;
    settings.monitors.auditLog.robuxThreshold = 100;
    store.save();

    stubAuditLog([
      auditEntry({
        actionType: 'SpendGroupFunds',
        created: new Date('2026-01-01T00:00:00Z'),
        description: { Amount: 99 },
      }),
      auditEntry({
        actionType: 'SpendGroupFunds',
        created: new Date('2026-01-01T00:00:01Z'),
        description: { Amount: -150 },
      }),
    ]);

    await pollAuditLog(createClient(), GUILD);

    const logs = store.getLogs(GUILD, 'security').filter((log) => log.title.includes('그룹 자금'));
    assert.equal(logs.length, 1, '절대값 150 은 임계값을 넘습니다.');
  });

  test('로블록스 조회가 실패해도 다음 주기를 기다린다', async () => {
    const settings = store.getGuild(GUILD);
    settings.monitors.auditLog.enabled = true;
    store.save();

    const original = noblox.getAuditLog;
    noblox.getAuditLog = async () => {
      throw new Error('429 TooManyRequests');
    };
    restores.push(() => {
      noblox.getAuditLog = original;
    });

    await assert.rejects(() => pollAuditLog(createClient(), GUILD), /429/);
    assert.ok(store.getGuild(GUILD).monitors.cursor.lastPollAt);
  });

  test('tick 은 한 서버가 실패해도 다른 서버를 계속 본다', async () => {
    for (const id of ['g1', 'g2']) {
      const settings = store.getGuild(id);
      settings.monitors.auditLog.enabled = true;
      store.save();
    }

    let call = 0;
    const original = noblox.getAuditLog;
    noblox.getAuditLog = async () => {
      call += 1;
      if (call === 1) throw new Error('첫 서버 실패');
      return { data: [] };
    };
    restores.push(() => {
      noblox.getAuditLog = original;
    });

    const first = createGuild({ id: 'g1' });
    const second = createGuild({ id: 'g2' });
    const client = createClient({ guild: first });
    client.guilds.cache.set('g2', second);

    await tick(client);

    assert.ok(store.getGuild('g1').monitors.cursor.lastPollAt);
    assert.ok(store.getGuild('g2').monitors.cursor.lastPollAt);
  });
});

describe('감시 시작/종료', () => {
  test('두 번 시작해도 타이머는 하나, 종료해도 안전하다', () => {
    const client = createClient();
    startMonitors(client);
    startMonitors(client);
    stopMonitors();
    stopMonitors();
  });
});
