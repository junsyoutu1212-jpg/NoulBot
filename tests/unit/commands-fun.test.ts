import assert from 'node:assert/strict';
import { PermissionFlagsBits } from 'discord.js';
import fs from 'node:fs';
import { after, afterEach, beforeEach, describe, test } from 'node:test';

import * as store from '../../src/services/store';
import {
  createRobloxStubber,
  lastDescription,
  lastFieldValues,
  lastFooter,
  loadCommand,
  roleList,
  userInfo,
} from '../helpers/command';
import { createButton, createClient, createGuild, createInteraction, createMember, lastEmbed } from '../helpers/fakes';
import { dataFilePath, removeTempDataDir, useTempDataDir } from '../helpers/sandbox';

const dataDir = useTempDataDir('commands-fun');
const GUILD = 'guild-1';
const USER = 'user-1';
const stubber = createRobloxStubber();

const 지갑 = loadCommand('../../src/commands/fun/지갑');
const 가방 = loadCommand('../../src/commands/fun/가방');
const 상점 = loadCommand('../../src/commands/fun/상점');
const 칭호뽑기 = loadCommand('../../src/commands/fun/칭호뽑기');
const 명예의전당 = loadCommand('../../src/commands/fun/명예의전당');
const 동전던지기 = loadCommand('../../src/commands/fun/동전던지기');
const 가위바위보 = loadCommand('../../src/commands/fun/가위바위보');
const 주사위 = loadCommand('../../src/commands/fun/주사위');
const 슬롯머신 = loadCommand('../../src/commands/fun/슬롯머신');
const 블랙잭 = loadCommand('../../src/commands/fun/블랙잭');
const 퀴즈 = loadCommand('../../src/commands/fun/퀴즈');
const 추첨 = loadCommand('../../src/commands/fun/추첨');
const 그룹기념일 = loadCommand('../../src/commands/fun/그룹기념일');
const 그룹운세 = loadCommand('../../src/commands/fun/그룹운세');
const 랜덤게임추천 = loadCommand('../../src/commands/fun/랜덤게임추천');
const 유저매칭 = loadCommand('../../src/commands/fun/유저매칭');
const 아바타배틀 = loadCommand('../../src/commands/fun/아바타배틀');

function resetStore(): void {
  store.saveNow();
  fs.rmSync(dataFilePath(dataDir), { force: true });
  store.reloadFromDisk();
  stubber.restoreAll();
}

beforeEach(resetStore);
afterEach(() => stubber.restoreAll());
after(() => removeTempDataDir(dataDir));

describe('지갑·가방·상점', () => {
  test('/지갑 은 포인트·출석·베팅을 보여준다', async () => {
    store.addPoints(GUILD, USER, 1234);
    store.addBetTotal(GUILD, USER, 100);
    const wallet = store.getWallet(GUILD, USER);
    wallet.streak = 3;
    wallet.inventory.lucky_charm = 2;
    store.saveWallet(wallet, GUILD);

    const interaction = createInteraction();
    await 지갑.execute(interaction);

    assert.match(lastFieldValues(interaction), /포인트=1,234P/);
    assert.match(lastFieldValues(interaction), /연속 출석=3일/);
    assert.match(lastFieldValues(interaction), /lucky_charm ×2/);
  });

  test('/가방 은 비어 있으면 안내', async () => {
    const interaction = createInteraction();
    await 가방.execute(interaction);
    assert.match(lastDescription(interaction), /비어 있습니다/);
  });

  test('/가방 은 아이템 이름과 개수를 보여준다', async () => {
    const wallet = store.getWallet(GUILD, USER);
    wallet.inventory.lucky_charm = 2;
    store.saveWallet(wallet, GUILD);

    const interaction = createInteraction();
    await 가방.execute(interaction);

    assert.match(lastDescription(interaction), /행운의 부적/);
    assert.match(lastDescription(interaction), /×2/);
  });

  test('/상점 목록 은 상품과 내 포인트를 보여준다', async () => {
    store.addPoints(GUILD, USER, 500);
    const interaction = createInteraction({ values: { __subcommand: '목록' } });

    await 상점.execute(interaction);
    assert.match(lastDescription(interaction), /칭호 뽑기/);
    assert.match(lastFooter(interaction), /500P/);
  });

  test('/상점 구매 는 포인트를 차감하고 가방에 넣는다', async () => {
    store.addPoints(GUILD, USER, 1000);
    const interaction = createInteraction({ values: { __subcommand: '구매', 아이템: 'lucky_charm' } });

    await 상점.execute(interaction);

    assert.equal(store.getWallet(GUILD, USER).points, 500);
    assert.equal(store.getWallet(GUILD, USER).inventory.lucky_charm, 1);
  });

  test('/상점 구매 는 포인트 부족을 안내', async () => {
    const interaction = createInteraction({ values: { __subcommand: '구매', 아이템: 'lucky_charm' } });
    await 상점.execute(interaction);
    assert.match(lastDescription(interaction), /포인트가 부족/);
  });

  test('/상점 구매 는 역할 상품이면 역할도 지급한다', async () => {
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

    const member = createMember({ id: USER });
    const guild = createGuild({ id: GUILD, members: [member] });
    const interaction = createInteraction({
      guild,
      member,
      values: { __subcommand: '구매', 아이템: 'role_item' },
    });

    await 상점.execute(interaction);
    assert.ok(member.addedRoles.includes('role-buy'));
  });

  test('상점 자동완성은 이름·ID 로 찾는다', async () => {
    const interaction = {
      guildId: GUILD,
      options: { getFocused: () => ({ name: '아이템', value: '부적' }) },
      responded: [] as any[],
      async respond(items: any[]) {
        this.responded.push(items);
      },
    };

    await 상점.autocomplete(interaction as any);
    assert.equal(interaction.responded[0][0].value, 'lucky_charm');
  });

  test('/칭호뽑기 는 칭호를 얻고 착용한다', async () => {
    store.addPoints(GUILD, USER, 500);
    const interaction = createInteraction();

    await 칭호뽑기.execute(interaction);

    const wallet = store.getWallet(GUILD, USER);
    assert.equal(wallet.points, 200);
    assert.ok(wallet.equippedTitle);
    assert.match(lastDescription(interaction), /칭호/);
  });

  test('/명예의전당 은 순위와 휘장을 보여준다', async () => {
    store.addPoints(GUILD, 'a', 500);
    store.addPoints(GUILD, 'b', 100);
    const wallet = store.getWallet(GUILD, 'a');
    wallet.inventory.name_badge = 1;
    store.saveWallet(wallet, GUILD);

    const interaction = createInteraction();
    await 명예의전당.execute(interaction);

    const text = lastDescription(interaction);
    assert.match(text, /<@a>/);
    assert.match(text, /🎖️/);
    assert.ok(text.indexOf('<@a>') < text.indexOf('<@b>'));
  });
});

describe('베팅 게임', () => {
  test('/동전던지기 는 베팅 없이도 동작한다', async () => {
    const interaction = createInteraction({ values: {} });
    await 동전던지기.execute(interaction);

    assert.match(lastEmbed(interaction).title, /동전/);
    assert.equal(store.getWallet(GUILD, USER).points, 0);
  });

  test('/동전던지기 베팅은 이기면 2배, 지면 잃는다', async () => {
    store.addPoints(GUILD, USER, 100);
    const interaction = createInteraction({ values: { 선택: '앞면', 베팅: 10 } });

    await 동전던지기.execute(interaction);

    assert.ok([90, 110].includes(store.getWallet(GUILD, USER).points));
    assert.equal(store.getBetTotal(GUILD, USER), 10);
  });

  test('/동전던지기 베팅만 하고 선택이 없으면 돌려받는다', async () => {
    store.addPoints(GUILD, USER, 100);
    const interaction = createInteraction({ values: { 베팅: 10 } });

    await 동전던지기.execute(interaction);
    assert.equal(store.getWallet(GUILD, USER).points, 100);
    assert.match(lastFooter(interaction), /베팅 반환/);
  });

  test('/가위바위보 는 승·무·패에 따라 정산한다', async () => {
    store.addPoints(GUILD, USER, 100);
    const interaction = createInteraction({ values: { 선택: '바위', 베팅: 10 } });

    await 가위바위보.execute(interaction);

    assert.ok([90, 100, 110].includes(store.getWallet(GUILD, USER).points));
  });

  test('/가위바위보 는 베팅 없이도 동작한다', async () => {
    const interaction = createInteraction({ values: { 선택: '보' } });
    await 가위바위보.execute(interaction);

    assert.equal(store.getWallet(GUILD, USER).points, 0);
    assert.match(lastFooter(interaction), /베팅 없이/);
  });

  test('/주사위 는 개수만큼 굴린다', async () => {
    const interaction = createInteraction({ values: { 면: 6, 개수: 3 } });
    await 주사위.execute(interaction);

    assert.match(lastFieldValues(interaction), /합계=/);
    assert.match(lastFieldValues(interaction), /d6 × 3/);
  });

  test('/슬롯머신 은 베팅을 차감하고 결과를 보여준다', async () => {
    store.addPoints(GUILD, USER, 1000);
    const interaction = createInteraction({ values: { 베팅: 100 } });

    await 슬롯머신.execute(interaction);

    assert.ok(lastEmbed(interaction).description.includes('|'));
    assert.equal(store.getBetTotal(GUILD, USER), 100);
  });

  test('/슬롯머신 은 포인트 부족을 안내', async () => {
    const interaction = createInteraction({ values: { 베팅: 100 } });
    await 슬롯머신.execute(interaction);
    assert.match(lastDescription(interaction), /포인트가 부족/);
  });

  test('/블랙잭 은 스탠드로 정산한다', async () => {
    // 첫 두 장이 블랙잭이면 버튼 없이 바로 정산되므로, 그런 판은 건너뜁니다.
    for (let attempt = 0; attempt < 60; attempt += 1) {
      store.saveNow();
      fs.rmSync(dataFilePath(dataDir), { force: true });
      store.reloadFromDisk();
      store.addPoints(GUILD, USER, 1000);

      const interaction = createInteraction({ values: { 베팅: 100 } });
      await 블랙잭.execute(interaction);
      if (interaction.collector.listenerCount('collect') === 0) continue;

      await interaction.collector.emit('collect', createButton('bj_stand', USER));
      await interaction.collector.stopPromise;

      const points = store.getWallet(GUILD, USER).points;
      assert.ok([900, 1000, 1100, 1150].includes(points), `정산 결과 ${points}`);
      return;
    }

    assert.fail('버튼으로 진행하는 판을 만들지 못했습니다');
  });

  test('/블랙잭 은 시간이 끝나면 베팅을 돌려준다', async () => {
    for (let attempt = 0; attempt < 60; attempt += 1) {
      store.saveNow();
      fs.rmSync(dataFilePath(dataDir), { force: true });
      store.reloadFromDisk();
      store.addPoints(GUILD, USER, 1000);

      const interaction = createInteraction({ values: { 베팅: 100 } });
      await 블랙잭.execute(interaction);
      if (interaction.collector.listenerCount('collect') === 0) continue;

      await interaction.collector.stop('time');
      await interaction.collector.stopPromise;

      assert.equal(store.getWallet(GUILD, USER).points, 1000);
      return;
    }

    assert.fail('버튼으로 진행하는 판을 만들지 못했습니다');
  });

  test('/블랙잭 은 다른 사람의 버튼을 거부한다', async () => {
    for (let attempt = 0; attempt < 60; attempt += 1) {
      store.saveNow();
      fs.rmSync(dataFilePath(dataDir), { force: true });
      store.reloadFromDisk();
      store.addPoints(GUILD, USER, 1000);

      const interaction = createInteraction({ values: { 베팅: 100 } });
      await 블랙잭.execute(interaction);
      if (interaction.collector.listenerCount('collect') === 0) continue;

      const outsider = createButton('bj_hit', 'other');
      await interaction.collector.emit('collect', outsider);

      assert.equal(outsider.replies.length, 1);
      assert.match(outsider.replies[0].content, /명령을 실행한 사람만/);
      return;
    }

    assert.fail('버튼으로 진행하는 판을 만들지 못했습니다');
  });

  test('/블랙잭 은 포인트 부족을 안내', async () => {
    const interaction = createInteraction({ values: { 베팅: 100 } });
    await 블랙잭.execute(interaction);
    assert.match(lastDescription(interaction), /포인트가 부족/);
  });
});

describe('/퀴즈', () => {
  test('정답 버튼을 누르면 포인트를 주거나 0 이다', async () => {
    const interaction = createInteraction();
    await 퀴즈.execute(interaction);

    await interaction.collector.emit('collect', createButton('quiz_0', USER));

    const points = store.getWallet(GUILD, USER).points;
    assert.ok([0, 30].includes(points));
  });

  test('다른 사람은 풀 수 없다', async () => {
    const interaction = createInteraction();
    await 퀴즈.execute(interaction);

    const outsider = createButton('quiz_1', 'other');
    await interaction.collector.emit('collect', outsider);

    assert.match(outsider.replies[0].content, /명령을 실행한 사람만/);
  });

  test('시간이 끝나면 정답을 알려준다', async () => {
    const interaction = createInteraction();
    await 퀴즈.execute(interaction);

    await interaction.collector.stop('time');
    await interaction.collector.stopPromise;

    assert.match(lastDescription(interaction), /정답은/);
  });
});

describe('기타 재미 명령어', () => {
  test('/추첨 은 중복 없이 뽑는다', async () => {
    const interaction = createInteraction({ values: { 후보: '철수,영희,민수,철수', 인원: 2 } });
    await 추첨.execute(interaction);

    assert.match(lastFooter(interaction), /후보 3명/);
    assert.equal(lastDescription(interaction).split('\n').length, 2);
  });

  test('/추첨 은 후보보다 많이 뽑을 수 없다', async () => {
    const interaction = createInteraction({ values: { 후보: '철수', 인원: 2 } });
    await 추첨.execute(interaction);
    assert.match(lastDescription(interaction), /뽑을 수 없습니다/);
  });

  test('/그룹기념일 은 설정 전에는 안내', async () => {
    const interaction = createInteraction({ values: { __subcommand: '조회' } });
    await 그룹기념일.execute(interaction);
    assert.match(lastDescription(interaction), /설정되지 않았습니다/);
  });

  test('/그룹기념일 은 없는 날짜를 거부한다', async () => {
    const interaction = createInteraction({
      member: createMember({ id: 'admin', permissions: [PermissionFlagsBits.Administrator] }),
      values: { __subcommand: '설정', 월: 2, 일: 30 },
    });

    await 그룹기념일.execute(interaction);
    assert.match(lastDescription(interaction), /없습니다/);
    assert.equal(store.getGuild(GUILD).anniversary, undefined);
  });

  test('/그룹기념일 설정 후 남은 날짜를 계산한다', async () => {
    const settings = store.getGuild(GUILD);
    settings.anniversary = { month: 5, day: 5, year: 2020 };
    store.save();

    const interaction = createInteraction({ values: { __subcommand: '조회' } });
    await 그룹기념일.execute(interaction);

    assert.match(lastFieldValues(interaction), /5월 5일/);
    assert.match(lastFieldValues(interaction), /남은 날짜=/);
  });

  test('/그룹운세 는 운세 지수를 보여준다', async () => {
    const interaction = createInteraction();
    await 그룹운세.execute(interaction);

    assert.match(lastFieldValues(interaction), /운세 지수=/);
  });

  test('/랜덤게임추천 은 그룹 게임이 있으면 그중에서 고른다', async () => {
    stubber.stub('getGroupGames', [{ id: 1, name: '그룹게임', rootPlace: { id: 99 } }]);

    const interaction = createInteraction();
    await 랜덤게임추천.execute(interaction);

    assert.match(lastDescription(interaction), /그룹게임/);
    assert.match(lastFooter(interaction), /그룹 게임/);
  });

  test('/랜덤게임추천 은 그룹 게임이 없으면 인기 게임을 쓴다', async () => {
    stubber.stub('getGroupGames', []);
    const interaction = createInteraction();

    await 랜덤게임추천.execute(interaction);
    assert.match(lastFooter(interaction), /인기 게임/);
  });

  test('/유저매칭 은 매칭할 사람이 없으면 안내', async () => {
    const guild = createGuild({ id: GUILD, members: [createMember({ id: USER })] });
    const interaction = createInteraction({ guild });

    await 유저매칭.execute(interaction);
    assert.match(lastDescription(interaction), /찾지 못했습니다/);
  });

  test('/유저매칭 은 다른 멤버를 골라 준다', async () => {
    const other = createMember({ id: 'other-1' });
    const guild = createGuild({ id: GUILD, members: [createMember({ id: USER }), other] });
    const interaction = createInteraction({ guild });

    await 유저매칭.execute(interaction);
    assert.match(lastDescription(interaction), /other-1/);
  });

  test('/아바타배틀 은 두 아바타를 비교한다', async () => {
    stubber.stub('getIdFromUsername', (name: string) => (name === 'A' ? 1001 : 1002));
    stubber.stub('getUserInfo', (id: number) => userInfo(id, { name: id === 1001 ? 'A' : 'B' }));
    stubber.stub('getPlayerThumbnail', [{ imageUrl: 'https://x/y.png', state: 'Completed' }]);

    const interaction = createInteraction({ values: { 대상1: 'A', 대상2: 'B' } });
    await 아바타배틀.execute(interaction);

    assert.match(lastDescription(interaction), /승자/);
    assert.match(lastFieldValues(interaction), /승리/);
  });

  test('/아바타배틀 은 없는 사용자를 안내', async () => {
    stubber.stub('getIdFromUsername', 0);
    const interaction = createInteraction({ values: { 대상1: '없음', 대상2: '없음2' } });

    await 아바타배틀.execute(interaction);
    assert.match(lastDescription(interaction), /찾지 못했습니다/);
  });
});
