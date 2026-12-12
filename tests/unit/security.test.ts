import assert from 'node:assert/strict';
import fs from 'node:fs';
import { after, beforeEach, describe, test } from 'node:test';

import {
  RAID_LOCK_MS,
  checkMessage,
  isBlacklisted,
  normalizeRaidConfig,
  normalizeSpamConfig,
  registerJoin,
  releaseLockdown,
  resetTracking,
  triggerLockdown,
} from '../../src/services/security';
import * as store from '../../src/services/store';
import { createClient, createGuild, createMember } from '../helpers/fakes';
import { dataFilePath, flushAsync, removeTempDataDir, useTempDataDir } from '../helpers/sandbox';

const dataDir = useTempDataDir('security');
const GUILD = 'guild-security';

function resetStore(): void {
  store.saveNow();
  fs.rmSync(dataFilePath(dataDir), { force: true });
  store.reloadFromDisk();
  resetTracking();
}

beforeEach(resetStore);
after(() => removeTempDataDir(dataDir));

const config = { ...store.DEFAULT_ANTI_ABUSE };

describe('도배·매크로 감지', () => {
  test('처음 메시지는 통과한다', () => {
    assert.deepEqual(checkMessage(GUILD, 'u1', '안녕', config), { allowed: true });
  });

  test('같은 내용을 반복 한도만큼 보내면 매크로로 막는다', () => {
    assert.equal(checkMessage(GUILD, 'u1', '같은말', config).allowed, true);
    assert.equal(checkMessage(GUILD, 'u1', '같은말', config).allowed, true);

    const third = checkMessage(GUILD, 'u1', '같은말', config);
    assert.equal(third.allowed, false);
    assert.equal(third.reason, 'macro');
  });

  test('대소문자와 앞뒤 공백이 달라도 같은 내용으로 본다', () => {
    checkMessage(GUILD, 'u1', 'Hello', config);
    checkMessage(GUILD, 'u1', '  hello  ', config);
    const result = checkMessage(GUILD, 'u1', 'HELLO', config);

    assert.equal(result.reason, 'macro');
  });

  test('내용이 바뀌면 반복 카운트가 초기화된다', () => {
    checkMessage(GUILD, 'u1', 'A', config);
    checkMessage(GUILD, 'u1', 'A', config);
    checkMessage(GUILD, 'u1', 'B', config);

    assert.equal(checkMessage(GUILD, 'u1', 'B', config).allowed, true);
  });

  test('빈 내용(첨부만 있는 메시지)은 매크로로 보지 않는다', () => {
    for (let i = 0; i < 5; i += 1) {
      assert.equal(checkMessage(GUILD, 'u1', '', config).allowed, true);
    }
  });

  test('창 안의 메시지가 한도를 넘으면 도배로 막는다', () => {
    for (let i = 1; i <= config.spamMaxMessages; i += 1) {
      const result = checkMessage(GUILD, 'u1', `메시지-${i}`, config);
      assert.equal(result.allowed, true, `${i}번째는 허용`);
    }

    const over = checkMessage(GUILD, 'u1', '메시지-마지막', config);
    assert.equal(over.allowed, false);
    assert.equal(over.reason, 'spam');
  });

  test('시간 창이 지나면 이전 메시지는 세지 않는다', () => {
    const realNow = Date.now;
    let now = realNow();
    Date.now = () => now;

    try {
      for (let i = 1; i <= config.spamMaxMessages; i += 1) {
        checkMessage(GUILD, 'u1', `m-${i}`, config);
      }
      assert.equal(checkMessage(GUILD, 'u1', 'over', config).reason, 'spam');

      now += (config.spamWindowSec + 1) * 1000;
      assert.equal(checkMessage(GUILD, 'u1', 'after-window', config).allowed, true);
    } finally {
      Date.now = realNow;
    }
  });

  test('서버·사용자별로 따로 센다', () => {
    checkMessage(GUILD, 'u1', '같은말', config);
    checkMessage(GUILD, 'u1', '같은말', config);

    assert.equal(checkMessage(GUILD, 'u2', '같은말', config).allowed, true);
    assert.equal(checkMessage('other-guild', 'u1', '같은말', config).allowed, true);
  });

  test('설정이 0/1 이어도 최소값으로 보정해 정상 동작한다', () => {
    const broken = { ...config, duplicateLimit: 0, spamMaxMessages: 1 };

    assert.deepEqual(normalizeSpamConfig(broken), {
      windowSec: config.spamWindowSec,
      maxMessages: 2,
      duplicateLimit: 2,
    });
    assert.equal(checkMessage(GUILD, 'u1', '한번', broken).allowed, true);
  });

  test('설정이 NaN 이어도 기본값을 쓴다', () => {
    const normalized = normalizeSpamConfig({
      spamWindowSec: Number.NaN,
      spamMaxMessages: Number.NaN,
      duplicateLimit: Number.NaN,
    });

    assert.equal(normalized.windowSec, store.DEFAULT_ANTI_ABUSE.spamWindowSec);
    assert.equal(normalized.maxMessages, store.DEFAULT_ANTI_ABUSE.spamMaxMessages);
    assert.equal(normalized.duplicateLimit, store.DEFAULT_ANTI_ABUSE.duplicateLimit);
  });
});

describe('레이드 입장 감지', () => {
  test('첫 입장은 레이드가 아니다', () => {
    assert.deepEqual(registerJoin(GUILD, config), { count: 1, raid: false });
  });

  test('창 안의 입장이 기준에 닿으면 레이드', () => {
    const raidConfig = { ...config, raidJoinThreshold: 3, raidWindowSec: 60 };

    registerJoin(GUILD, raidConfig);
    registerJoin(GUILD, raidConfig);
    const third = registerJoin(GUILD, raidConfig);

    assert.equal(third.count, 3);
    assert.equal(third.raid, true);
  });

  test('서버별로 따로 센다', () => {
    const raidConfig = { ...config, raidJoinThreshold: 2 };
    registerJoin(GUILD, raidConfig);
    assert.equal(registerJoin('other', raidConfig).raid, false);
  });

  test('창이 지나면 이전 입장은 사라진다', () => {
    const realNow = Date.now;
    let now = realNow();
    Date.now = () => now;

    try {
      const raidConfig = { ...config, raidJoinThreshold: 2, raidWindowSec: 10 };
      registerJoin(GUILD, raidConfig);

      now += 11_000;
      const next = registerJoin(GUILD, raidConfig);
      assert.equal(next.count, 1);
      assert.equal(next.raid, false);
    } finally {
      Date.now = realNow;
    }
  });

  test('기준이 1 이하로 깨져도 두 명부터 레이드', () => {
    assert.equal(normalizeRaidConfig({ raidJoinThreshold: 0 }).threshold, 2);

    const raidConfig = { ...config, raidJoinThreshold: 1 };
    assert.equal(registerJoin(GUILD, raidConfig).raid, false);
    assert.equal(registerJoin(GUILD, raidConfig).raid, true);
  });

  test('입장 기록이 무한히 쌓이지 않는다', () => {
    // 기준 상한(1000)에 닿으면 기록도 1000건에서 멈춥니다.
    const raidConfig = { ...config, raidJoinThreshold: 5000, raidWindowSec: 3600 };

    let last = { count: 0, raid: false };
    for (let i = 0; i < 2500; i += 1) {
      last = registerJoin(GUILD, raidConfig);
    }

    assert.equal(last.count, 1000);
    assert.equal(last.raid, true);
  });
});

describe('레이드 자동 잠금', () => {
  test('인증 수준을 높이고 상태를 저장한다', async () => {
    const guild = createGuild({ id: GUILD, verificationLevel: 1 });
    const client = createClient({ guild });

    await triggerLockdown(client, guild, '테스트 레이드');

    assert.equal(guild.verificationLevel, 3, 'High 단계(3)로 올라가야 합니다.');
    assert.equal(guild.verificationCalls.length, 1);

    const state = store.getRaid(GUILD);
    assert.equal(state.locked, true);
    assert.equal(state.previousVerificationLevel, 1);
    assert.ok(state.until > Date.now());

    const logs = store.getLogs(GUILD, 'security');
    assert.ok(logs.some((log) => log.title.includes('레이드 자동 잠금')));
  });

  test('이미 잠겨 있으면 다시 잠그지 않는다', async () => {
    const guild = createGuild({ id: GUILD });
    const client = createClient({ guild });
    store.setRaid(GUILD, { locked: true, until: Date.now() + 60_000, previousVerificationLevel: 1 });

    await triggerLockdown(client, guild, '중복');
    assert.equal(guild.verificationCalls.length, 0);
  });

  test('동시에 두 번 호출해도 한 번만 잠근다', async () => {
    const guild = createGuild({ id: GUILD, verificationLevel: 0 });
    const client = createClient({ guild });

    await Promise.all([triggerLockdown(client, guild, 'A'), triggerLockdown(client, guild, 'B')]);

    assert.equal(guild.verificationCalls.length, 1);
    const logs = store.getLogs(GUILD, 'security').filter((log) => log.title.includes('레이드 자동 잠금'));
    assert.equal(logs.length, 1);
  });

  test('이미 높음 단계면 올리지 않지만 잠금 상태는 기록한다', async () => {
    const guild = createGuild({ id: GUILD, verificationLevel: 3 });
    const client = createClient({ guild });

    await triggerLockdown(client, guild, '이미 높음');

    assert.equal(guild.verificationCalls.length, 0);
    assert.equal(store.getRaid(GUILD).locked, true);
  });

  test('인증 수준 변경이 실패해도 잠금 상태와 로그는 남는다', async () => {
    const guild = createGuild({ id: GUILD });
    guild.setVerificationLevel = async () => {
      throw new Error('권한 없음');
    };
    const client = createClient({ guild });

    await triggerLockdown(client, guild, '실패 케이스');

    assert.equal(store.getRaid(GUILD).locked, true);
    assert.ok(store.getLogs(GUILD, 'security').some((log) => log.title.includes('레이드 자동 잠금')));
  });

  test('해제하면 이전 인증 수준으로 되돌리고 상태를 지운다', async () => {
    const guild = createGuild({ id: GUILD, verificationLevel: 1 });
    const client = createClient({ guild });

    await triggerLockdown(client, guild, '레이드');
    await releaseLockdown(client, guild, '잠금 시간 종료');

    assert.equal(guild.verificationLevel, 1);
    assert.equal(store.getRaid(GUILD).locked, false);
    assert.equal(store.getRaid(GUILD).until, 0);
    assert.ok(store.getLogs(GUILD, 'security').some((log) => log.title.includes('레이드 잠금 해제')));
  });

  test('잠겨 있지 않으면 해제는 아무 것도 하지 않는다', async () => {
    const guild = createGuild({ id: GUILD, verificationLevel: 1 });
    const client = createClient({ guild });

    await releaseLockdown(client, guild, '해제');

    assert.equal(guild.verificationCalls.length, 0);
    assert.equal(store.getLogs(GUILD, 'security').length, 0);
  });

  test('이전 수준 기록이 없으면 변경 없이 상태만 푼다', async () => {
    const guild = createGuild({ id: GUILD, verificationLevel: 2 });
    const client = createClient({ guild });
    store.setRaid(GUILD, { locked: true, until: Date.now() + 1000 });

    await releaseLockdown(client, guild, '기록 없음');

    assert.equal(guild.verificationCalls.length, 0);
    assert.equal(store.getRaid(GUILD).locked, false);
  });

  test('잘못된 이전 수준은 되돌리지 않는다', async () => {
    const guild = createGuild({ id: GUILD, verificationLevel: 2 });
    const client = createClient({ guild });
    store.setRaid(GUILD, { locked: true, until: 1, previousVerificationLevel: 99 });

    await releaseLockdown(client, guild, '잘못된 값');

    assert.equal(guild.verificationCalls.length, 0);
  });

  test('잠금 시간은 10분', () => {
    assert.equal(RAID_LOCK_MS, 600_000);
  });
});

describe('블랙리스트 도우미', () => {
  test('저장소의 블랙리스트를 그대로 확인한다', () => {
    assert.equal(isBlacklisted(55), false);
    store.addBlacklist({ robloxId: 55, robloxName: 'X', reason: '사유', addedBy: 'a', addedAt: '2026-01-01' });
    assert.equal(isBlacklisted(55), true);
  });
});
