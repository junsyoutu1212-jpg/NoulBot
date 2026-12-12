import assert from 'node:assert/strict';
import fs from 'node:fs';
import { after, beforeEach, describe, test } from 'node:test';

import { MAX_POINTS } from '../../src/lib/constants';
import { MAX_BET, buyItem, consumeItem, itemCount, payout, placeBet } from '../../src/services/economy';
import * as store from '../../src/services/store';
import { dataFilePath, removeTempDataDir, useTempDataDir } from '../helpers/sandbox';

const dataDir = useTempDataDir('economy');
const GUILD = 'guild-economy';
const USER = 'user-economy';

function resetStore(): void {
  store.saveNow();
  fs.rmSync(dataFilePath(dataDir), { force: true });
  store.reloadFromDisk();
}

beforeEach(resetStore);
after(() => removeTempDataDir(dataDir));

describe('베팅', () => {
  test('1 이상의 정수가 아니면 거부한다', () => {
    for (const amount of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      const result = placeBet(GUILD, USER, amount);
      assert.equal(result.ok, false, `amount=${String(amount)}`);
      assert.match(result.message ?? '', /1 이상의 정수/);
    }
  });

  test('한 번에 거는 최대 금액을 넘으면 거부한다', () => {
    store.addPoints(GUILD, USER, MAX_BET + 10);
    const result = placeBet(GUILD, USER, MAX_BET + 1);

    assert.equal(result.ok, false);
    assert.match(result.message ?? '', /최대/);
    assert.equal(store.getWallet(GUILD, USER).points, MAX_BET + 10);
  });

  test('베팅하면 포인트가 차감되고 오늘 베팅 합계에 기록된다', () => {
    store.addPoints(GUILD, USER, 1000);

    const result = placeBet(GUILD, USER, 300);
    assert.equal(result.ok, true);
    assert.equal(store.getWallet(GUILD, USER).points, 700);
    assert.equal(store.getBetTotal(GUILD, USER), 300);
  });

  test('포인트가 부족하면 차감하지 않는다', () => {
    store.addPoints(GUILD, USER, 50);
    const result = placeBet(GUILD, USER, 51);

    assert.equal(result.ok, false);
    assert.match(result.message ?? '', /포인트가 부족/);
    assert.equal(store.getWallet(GUILD, USER).points, 50);
    assert.equal(store.getBetTotal(GUILD, USER), 0);
  });

  test('하루 베팅 한도를 넘으면 거부한다', () => {
    const settings = store.getGuild(GUILD);
    settings.antiAbuse.betDailyLimit = 1000;
    store.save();
    store.addPoints(GUILD, USER, 5000);

    assert.equal(placeBet(GUILD, USER, 700).ok, true);

    const over = placeBet(GUILD, USER, 400);
    assert.equal(over.ok, false);
    assert.match(over.message ?? '', /한도/);
    assert.match(over.message ?? '', /700/);

    // 한도에 딱 맞는 베팅은 허용됩니다.
    assert.equal(placeBet(GUILD, USER, 300).ok, true);
    assert.equal(store.getBetTotal(GUILD, USER), 1000);
  });

  test('베팅 한도 0 은 무제한이다', () => {
    const settings = store.getGuild(GUILD);
    settings.antiAbuse.betDailyLimit = 0;
    store.save();
    store.addPoints(GUILD, USER, MAX_BET * 2);

    assert.equal(placeBet(GUILD, USER, MAX_BET).ok, true);
    assert.equal(placeBet(GUILD, USER, MAX_BET).ok, true);
  });

  test('베팅 한도 설정이 깨져 있어도 NaN 에 빠지지 않는다', () => {
    const settings = store.getGuild(GUILD);
    settings.antiAbuse.betDailyLimit = Number.NaN;
    store.save();
    store.addPoints(GUILD, USER, 10);

    assert.equal(placeBet(GUILD, USER, 10).ok, true);
  });
});

describe('지급', () => {
  test('지급 후 잔액을 돌려준다', () => {
    store.addPoints(GUILD, USER, 100);
    assert.equal(payout(GUILD, USER, 50), 150);
  });

  test('0 이하·NaN 은 지급하지 않는다', () => {
    store.addPoints(GUILD, USER, 100);
    assert.equal(payout(GUILD, USER, 0), 100);
    assert.equal(payout(GUILD, USER, -50), 100);
    assert.equal(payout(GUILD, USER, Number.NaN), 100);
  });

  test('소수는 내림 처리한다', () => {
    assert.equal(payout(GUILD, USER, 10.9), 10);
  });

  test('MAX_POINTS 를 넘지 않는다', () => {
    store.addPoints(GUILD, USER, MAX_POINTS - 5);
    assert.equal(payout(GUILD, USER, 100), MAX_POINTS);
  });
});

describe('아이템 소모', () => {
  test('하나씩 줄고 0 이 되면 목록에서 사라진다', () => {
    const wallet = store.getWallet(GUILD, USER);
    wallet.inventory.lucky_charm = 2;
    store.saveWallet(wallet, GUILD);

    assert.equal(itemCount(GUILD, USER, 'lucky_charm'), 2);
    assert.equal(consumeItem(GUILD, USER, 'lucky_charm'), true);
    assert.equal(itemCount(GUILD, USER, 'lucky_charm'), 1);
    assert.equal(consumeItem(GUILD, USER, 'lucky_charm'), true);
    assert.equal(consumeItem(GUILD, USER, 'lucky_charm'), false);
    assert.equal(store.getWallet(GUILD, USER).inventory.lucky_charm, undefined);
  });

  test('없는 아이템은 false', () => {
    assert.equal(consumeItem(GUILD, USER, 'nope'), false);
    assert.equal(consumeItem(GUILD, USER, ''), false);
  });
});

describe('상점 구매', () => {
  test('없는 상품은 실패', () => {
    const result = buyItem(GUILD, USER, '없는상품');
    assert.equal(result.ok, false);
    assert.match(result.message, /상점에 없는/);
  });

  test('빈 ID 는 실패', () => {
    assert.equal(buyItem(GUILD, USER, '  ').ok, false);
  });

  test('포인트가 부족하면 구매하지 않는다', () => {
    store.addPoints(GUILD, USER, 100);
    const result = buyItem(GUILD, USER, 'lucky_charm');

    assert.equal(result.ok, false);
    assert.match(result.message, /포인트가 부족/);
    assert.equal(store.getWallet(GUILD, USER).points, 100);
  });

  test('소모품을 사면 가방에 들어간다', () => {
    store.addPoints(GUILD, USER, 1000);
    const result = buyItem(GUILD, USER, 'lucky_charm');

    assert.equal(result.ok, true);
    assert.equal(store.getWallet(GUILD, USER).points, 500);
    assert.equal(store.getWallet(GUILD, USER).inventory.lucky_charm, 1);
  });

  test('칭호 뽑기는 새 칭호를 주고 착용시킨다', () => {
    store.addPoints(GUILD, USER, 300);
    const result = buyItem(GUILD, USER, 'title_random');

    assert.equal(result.ok, true);
    assert.ok(result.title);
    const wallet = store.getWallet(GUILD, USER);
    assert.equal(wallet.points, 0);
    assert.ok(wallet.titles.includes(result.title!));
    assert.equal(wallet.equippedTitle, result.title);
  });

  test('모든 칭호를 가졌으면 포인트를 차감하지 않고 실패한다', () => {
    const item = store.DEFAULT_SHOP.find((entry) => entry.id === 'title_random');
    assert.ok(item?.titles?.length);

    const wallet = store.getWallet(GUILD, USER);
    wallet.titles = [...(item?.titles ?? [])];
    wallet.points = 1000;
    store.saveWallet(wallet, GUILD);

    const result = buyItem(GUILD, USER, 'title_random');
    assert.equal(result.ok, false);
    assert.match(result.message, /모든 칭호/);
    assert.equal(store.getWallet(GUILD, USER).points, 1000);
  });

  test('가격이 0 인 서버 상품은 무료로 받을 수 있다', () => {
    const settings = store.getGuild(GUILD);
    settings.shop.freebie = { id: 'freebie', name: '무료', price: 0, description: '', type: 'item' };
    store.save();

    const result = buyItem(GUILD, USER, 'freebie');
    assert.equal(result.ok, true);
    assert.equal(store.getWallet(GUILD, USER).points, 0);
    assert.equal(store.getWallet(GUILD, USER).inventory.freebie, 1);
  });

  test('음수 가격 상품은 구매 대신 실패한다 (포인트가 늘어나지 않게)', () => {
    const settings = store.getGuild(GUILD);
    settings.shop.hack = { id: 'hack', name: '해킹', price: -1000, description: '', type: 'item' };
    store.save();
    store.addPoints(GUILD, USER, 100);

    const result = buyItem(GUILD, USER, 'hack');
    assert.equal(result.ok, false);
    assert.match(result.message, /가격 설정/);
    assert.equal(store.getWallet(GUILD, USER).points, 100);
  });

  test('NaN 가격 상품도 실패한다', () => {
    const settings = store.getGuild(GUILD);
    settings.shop.broken = { id: 'broken', name: '고장', price: Number.NaN, description: '', type: 'item' };
    store.save();

    assert.equal(buyItem(GUILD, USER, 'broken').ok, false);
  });

  test('역할 상품인데 역할 ID 가 없으면 실패한다', () => {
    const settings = store.getGuild(GUILD);
    settings.shop.role_item = { id: 'role_item', name: '역할', price: 100, description: '', type: 'role' };
    store.save();
    store.addPoints(GUILD, USER, 500);

    const result = buyItem(GUILD, USER, 'role_item');
    assert.equal(result.ok, false);
    assert.match(result.message, /역할이 설정/);
    assert.equal(store.getWallet(GUILD, USER).points, 500);
  });

  test('역할 상품은 지급할 역할 ID 를 돌려준다', () => {
    const settings = store.getGuild(GUILD);
    settings.shop.role_item = {
      id: 'role_item',
      name: '역할',
      price: 100,
      description: '',
      type: 'role',
      roleId: 'role-777',
    };
    store.save();
    store.addPoints(GUILD, USER, 500);

    const result = buyItem(GUILD, USER, 'role_item');
    assert.equal(result.ok, true);
    assert.equal(result.roleId, 'role-777');
    assert.equal(store.getWallet(GUILD, USER).points, 400);
  });

  test('같은 소모품을 여러 번 사면 개수가 쌓인다', () => {
    store.addPoints(GUILD, USER, 2000);
    buyItem(GUILD, USER, 'lucky_charm');
    buyItem(GUILD, USER, 'lucky_charm');

    assert.equal(store.getWallet(GUILD, USER).inventory.lucky_charm, 2);
    assert.equal(store.getWallet(GUILD, USER).points, 1000);
  });
});
