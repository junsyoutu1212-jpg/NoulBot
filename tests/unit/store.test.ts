import assert from 'node:assert/strict';
import fs from 'node:fs';
import { after, beforeEach, describe, test } from 'node:test';

import { addDaysToKey, MAX_POINTS, todayKey } from '../../src/lib/constants';
import * as store from '../../src/services/store';
import { dataFilePath, readDataFile, removeTempDataDir, useTempDataDir, writeDataFile } from '../helpers/sandbox';

const dataDir = useTempDataDir('store');

/** 각 테스트가 빈 저장소에서 시작하게 합니다. */
function resetStore(): void {
  store.saveNow();
  fs.rmSync(dataFilePath(dataDir), { force: true });
  store.reloadFromDisk();
}

beforeEach(resetStore);
after(() => removeTempDataDir(dataDir));

const GUILD = 'guild-store';
const USER = 'user-store';

describe('인증 연결', () => {
  test('setVerified 는 연결을 저장하고 getVerified 로 읽힌다', () => {
    const entry = store.setVerified('d-1', 1001, 'RobloxFan');

    assert.equal(entry.discordId, 'd-1');
    assert.equal(entry.robloxId, 1001);
    assert.equal(entry.robloxName, 'RobloxFan');
    assert.deepEqual(entry.previous, []);
    assert.equal(store.getVerified('d-1')?.robloxId, 1001);
  });

  test('setVerified 는 대기 중인 인증 코드를 지운다', () => {
    store.setPending({
      discordId: 'd-1',
      robloxId: 1001,
      robloxName: 'A',
      code: 'NOUL-AAAAAA',
      expiresAt: Date.now() + 60_000,
    });

    store.setVerified('d-1', 1001, 'A');
    assert.equal(store.getPending('d-1'), null);
  });

  test('재인증하면 이전 계정이 previous 에 쌓인다', () => {
    store.setVerified('d-1', 1001, 'First');
    const second = store.setVerified('d-1', 1002, 'Second');

    assert.equal(second.previous.length, 1);
    assert.equal(second.previous[0]?.robloxId, 1001);
    assert.equal(second.previous[0]?.robloxName, 'First');
  });

  test('previous 기록은 최근 10개까지만 남는다', () => {
    for (let i = 1; i <= 15; i += 1) {
      store.setVerified('d-1', 2000 + i, `Name${i}`);
    }

    const entry = store.getVerified('d-1');
    assert.equal(entry?.previous.length, 10);
    assert.equal(entry?.previous.at(-1)?.robloxName, 'Name14');
  });

  test('getVerifiedByRoblox 는 디스코드 계정을 역으로 찾는다', () => {
    store.setVerified('d-1', 3001, 'Someone');
    assert.equal(store.getVerifiedByRoblox(3001)?.discordId, 'd-1');
    assert.equal(store.getVerifiedByRoblox(9999), null);
    assert.equal(store.getVerifiedByRoblox(0), null);
  });

  test('removeVerified 는 지운 기록을 돌려주고 이후 null', () => {
    store.setVerified('d-1', 3002, 'Bye');
    const removed = store.removeVerified('d-1');

    assert.equal(removed?.robloxName, 'Bye');
    assert.equal(store.removeVerified('d-1'), null);
  });

  test('setVerified 는 빈 디스코드 ID 를 거부한다', () => {
    assert.throws(() => store.setVerified('  ', 1, 'x'), /discordId/);
  });

  test('setVerified 는 0 이하/소수 로블록스 ID 를 거부한다', () => {
    assert.throws(() => store.setVerified('d', 0, 'x'), /robloxId/);
    assert.throws(() => store.setVerified('d', -5, 'x'), /robloxId/);
    assert.throws(() => store.setVerified('d', 1.5, 'x'), /robloxId/);
  });

  test('닉네임이 비면 로블록스 ID 를 이름으로 쓴다', () => {
    const entry = store.setVerified('d-1', 4321, '   ');
    assert.equal(entry.robloxName, '4321');
  });
});

describe('인증 대기 코드', () => {
  test('setPending / getPending 이 같은 값을 돌려준다', () => {
    const expiresAt = Date.now() + 60_000;
    store.setPending({ discordId: 'd-2', robloxId: 5, robloxName: 'Bob', code: 'NOUL-BBBBBB', expiresAt });

    const pending = store.getPending('d-2');
    assert.equal(pending?.code, 'NOUL-BBBBBB');
    assert.equal(pending?.expiresAt, expiresAt);
  });

  test('만료된 코드는 읽을 때 지워진다', () => {
    store.setPending({
      discordId: 'd-2',
      robloxId: 5,
      robloxName: 'Bob',
      code: 'NOUL-CCCCCC',
      expiresAt: Date.now() - 1,
    });

    assert.equal(store.getPending('d-2'), null);
    assert.equal(store.getVerified('d-2'), null);
    assert.equal(store.getPending('d-2'), null, '두 번째 읽기도 null 이어야 합니다.');
  });

  test('clearPending 은 대기 코드를 지운다', () => {
    store.setPending({
      discordId: 'd-2',
      robloxId: 5,
      robloxName: 'Bob',
      code: 'NOUL-DDDDDD',
      expiresAt: Date.now() + 60_000,
    });
    store.clearPending('d-2');
    assert.equal(store.getPending('d-2'), null);
  });

  test('pruneExpiredPending 은 만료된 것만 지운다', () => {
    store.setPending({ discordId: 'old', robloxId: 1, robloxName: 'A', code: 'NOUL-XXXXXX', expiresAt: 1000 });
    store.setPending({
      discordId: 'new',
      robloxId: 2,
      robloxName: 'B',
      code: 'NOUL-YYYYYY',
      expiresAt: Date.now() + 60_000,
    });

    assert.equal(store.pruneExpiredPending(Date.now()), 1);
    assert.equal(store.getPending('old'), null);
    assert.equal(store.getPending('new')?.robloxId, 2);
  });

  test('setPending 은 코드가 비면 거부한다', () => {
    assert.throws(
      () => store.setPending({ discordId: 'd', robloxId: 1, robloxName: 'x', code: '', expiresAt: Date.now() }),
      /code/,
    );
  });

  test('getPending 은 빈 ID 에 null', () => {
    assert.equal(store.getPending(''), null);
  });
});

describe('블랙리스트', () => {
  test('추가·조회·삭제가 동작한다', () => {
    store.addBlacklist({
      robloxId: 77,
      robloxName: 'Bad',
      reason: '어뷰징',
      addedBy: 'admin',
      addedAt: '2026-01-01T00:00:00.000Z',
    });

    assert.equal(store.isBlacklisted(77), true);
    assert.equal(store.listBlacklist().length, 1);

    const removed = store.removeBlacklist(77);
    assert.equal(removed?.reason, '어뷰징');
    assert.equal(store.isBlacklisted(77), false);
    assert.equal(store.removeBlacklist(77), null);
  });

  test('같은 계정을 다시 추가하면 정보가 갱신된다', () => {
    store.addBlacklist({ robloxId: 77, robloxName: 'A', reason: '1', addedBy: 'a', addedAt: '2026-01-01' });
    store.addBlacklist({ robloxId: 77, robloxName: 'A2', reason: '2', addedBy: 'b', addedAt: '2026-01-02' });

    assert.equal(store.listBlacklist().length, 1);
    assert.equal(store.listBlacklist()[0]?.reason, '2');
  });

  test('사유가 비면 기본 사유로 채운다', () => {
    store.addBlacklist({ robloxId: 78, robloxName: '', reason: '   ', addedBy: '', addedAt: '' });
    const entry = store.listBlacklist()[0];
    assert.equal(entry?.reason, '사유 없음');
    assert.equal(entry?.robloxName, '78');
    assert.ok(entry?.addedAt);
  });

  test('사유는 300자로 잘린다', () => {
    store.addBlacklist({
      robloxId: 79,
      robloxName: 'X',
      reason: '가'.repeat(500),
      addedBy: 'admin',
      addedAt: '2026-01-01',
    });
    assert.equal(store.listBlacklist()[0]?.reason.length, 300);
  });

  test('잘못된 ID 는 추가할 수 없고 조회는 false', () => {
    assert.throws(
      () => store.addBlacklist({ robloxId: -1, robloxName: 'x', reason: 'x', addedBy: 'x', addedAt: 'x' }),
      /robloxId/,
    );
    assert.equal(store.isBlacklisted(-1), false);
    assert.equal(store.isBlacklisted(Number.NaN), false);
  });
});

describe('서버 설정', () => {
  test('없는 서버는 기본값으로 만들어지고 저장된다', () => {
    const settings = store.getGuild('new-guild');

    assert.equal(settings.blockAltAccounts, true);
    assert.deepEqual(settings.logChannels, {});
    assert.equal(settings.antiAbuse.pointsPerMessage, store.DEFAULT_ANTI_ABUSE.pointsPerMessage);
    assert.equal(settings.monitors.auditLog.enabled, false);
  });

  test('예전 저장 파일에 빠진 항목은 기본값으로 채운다', () => {
    writeDataFile(dataDir, {
      version: 1,
      guilds: { legacy: { logChannels: { auth: 'c-auth' }, antiAbuse: { spamMaxMessages: 9 } } },
    });
    store.reloadFromDisk();

    const settings = store.getGuild('legacy');
    assert.equal(settings.logChannels.auth, 'c-auth');
    assert.equal(settings.antiAbuse.spamMaxMessages, 9);
    assert.equal(settings.antiAbuse.spamWindowSec, store.DEFAULT_ANTI_ABUSE.spamWindowSec);
    assert.deepEqual(settings.lockedRoles, {});
    assert.equal(settings.blockAltAccounts, true);
  });

  test('빈 guildId 는 거부한다', () => {
    assert.throws(() => store.getGuild(''), /guildId/);
  });

  test('로그 채널을 분류별로 저장하고 지운다', () => {
    store.setLogChannel(GUILD, 'auth', 'ch-1');
    store.setLogChannel(GUILD, 'security', 'ch-2');

    assert.equal(store.getLogChannel(GUILD, 'auth'), 'ch-1');
    assert.equal(store.getLogChannel(GUILD, 'security'), 'ch-2');
    assert.equal(store.getLogChannel(GUILD, 'group'), undefined);

    store.setLogChannel(GUILD, 'auth', null);
    assert.equal(store.getLogChannel(GUILD, 'auth'), undefined);
  });

  test('분류가 지정되지 않은 채널은 defaultLogChannel 을 쓴다', () => {
    store.updateGuild(GUILD, { defaultLogChannel: 'ch-default' });
    assert.equal(store.getLogChannel(GUILD, 'fun'), 'ch-default');
  });

  test('알 수 없는 로그 분류는 거부한다', () => {
    assert.throws(() => store.setLogChannel(GUILD, 'nope' as never, 'ch'), /로그 분류/);
  });

  test('명령어 역할을 추가하고 비우면 제한이 사라진다', () => {
    store.setCommandRoles(GUILD, '직급변경', ['r1', 'r1', ' r2 ']);
    assert.deepEqual(store.getCommandRoles(GUILD, '직급변경'), ['r1', 'r2']);

    store.setCommandRoles(GUILD, '직급변경', []);
    assert.deepEqual(store.getCommandRoles(GUILD, '직급변경'), []);
  });

  test('역할 잠금/해제와 목록', () => {
    store.lockRole(GUILD, 'role-1', 'admin#1');
    store.lockRole(GUILD, 'role-2', 'admin#1');

    assert.equal(store.listLockedRoles(GUILD).length, 2);
    assert.equal(store.unlockRole(GUILD, 'role-1'), true);
    assert.equal(store.unlockRole(GUILD, 'role-1'), false);
    assert.deepEqual(
      store.listLockedRoles(GUILD).map((entry) => entry.roleId),
      ['role-2'],
    );
  });

  test('updateGuild 는 일부 항목만 바꾼다', () => {
    const updated = store.updateGuild(GUILD, { blockAltAccounts: false });
    assert.equal(updated.blockAltAccounts, false);
    assert.equal(updated.antiAbuse.chatPointsEnabled, true);
  });
});

describe('지갑', () => {
  test('처음 쓰는 유저는 0 포인트 지갑을 받는다', () => {
    const wallet = store.getWallet(GUILD, USER);
    assert.equal(wallet.points, 0);
    assert.equal(wallet.streak, 0);
    assert.deepEqual(wallet.inventory, {});
  });

  test('addPoints 는 정수만 더하고 음수/NaN/소수는 무시한다', () => {
    store.addPoints(GUILD, USER, 10);
    store.addPoints(GUILD, USER, -5);
    store.addPoints(GUILD, USER, Number.NaN);
    store.addPoints(GUILD, USER, 2.9);

    assert.equal(store.getWallet(GUILD, USER).points, 10);
  });

  test('addPoints 는 MAX_POINTS 를 넘지 않는다', () => {
    store.addPoints(GUILD, USER, MAX_POINTS);
    store.addPoints(GUILD, USER, 1000);
    assert.equal(store.getWallet(GUILD, USER).points, MAX_POINTS);
  });

  test('spendPoints 는 잔액이 충분할 때만 차감한다', () => {
    store.addPoints(GUILD, USER, 100);

    assert.equal(store.spendPoints(GUILD, USER, 40), true);
    assert.equal(store.getWallet(GUILD, USER).points, 60);
    assert.equal(store.spendPoints(GUILD, USER, 61), false);
    assert.equal(store.getWallet(GUILD, USER).points, 60);
  });

  test('spendPoints 는 0·음수·소수·NaN 금액을 거부한다 (포인트가 늘어나지 않게)', () => {
    store.addPoints(GUILD, USER, 100);

    assert.equal(store.spendPoints(GUILD, USER, 0), false);
    assert.equal(store.spendPoints(GUILD, USER, -50), false);
    assert.equal(store.spendPoints(GUILD, USER, 1.5), false);
    assert.equal(store.spendPoints(GUILD, USER, Number.NaN), false);
    assert.equal(store.getWallet(GUILD, USER).points, 100);
  });

  test('저장 파일의 지갑 값이 깨져 있어도 안전한 값으로 고친다', () => {
    writeDataFile(dataDir, {
      wallets: {
        [`${GUILD}:${USER}`]: {
          userId: USER,
          points: -500,
          streak: 'x',
          messages: -3,
          betTotal: -1,
          inventory: { a: 0, b: 2, c: '3', d: -1 },
          titles: [1, '칭호', '칭호', null],
        },
      },
    });
    store.reloadFromDisk();

    const wallet = store.getWallet(GUILD, USER);
    assert.equal(wallet.points, 0);
    assert.equal(wallet.streak, 0);
    assert.equal(wallet.messages, 0);
    assert.equal(wallet.betTotal, 0);
    assert.deepEqual(wallet.inventory, { b: 2 });
    assert.deepEqual(wallet.titles, ['칭호']);
  });

  test('getBetTotal 은 날짜가 바뀌면 0 으로 초기화한다', () => {
    store.addBetTotal(GUILD, USER, 500);
    assert.equal(store.getBetTotal(GUILD, USER), 500);

    const wallet = store.getWallet(GUILD, USER);
    wallet.betDate = addDaysToKey(todayKey(), -1);
    store.saveWallet(wallet, GUILD);

    assert.equal(store.getBetTotal(GUILD, USER), 0);
  });

  test('addBetTotal 은 음수·소수를 무시한다', () => {
    store.addBetTotal(GUILD, USER, -100);
    store.addBetTotal(GUILD, USER, 1.5);
    store.addBetTotal(GUILD, USER, 200);
    assert.equal(store.getBetTotal(GUILD, USER), 200);
  });

  test('getTopWallets 는 포인트 순으로 정렬하고 개수를 제한한다', () => {
    store.addPoints(GUILD, 'a', 30);
    store.addPoints(GUILD, 'b', 100);
    store.addPoints(GUILD, 'c', 50);
    store.addPoints('other-guild', 'd', 999);

    const top = store.getTopWallets(GUILD, 2);
    assert.deepEqual(
      top.map((wallet) => wallet.userId),
      ['b', 'c'],
    );
    assert.equal(store.getTopWallets('other-guild').length, 1);
  });

  test('getTopWallets 는 limit 이 이상해도 안전하다', () => {
    store.addPoints(GUILD, 'a', 1);
    assert.equal(store.getTopWallets(GUILD, 0).length, 1);
    assert.equal(store.getTopWallets(GUILD, Number.NaN).length, 1);
  });
});

describe('출석 체크', () => {
  test('첫 출석은 60P, 연속 2일째는 70P', () => {
    const first = store.checkIn(GUILD, USER);
    assert.equal(first.streak, 1);
    assert.equal(first.reward, 60);

    const wallet = store.getWallet(GUILD, USER);
    wallet.lastCheckIn = addDaysToKey(todayKey(), -1);
    store.saveWallet(wallet, GUILD);

    const second = store.checkIn(GUILD, USER);
    assert.equal(second.streak, 2);
    assert.equal(second.reward, 70);
  });

  test('같은 날 두 번 출석하면 보상이 없다', () => {
    store.checkIn(GUILD, USER);
    const again = store.checkIn(GUILD, USER);

    assert.equal(again.reward, 0);
    assert.equal(again.streak, 1);
  });

  test('하루 건너뛰면 연속 출석이 1로 돌아간다', () => {
    const wallet = store.getWallet(GUILD, USER);
    wallet.lastCheckIn = addDaysToKey(todayKey(), -3);
    wallet.streak = 7;
    store.saveWallet(wallet, GUILD);

    const result = store.checkIn(GUILD, USER);
    assert.equal(result.streak, 1);
  });

  test('연속 출석 보상은 최대 150P', () => {
    const wallet = store.getWallet(GUILD, USER);
    wallet.lastCheckIn = addDaysToKey(todayKey(), -1);
    wallet.streak = 50;
    store.saveWallet(wallet, GUILD);

    const result = store.checkIn(GUILD, USER);
    assert.equal(result.streak, 51);
    assert.equal(result.reward, 150);
  });
});

describe('상점', () => {
  test('기본 상품 4개를 돌려준다', () => {
    const items = store.getShopItems(GUILD);
    assert.equal(items.length, store.DEFAULT_SHOP.length);
    assert.ok(items.some((item) => item.id === 'title_random'));
  });

  test('서버 전용 상품을 더할 수 있다', () => {
    const settings = store.getGuild(GUILD);
    settings.shop.custom_1 = {
      id: 'custom_1',
      name: '커스텀',
      price: 10,
      description: '설명',
      type: 'item',
    };
    store.save();

    assert.equal(store.getShopItem(GUILD, 'custom_1')?.name, '커스텀');
    assert.equal(store.getShopItems(GUILD).length, store.DEFAULT_SHOP.length + 1);
  });

  test('없는 상품은 null', () => {
    assert.equal(store.getShopItem(GUILD, 'nope'), null);
    assert.equal(store.getShopItem(GUILD, ''), null);
  });
});

describe('로그', () => {
  test('최근 로그를 역순으로 돌려준다', () => {
    store.addLog({ at: '2026-01-01T00:00:00Z', guildId: GUILD, category: 'auth', title: '1', description: '' });
    store.addLog({ at: '2026-01-01T00:01:00Z', guildId: GUILD, category: 'auth', title: '2', description: '' });
    store.addLog({ at: '2026-01-01T00:02:00Z', guildId: GUILD, category: 'group', title: '3', description: '' });

    const authLogs = store.getLogs(GUILD, 'auth');
    assert.deepEqual(
      authLogs.map((log) => log.title),
      ['2', '1'],
    );
    assert.equal(store.getLogs(GUILD).length, 3);
    assert.equal(store.getLogs('other').length, 0);
  });

  test('limit 이 0/음수여도 최소 1건을 돌려준다', () => {
    store.addLog({ at: '2026-01-01T00:00:00Z', guildId: GUILD, category: 'auth', title: '1', description: '' });
    assert.equal(store.getLogs(GUILD, undefined, 0).length, 1);
    assert.equal(store.getLogs(GUILD, undefined, -5).length, 1);
  });

  test('로그는 최대 1000건까지만 보관한다', () => {
    for (let i = 0; i < 1005; i += 1) {
      store.addLog({ at: '2026-01-01T00:00:00Z', guildId: GUILD, category: 'system', title: String(i), description: '' });
    }

    assert.equal(store.getLogs(GUILD, undefined, 2000).length, 1000);
    assert.equal(store.getLogs(GUILD, undefined, 1)[0]?.title, '1004');
  });
});

describe('경고', () => {
  test('경고 번호는 서버마다 1부터 매겨진다', () => {
    const first = store.addWarning(GUILD, { userId: 'u1', moderatorId: 'm', reason: '1' });
    const second = store.addWarning(GUILD, { userId: 'u2', moderatorId: 'm', reason: '2' });
    const other = store.addWarning('other-guild', { userId: 'u1', moderatorId: 'm', reason: '3' });

    assert.equal(first.id, 1);
    assert.equal(second.id, 2);
    assert.equal(other.id, 1);
  });

  test('한 유저의 경고만 세고 걸러낸다', () => {
    store.addWarning(GUILD, { userId: 'u1', moderatorId: 'm', reason: 'a' });
    store.addWarning(GUILD, { userId: 'u1', moderatorId: 'm', reason: 'b' });
    store.addWarning(GUILD, { userId: 'u2', moderatorId: 'm', reason: 'c' });

    assert.equal(store.countWarnings(GUILD, 'u1'), 2);
    assert.equal(store.listWarnings(GUILD, 'u1').length, 2);
    assert.equal(store.listWarnings(GUILD).length, 3);
  });

  test('listWarnings 는 복사본을 돌려준다', () => {
    store.addWarning(GUILD, { userId: 'u1', moderatorId: 'm', reason: '원본' });
    const list = store.listWarnings(GUILD, 'u1');
    list[0]!.reason = '바꿈';

    assert.equal(store.listWarnings(GUILD, 'u1')[0]?.reason, '원본');
  });

  test('번호로 지우되 다른 유저의 경고는 지우지 않는다', () => {
    const warning = store.addWarning(GUILD, { userId: 'u1', moderatorId: 'm', reason: 'a' });

    assert.equal(store.removeWarning(GUILD, 'u2', warning.id), null);
    const removed = store.removeWarning(GUILD, 'u1', warning.id);
    assert.equal(removed?.id, warning.id);
    assert.equal(store.countWarnings(GUILD, 'u1'), 0);
  });

  test('전체 삭제는 지운 개수를 돌려준다', () => {
    store.addWarning(GUILD, { userId: 'u1', moderatorId: 'm', reason: 'a' });
    store.addWarning(GUILD, { userId: 'u1', moderatorId: 'm', reason: 'b' });
    store.addWarning(GUILD, { userId: 'u2', moderatorId: 'm', reason: 'c' });

    assert.equal(store.clearWarnings(GUILD, 'u1'), 2);
    assert.equal(store.clearWarnings(GUILD, 'u1'), 0);
    assert.equal(store.countWarnings(GUILD, 'u2'), 1);
  });

  test('사유는 정리되고 300자로 잘린다', () => {
    const warning = store.addWarning(GUILD, { userId: 'u1', moderatorId: 'm', reason: `  ${'사'.repeat(400)}  ` });
    assert.equal(warning.reason.length, 300);
  });
});

describe('레이드 상태', () => {
  test('기본값은 잠금 없음', () => {
    assert.deepEqual(store.getRaid(GUILD), { locked: false, until: 0 });
  });

  test('저장하고 읽을 수 있다', () => {
    store.setRaid(GUILD, { locked: true, until: 12345, previousVerificationLevel: 2 });
    assert.deepEqual(store.getRaid(GUILD), { locked: true, until: 12345, previousVerificationLevel: 2 });
  });

  test('getRaid 는 복사본이라 저장 없이 바꿔도 영향이 없다', () => {
    store.setRaid(GUILD, { locked: true, until: 100 });
    const state = store.getRaid(GUILD);
    state.locked = false;
    state.until = 0;

    assert.equal(store.getRaid(GUILD).locked, true);
  });

  test('잘못된 이전 인증 수준은 저장하지 않는다', () => {
    store.setRaid(GUILD, { locked: true, until: 100, previousVerificationLevel: 99 });
    assert.equal(store.getRaid(GUILD).previousVerificationLevel, undefined);
  });
});

describe('저장과 불러오기', () => {
  test('saveNow 는 파일을 남기고 reloadFromDisk 가 다시 읽는다', () => {
    store.addPoints(GUILD, USER, 99);
    store.saveNow();

    const saved = readDataFile(dataDir);
    assert.equal(saved.wallets[`${GUILD}:${USER}`].points, 99);

    store.reloadFromDisk();
    assert.equal(store.getWallet(GUILD, USER).points, 99);
  });

  test('save 는 잠시 모았다가 파일에 기록한다', async () => {
    store.addPoints(GUILD, USER, 7);
    assert.equal(fs.existsSync(dataFilePath(dataDir)), false);

    await new Promise((resolve) => setTimeout(resolve, 350));
    assert.equal(readDataFile(dataDir).wallets[`${GUILD}:${USER}`].points, 7);
  });

  test('임시 파일을 남기지 않는다 (원자적 저장)', () => {
    store.addPoints(GUILD, USER, 1);
    store.saveNow();

    assert.equal(fs.existsSync(`${dataFilePath(dataDir)}.tmp`), false);
    assert.equal(fs.existsSync(dataFilePath(dataDir)), true);
  });

  test('손상된 JSON 은 백업하고 빈 저장소로 시작한다', () => {
    fs.mkdirSync(dataDir, { recursive: true });
    fs.writeFileSync(dataFilePath(dataDir), '{이건 JSON 이 아님', 'utf8');

    store.reloadFromDisk();
    assert.equal(store.listVerified().length, 0);
    assert.equal(store.getWallet(GUILD, USER).points, 0);

    const backups = fs.readdirSync(dataDir).filter((name) => name.includes('.corrupt-'));
    assert.equal(backups.length, 1);
  });

  test('최상위 값이 배열이면 손상으로 본다', () => {
    fs.mkdirSync(dataDir, { recursive: true });
    fs.writeFileSync(dataFilePath(dataDir), '[1,2,3]', 'utf8');

    store.reloadFromDisk();
    assert.equal(store.getGuild(GUILD).blockAltAccounts, true);
  });

  test('한글 닉네임과 설정도 그대로 보존된다', () => {
    store.setVerified('d-kr', 1234, '한글닉네임');
    store.updateGuild(GUILD, { defaultLogChannel: '로그-채널' });
    store.saveNow();
    store.reloadFromDisk();

    assert.equal(store.getVerified('d-kr')?.robloxName, '한글닉네임');
    assert.equal(store.getGuild(GUILD).defaultLogChannel, '로그-채널');
  });

  test('DATA_DIR 경로를 그대로 쓴다', () => {
    assert.equal(store.getDataFilePath(), dataFilePath(dataDir));
  });
});
