import assert from 'node:assert/strict';
import fs from 'node:fs';
import { after, afterEach, beforeEach, describe, test } from 'node:test';

import { checkMessage, clearRaidTimers, resetTracking, resumeRaidLocks } from '../../src/services/security';
import { promote, setRank } from '../../src/services/roblox';
import * as store from '../../src/services/store';
import { loadCommand, lastDescription, lastFieldValues } from '../helpers/command';
import { createButton, createClient, createGuild, createInteraction, createMember, lastEmbed } from '../helpers/fakes';
import { createRobloxStubber } from '../helpers/roblox';
import { dataFilePath, removeTempDataDir, useTempDataDir, writeDataFile } from '../helpers/sandbox';

/**
 * 2026-12 세밀 재감사에서 고친 문제들의 회귀 테스트.
 * (저장 파일 보정, 구분선 역할, 레이드 잠금 복구, 베팅 환불, 중복 보상 등)
 */

const dataDir = useTempDataDir('audit-fixes');
const GUILD = 'guild-1';
const USER = 'user-1';

const stubber = createRobloxStubber();

const 퀴즈 = loadCommand('../../src/commands/fun/퀴즈');
const 상점 = loadCommand('../../src/commands/fun/상점');
const 결투 = loadCommand('../../src/commands/fun/결투');
const 블랙잭 = loadCommand('../../src/commands/fun/블랙잭');
const 건의 = loadCommand('../../src/commands/group/건의');
const 부대통계 = loadCommand('../../src/commands/group/부대통계');

function resetStore(): void {
  store.saveNow();
  fs.rmSync(dataFilePath(dataDir), { force: true });
  store.reloadFromDisk();
}

beforeEach(() => {
  stubber.restoreAll();
  resetStore();
  resetTracking();
});

afterEach(() => {
  stubber.restoreAll();
  clearRaidTimers();
});

after(() => {
  clearRaidTimers();
  removeTempDataDir(dataDir);
});

describe('저장 파일 보정', () => {
  test('예전 저장 파일에 previous 가 없어도 인증 기록을 읽는다', () => {
    writeDataFile(dataDir, {
      version: 1,
      verified: {
        'user-1': {
          discordId: 'user-1',
          robloxId: 1001,
          robloxName: 'OldUser',
          verifiedAt: '2026-01-01T00:00:00.000Z',
        },
        broken: { discordId: 'broken', robloxId: 0, robloxName: '잘못된 기록' },
      },
    });

    store.reloadFromDisk();

    const entry = store.getVerified('user-1');
    assert.ok(entry);
    assert.deepEqual(entry.previous, []);
    assert.equal(store.getVerified('broken'), null);
  });

  test('같은 계정의 닉네임만 바뀌면 이전 계정 기록을 남기지 않는다', () => {
    store.setVerified(USER, 1001, 'OldName');
    store.setVerified(USER, 1001, 'NewName');

    const renamed = store.getVerified(USER);
    assert.equal(renamed?.robloxName, 'NewName');
    assert.equal(renamed?.previous.length, 0);

    store.setVerified(USER, 1002, 'SecondAccount');
    const switched = store.getVerified(USER);
    assert.equal(switched?.previous.length, 1);
    assert.equal(switched?.previous[0]?.robloxId, 1001);
  });

  test('refundBet 은 하루 베팅 합계를 되돌리고 0 아래로 내려가지 않는다', () => {    store.addBetTotal(GUILD, USER, 100);
    assert.equal(store.getBetTotal(GUILD, USER), 100);

    store.refundBet(GUILD, USER, 40);
    assert.equal(store.getBetTotal(GUILD, USER), 60);

    store.refundBet(GUILD, USER, 1_000);
    assert.equal(store.getBetTotal(GUILD, USER), 0);
  });

  test('손상된 경고·로그·지갑 항목이 있어도 읽기·쓰기가 죽지 않는다', () => {
    writeDataFile(dataDir, {
      version: 1,
      warnings: {
        [GUILD]: null,
        'guild-2': [null, { id: 1, userId: 'u', moderatorId: 'm', reason: 'r', timestamp: '2026-01-01T00:00:00.000Z' }],
      },
      logs: [null, { at: '2026-01-01T00:00:00.000Z', guildId: GUILD, category: 'system', title: 't', description: 'd' }],
      wallets: { [`${GUILD}:user-1`]: { points: 10 }, [`${GUILD}:broken`]: null },
    });

    store.reloadFromDisk();

    assert.deepEqual(store.listWarnings(GUILD, 'u'), []);
    assert.equal(store.countWarnings(GUILD, 'u'), 0);
    assert.equal(store.addWarning(GUILD, { userId: 'u', moderatorId: 'm', reason: 'r' }).id, 1);

    assert.equal(store.getLogs(GUILD).length, 1);
    assert.deepEqual(
      store.getTopWallets(GUILD).map((wallet) => wallet.userId),
      ['user-1'],
    );
  });
});

describe('구분선 역할', () => {
  test('같은 번호의 역할이 둘이면 구분선 대신 실제 직급으로 바꾼다', async () => {
    stubber.stub('getRoles', [
      { id: 1, name: 'Member', rank: 1, memberCount: 50 },
      { id: 10, name: '------[중간]------', rank: 162, memberCount: 0 },
      { id: 11, name: '콘텐츠 크리에이터', rank: 162, memberCount: 3 },
    ]);

    await setRank(1234567, 1001, 162);

    const patch = stubber.requests.find((request) => request.method === 'PATCH');
    assert.ok(patch, '직급 변경 요청이 있어야 합니다');
    assert.match(String(patch.body?.role), /\/roles\/11$/, '구분선 역할(10)이 아닌 실제 역할(11)을 골라야 합니다');
  });

  test('승급은 구분선 역할을 건너뛴다', async () => {
    stubber.stub('getRoles', [
      { id: 1, name: 'Member', rank: 1 },
      { id: 5, name: 'Staff', rank: 150 },
      { id: 6, name: '------[상위]------', rank: 155 },
      { id: 7, name: 'Manager', rank: 160 },
    ]);
    stubber.stub('getRankInGroup', 150);

    await promote(1234567, 1001);

    assert.deepEqual(stubber.rankWrites.at(-1), [1234567, 1001, 160]);
  });
});

describe('도배 감지 추적 상한', () => {
  test('추적 인원이 가득 차도 계속 말하는 사용자의 반복 카운트가 유지된다', () => {
    const config = { ...store.DEFAULT_ANTI_ABUSE, duplicateLimit: 3 };

    // 가장 먼저 추적된 사용자
    assert.equal(checkMessage(GUILD, 'oldest', '같은말', config).allowed, true);

    // 추적 상한(5000)까지 다른 사용자를 채웁니다.
    for (let i = 0; i < 4_999; i += 1) {
      checkMessage(GUILD, `filler-${i}`, `메시지 ${i}`, config);
    }

    assert.equal(checkMessage(GUILD, 'oldest', '같은말', config).allowed, true);
    const third = checkMessage(GUILD, 'oldest', '같은말', config);
    assert.equal(third.allowed, false, '가장 오래 추적된 사용자도 반복 3회에 막혀야 합니다');
    assert.equal(third.reason, 'macro');
  });
});

describe('레이드 잠금 복구', () => {
  test('시간이 지난 잠금은 재시작 때 해제한다', async () => {
    const guild = createGuild({ id: GUILD, verificationLevel: 2 });
    store.setRaid(GUILD, { locked: true, until: Date.now() - 1_000, previousVerificationLevel: 1 });

    await resumeRaidLocks(createClient({ guild }) as any);

    assert.equal(store.getRaid(GUILD).locked, false);
    assert.deepEqual(guild.verificationCalls.at(-1)?.level, 1);
  });

  test('아직 남은 잠금은 그대로 두고 해제를 예약한다', async () => {
    const guild = createGuild({ id: GUILD, verificationLevel: 2 });
    store.setRaid(GUILD, { locked: true, until: Date.now() + 60_000, previousVerificationLevel: 1 });

    await resumeRaidLocks(createClient({ guild }) as any);

    assert.equal(store.getRaid(GUILD).locked, true);
    assert.equal(guild.verificationCalls.length, 0);
  });
});

describe('경제 보상 중복 방지', () => {
  test('/퀴즈 는 같은 버튼을 두 번 눌러도 보상을 한 번만 준다', async () => {
    let checked = false;

    for (let attempt = 0; attempt < 80 && !checked; attempt += 1) {
      resetStore();
      const interaction = createInteraction();

      await 퀴즈.execute(interaction);

      const first = createButton('quiz_0', USER);
      await interaction.collector.emit('collect', first);

      // 버튼 응답은 button.update 로 나가므로 그쪽 임베드를 읽습니다.
      const update = first.updates.at(-1)?.embeds?.[0];
      const json = typeof update?.toJSON === 'function' ? update.toJSON() : update;
      const text = `${String(json?.title ?? '')} ${String(json?.description ?? '')}`;

      if (!text.includes('정답입니다')) continue;

      checked = true;
      await interaction.collector.emit('collect', createButton('quiz_0', USER));
      assert.equal(store.getWallet(GUILD, USER).points, 30, '정답 보상이 두 번 지급되면 안 됩니다');
    }

    assert.ok(checked, '정답인 퀴즈를 찾지 못했습니다');
  });

  test('/상점 은 역할을 지급하지 못하면 결제를 되돌린다', async () => {
    const settings = store.getGuild(GUILD);
    settings.shop.role_item = {
      id: 'role_item',
      name: '역할',
      price: 100,
      description: '',
      type: 'role',
      roleId: 'role-buy',
    };
    store.save();
    store.addPoints(GUILD, USER, 500);

    // 멤버를 찾지 못하는 서버 (역할 지급 실패)
    const guild = createGuild({ id: GUILD, members: [] });
    const interaction = createInteraction({ guild, values: { __subcommand: '구매', 아이템: 'role_item' } });

    await 상점.execute(interaction);

    assert.equal(store.getWallet(GUILD, USER).points, 500, '실패한 구매는 환불되어야 합니다');
    assert.equal(store.getWallet(GUILD, USER).inventory.role_item, undefined);
    assert.match(lastDescription(interaction), /돌려받았습니다/);
  });

  test('/결투 는 상대 베팅이 실패하면 신청자의 베팅 한도까지 되돌린다', async () => {
    const settings = store.getGuild(GUILD);
    settings.antiAbuse.betDailyLimit = 150;
    store.save();

    store.addPoints(GUILD, USER, 1_000);
    store.addPoints(GUILD, 'target-1', 1_000);
    store.addBetTotal(GUILD, 'target-1', 100);

    const interaction = createInteraction({
      values: { 대상: { id: 'target-1', bot: false, tag: 'target-1#0001', displayName: '상대' }, 베팅: 100 },
    });

    await 결투.execute(interaction);
    await interaction.collector.emit('collect', createButton('duel_accept', 'target-1'));

    assert.equal(store.getWallet(GUILD, USER).points, 1_000, '신청자 포인트가 돌아와야 합니다');
    assert.equal(store.getBetTotal(GUILD, USER), 0, '하루 베팅 한도도 되돌려야 합니다');
    assert.equal(store.getWallet(GUILD, 'target-1').points, 1_000);
  });

  test('/블랙잭 은 자연 블랙잭을 버튼 없이 바로 정산한다', async () => {
    let found = false;

    for (let attempt = 0; attempt < 300 && !found; attempt += 1) {
      resetStore();
      store.addPoints(GUILD, USER, 1_000);

      const interaction = createInteraction({ values: { 베팅: 10 } });
      await 블랙잭.execute(interaction);

      if (interaction.collector.listenerCount('collect') > 0) continue;

      found = true;
      assert.match(lastDescription(interaction), /블랙잭/);

      const points = store.getWallet(GUILD, USER).points;
      assert.ok([990, 1_000, 1_015].includes(points), `자연 블랙잭 정산 결과 ${points}`);
    }

    assert.ok(found, '자연 블랙잭이 한 번도 나오지 않았습니다');
  });
});

describe('안내 문구 정확성', () => {
  test('/건의 는 로그 채널이 없으면 알림이 가지 않는다고 알린다', async () => {
    const interaction = createInteraction({ values: { 내용: '건의합니다', 익명: false } });

    await 건의.execute(interaction);

    assert.match(lastDescription(interaction), /로그 채널이 설정되지 않아/);
  });

  test('/건의 는 로그 채널이 있으면 기록했다고 알린다', async () => {
    store.setLogChannel(GUILD, 'system', 'channel-log');
    const interaction = createInteraction({ values: { 내용: '건의합니다', 익명: false } });

    await 건의.execute(interaction);

    assert.match(lastDescription(interaction), /로그 채널에 기록했습니다/);
  });

  test('/부대통계 의 인증률은 100%를 넘지 않는다', async () => {
    store.setVerified('user-a', 1001, 'A');
    store.setVerified('user-b', 1002, 'B');

    const guild = createGuild({ id: GUILD, members: [createMember({ id: 'someone' })] });
    const interaction = createInteraction({ guild });

    await 부대통계.execute(interaction);

    const embed = lastEmbed(interaction);
    const authField = (embed?.fields ?? []).find((field: any) => field.name === '인증');
    assert.ok(authField, '인증 필드가 있어야 합니다');
    assert.match(String(authField.value), /\(0%\)|\(100%\)/);
    assert.doesNotMatch(String(authField.value), /\([2-9]\d%\)|\(1[0-9]\d%\)/);
    assert.ok(lastFieldValues(interaction).includes('인증'));
  });
});
