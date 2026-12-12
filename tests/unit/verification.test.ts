import assert from 'node:assert/strict';
import fs from 'node:fs';
import { after, afterEach, beforeEach, describe, test } from 'node:test';

import * as verification from '../../src/services/verification';
import * as store from '../../src/services/store';
import { dataFilePath, removeTempDataDir, useTempDataDir } from '../helpers/sandbox';

const dataDir = useTempDataDir('verification');
const GUILD = 'guild-verification';

/**
 * 로블록스 응답은 noblox.js 수준에서 바꿔치기합니다.
 * 어떤 모듈 인스턴스로 불러오든 roblox.ts 래퍼가 같은 noblox 객체를 쓰기 때문입니다.
 */
const noblox = require('noblox.js') as Record<string, any>;
const restores: (() => void)[] = [];

function stubNoblox(name: string, value: any): void {
  const original = noblox[name];
  noblox[name] = value;
  restores.push(() => {
    noblox[name] = original;
  });
}

function fakeUserInfo(id = 1001, overrides: Record<string, any> = {}) {
  return {
    id,
    name: 'TestUser',
    displayName: 'Test User',
    description: '',
    isBanned: false,
    ...overrides,
  };
}

/** 닉네임 조회와 사용자 정보 조회를 한 번에 설정합니다. */
function stubUser(overrides: Record<string, any> = {}, id = 1001): void {
  stubNoblox('getIdFromUsername', async () => id);
  stubNoblox('getUserInfo', async (requestedId: number) => fakeUserInfo(requestedId, overrides));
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

after(() => removeTempDataDir(dataDir));

describe('코드 생성', () => {
  test('NOUL- 접두사와 6자 코드를 만든다', () => {
    const code = verification.generateCode();
    assert.match(code, /^NOUL-[A-HJ-NP-Z2-9]{6}$/);
  });

  test('헷갈리는 문자(I, O, 0, 1)를 쓰지 않는다', () => {
    for (let i = 0; i < 50; i += 1) {
      const body = verification.generateCode().slice(5);
      assert.doesNotMatch(body, /[IO01]/);
    }
  });

  test('코드는 서로 잘 겹치지 않는다', () => {
    const codes = new Set(Array.from({ length: 50 }, () => verification.generateCode()));
    assert.ok(codes.size >= 45);
  });

  test('코드 유효 시간은 10분', () => {
    assert.equal(verification.CODE_TTL_MS, 600_000);
  });
});

describe('닉네임 검사', () => {
  test('정상 닉네임을 그대로 돌려준다', () => {
    assert.equal(verification.normalizeUsername('  ABC_123  '), 'ABC_123');
    assert.equal(verification.normalizeUsername('@SomeUser'), 'SomeUser');
  });

  test('너무 짧거나 길거나 허용되지 않는 문자는 거부한다', () => {
    assert.equal(verification.normalizeUsername('ab'), null);
    assert.equal(verification.normalizeUsername('a'.repeat(21)), null);
    assert.equal(verification.normalizeUsername('bad-name'), null);
    assert.equal(verification.normalizeUsername('한글닉'), null);
    assert.equal(verification.normalizeUsername(''), null);
    assert.equal(verification.normalizeUsername(undefined), null);
  });
});

describe('인증 코드 발급', () => {
  test('잘못된 닉네임은 로블록스 API 를 부르지 않고 거부한다', async () => {
    stubNoblox('getIdFromUsername', async () => {
      throw new Error('호출되면 안 됨');
    });

    const result = await verification.issueCode('d-1', 'a', GUILD);
    assert.equal(result.ok, false);
    assert.match(result.ok ? '' : result.message, /3~20자/);
  });

  test('로블록스 사용자를 찾지 못하면 오류 문구를 돌려준다', async () => {
    stubNoblox('getIdFromUsername', async () => 0);

    const result = await verification.issueCode('d-1', 'SomeUser', GUILD);
    assert.equal(result.ok, false);
    assert.match(result.ok ? '' : result.message, /찾지 못했습니다/);
  });

  test('차단된 계정은 인증할 수 없다', async () => {
    stubUser({ isBanned: true });

    const result = await verification.issueCode('d-1', 'SomeUser', GUILD);
    assert.equal(result.ok, false);
    assert.match(result.ok ? '' : result.message, /차단된/);
  });

  test('블랙리스트 계정은 인증할 수 없다', async () => {
    store.addBlacklist({ robloxId: 1001, robloxName: 'Bad', reason: '사유', addedBy: 'a', addedAt: '2026-01-01' });
    stubUser();

    const result = await verification.issueCode('d-1', 'SomeUser', GUILD);
    assert.equal(result.ok, false);
    assert.match(result.ok ? '' : result.message, /블랙리스트/);
  });

  test('부계정 차단이 켜져 있으면 다른 디스코드 계정과 연결된 로블록스 계정을 거부한다', async () => {
    store.setVerified('other-discord', 1001, 'TestUser');
    stubUser();

    const result = await verification.issueCode('d-1', 'SomeUser', GUILD);
    assert.equal(result.ok, false);
    assert.match(result.ok ? '' : result.message, /other-discord/);
  });

  test('이미 본인에게 연결된 계정은 재인증을 허용한다', async () => {
    store.setVerified('d-1', 1001, 'TestUser');
    stubUser();

    assert.equal((await verification.issueCode('d-1', 'SomeUser', GUILD)).ok, true);
  });

  test('부계정 차단이 꺼져 있으면 연결이 겹쳐도 발급한다', async () => {
    const settings = store.getGuild(GUILD);
    settings.blockAltAccounts = false;
    store.save();
    store.setVerified('other-discord', 1001, 'TestUser');
    stubUser();

    assert.equal((await verification.issueCode('d-1', 'SomeUser', GUILD)).ok, true);
  });

  test('발급에 성공하면 대기 코드를 저장한다', async () => {
    stubUser({ name: 'TestUser' });

    const before = Date.now();
    const result = await verification.issueCode('d-1', 'TestUser', GUILD);

    assert.equal(result.ok, true);
    if (!result.ok) return;

    const pending = store.getPending('d-1');
    assert.equal(pending?.code, result.code);
    assert.equal(pending?.robloxId, 1001);
    assert.ok(pending!.expiresAt >= before + verification.CODE_TTL_MS - 1000);
  });

  test('디스코드 ID 가 없으면 발급하지 않는다', async () => {
    const result = await verification.issueCode('', 'SomeUser', GUILD);
    assert.equal(result.ok, false);
  });
});

describe('인증 확인', () => {
  function issue(code = 'NOUL-ABC123'): string {
    store.setPending({
      discordId: 'd-1',
      robloxId: 1001,
      robloxName: 'TestUser',
      code,
      expiresAt: Date.now() + 60_000,
    });
    return code;
  }

  test('진행 중인 인증이 없으면 안내한다', async () => {
    const result = await verification.confirmCode('d-none', GUILD);
    assert.equal(result.ok, false);
    assert.match(result.ok ? '' : result.message, /진행 중인 인증이 없습니다/);
  });

  test('만료된 인증은 없는 것으로 본다', async () => {
    store.setPending({
      discordId: 'd-1',
      robloxId: 1001,
      robloxName: 'TestUser',
      code: 'NOUL-OLD123',
      expiresAt: Date.now() - 1,
    });

    const result = await verification.confirmCode('d-1', GUILD);
    assert.equal(result.ok, false);
    assert.match(result.ok ? '' : result.message, /진행 중인 인증이 없습니다/);
  });

  test('소개글에 코드가 없으면 실패하고 대기 코드는 남는다', async () => {
    const code = issue();
    stubUser({ description: '안녕하세요' });

    const result = await verification.confirmCode('d-1', GUILD);
    assert.equal(result.ok, false);
    assert.match(result.ok ? '' : result.message, new RegExp(code));
    assert.equal(store.getPending('d-1')?.code, code);
  });

  test('소개글에 코드가 있으면 인증을 완료한다 (대소문자 무시)', async () => {
    const code = issue('NOUL-ABC123');
    stubUser({ name: 'TestUser', description: `내 소개 ${code.toLowerCase()}` });

    const result = await verification.confirmCode('d-1', GUILD);
    assert.equal(result.ok, true);

    assert.equal(store.getVerified('d-1')?.robloxId, 1001);
    assert.equal(store.getPending('d-1'), null);
  });

  test('로블록스 조회 오류를 사용자 문구로 바꾼다', async () => {
    issue();
    stubNoblox('getUserInfo', async () => {
      throw new Error('429 TooManyRequests');
    });

    const result = await verification.confirmCode('d-1', GUILD);
    assert.equal(result.ok, false);
    assert.match(result.ok ? '' : result.message, /요청 한도/);
  });

  test('확인 시점에 차단된 계정이면 대기 코드를 지운다', async () => {
    issue();
    stubUser({ isBanned: true });

    const result = await verification.confirmCode('d-1', GUILD);
    assert.equal(result.ok, false);
    assert.equal(store.getPending('d-1'), null);
  });

  test('발급 후 블랙리스트에 오르면 확인을 막고 대기 코드를 지운다', async () => {
    issue();
    store.addBlacklist({ robloxId: 1001, robloxName: 'X', reason: '사유', addedBy: 'a', addedAt: '2026-01-01' });
    stubUser({ description: 'NOUL-ABC123' });

    const result = await verification.confirmCode('d-1', GUILD);
    assert.equal(result.ok, false);
    assert.match(result.ok ? '' : result.message, /블랙리스트/);
    assert.equal(store.getPending('d-1'), null);
  });

  test('확인 중 다른 계정이 먼저 연결했으면 실패한다', async () => {
    issue();
    store.setVerified('other-discord', 1001, 'TestUser');
    stubUser({ description: 'NOUL-ABC123' });

    const result = await verification.confirmCode('d-1', GUILD);
    assert.equal(result.ok, false);
    assert.match(result.ok ? '' : result.message, /other-discord/);
    assert.equal(store.getPending('d-1'), null);
  });

  test('부계정 차단이 꺼져 있으면 확인도 허용한다', async () => {
    const settings = store.getGuild(GUILD);
    settings.blockAltAccounts = false;
    store.save();
    issue();
    store.setVerified('other-discord', 1001, 'TestUser');
    stubUser({ description: 'NOUL-ABC123' });

    assert.equal((await verification.confirmCode('d-1', GUILD)).ok, true);
  });

  test('조회한 사용자 ID 가 대기 정보와 다르면 실패한다', async () => {
    issue();
    stubUser({ id: 9999, description: 'NOUL-ABC123' });

    const result = await verification.confirmCode('d-1', GUILD);
    assert.equal(result.ok, false);
    assert.match(result.ok ? '' : result.message, /인증 정보가 바뀌었습니다/);
  });
});
