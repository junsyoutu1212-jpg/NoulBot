import assert from 'node:assert/strict';
import fs from 'node:fs';
import { after, afterEach, beforeEach, describe, test } from 'node:test';

import {
  levelFromXp,
  levelProgress,
  MAX_LEVEL,
  xpForLevel,
} from '../../src/lib/level';
import { DAILY_MISSIONS, findMission, isMissionComplete, missionProgress } from '../../src/lib/missions';
import { FISH_TABLE, findFish, rollFish, sortedFish } from '../../src/lib/fishing';
import { addDaysToKey, todayKey, weekKey } from '../../src/lib/constants';
import { countMatches, dailyWinningNumbers, prizeFor } from '../../src/commands/fun/복권';
import { cardLabel, compareCards } from '../../src/commands/fun/하이로우';
import * as store from '../../src/services/store';
import { grantPoints, transferPoints } from '../../src/services/economy';
import { dataFilePath, removeTempDataDir, useTempDataDir } from '../helpers/sandbox';

const dataDir = useTempDataDir('progress');
const GUILD = 'guild-1';

function resetStore(): void {
  store.saveNow();
  fs.rmSync(dataFilePath(dataDir), { force: true });
  store.reloadFromDisk();
}

beforeEach(resetStore);
after(() => removeTempDataDir(dataDir));
afterEach(() => store.saveNow());

describe('레벨 계산', () => {
  test('레벨별 필요 경험치', () => {
    assert.equal(xpForLevel(1), 0);
    assert.equal(xpForLevel(2), 100);
    assert.equal(xpForLevel(3), 300);
    assert.equal(xpForLevel(4), 600);
    assert.equal(xpForLevel(0), 0);
    assert.equal(xpForLevel(Number.NaN), 0);
    // 최고 레벨을 넘는 값은 최고 레벨 기준으로 잘립니다.
    assert.equal(xpForLevel(MAX_LEVEL + 10), xpForLevel(MAX_LEVEL));
  });

  test('경험치로 레벨을 구한다', () => {
    assert.equal(levelFromXp(0), 1);
    assert.equal(levelFromXp(99), 1);
    assert.equal(levelFromXp(100), 2);
    assert.equal(levelFromXp(299), 2);
    assert.equal(levelFromXp(300), 3);
    assert.equal(levelFromXp(-50), 1);
    assert.equal(levelFromXp(xpForLevel(MAX_LEVEL) + 1_000_000), MAX_LEVEL);
  });

  test('진행률과 다음 레벨까지 남은 경험치', () => {
    const progress = levelProgress(150);
    assert.equal(progress.level, 2);
    assert.equal(progress.current, 50);
    assert.equal(progress.needed, 200);
    assert.equal(progress.percent, 25);
    assert.equal(progress.isMax, false);

    const max = levelProgress(xpForLevel(MAX_LEVEL));
    assert.equal(max.level, MAX_LEVEL);
    assert.equal(max.isMax, true);
    assert.equal(max.needed, 0);
    assert.equal(max.percent, 100);
  });
});

describe('일일 미션', () => {
  test('활동량에 따라 진행도가 계산된다', () => {
    const chat = findMission('chat')!;
    assert.equal(missionProgress(chat, { checkIn: false, messages: 2, games: 0 }), 2);
    assert.equal(missionProgress(chat, { checkIn: false, messages: 99, games: 0 }), 5); // target 까지만
    assert.equal(isMissionComplete(chat, { checkIn: false, messages: 5, games: 0 }), true);
  });

  test('출석 미션은 출석 여부로 판단한다', () => {
    const attendance = findMission('attendance')!;
    assert.equal(missionProgress(attendance, { checkIn: false, messages: 10, games: 10 }), 0);
    assert.equal(isMissionComplete(attendance, { checkIn: true, messages: 0, games: 0 }), true);
  });

  test('없는 미션 ID 는 null', () => {
    assert.equal(findMission('nope'), null);
    assert.equal(DAILY_MISSIONS.length, 3);
  });
});

describe('낚시', () => {
  test('무게 합은 100 이다', () => {
    const total = FISH_TABLE.reduce((sum, fish) => sum + fish.weight, 0);
    assert.equal(total, 100);
  });

  test('random 값에 따라 예측 가능하게 뽑힌다', () => {
    assert.equal(rollFish(() => 0).id, FISH_TABLE[0]!.id);
    assert.equal(rollFish(() => 0.9999).id, FISH_TABLE[FISH_TABLE.length - 1]!.id);
    // 범위를 벗어난 값도 안전하게 처리합니다.
    assert.ok(rollFish(() => -1));
    assert.ok(rollFish(() => 2));
    assert.ok(rollFish(() => Number.NaN));
  });

  test('도감 정렬은 전설이 먼저', () => {
    assert.equal(sortedFish()[0]!.rarity, '전설');
    assert.equal(findFish('coelacanth')?.name, '실러캔스');
    assert.equal(findFish('없는물고기'), null);
  });
});

describe('복권 계산', () => {
  test('같은 날 같은 서버는 같은 당첨 번호', () => {
    const a = dailyWinningNumbers('guild-1', '2026-12-13');
    const b = dailyWinningNumbers('guild-1', '2026-12-13');
    assert.deepEqual(a, b);
    assert.equal(a.length, 3);
    assert.ok(a.every((n) => Number.isInteger(n) && n >= 0 && n <= 9));

    // 다른 날·다른 서버는 (거의 항상) 달라집니다.
    const other = dailyWinningNumbers('guild-1', '2026-12-14');
    assert.notDeepEqual(a, other);
  });

  test('자리까지 맞는 개수만 인정한다', () => {
    assert.equal(countMatches([1, 2, 3], [1, 2, 3]), 3);
    assert.equal(countMatches([3, 2, 1], [1, 2, 3]), 1); // 가운데만 자리가 맞음
    assert.equal(countMatches([4, 5, 6], [1, 2, 3]), 0);
  });

  test('당첨금 표', () => {
    assert.equal(prizeFor(3), 5_000);
    assert.equal(prizeFor(2), 500);
    assert.equal(prizeFor(1), 50);
    assert.equal(prizeFor(0), 0);
  });
});

describe('하이로우 카드', () => {
  test('카드 표기', () => {
    assert.equal(cardLabel(1), 'A');
    assert.equal(cardLabel(11), 'J');
    assert.equal(cardLabel(13), 'K');
    assert.equal(cardLabel(99), 'K');
  });

  test('카드 비교', () => {
    assert.equal(compareCards(5, 9), 1);
    assert.equal(compareCards(9, 5), -1);
    assert.equal(compareCards(7, 7), 0);
  });
});

describe('주간 키', () => {
  test('월요일에 주가 바뀐다', () => {
    const monday = weekKey(new Date('2026-12-14T03:00:00+09:00'));
    const sunday = weekKey(new Date('2026-12-13T03:00:00+09:00'));
    assert.notEqual(monday, sunday);
    assert.equal(weekKey(new Date('2026-12-13T03:00:00+09:00')), sunday);
    // 연말·연초 경계에서도 형식이 유지됩니다.
    assert.match(weekKey(new Date('2027-01-01T12:00:00+09:00')), /^\d{4}-W\d{2}$/);
    assert.equal(addDaysToKey(todayKey(), 0), todayKey());
  });
});

describe('지갑 활동 기록 (store)', () => {
  test('메시지·게임 기록이 일간·주간·경험치에 쌓인다', () => {
    store.recordMessage(GUILD, 'u1');
    store.recordMessage(GUILD, 'u1');
    store.recordGame(GUILD, 'u1');

    const wallet = store.getWallet(GUILD, 'u1');
    assert.equal(wallet.messages, 2);
    assert.equal(wallet.daily.messages, 2);
    assert.equal(wallet.daily.games, 1);
    assert.equal(wallet.weekly.messages, 2);
    assert.equal(wallet.weekly.games, 1);
    assert.equal(wallet.xp, 2 + 5);
  });

  test('날짜가 바뀐 저장 파일은 일간 기록을 초기화한다', () => {
    const wallet = store.getWallet(GUILD, 'u2');
    wallet.daily.messages = 9;
    wallet.daily.date = '2020-01-01';
    store.saveWallet(wallet, GUILD);

    const reloaded = store.getWallet(GUILD, 'u2');
    assert.equal(reloaded.daily.messages, 0);
    assert.equal(reloaded.daily.date, todayKey());
  });

  test('쿨타임이 남아 있으면 남은 시간을 돌려준다', () => {
    assert.equal(store.cooldownLeft(GUILD, 'u3', 'fish', 60_000), 0);
    store.touchCooldown(GUILD, 'u3', 'fish');
    const left = store.cooldownLeft(GUILD, 'u3', 'fish', 60_000);
    assert.ok(left > 0 && left <= 60_000);

    const wallet = store.getWallet(GUILD, 'u3');
    wallet.cooldowns.fish = Date.now() - 120_000; // 2분 전
    store.saveWallet(wallet, GUILD);
    assert.equal(store.cooldownLeft(GUILD, 'u3', 'fish', 60_000), 0);
  });

  test('수집품은 처음 얻을 때만 isNew', () => {
    assert.deepEqual(store.addCollectible(GUILD, 'u4', 'carp'), { isNew: true, total: 1 });
    assert.deepEqual(store.addCollectible(GUILD, 'u4', 'carp', 2), { isNew: false, total: 3 });
  });

  test('미션 보상은 하루에 한 번만 받을 수 있다', () => {
    store.addPoints(GUILD, 'u5', 0);
    const first = store.claimMissionReward(GUILD, 'u5', 'chat', 120);
    assert.equal(first.ok, true);
    assert.equal(store.getWallet(GUILD, 'u5').points, 120);

    const second = store.claimMissionReward(GUILD, 'u5', 'chat', 120);
    assert.equal(second.ok, false);
    assert.equal(store.getWallet(GUILD, 'u5').points, 120);
  });
});

describe('송금·포인트 지급', () => {
  test('송금하면 보내는 사람은 줄고 받는 사람은 는다', () => {
    store.addPoints(GUILD, 'a', 1_000);
    const result = transferPoints(GUILD, 'a', 'b', 300);

    assert.equal(result.ok, true);
    assert.equal(store.getWallet(GUILD, 'a').points, 700);
    assert.equal(store.getWallet(GUILD, 'b').points, 300);
    assert.equal(store.getWallet(GUILD, 'a').daily.sent, 300);
    assert.equal(store.getWallet(GUILD, 'b').daily.received, 300);
  });

  test('자기 자신·모자란 잔액·한도 초과는 막는다', () => {
    store.addPoints(GUILD, 'a', 1_000);

    assert.equal(transferPoints(GUILD, 'a', 'a', 100).ok, false);
    assert.equal(transferPoints(GUILD, 'a', 'b', 0).ok, false);
    assert.equal(transferPoints(GUILD, 'a', 'b', 5).ok, false); // 최소 10P
    assert.equal(transferPoints(GUILD, 'a', 'b', 2_000).ok, false);
    assert.equal(store.getWallet(GUILD, 'a').points, 1_000);
  });

  test('하루 송금 한도를 넘으면 막는다', () => {
    store.addPoints(GUILD, 'a', 500_000);
    assert.equal(transferPoints(GUILD, 'a', 'b', 100_000).ok, true);
    assert.equal(transferPoints(GUILD, 'a', 'b', 100_000).ok, true);

    const blocked = transferPoints(GUILD, 'a', 'b', 10_000);
    assert.equal(blocked.ok, false);
    assert.match(blocked.message ?? '', /한도/);
  });

  test('관리자 지급·회수', () => {
    assert.equal(grantPoints(GUILD, 'c', 500).ok, true);
    assert.equal(store.getWallet(GUILD, 'c').points, 500);

    assert.equal(grantPoints(GUILD, 'c', -200).ok, true);
    assert.equal(store.getWallet(GUILD, 'c').points, 300);

    // 가진 것보다 많이 회수하면 있는 만큼만 빠지고 0 이 됩니다.
    assert.equal(grantPoints(GUILD, 'c', -10_000).ok, true);
    assert.equal(store.getWallet(GUILD, 'c').points, 0);

    assert.equal(grantPoints(GUILD, 'c', 0).ok, false);
  });
});

describe('부대명언·보안잠금 (store)', () => {
  test('명언은 중복 없이 저장되고 목록으로 돌아온다', () => {
    const first = store.addQuote(GUILD, { userId: 'u1', text: '오늘도 최선을' });
    const again = store.addQuote(GUILD, { userId: 'u2', text: '오늘도 최선을' });

    assert.equal(first.created, true);
    assert.equal(again.created, false);
    assert.equal(again.entry.id, first.entry.id);
    assert.equal(store.listQuotes(GUILD).length, 1);

    store.addQuote(GUILD, { userId: 'u1', text: '두 번째 명언' });
    assert.equal(store.listQuotes(GUILD).length, 2);
  });

  test('보안잠금을 켜고 끈다', () => {
    assert.equal(store.getLockdown(GUILD).active, false);

    const on = store.setLockdown(GUILD, { active: true, by: 'admin#0001', reason: '레이드' });
    assert.equal(on.active, true);
    assert.equal(on.by, 'admin#0001');
    assert.equal(on.reason, '레이드');
    assert.ok(on.at);

    const off = store.setLockdown(GUILD, { active: false });
    assert.equal(off.active, false);
    assert.equal(off.reason, undefined);
  });
});
