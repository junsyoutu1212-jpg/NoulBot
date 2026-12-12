import assert from 'node:assert/strict';
import { afterEach, describe, test } from 'node:test';

import * as roblox from '../../src/services/roblox';

const noblox = require('noblox.js') as Record<string, any>;
const restores: (() => void)[] = [];

function stubNoblox(name: string, value: any): any[] {
  const calls: any[] = [];
  const original = noblox[name];
  noblox[name] = async (...args: any[]) => {
    calls.push(args);
    return typeof value === 'function' ? value(...args) : value;
  };
  restores.push(() => {
    noblox[name] = original;
  });
  return calls;
}

afterEach(() => {
  while (restores.length) restores.pop()!();
});

function userInfo(overrides: Record<string, any> = {}) {
  return {
    id: 1001,
    name: 'TestUser',
    displayName: 'Test User',
    description: '소개',
    created: new Date('2020-01-01T00:00:00Z'),
    isBanned: false,
    hasVerifiedBadge: true,
    ...overrides,
  };
}

describe('오류 문구', () => {
  test('쿠키 만료', () => {
    assert.match(roblox.describeError(new Error('InvalidCookie')), /쿠키/);
    assert.match(roblox.describeError(new Error('401 Unauthorized')), /쿠키/);
  });

  test('권한 부족', () => {
    assert.match(roblox.describeError(new Error('403 Forbidden')), /권한이 부족/);
  });

  test('요청 한도', () => {
    assert.match(roblox.describeError(new Error('429 TooManyRequests')), /요청 한도/);
  });

  test('대상 없음', () => {
    assert.match(roblox.describeError(new Error('404 not found')), /찾지 못했습니다/);
  });

  test('서버 오류', () => {
    assert.match(roblox.describeError(new Error('500 Internal Server Error')), /일시적인 문제/);
  });

  test('네트워크 오류', () => {
    assert.match(roblox.describeError(new Error('getaddrinfo ENOTFOUND roblox.com')), /연결하지 못했습니다/);
    assert.match(roblox.describeError(new Error('ETIMEDOUT')), /연결하지 못했습니다/);
  });

  test('알 수 없는 오류는 300자로 자른다', () => {
    const message = roblox.describeError(new Error('x'.repeat(500)));
    assert.equal(message.length, 300);
  });

  test('빈 오류는 기본 문구', () => {
    assert.equal(roblox.describeError(''), '알 수 없는 로블록스 오류입니다.');
  });

  test('문자열 오류도 처리한다', () => {
    assert.equal(roblox.describeError('boom'), 'boom');
  });
});

describe('사용자 조회', () => {
  test('빈 닉네임은 API 호출 없이 거부한다', async () => {
    const calls = stubNoblox('getIdFromUsername', 1);
    await assert.rejects(() => roblox.resolveUser('   '), /닉네임이나 ID/);
    assert.equal(calls.length, 0);
  });

  test('20자 넘는 닉네임은 거부한다', async () => {
    await assert.rejects(() => roblox.resolveUser('a'.repeat(21)), /20자/);
  });

  test('@ 를 떼고 닉네임으로 조회한다', async () => {
    const idCalls = stubNoblox('getIdFromUsername', 1001);
    stubNoblox('getUserInfo', userInfo());

    const user = await roblox.resolveUser(' @TestUser ');
    assert.equal(idCalls[0]?.[0], 'TestUser');
    assert.equal(user.id, 1001);
  });

  test('닉네임을 찾지 못하면 오류', async () => {
    stubNoblox('getIdFromUsername', 0);
    await assert.rejects(() => roblox.resolveUser('Nobody'), /찾지 못했습니다/);
  });

  test('숫자 ID 는 닉네임 조회 없이 바로 쓴다', async () => {
    const idCalls = stubNoblox('getIdFromUsername', 1);
    const infoCalls = stubNoblox('getUserInfo', userInfo({ id: 4321 }));

    const user = await roblox.resolveUser('4321');
    assert.equal(idCalls.length, 0);
    assert.equal(infoCalls[0]?.[0], 4321);
    assert.equal(user.id, 4321);
  });

  test('0 이나 소수 ID 는 거부한다', async () => {
    await assert.rejects(() => roblox.resolveUser('0'), /찾지 못했습니다/);
    await assert.rejects(() => roblox.resolveUser('12.5'), /찾지 못했습니다/);
  });

  test('getUser 는 필드를 그대로 옮긴다', async () => {
    stubNoblox('getUserInfo', userInfo());
    const user = await roblox.getUser(1001);

    assert.equal(user.name, 'TestUser');
    assert.equal(user.displayName, 'Test User');
    assert.equal(user.description, '소개');
    assert.equal(user.isBanned, false);
    assert.equal(user.hasVerifiedBadge, true);
  });

  test('getUser 는 소개가 없으면 빈 문자열', async () => {
    stubNoblox('getUserInfo', userInfo({ description: undefined }));
    assert.equal((await roblox.getUser(1001)).description, '');
  });

  test('잘못된 ID 로는 getUser 를 부르지 않는다', async () => {
    const calls = stubNoblox('getUserInfo', userInfo());
    await assert.rejects(() => roblox.getUser(0), /ID 가 올바르지/);
    assert.equal(calls.length, 0);
  });
});

describe('아바타', () => {
  test('완료된 썸네일 URL 을 돌려준다', async () => {
    stubNoblox('getPlayerThumbnail', [
      { imageUrl: 'https://tr.rbxcdn.com/abc.png', state: 'Completed' },
    ]);

    assert.equal(await roblox.getAvatarImage(1001), 'https://tr.rbxcdn.com/abc.png');
  });

  test('생성 중/차단된 썸네일은 null', async () => {
    stubNoblox('getPlayerThumbnail', [{ imageUrl: 'https://x/y.png', state: 'Pending' }]);
    assert.equal(await roblox.getAvatarImage(1001), null);

    while (restores.length) restores.pop()!();
    stubNoblox('getPlayerThumbnail', [{ imageUrl: 'https://x/y.png', state: 'Blocked' }]);
    assert.equal(await roblox.getAvatarImage(1001), null);
  });

  test('이미지가 없거나 http 가 아니면 null', async () => {
    stubNoblox('getPlayerThumbnail', [{ state: 'Completed' }]);
    assert.equal(await roblox.getAvatarImage(1001), null);

    while (restores.length) restores.pop()!();
    stubNoblox('getPlayerThumbnail', [{ imageUrl: 'javascript:alert(1)', state: 'Completed' }]);
    assert.equal(await roblox.getAvatarImage(1001), null);
  });

  test('배열이 아닌 응답도 처리한다', async () => {
    stubNoblox('getPlayerThumbnail', { imageUrl: 'https://x/y.png', state: 'Completed' });
    assert.equal(await roblox.getAvatarImage(1001), 'https://x/y.png');
  });
});

describe('직급 찾기', () => {
  const roles = [
    { id: 0, name: 'Guest', rank: 0 },
    { id: 1, name: 'Member', rank: 1 },
    { id: 2, name: 'Manager', rank: 200 },
    { id: 3, name: 'Owner', rank: 255 },
  ];

  test('직급 번호로 찾는다', () => {
    assert.equal(roblox.findRole(roles, '200')?.name, 'Manager');
  });

  test('이름으로 찾는다 (대소문자·공백 무시)', () => {
    assert.equal(roblox.findRole(roles, ' manager ')?.id, 2);
  });

  test('빈 검색어는 null', () => {
    assert.equal(roblox.findRole(roles, ''), null);
    assert.equal(roblox.findRole(roles, '   '), null);
    assert.equal(roblox.findRole(roles, undefined as never), null);
  });

  test('없는 번호는 이름으로 다시 찾는다', () => {
    assert.equal(roblox.findRole(roles, '999'), null);
  });

  test('같은 이름이 여러 개면 첫 번째', () => {
    const duplicate = [...roles, { id: 9, name: 'Member', rank: 30 }];
    assert.equal(roblox.findRole(duplicate, 'Member')?.id, 1);
  });

  test('직급 배열이 배열이 아니면 null', () => {
    assert.equal(roblox.findRole(null as never, 'Member'), null);
  });
});

describe('직급 변경 검증', () => {
  test('0~255 정수만 허용한다', async () => {
    const calls = stubNoblox('setRank', null);

    await assert.rejects(() => roblox.setRank(1, 100, -1), /0~255/);
    await assert.rejects(() => roblox.setRank(1, 100, 256), /0~255/);
    await assert.rejects(() => roblox.setRank(1, 100, 1.5), /0~255/);
    assert.equal(calls.length, 0);

    await roblox.setRank(1, 100, 200);
    assert.deepEqual(calls[0], [1, 100, 200]);
  });

  test('잘못된 사용자 ID 는 API 호출 전에 거부한다', async () => {
    const calls = stubNoblox('setRank', null);
    await assert.rejects(() => roblox.setRank(1, 0, 10), /ID/);
    assert.equal(calls.length, 0);
  });

  test('승급/강등/추방도 ID 를 검사한다', async () => {
    await assert.rejects(() => roblox.promote(1, -1), /ID/);
    await assert.rejects(() => roblox.demote(0, 5), /ID/);
    await assert.rejects(() => roblox.exile(1, 0), /ID/);
  });

  test('정상 승급/강등/추방은 noblox 에 그대로 전달한다', async () => {
    const promoteCalls = stubNoblox('promote', null);
    const demoteCalls = stubNoblox('demote', null);
    const exileCalls = stubNoblox('exile', null);

    await roblox.promote(1, 2);
    await roblox.demote(1, 2);
    await roblox.exile(1, 2);

    assert.deepEqual(promoteCalls[0], [1, 2]);
    assert.deepEqual(demoteCalls[0], [1, 2]);
    assert.deepEqual(exileCalls[0], [1, 2]);
  });

  test('getRankInGroup 도 ID 를 검사한다', async () => {
    stubNoblox('getRankInGroup', 5);
    assert.equal(await roblox.getRankInGroup(1, 2), 5);
    await assert.rejects(() => roblox.getRankInGroup(1, 0), /ID/);
  });
});

describe('감사 로그 설명', () => {
  test('문자열은 그대로', () => {
    assert.equal(roblox.stringifyDescription('직급 변경'), '직급 변경');
  });

  test('객체는 key: value 줄로 바꾼다', () => {
    const text = roblox.stringifyDescription({ TargetId: 123, Rank: 'Manager' });
    assert.match(text, /TargetId: 123/);
    assert.match(text, /Rank: Manager/);
  });

  test('중첩 객체는 JSON 으로', () => {
    assert.match(roblox.stringifyDescription({ A: { b: 1 } }), /A: \{"b":1\}/);
  });

  test('빈 값은 빈 문자열', () => {
    assert.equal(roblox.stringifyDescription(null), '');
    assert.equal(roblox.stringifyDescription(undefined), '');
  });

  test('직렬화할 수 없는 값은 빈 문자열', () => {
    const circular: Record<string, unknown> = {};
    circular.self = circular;
    assert.equal(roblox.stringifyDescription(circular), '');
  });
});

describe('그룹/유저 정보 조회', () => {
  test('그룹 정보를 옮긴다 (소유자 없음 처리)', async () => {
    stubNoblox('getGroup', {
      id: 10,
      name: '그룹',
      description: undefined,
      memberCount: 5,
      owner: null,
    });

    const group = await roblox.getGroupInfo(10);
    assert.equal(group.name, '그룹');
    assert.equal(group.description, '');
    assert.equal(group.ownerName, '알 수 없음');
  });

  test('직급 목록을 옮긴다', async () => {
    stubNoblox('getRoles', [{ id: 1, name: 'Member', rank: 1, memberCount: 3 }]);
    assert.deepEqual(await roblox.getGroupRoles(10), [{ id: 1, name: 'Member', rank: 1, memberCount: 3 }]);
  });

  test('가입 요청을 옮긴다', async () => {
    stubNoblox('getJoinRequests', {
      data: [{ requester: { userId: 1, username: 'A' } }, { requester: { userId: 2, username: 'B' } }],
    });

    assert.deepEqual(await roblox.getJoinRequests(10, 2), [
      { userId: 1, username: 'A' },
      { userId: 2, username: 'B' },
    ]);
  });

  test('뱃지 조회 한도를 100 이하로 제한한다', async () => {
    const calls = stubNoblox('getPlayerBadges', [{ id: 1, name: '뱃지' }]);
    await roblox.getBadges(1, 500);
    assert.equal(calls[0]?.[1], 100);
  });

  test('닉네임 기록 한도를 보정한다', async () => {
    const calls = stubNoblox('getUsernameHistory', [{ name: 'Old' }]);
    await roblox.getNameHistory(1, 0);
    assert.equal(calls[0]?.[1], 10);
  });

  test('친구 목록을 옮긴다', async () => {
    stubNoblox('getFriends', { data: [{ id: 1, name: 'A' }] });
    assert.deepEqual(await roblox.getFriends(1), [{ id: 1, name: 'A' }]);
  });

  test('소속 그룹을 옮긴다', async () => {
    stubNoblox('getGroups', [
      { Id: 1, Name: 'G', Role: 'Member', Rank: 1, MemberCount: 10 },
    ]);

    assert.deepEqual(await roblox.getUserGroups(1), [
      { id: 1, name: 'G', role: 'Member', rank: 1, memberCount: 10 },
    ]);
  });

  test('인벤토리가 비공개면 visible=false', async () => {
    stubNoblox('getInventory', () => {
      throw new Error('403 Forbidden');
    });

    assert.deepEqual(await roblox.getInventorySummary(1), { visible: false, count: 0, items: [] });
  });

  test('인벤토리 요약을 만든다', async () => {
    stubNoblox('getInventory', [{ assetId: 5, name: '모자' }]);
    const summary = await roblox.getInventorySummary(1);

    assert.equal(summary.visible, true);
    assert.equal(summary.count, 1);
    assert.deepEqual(summary.items[0], { id: 5, name: '모자', type: 'asset' });
  });

  test('그룹 게임 조회 실패는 빈 배열', async () => {
    stubNoblox('getGroupGames', () => {
      throw new Error('권한 없음');
    });
    assert.deepEqual(await roblox.getGroupGames(1), []);
  });

  test('그룹 게임의 placeId 를 꺼낸다', async () => {
    stubNoblox('getGroupGames', [{ id: 1, name: '게임', rootPlace: { id: 99 } }]);
    assert.deepEqual(await roblox.getGroupGames(1), [{ id: 1, name: '게임', placeId: 99 }]);
  });
});

describe('접속 상태', () => {
  const cases: [number, string][] = [
    [0, '오프라인'],
    [1, '온라인 (웹)'],
    [2, '게임 플레이 중'],
    [3, '스튜디오 작업 중'],
    [9, '알 수 없음'],
  ];

  for (const [type, label] of cases) {
    test(`presenceType ${type} → ${label}`, async () => {
      stubNoblox('getPresences', {
        userPresences: [{ userPresenceType: type, lastOnline: '방금', lastLocation: '어딘가' }],
      });

      const presence = await roblox.getPresence(1);
      assert.equal(presence.label, label);
    });
  }

  test('접속 정보가 없으면 알 수 없음', async () => {
    stubNoblox('getPresences', { userPresences: [] });
    assert.deepEqual(await roblox.getPresence(1), { label: '알 수 없음' });
  });
});
