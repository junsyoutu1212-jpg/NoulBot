import assert from 'node:assert/strict';
import fs from 'node:fs';
import { after, afterEach, beforeEach, describe, test } from 'node:test';

import * as store from '../../src/services/store';
import {
  createRobloxStubber,
  groupInfo,
  lastDescription,
  lastFieldValues,
  lastFooter,
  loadCommand,
  roleList,
  staffInteraction,
  userInfo,
} from '../helpers/command';
import { createClient, createInteraction, createMember, lastEmbed } from '../helpers/fakes';
import { dataFilePath, removeTempDataDir, useTempDataDir } from '../helpers/sandbox';

const dataDir = useTempDataDir('commands-group');
const GUILD = 'guild-1';
const stubber = createRobloxStubber();

const 그룹정보 = loadCommand('../../src/commands/group/그룹정보');
const 직급목록 = loadCommand('../../src/commands/group/직급목록');
const 직급변경 = loadCommand('../../src/commands/group/직급변경');
const 승급 = loadCommand('../../src/commands/group/승급');
const 강등 = loadCommand('../../src/commands/group/강등');
const 대량직급변경 = loadCommand('../../src/commands/group/대량직급변경');
const 가입대기목록 = loadCommand('../../src/commands/group/가입대기목록');
const 그룹통계 = loadCommand('../../src/commands/group/그룹통계');
const 직급별멤버 = loadCommand('../../src/commands/group/직급별멤버');
const 유저직급조회 = loadCommand('../../src/commands/group/유저직급조회');
const 그룹가입여부 = loadCommand('../../src/commands/group/그룹가입여부');
const 그룹직급초기화 = loadCommand('../../src/commands/group/그룹직급초기화');
const 도움말 = loadCommand('../../src/commands/group/도움말');
const 그룹검색 = loadCommand('../../src/commands/group/그룹검색');
const 그룹자금 = loadCommand('../../src/commands/group/그룹자금');

function resetStore(): void {
  store.saveNow();
  fs.rmSync(dataFilePath(dataDir), { force: true });
  store.reloadFromDisk();
  stubber.restoreAll();
}

beforeEach(resetStore);
afterEach(() => stubber.restoreAll());
after(() => removeTempDataDir(dataDir));

function stubGroupBasics(): void {
  stubber.stub('getGroup', groupInfo());
  stubber.stub('getRoles', roleList());
}

function stubTarget(id = 1001, name = 'TestUser'): void {
  stubber.stub('getIdFromUsername', id);
  stubber.stub('getUserInfo', (requested: number) => userInfo(requested, { name }));
}

describe('그룹 정보 조회', () => {
  test('/그룹정보 는 그룹 요약을 보여준다', async () => {
    stubGroupBasics();
    const interaction = createInteraction();

    await 그룹정보.execute(interaction);

    const embed = lastEmbed(interaction);
    assert.equal(embed.title, '테스트 그룹');
    assert.match(lastFieldValues(interaction), /Owner/);
  });

  test('/그룹정보 는 실패를 안내 문구로 바꾼다', async () => {
    stubber.stub('getGroup', () => {
      throw new Error('403 Forbidden');
    });
    stubber.stub('getRoles', []);

    const interaction = createInteraction();
    await 그룹정보.execute(interaction);
    assert.match(lastDescription(interaction), /권한이 부족/);
  });

  test('/직급목록 은 직급을 높은 순으로 보여준다', async () => {
    stubber.stub('getRoles', roleList());
    const interaction = createInteraction();

    await 직급목록.execute(interaction);
    assert.match(lastDescription(interaction), /255.*Owner/);
    assert.ok(lastDescription(interaction).indexOf('Owner') < lastDescription(interaction).indexOf('Guest'));
  });

  test('/그룹통계 는 직급별 인원과 비율을 보여준다', async () => {
    stubGroupBasics();
    const interaction = createInteraction();

    await 그룹통계.execute(interaction);
    assert.match(lastDescription(interaction), /Manager/);
    assert.match(lastFieldValues(interaction), /직급 수=4개/);
  });

  test('/그룹검색 은 검색 결과를 보여준다', async () => {
    stubber.stub('searchGroups', [
      { id: 1, name: '검색 그룹', memberCount: 1234, description: '설명' },
    ]);
    const interaction = createInteraction({ values: { 키워드: '검색' } });

    await 그룹검색.execute(interaction);
    assert.match(lastDescription(interaction), /검색 그룹/);
    assert.match(lastDescription(interaction), /1,234명/);
  });

  test('/그룹검색 결과가 없으면 안내', async () => {
    stubber.stub('searchGroups', []);
    const interaction = createInteraction({ values: { 키워드: '없는' } });

    await 그룹검색.execute(interaction);
    assert.match(lastDescription(interaction), /검색 결과가 없습니다/);
  });

  test('/그룹자금 은 Open Cloud 미지원을 안내한다', async () => {
    const denied = createInteraction();
    await 그룹자금.execute(denied);
    assert.match(lastDescription(denied), /관리자만/);

    const allowed = staffInteraction();
    await 그룹자금.execute(allowed);
    assert.match(lastDescription(allowed), /공식 지원하지 않습니다/);
  });
});

describe('/직급변경', () => {
  test('관리자가 직급을 바꾸고 로그를 남긴다', async () => {
    store.setVerified('target-1', 1001, 'TestUser');
    stubber.stub('getRoles', roleList());
    stubber.stub('getRankInGroup', 1);
    const setRankCalls = stubber.stub('setRank', null);

    const interaction = staffInteraction({ values: { 대상: { id: 'target-1' }, 직급: 'Manager' } });
    await 직급변경.execute(interaction);

    assert.deepEqual(setRankCalls[0], [1234567, 1001, 200]);
    assert.match(lastFieldValues(interaction), /Manager \(200\)/);
    assert.ok(store.getLogs(GUILD, 'group').some((log) => log.title.includes('직급 변경')));
  });

  test('직급 번호로도 바꿀 수 있다', async () => {
    store.setVerified('target-1', 1001, 'TestUser');
    stubber.stub('getRoles', roleList());
    stubber.stub('getRankInGroup', 1);
    const calls = stubber.stub('setRank', null);

    const interaction = staffInteraction({ values: { 대상: { id: 'target-1' }, 직급: '200' } });
    await 직급변경.execute(interaction);
    assert.deepEqual(calls[0], [1234567, 1001, 200]);
  });

  test('없는 직급은 사용 가능 목록과 함께 안내', async () => {
    store.setVerified('target-1', 1001, 'TestUser');
    stubber.stub('getRoles', roleList());

    const interaction = staffInteraction({ values: { 대상: { id: 'target-1' }, 직급: '없는직급' } });
    await 직급변경.execute(interaction);

    assert.match(lastDescription(interaction), /찾지 못했습니다/);
    assert.match(lastDescription(interaction), /Manager/);
  });

  test('이미 같은 직급이면 안내만 한다', async () => {
    store.setVerified('target-1', 1001, 'TestUser');
    stubber.stub('getRoles', roleList());
    stubber.stub('getRankInGroup', 200);
    const calls = stubber.stub('setRank', null);

    const interaction = staffInteraction({ values: { 대상: { id: 'target-1' }, 직급: 'Manager' } });
    await 직급변경.execute(interaction);

    assert.equal(calls.length, 0);
    assert.match(lastDescription(interaction), /이미/);
  });

  test('소유자 직급은 바꿀 수 없다', async () => {
    store.setVerified('target-1', 1001, 'TestUser');
    stubber.stub('getRoles', roleList());
    stubber.stub('getRankInGroup', 1);
    const calls = stubber.stub('setRank', null);

    const interaction = staffInteraction({ values: { 대상: { id: 'target-1' }, 직급: 'Owner' } });
    await 직급변경.execute(interaction);

    assert.equal(calls.length, 0);
    assert.match(lastDescription(interaction), /소유자/);
  });

  test('인증되지 않은 대상은 먼저 인증을 안내', async () => {
    const interaction = staffInteraction({ values: { 대상: { id: 'nobody' }, 직급: 'Manager' } });
    await 직급변경.execute(interaction);

    assert.match(lastDescription(interaction), /연결되어 있지 않습니다/);
  });

  test('로블닉으로 인증 안 된 유저의 직급을 바꾼다', async () => {
    stubber.stub('getIdFromUsername', 2002);
    stubber.stub('getUserInfo', (requested: number) =>
      userInfo(requested, { name: 'NotVerified', displayName: 'NotVerified' }),
    );
    stubber.stub('getRoles', roleList());
    stubber.stub('getRankInGroup', 1);
    const calls = stubber.stub('setRank', null);

    const interaction = staffInteraction({ values: { 로블닉: 'NotVerified', 직급: 'Manager' } });
    await 직급변경.execute(interaction);

    assert.deepEqual(calls[0], [1234567, 2002, 200]);
    assert.match(lastDescription(interaction), /NotVerified/);
    assert.match(lastFieldValues(interaction), /Manager \(200\)/);
    assert.ok(store.getLogs(GUILD, 'group').some((log) => log.title.includes('직급 변경')));
  });

  test('로블닉에 없는 닉네임을 넣으면 안내', async () => {
    stubber.stub('getIdFromUsername', 0);
    const calls = stubber.stub('setRank', null);

    const interaction = staffInteraction({ values: { 로블닉: 'Nobody', 직급: 'Manager' } });
    await 직급변경.execute(interaction);

    assert.equal(calls.length, 0);
    assert.match(lastDescription(interaction), /찾지 못했습니다/);
  });

  test('로블닉 대상이 그룹에 없으면 안내하고 바꾸지 않는다', async () => {
    stubber.stub('getIdFromUsername', 2002);
    stubber.stub('getUserInfo', (requested: number) =>
      userInfo(requested, { name: 'NotJoined', displayName: 'NotJoined' }),
    );
    stubber.stub('getRoles', roleList());
    stubber.stub('getRankInGroup', 0);
    const calls = stubber.stub('setRank', null);

    const interaction = staffInteraction({ values: { 로블닉: 'NotJoined', 직급: 'Manager' } });
    await 직급변경.execute(interaction);

    assert.equal(calls.length, 0);
    assert.match(lastDescription(interaction), /가입되어 있지 않습니다/);
  });

  test('대상과 로블닉이 모두 비어 있으면 안내', async () => {
    const interaction = staffInteraction({ values: { 직급: 'Manager' } });
    await 직급변경.execute(interaction);

    assert.match(lastDescription(interaction), /하나를 입력해 주세요/);
  });

  test('대상과 로블닉을 함께 넣으면 하나만 쓰라고 안내', async () => {
    const interaction = staffInteraction({
      values: { 대상: { id: 'target-1' }, 로블닉: 'TestUser', 직급: 'Manager' },
    });
    await 직급변경.execute(interaction);

    assert.match(lastDescription(interaction), /함께 쓸 수 없습니다/);
  });

  test('관리자가 아니면 거부', async () => {
    const interaction = createInteraction({ values: { 대상: { id: 'target-1' }, 직급: 'Manager' } });
    await 직급변경.execute(interaction);
    assert.match(lastDescription(interaction), /관리자만/);
  });
});

describe('/승급·/강등', () => {
  test('/승급 은 직급을 한 단계 올린다', async () => {
    stubTarget();
    stubber.stub('getRoles', [
      { id: 1, name: 'Guest', rank: 0, memberCount: 100 },
      { id: 2, name: 'Member', rank: 1, memberCount: 60 },
      { id: 3, name: 'Manager', rank: 2, memberCount: 5 },
      { id: 4, name: 'Owner', rank: 255, memberCount: 1 },
    ]);
    stubber.stub('getRankInGroup', 1);
    const promoteCalls = stubber.stub('promote', null);

    const interaction = staffInteraction({ values: { 닉네임: 'TestUser' } });
    await 승급.execute(interaction);

    assert.deepEqual(promoteCalls[0], [1234567, 1001, 2]);
    assert.match(lastFieldValues(interaction), /이후=2/);
  });

  test('/승급 은 최고 직급이면 성공으로 표시하지 않는다', async () => {
    stubTarget();
    stubber.stub('getRankInGroup', 250);
    stubber.stub('promote', null);

    const interaction = staffInteraction({ values: { 닉네임: 'TestUser' } });
    await 승급.execute(interaction);

    assert.match(lastDescription(interaction), /최고 직급/);
    assert.equal(store.getLogs(GUILD, 'group').length, 0);
  });

  test('/강등 은 직급을 한 단계 내린다', async () => {
    stubTarget();
    stubber.stub('getRankInGroup', 2);
    const demoteCalls = stubber.stub('demote', null);

    const interaction = staffInteraction({ values: { 닉네임: 'TestUser' } });
    await 강등.execute(interaction);

    assert.deepEqual(demoteCalls[0], [1234567, 1001, 1]);
    assert.match(lastFieldValues(interaction), /이후=1/);
  });

  test('/강등 은 가장 낮은 직급이면 안내만 한다', async () => {
    stubTarget();
    stubber.stub('getRankInGroup', 1);
    stubber.stub('demote', null);

    const interaction = staffInteraction({ values: { 닉네임: 'TestUser' } });
    await 강등.execute(interaction);

    assert.match(lastDescription(interaction), /가장 낮은 직급/);
  });

  test('닉네임을 찾지 못하면 안내', async () => {
    stubber.stub('getIdFromUsername', 0);
    const interaction = staffInteraction({ values: { 닉네임: 'Nobody' } });

    await 승급.execute(interaction);
    assert.match(lastDescription(interaction), /찾지 못했습니다/);
  });
});

describe('/대량직급변경', () => {
  test('여러 명의 직급을 한 번에 바꾸고 결과를 보여준다', async () => {
    stubber.stub('getRoles', roleList());
    stubber.stub('getIdFromUsername', (name: string) => (name === 'A' ? 1001 : 1002));
    stubber.stub('getUserInfo', (id: number) => userInfo(id, { name: id === 1001 ? 'A' : 'B' }));
    const calls = stubber.stub('setRank', null);

    const interaction = staffInteraction({ values: { 닉네임들: 'A, B', 직급: 'Manager' } });
    await 대량직급변경.execute(interaction);

    assert.equal(calls.length, 2);
    assert.match(lastDescription(interaction), /✅ A/);
    assert.match(lastFooter(interaction), /성공 2 \/ 시도 2/);
  });

  test('한 명이 실패해도 나머지를 계속 처리한다', async () => {
    stubber.stub('getRoles', roleList());
    stubber.stub('getIdFromUsername', (name: string) => (name === 'A' ? 1001 : 0));
    stubber.stub('getUserInfo', (id: number) => userInfo(id));
    stubber.stub('setRank', null);

    const interaction = staffInteraction({ values: { 닉네임들: 'A,B', 직급: '200' } });
    await 대량직급변경.execute(interaction);

    assert.match(lastDescription(interaction), /❌ B/);
    assert.match(lastFooter(interaction), /성공 1 \/ 시도 2/);
  });

  test('직급을 찾지 못하면 아무 것도 바꾸지 않는다', async () => {
    stubber.stub('getRoles', roleList());
    const calls = stubber.stub('setRank', null);

    const interaction = staffInteraction({ values: { 닉네임들: 'A', 직급: '없음' } });
    await 대량직급변경.execute(interaction);

    assert.equal(calls.length, 0);
    assert.match(lastDescription(interaction), /찾지 못했습니다/);
  });
});

describe('가입·직급 조회', () => {
  test('/가입대기목록 은 대기 요청을 보여준다', async () => {
    stubber.stub('getJoinRequests', { data: [{ requester: { userId: 1, username: '대기자' } }] });
    const interaction = staffInteraction();

    await 가입대기목록.execute(interaction);
    assert.match(lastDescription(interaction), /대기자/);
  });

  test('/가입대기목록 이 비어 있으면 안내', async () => {
    stubber.stub('getJoinRequests', { data: [] });
    const interaction = staffInteraction();

    await 가입대기목록.execute(interaction);
    assert.match(lastDescription(interaction), /없습니다/);
  });

  test('/직급별멤버 는 해당 직급 인원을 보여준다', async () => {
    stubber.stub('getRoles', roleList());
    stubber.stub('getPlayers', [{ userId: 1, username: 'A', displayName: 'A' }]);

    const interaction = createInteraction({ values: { 직급: 'Manager', 개수: 10 } });
    await 직급별멤버.execute(interaction);

    assert.match(lastDescription(interaction), /A/);
    assert.match(lastFooter(interaction), /표시 1명/);
  });

  test('/직급별멤버 는 없는 직급을 안내', async () => {
    stubber.stub('getRoles', roleList());
    const interaction = createInteraction({ values: { 직급: '없음' } });

    await 직급별멤버.execute(interaction);
    assert.match(lastDescription(interaction), /찾지 못했습니다/);
  });

  test('/유저직급조회 는 직급 번호와 이름을 보여준다', async () => {
    stubTarget();
    stubber.stub('getRankInGroup', 200);
    stubber.stub('getRankNameInGroup', 'Manager');
    stubber.stub('getGroup', groupInfo());

    const interaction = createInteraction({ values: { 닉네임: 'TestUser' } });
    await 유저직급조회.execute(interaction);

    assert.match(lastDescription(interaction), /Manager/);
    assert.match(lastFieldValues(interaction), /직급 번호=200/);
  });

  test('/그룹가입여부 는 가입 여부를 알려준다', async () => {
    stubTarget();
    stubber.stub('getRankInGroup', 1);
    stubber.stub('getRankNameInGroup', 'Member');
    stubber.stub('getGroup', groupInfo());

    const joined = createInteraction({ values: { 닉네임: 'TestUser' } });
    await 그룹가입여부.execute(joined);
    assert.match(lastDescription(joined), /가입되어 있습니다/);

    stubber.restoreAll();
    stubTarget();
    stubber.stub('getRankInGroup', 0);
    stubber.stub('getGroup', groupInfo());

    const notJoined = createInteraction({ values: { 닉네임: 'TestUser' } });
    await 그룹가입여부.execute(notJoined);
    assert.match(lastDescription(notJoined), /가입되어 있지 않습니다/);
  });

  test('/그룹직급초기화 는 가장 낮은 정식 직급으로 되돌린다', async () => {
    stubTarget();
    stubber.stub('getRoles', roleList());
    stubber.stub('getRankInGroup', 200);
    const calls = stubber.stub('setRank', null);

    const interaction = staffInteraction({ values: { 닉네임: 'TestUser' } });
    await 그룹직급초기화.execute(interaction);

    assert.deepEqual(calls[0], [1234567, 1001, 1]);
    assert.match(lastDescription(interaction), /되돌렸습니다/);
  });

  test('/그룹직급초기화 는 미가입자를 안내', async () => {
    stubTarget();
    stubber.stub('getRoles', roleList());
    stubber.stub('getRankInGroup', 0);

    const interaction = staffInteraction({ values: { 닉네임: 'TestUser' } });
    await 그룹직급초기화.execute(interaction);
    assert.match(lastDescription(interaction), /가입되어 있지 않습니다/);
  });

  test('/그룹직급초기화 는 Guest 외 직급이 없으면 안내', async () => {
    stubTarget();
    stubber.stub('getRoles', [{ id: 1, name: 'Guest', rank: 0 }]);

    const interaction = staffInteraction({ values: { 닉네임: 'TestUser' } });
    await 그룹직급초기화.execute(interaction);
    assert.match(lastDescription(interaction), /Guest 외의 직급이 없습니다/);
  });
});

describe('/도움말', () => {
  test('명령어를 분류별로 묶어 보여준다', async () => {
    const client = createClient({
      commands: [
        ['인증', { data: { name: '인증' }, category: 'auth' }],
        ['직급변경', { data: { name: '직급변경' }, category: 'group' }],
        ['지갑', { data: { name: '지갑' }, category: 'fun' }],
      ],
    });

    const interaction = createInteraction({ client });
    await 도움말.execute(interaction);

    assert.match(lastFieldValues(interaction), /인증 \(1\)/);
    assert.match(lastFieldValues(interaction), /\/인증/);
    assert.match(lastFieldValues(interaction), /그룹 \(1\)/);
    assert.match(lastFooter(interaction), /3개/);
  });

  test('카테고리가 없는 명령어는 그룹으로 묶는다', async () => {
    const client = createClient({ commands: [['x', { data: { name: 'x' } }]] });
    const interaction = createInteraction({ client });

    await 도움말.execute(interaction);
    assert.match(lastFieldValues(interaction), /그룹 \(1\)/);
  });
});
