import assert from 'node:assert/strict';
import fs from 'node:fs';
import { after, afterEach, beforeEach, describe, test } from 'node:test';

import * as store from '../../src/services/store';
import {
  createNobloxStubber,
  lastDescription,
  lastFieldValues,
  lastFooter,
  loadCommand,
  userInfo,
} from '../helpers/command';
import { createClient, createGuild, createInteraction, createMember, lastEmbed } from '../helpers/fakes';
import { dataFilePath, removeTempDataDir, useTempDataDir } from '../helpers/sandbox';

const dataDir = useTempDataDir('commands-user');
const GUILD = 'guild-1';
const stubber = createNobloxStubber();

const 유저정보 = loadCommand('../../src/commands/user/유저정보');
const 아바타 = loadCommand('../../src/commands/user/아바타');
const 착용아이템 = loadCommand('../../src/commands/user/착용아이템');
const 친구목록 = loadCommand('../../src/commands/user/친구목록');
const 소속그룹 = loadCommand('../../src/commands/user/소속그룹');
const 뱃지조회 = loadCommand('../../src/commands/user/뱃지조회');
const 닉네임기록 = loadCommand('../../src/commands/user/닉네임기록');
const 인벤토리조회 = loadCommand('../../src/commands/user/인벤토리조회');
const 온라인상태 = loadCommand('../../src/commands/user/온라인상태');
const 출석체크 = loadCommand('../../src/commands/user/출석체크');
const 서버정보 = loadCommand('../../src/commands/user/서버정보');
const 봇정보 = loadCommand('../../src/commands/user/봇정보');

function resetStore(): void {
  store.saveNow();
  fs.rmSync(dataFilePath(dataDir), { force: true });
  store.reloadFromDisk();
  stubber.restoreAll();
}

beforeEach(resetStore);
afterEach(() => stubber.restoreAll());
after(() => removeTempDataDir(dataDir));

function stubTarget(overrides: Record<string, any> = {}): void {
  stubber.stub('getIdFromUsername', 1001);
  stubber.stub('getUserInfo', (requested: number) => userInfo(requested, overrides));
}

function commandInteraction(values: Record<string, any> = {}, guild?: ReturnType<typeof createGuild>) {
  return createInteraction({ values, ...(guild ? { guild } : {}) });
}

describe('로블록스 프로필', () => {
  test('/유저정보 는 프로필과 디스코드 연결을 보여준다', async () => {
    stubTarget({ description: '소개글', hasVerifiedBadge: true, created: new Date('2020-01-01') });
    store.setVerified('user-1', 1001, 'TestUser');

    const interaction = commandInteraction({ 닉네임: 'TestUser' });
    await 유저정보.execute(interaction);

    assert.equal(lastEmbed(interaction).title, 'Test User (@TestUser)');
    assert.match(lastDescription(interaction), /소개글/);
    assert.match(lastFieldValues(interaction), /디스코드 연결=<@user-1>/);
    assert.match(lastFieldValues(interaction), /인증 배지=있음/);
  });

  test('/유저정보 는 소개가 없으면 안내 문구', async () => {
    stubTarget({ description: '' });
    const interaction = commandInteraction({ 닉네임: 'TestUser' });

    await 유저정보.execute(interaction);
    assert.match(lastDescription(interaction), /소개가 없습니다/);
  });

  test('/아바타 는 썸네일 이미지를 붙인다', async () => {
    stubTarget();
    stubber.stub('getPlayerThumbnail', [{ imageUrl: 'https://tr.rbxcdn.com/a.png', state: 'Completed' }]);

    const interaction = commandInteraction({ 닉네임: 'TestUser' });
    await 아바타.execute(interaction);

    assert.equal(lastEmbed(interaction).image?.url, 'https://tr.rbxcdn.com/a.png');
  });

  test('/아바타 는 이미지가 없으면 안내', async () => {
    stubTarget();
    stubber.stub('getPlayerThumbnail', [{ state: 'Pending' }]);

    const interaction = commandInteraction({ 닉네임: 'TestUser' });
    await 아바타.execute(interaction);
    assert.match(lastDescription(interaction), /불러오지 못했습니다/);
  });

  test('/착용아이템 은 착용 목록을 보여준다', async () => {
    stubTarget();
    stubber.stub('getAvatar', {
      assets: [{ id: 1, name: '모자', assetType: { name: 'Hat' } }],
    });

    const interaction = commandInteraction({ 닉네임: 'TestUser' });
    await 착용아이템.execute(interaction);

    assert.match(lastDescription(interaction), /모자/);
    assert.match(lastFooter(interaction), /총 1개/);
  });

  test('/친구목록 은 친구를 링크로 보여준다', async () => {
    stubTarget();
    stubber.stub('getFriends', { data: [{ id: 2, name: '친구' }] });

    const interaction = commandInteraction({ 닉네임: 'TestUser' });
    await 친구목록.execute(interaction);

    assert.match(lastDescription(interaction), /\/users\/2\/profile/);
  });

  test('/소속그룹 은 가입 그룹을 직급순으로 보여준다', async () => {
    stubTarget();
    stubber.stub('getGroups', [
      { Id: 1, Name: '낮은그룹', Role: 'Member', Rank: 1, MemberCount: 10 },
      { Id: 2, Name: '높은그룹', Role: 'Owner', Rank: 255, MemberCount: 5 },
    ]);

    const interaction = commandInteraction({ 닉네임: 'TestUser' });
    await 소속그룹.execute(interaction);

    const text = lastDescription(interaction);
    assert.ok(text.indexOf('높은그룹') < text.indexOf('낮은그룹'));
  });

  test('/뱃지조회 는 뱃지를 보여준다', async () => {
    stubTarget();
    stubber.stub('getPlayerBadges', [{ id: 1, name: '첫 뱃지' }]);

    const interaction = commandInteraction({ 닉네임: 'TestUser' });
    await 뱃지조회.execute(interaction);
    assert.match(lastDescription(interaction), /첫 뱃지/);
  });

  test('/닉네임기록 은 이전 닉네임을 보여준다', async () => {
    stubTarget();
    stubber.stub('getUsernameHistory', [{ name: 'Old1' }, { name: 'Old2' }]);

    const interaction = commandInteraction({ 닉네임: 'TestUser' });
    await 닉네임기록.execute(interaction);
    assert.match(lastDescription(interaction), /Old1/);
  });

  test('/인벤토리조회 는 공개 인벤토리를 보여준다', async () => {
    stubTarget();
    stubber.stub('getInventory', [{ assetId: 5, name: '아이템' }]);

    const interaction = commandInteraction({ 닉네임: 'TestUser' });
    await 인벤토리조회.execute(interaction);
    assert.match(lastDescription(interaction), /아이템/);
  });

  test('/인벤토리조회 는 비공개면 안내', async () => {
    stubTarget();
    stubber.stub('getInventory', () => {
      throw new Error('403 Forbidden');
    });

    const interaction = commandInteraction({ 닉네임: 'TestUser' });
    await 인벤토리조회.execute(interaction);
    assert.match(lastDescription(interaction), /비공개 인벤토리/);
  });

  test('/온라인상태 는 접속 상태를 보여준다', async () => {
    stubTarget();
    stubber.stub('getPresences', {
      userPresences: [{ userPresenceType: 2, lastOnline: '방금', lastLocation: '게임' }],
    });

    const interaction = commandInteraction({ 닉네임: 'TestUser' });
    await 온라인상태.execute(interaction);

    assert.match(lastFieldValues(interaction), /게임 플레이 중/);
    assert.match(lastFieldValues(interaction), /게임/);
  });

  test('없는 닉네임은 안내 후 종료', async () => {
    stubber.stub('getIdFromUsername', 0);
    const interaction = commandInteraction({ 닉네임: 'Nobody' });

    await 유저정보.execute(interaction);
    assert.match(lastDescription(interaction), /찾지 못했습니다/);
  });
});

describe('/출석체크', () => {
  test('첫 출석은 보상을 준다', async () => {
    const interaction = createInteraction();
    await 출석체크.execute(interaction);

    assert.match(lastDescription(interaction), /60P/);
    assert.equal(store.getWallet(GUILD, 'user-1').points, 60);
  });

  test('같은 날 두 번이면 안내만', async () => {
    await 출석체크.execute(createInteraction());
    const second = createInteraction();

    await 출석체크.execute(second);
    assert.match(lastDescription(second), /이미 출석/);
    assert.equal(store.getWallet(GUILD, 'user-1').points, 60);
  });
});

describe('서버/봇 정보', () => {
  test('/서버정보 는 멤버·채널·인증 인원을 보여준다', async () => {
    const member = createMember({ id: 'user-1' });
    const guild = createGuild({ id: GUILD, members: [member], memberCount: 2 });
    store.setVerified('user-1', 1001, 'TestUser');

    const interaction = createInteraction({ guild });
    await 서버정보.execute(interaction);

    assert.match(lastFieldValues(interaction), /멤버=2명/);
    assert.match(lastFieldValues(interaction), /인증 멤버=1명/);
    assert.equal(lastEmbed(interaction).title, '테스트 서버');
  });

  test('/봇정보 는 핑·가동 시간·메모리를 보여준다', async () => {
    const client = createClient({ commands: [['a', { data: { name: 'a' } }]] });
    const interaction = createInteraction({ client });

    await 봇정보.execute(interaction);

    assert.match(lastFieldValues(interaction), /WebSocket 핑=42ms/);
    assert.match(lastFieldValues(interaction), /명령어=1개/);
  });

  test('서버 밖에서는 서버정보를 쓸 수 없다', async () => {
    const interaction = createInteraction({ guildId: null });
    await 서버정보.execute(interaction);
    assert.match(lastDescription(interaction), /서버 안에서만/);
  });
});
