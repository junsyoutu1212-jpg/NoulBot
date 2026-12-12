import assert from 'node:assert/strict';
import fs from 'node:fs';
import { after, afterEach, beforeEach, describe, test } from 'node:test';

import * as store from '../../src/services/store';
import {
  adminMember,
  createNobloxStubber,
  lastDescription,
  lastFieldValues,
  loadCommand,
  staffInteraction,
  userInfo,
} from '../helpers/command';
import { createGuild, createInteraction, createMember, lastEmbed } from '../helpers/fakes';
import { dataFilePath, removeTempDataDir, useTempDataDir } from '../helpers/sandbox';

const dataDir = useTempDataDir('commands-auth');
const GUILD = 'guild-1';
const stubber = createNobloxStubber();

const 인증 = loadCommand('../../src/commands/auth/인증');
const 인증확인 = loadCommand('../../src/commands/auth/인증확인');
const 재인증 = loadCommand('../../src/commands/auth/재인증');
const 인증해제 = loadCommand('../../src/commands/auth/인증해제');
const 강제인증 = loadCommand('../../src/commands/auth/강제인증');
const 강제인증해제 = loadCommand('../../src/commands/auth/강제인증해제');
const 인증로그 = loadCommand('../../src/commands/auth/인증로그');
const 부계정차단 = loadCommand('../../src/commands/auth/부계정차단');
const 다중계정조회 = loadCommand('../../src/commands/auth/다중계정조회');
const 동기화 = loadCommand('../../src/commands/auth/동기화');

function resetStore(): void {
  store.saveNow();
  fs.rmSync(dataFilePath(dataDir), { force: true });
  store.reloadFromDisk();
  stubber.restoreAll();
}

beforeEach(resetStore);
afterEach(() => stubber.restoreAll());
after(() => removeTempDataDir(dataDir));

function stubLookup(overrides: Record<string, any> = {}, id = 1001): void {
  stubber.stub('getIdFromUsername', id);
  stubber.stub('getUserInfo', (requested: number) => userInfo(requested, overrides));
}

describe('/인증', () => {
  test('시작: 코드를 발급하고 대기 상태로 저장한다', async () => {
    stubLookup();
    const interaction = createInteraction({ values: { __subcommand: '시작', 닉네임: 'TestUser' } });

    await 인증.execute(interaction);

    const description = lastDescription(interaction);
    assert.match(description, /NOUL-[A-Z2-9]{6}/);
    assert.match(lastFieldValues(interaction), /TestUser/);
    assert.equal(store.getPending('user-1')?.robloxId, 1001);
    assert.ok(store.getLogs(GUILD, 'auth').some((log) => log.title.includes('인증 코드 발급')));
  });

  test('시작: 잘못된 닉네임은 안내 문구로 거부한다', async () => {
    const interaction = createInteraction({ values: { __subcommand: '시작', 닉네임: 'a' } });
    await 인증.execute(interaction);

    assert.match(lastDescription(interaction), /3~20자/);
    assert.equal(store.getPending('user-1'), null);
  });

  test('확인: 코드가 확인되면 역할을 지급하고 저장한다', async () => {
    store.setPending({
      discordId: 'user-1',
      robloxId: 1001,
      robloxName: 'TestUser',
      code: 'NOUL-ABC123',
      expiresAt: Date.now() + 60_000,
    });
    stubber.stub('getUserInfo', () => userInfo(1001, { description: '소개 NOUL-ABC123' }));

    const interaction = createInteraction({ values: { __subcommand: '확인' } });
    await 인증.execute(interaction);

    assert.equal(store.getVerified('user-1')?.robloxId, 1001);
    assert.ok(interaction.member?.addedRoles.includes('role-verified'));
    assert.match(lastDescription(interaction), /연결되었습니다/);
  });

  test('확인: 진행 중인 인증이 없으면 안내', async () => {
    const interaction = createInteraction({ values: { __subcommand: '확인' } });
    await 인증.execute(interaction);

    assert.match(lastDescription(interaction), /진행 중인 인증이 없습니다/);
  });

  test('서버 밖(DM)에서는 사용할 수 없다', async () => {
    const interaction = createInteraction({ guildId: null, values: { __subcommand: '확인' } });
    await 인증.execute(interaction);

    assert.match(lastDescription(interaction), /서버 안에서만/);
  });
});

describe('/인증확인', () => {
  test('성공하면 인증 완료', async () => {
    store.setPending({
      discordId: 'user-1',
      robloxId: 1001,
      robloxName: 'TestUser',
      code: 'NOUL-ZZZ999',
      expiresAt: Date.now() + 60_000,
    });
    stubber.stub('getUserInfo', () => userInfo(1001, { description: 'NOUL-ZZZ999' }));

    const interaction = createInteraction();
    await 인증확인.execute(interaction);

    assert.equal(store.getVerified('user-1')?.robloxId, 1001);
  });

  test('코드가 없으면 실패 안내', async () => {
    store.setPending({
      discordId: 'user-1',
      robloxId: 1001,
      robloxName: 'TestUser',
      code: 'NOUL-ZZZ999',
      expiresAt: Date.now() + 60_000,
    });
    stubber.stub('getUserInfo', () => userInfo(1001, { description: '빈 소개' }));

    const interaction = createInteraction();
    await 인증확인.execute(interaction);

    assert.match(lastDescription(interaction), /찾지 못했습니다/);
  });
});

describe('/재인증', () => {
  test('연결이 없으면 먼저 인증하라고 안내', async () => {
    const interaction = createInteraction({ values: { 닉네임: 'TestUser' } });
    await 재인증.execute(interaction);

    assert.match(lastDescription(interaction), /인증한 기록이 없습니다/);
  });

  test('연결이 있으면 새 코드를 발급하고 이전 계정을 보여준다', async () => {
    store.setVerified('user-1', 1001, 'OldName');
    stubLookup({ name: 'NewName' }, 1002);

    const interaction = createInteraction({ values: { 닉네임: 'NewName' } });
    await 재인증.execute(interaction);

    assert.match(lastDescription(interaction), /OldName/);
    assert.match(lastDescription(interaction), /NOUL-/);
  });
});

describe('/인증해제', () => {
  test('본인 인증을 해제하고 역할을 회수한다', async () => {
    store.setVerified('user-1', 1001, 'TestUser');
    const member = createMember({ id: 'user-1', roleIds: ['role-verified'] });
    const interaction = createInteraction({ member, values: {} });

    await 인증해제.execute(interaction);

    assert.equal(store.getVerified('user-1'), null);
    assert.deepEqual(member.removedRoles, ['role-verified']);
  });

  test('연결이 없으면 안내', async () => {
    const interaction = createInteraction({ values: {} });
    await 인증해제.execute(interaction);
    assert.match(lastDescription(interaction), /연결된 로블록스 계정이 없습니다/);
  });

  test('다른 사람의 인증은 관리자만 해제할 수 있다', async () => {
    store.setVerified('other', 1001, 'Other');
    const interaction = createInteraction({ values: { 대상: { id: 'other' } } });

    await 인증해제.execute(interaction);

    assert.match(lastDescription(interaction), /관리자만/);
    assert.ok(store.getVerified('other'));
  });

  test('관리자는 다른 사람의 인증을 해제할 수 있다', async () => {
    store.setVerified('other', 1001, 'Other');
    const other = createMember({ id: 'other', roleIds: ['role-verified'] });
    const guild = createGuild({ id: GUILD, members: [other] });

    const interaction = staffInteraction({ guild, values: { 대상: { id: 'other' } } });
    await 인증해제.execute(interaction);

    assert.equal(store.getVerified('other'), null);
    assert.deepEqual(other.removedRoles, ['role-verified']);
  });
});

describe('/강제인증', () => {
  test('관리자가 멤버를 로블록스 계정에 연결한다', async () => {
    stubLookup();
    const target = createMember({ id: 'target-1' });
    const guild = createGuild({ id: GUILD, members: [target] });

    const interaction = staffInteraction({
      guild,
      values: { 대상: { id: 'target-1', tag: 'target-1#0001' }, 닉네임: 'TestUser' },
    });
    await 강제인증.execute(interaction);

    assert.equal(store.getVerified('target-1')?.robloxId, 1001);
    assert.ok(target.addedRoles.includes('role-verified'));
  });

  test('관리자가 아니면 거부한다', async () => {
    stubLookup();
    const interaction = createInteraction({
      values: { 대상: { id: 'target-1', tag: 't' }, 닉네임: 'TestUser' },
    });
    await 강제인증.execute(interaction);

    assert.match(lastDescription(interaction), /관리자만/);
    assert.equal(store.getVerified('target-1'), null);
  });

  test('이미 다른 사람에게 연결된 계정은 거부한다', async () => {
    stubLookup();
    store.setVerified('other', 1001, 'TestUser');
    const interaction = staffInteraction({
      values: { 대상: { id: 'target-1', tag: 't' }, 닉네임: 'TestUser' },
    });
    await 강제인증.execute(interaction);

    assert.match(lastDescription(interaction), /이미 <@other>/);
  });

  test('블랙리스트 계정은 연결하지 않는다', async () => {
    stubLookup();
    store.addBlacklist({ robloxId: 1001, robloxName: 'Bad', reason: '사유', addedBy: 'a', addedAt: '2026-01-01' });

    const interaction = staffInteraction({
      values: { 대상: { id: 'target-1', tag: 't' }, 닉네임: 'TestUser' },
    });
    await 강제인증.execute(interaction);

    assert.match(lastDescription(interaction), /블랙리스트/);
  });
});

describe('/강제인증해제', () => {
  test('연결을 지우고 역할을 회수한다', async () => {
    store.setVerified('target-1', 1001, 'TestUser');
    const target = createMember({ id: 'target-1', roleIds: ['role-verified'] });
    const guild = createGuild({ id: GUILD, members: [target] });

    const interaction = staffInteraction({ guild, values: { 대상: { id: 'target-1', tag: 't' } } });
    await 강제인증해제.execute(interaction);

    assert.equal(store.getVerified('target-1'), null);
    assert.deepEqual(target.removedRoles, ['role-verified']);
  });

  test('연결이 없으면 안내', async () => {
    const interaction = staffInteraction({ values: { 대상: { id: 'none', tag: 'n' } } });
    await 강제인증해제.execute(interaction);
    assert.match(lastDescription(interaction), /연결된 로블록스 계정이 없습니다/);
  });
});

describe('/인증로그', () => {
  test('최근 인증 로그를 보여준다', async () => {
    store.addLog({ at: '2026-01-01T00:00:00Z', guildId: GUILD, category: 'auth', title: '인증 완료', description: '테스트' });

    const interaction = staffInteraction({ values: { 개수: 5 } });
    await 인증로그.execute(interaction);

    assert.match(lastDescription(interaction), /인증 완료/);
  });

  test('로그가 없으면 안내', async () => {
    const interaction = staffInteraction({ values: {} });
    await 인증로그.execute(interaction);
    assert.match(lastDescription(interaction), /아직 인증 기록이 없습니다/);
  });

  test('관리자가 아니면 거부', async () => {
    const interaction = createInteraction({ values: {} });
    await 인증로그.execute(interaction);
    assert.match(lastDescription(interaction), /관리자만/);
  });
});

describe('/부계정차단', () => {
  test('상태는 누구나 볼 수 있다', async () => {
    const interaction = createInteraction({ values: { __subcommand: '상태' } });
    await 부계정차단.execute(interaction);
    assert.match(lastDescription(interaction), /켜짐/);
  });

  test('관리자가 끄고 켤 수 있다', async () => {
    const off = staffInteraction({ values: { __subcommand: '끄기' } });
    await 부계정차단.execute(off);
    assert.equal(store.getGuild(GUILD).blockAltAccounts, false);

    const on = staffInteraction({ values: { __subcommand: '켜기' } });
    await 부계정차단.execute(on);
    assert.equal(store.getGuild(GUILD).blockAltAccounts, true);
  });

  test('관리자가 아니면 설정을 바꿀 수 없다', async () => {
    const interaction = createInteraction({ values: { __subcommand: '끄기' } });
    await 부계정차단.execute(interaction);
    assert.match(lastDescription(interaction), /관리자만/);
  });
});

describe('/다중계정조회', () => {
  test('로블록스: 연결된 디스코드 계정을 찾는다', async () => {
    stubLookup();
    store.setVerified('a', 1001, 'TestUser');
    store.setVerified('b', 1001, 'TestUser');

    const interaction = staffInteraction({ values: { __subcommand: '로블록스', 닉네임: 'TestUser' } });
    await 다중계정조회.execute(interaction);

    assert.match(lastDescription(interaction), /<@a>/);
    assert.match(lastDescription(interaction), /<@b>/);
  });

  test('디스코드: 이전 계정 기록을 보여준다', async () => {
    store.setVerified('target', 1001, 'Old');
    store.setVerified('target', 1002, 'New');

    const interaction = staffInteraction({ values: { __subcommand: '디스코드', 대상: { id: 'target', tag: 'target#1' } } });
    await 다중계정조회.execute(interaction);

    assert.match(lastFieldValues(interaction), /Old \(1001\)/);
  });

  test('요약: 중복 연결을 센다', async () => {
    store.setVerified('a', 1001, 'X');
    store.setVerified('b', 1001, 'X');
    store.setVerified('c', 1002, 'Y');

    const interaction = staffInteraction({ values: { __subcommand: '요약' } });
    await 다중계정조회.execute(interaction);

    assert.match(lastFieldValues(interaction), /중복 계정=1건/);
  });

  test('연결이 없는 사용자는 안내', async () => {
    const interaction = staffInteraction({ values: { __subcommand: '디스코드', 대상: { id: 'none', tag: 'n' } } });
    await 다중계정조회.execute(interaction);
    assert.match(lastDescription(interaction), /인증 기록이 없습니다/);
  });
});

describe('/동기화', () => {
  test('인증 기록이 없으면 안내', async () => {
    const interaction = createInteraction();
    await 동기화.execute(interaction);
    assert.match(lastDescription(interaction), /인증 기록이 없습니다/);
  });

  test('닉네임·직급·역할을 다시 맞춘다', async () => {
    store.setVerified('user-1', 1001, 'OldName');
    stubber.stub('getUserInfo', () => userInfo(1001, { name: 'NewName' }));
    stubber.stub('getRankInGroup', 200);

    const member = createMember({ id: 'user-1', roleIds: [] });
    const interaction = createInteraction({ member });

    await 동기화.execute(interaction);

    assert.equal(store.getVerified('user-1')?.robloxName, 'NewName');
    assert.ok(member.addedRoles.includes('role-verified'));
    assert.match(lastFieldValues(interaction), /200/);
    assert.ok(lastEmbed(interaction));
  });

  test('로블록스 오류는 안내 문구로', async () => {
    store.setVerified('user-1', 1001, 'OldName');
    stubber.stub('getUserInfo', () => {
      throw new Error('429 TooManyRequests');
    });

    const interaction = createInteraction();
    await 동기화.execute(interaction);
    assert.match(lastDescription(interaction), /요청 한도/);
  });
});
