import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, test } from 'node:test';

import * as roblox from '../../src/services/roblox';

/**
 * 로블록스 Open Cloud / 공개 Web API 래퍼 테스트
 *
 * 실제 HTTP 응답 모양(문서 기준)을 그대로 넣어, URL 조립과 응답 해석을 검증합니다.
 */

type Handler = (url: URL, body: any) => unknown;

interface Route {
  method: string;
  match: RegExp;
  handler: Handler;
}

interface RecordedCall {
  method: string;
  url: string;
  headers: Record<string, string>;
  body: any;
}

const routes: Route[] = [];
const calls: RecordedCall[] = [];
const originalFetch = globalThis.fetch;

function json(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function route(method: string, match: RegExp, handler: Handler): void {
  routes.push({ method, match, handler });
}

/** 상태 코드 오류를 돌려주는 헬퍼 */
function failWith(status: number, message: string): never {
  const error = new Error(`${status} ${message}`);
  (error as any).status = status;
  throw error;
}

beforeEach(() => {
  routes.length = 0;
  calls.length = 0;
  process.env.ROBLOX_API_KEY = 'test-key';

  globalThis.fetch = (async (input: any, init?: any) => {
    const url = new URL(typeof input === 'string' ? input : String(input?.url ?? input));
    const method = String(init?.method ?? 'GET').toUpperCase();
    const headers = (init?.headers ?? {}) as Record<string, string>;
    let body: any;
    if (typeof init?.body === 'string') {
      try {
        body = JSON.parse(init.body);
      } catch {
        body = init.body;
      }
    }
    calls.push({ method, url: url.toString(), headers, body });

    for (const entry of routes) {
      if (entry.method !== method) continue;
      if (!entry.match.test(url.pathname)) continue;
      try {
        return json(entry.handler(url, body));
      } catch (error) {
        const status = Number((error as any)?.status ?? 500);
        return json({ errors: [{ code: 0, message: (error as Error).message }] }, status);
      }
    }

    return json({ errors: [{ code: 0, message: `unmatched ${method} ${url.pathname}` }] }, 404);
  }) as typeof fetch;
});

afterEach(() => {
  globalThis.fetch = originalFetch;
});

function lastCall(): RecordedCall {
  return calls[calls.length - 1]!;
}

describe('오류 문구', () => {
  test('API 키 누락은 설정 안내로', () => {
    assert.match(roblox.describeError(new Error('ROBLOX_API_KEY 가 설정되지 않았습니다.')), /ROBLOX_API_KEY/);
  });

  test('401 은 공개 API 인증 정책 안내', () => {
    assert.match(roblox.describeError(new Error('401 Unauthorized')), /401/);
    assert.match(roblox.describeError(new Error('Invalid authentication data provided')), /401/);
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
    assert.match(roblox.describeError(new Error('fetch failed')), /연결하지 못했습니다/);
  });

  test('Open Cloud 미지원 안내는 그대로', () => {
    const message = roblox.describeError(new roblox.RobloxUnsupportedError('그룹 멤버 추방', 'Roblox 웹에서 처리해 주세요.'));
    assert.match(message, /공식 지원하지 않습니다/);
    assert.match(message, /Roblox 웹/);
  });

  test('알 수 없는 오류는 300자로 자른다', () => {
    assert.equal(roblox.describeError(new Error('x'.repeat(500))).length, 300);
  });

  test('빈 오류는 기본 문구', () => {
    assert.equal(roblox.describeError(''), '알 수 없는 로블록스 오류입니다.');
  });

  test('문자열 오류도 처리한다', () => {
    assert.equal(roblox.describeError('boom'), 'boom');
  });
});

describe('사용자 조회', () => {
  function userJson(overrides: Record<string, unknown> = {}) {
    return {
      id: 1001,
      name: 'TestUser',
      displayName: 'Test User',
      created: '2020-01-01T00:00:00Z',
      isBanned: false,
      hasVerifiedBadge: true,
      ...overrides,
    };
  }

  test('빈 닉네임은 API 호출 없이 거부한다', async () => {
    await assert.rejects(() => roblox.resolveUser('   '), /닉네임이나 ID/);
    assert.equal(calls.length, 0);
  });

  test('20자 넘는 닉네임은 거부한다', async () => {
    await assert.rejects(() => roblox.resolveUser('a'.repeat(21)), /20자/);
    assert.equal(calls.length, 0);
  });

  test('@ 를 떼고 닉네임 API 로 조회한다', async () => {
    route('POST', /^\/v1\/usernames\/users$/, () => ({
      data: [{ requestedUsername: 'TestUser', id: 1001, name: 'TestUser', displayName: 'TestUser' }],
    }));
    route('GET', /^\/v1\/users\/1001$/, () => userJson());
    route('GET', /^\/cloud\/v2\/users\/1001$/, () => ({ id: '1001', about: '' }));

    const user = await roblox.resolveUser(' @TestUser ');
    assert.equal(user.id, 1001);

    const lookup = calls[0]!;
    assert.equal(lookup.url, 'https://users.roblox.com/v1/usernames/users');
    assert.deepEqual(lookup.body, { usernames: ['TestUser'], excludeBannedUsers: false });
  });

  test('닉네임을 찾지 못하면 오류', async () => {
    route('POST', /^\/v1\/usernames\/users$/, () => ({ data: [] }));
    await assert.rejects(() => roblox.resolveUser('Nobody'), /찾지 못했습니다/);
  });

  test('숫자 ID 는 닉네임 조회 없이 바로 쓴다', async () => {
    route('GET', /^\/v1\/users\/4321$/, () => userJson({ id: 4321 }));
    route('GET', /^\/cloud\/v2\/users\/4321$/, () => ({ about: '' }));

    const user = await roblox.resolveUser('4321');
    assert.equal(user.id, 4321);
    assert.match(calls[0]!.url, /\/v1\/users\/4321$/);
  });

  test('0 이나 소수 ID 는 거부한다', async () => {
    route('POST', /^\/v1\/usernames\/users$/, () => ({ data: [] }));

    await assert.rejects(() => roblox.resolveUser('0'), /찾지 못했습니다/);
    await assert.rejects(() => roblox.resolveUser('12.5'), /찾지 못했습니다/);
  });

  test('getUser 는 필드를 그대로 옮긴다', async () => {
    route('GET', /^\/v1\/users\/1001$/, () => userJson());
    route('GET', /^\/cloud\/v2\/users\/1001$/, () => ({ about: '소개' }));

    const user = await roblox.getUser(1001);
    assert.equal(user.name, 'TestUser');
    assert.equal(user.displayName, 'Test User');
    assert.equal(user.description, '소개');
    assert.equal(user.isBanned, false);
    assert.equal(user.hasVerifiedBadge, true);
    assert.equal(user.created?.toISOString(), '2020-01-01T00:00:00.000Z');
  });

  test('공개 API 가 소개를 비워 보내면 Open Cloud about 을 쓴다', async () => {
    route('GET', /^\/v1\/users\/1001$/, () => userJson());
    route('GET', /^\/cloud\/v2\/users\/1001$/, () => ({ about: 'Open Cloud 소개' }));

    const user = await roblox.getUser(1001);
    assert.equal(user.description, 'Open Cloud 소개');
    assert.equal(lastCall().headers['x-api-key'], 'test-key');
  });

  test('about 읽기가 실패해도 사용자 조회는 성공한다', async () => {
    route('GET', /^\/v1\/users\/1001$/, () => userJson());
    route('GET', /^\/cloud\/v2\/users\/1001$/, () => failWith(403, 'Forbidden'));

    const user = await roblox.getUser(1001);
    assert.equal(user.description, '');
  });

  test('잘못된 ID 로는 API 를 부르지 않는다', async () => {
    await assert.rejects(() => roblox.getUser(0), /ID 가 올바르지/);
    assert.equal(calls.length, 0);
  });

  test('getProfileAbout 은 about 을 돌려준다', async () => {
    route('GET', /^\/cloud\/v2\/users\/1001$/, () => ({ about: 'NOUL-ABC123' }));
    assert.deepEqual(await roblox.getProfileAbout(1001), { available: true, about: 'NOUL-ABC123' });
  });

  test('getProfileAbout 은 권한이 없으면 available=false', async () => {
    route('GET', /^\/cloud\/v2\/users\/1001$/, () => failWith(403, 'Forbidden'));
    assert.deepEqual(await roblox.getProfileAbout(1001), { available: false, about: '' });
  });

  test('getProfileAbout 은 다른 오류를 그대로 던진다', async () => {
    route('GET', /^\/cloud\/v2\/users\/1001$/, () => failWith(429, 'TooManyRequests'));
    await assert.rejects(() => roblox.getProfileAbout(1001), /429/);
  });

  test('getUsersByIds 는 한 번에 이름을 읽는다', async () => {
    route('POST', /^\/v1\/users$/, (_url, body) => ({
      data: body.userIds.map((id: number) => ({ id, name: `user${id}`, displayName: `user${id}` })),
    }));

    const users = await roblox.getUsersByIds([1, 2, 2, 0]);
    assert.deepEqual([...users.keys()], [1, 2]);
    assert.equal(users.get(1)?.name, 'user1');
    assert.deepEqual(lastCall().body, { userIds: [1, 2], excludeBannedUsers: false });
  });
});

describe('아바타', () => {
  test('완료된 썸네일 URL 을 돌려준다', async () => {
    route('GET', /^\/v1\/users\/avatar/, () => ({
      data: [{ targetId: 1001, state: 'Completed', imageUrl: 'https://tr.rbxcdn.com/abc.png' }],
    }));

    assert.equal(await roblox.getAvatarImage(1001), 'https://tr.rbxcdn.com/abc.png');
    assert.match(lastCall().url, /userIds=1001/);
    assert.match(lastCall().url, /size=420x420/);
  });

  test('생성 중/차단된 썸네일은 null', async () => {
    route('GET', /^\/v1\/users\/avatar/, () => ({
      data: [{ targetId: 1001, state: 'Pending', imageUrl: 'https://x/y.png' }],
    }));
    assert.equal(await roblox.getAvatarImage(1001), null);
  });

  test('이미지가 없거나 http 가 아니면 null', async () => {
    route('GET', /^\/v1\/users\/avatar/, () => ({ data: [{ state: 'Completed' }] }));
    assert.equal(await roblox.getAvatarImage(1001), null);

    routes.length = 0;
    route('GET', /^\/v1\/users\/avatar/, () => ({
      data: [{ state: 'Completed', imageUrl: 'javascript:alert(1)' }],
    }));
    assert.equal(await roblox.getAvatarImage(1001), null);
  });

  test('착용 아이템을 옮긴다', async () => {
    route('GET', /^\/v1\/users\/1001\/avatar$/, () => ({
      assets: [{ id: 5, name: '모자', assetType: { id: 8, name: 'Hat' } }],
    }));

    assert.deepEqual(await roblox.getWearingItems(1001), [{ id: 5, name: '모자', type: 'Hat' }]);
  });
});

describe('친구·그룹·뱃지·기록', () => {
  test('친구 목록의 빈 이름은 사용자 API 로 채운다', async () => {
    route('GET', /^\/v1\/users\/1\/friends$/, () => ({
      data: [
        { id: 2, name: '' },
        { id: 3, name: '이미있음' },
      ],
    }));
    route('POST', /^\/v1\/users$/, () => ({ data: [{ id: 2, name: '친구2', displayName: '친구2' }] }));

    assert.deepEqual(await roblox.getFriends(1), [
      { id: 2, name: '친구2' },
      { id: 3, name: '이미있음' },
    ]);
  });

  test('친구 목록이 막히면 안내 문구를 던진다', async () => {
    route('GET', /^\/v1\/users\/1\/friends$/, () => failWith(403, 'Forbidden'));
    await assert.rejects(() => roblox.getFriends(1), /친구 목록/);
  });

  test('소속 그룹을 옮긴다', async () => {
    route('GET', /^\/v1\/users\/1\/groups\/roles$/, () => ({
      data: [
        {
          group: { id: 10, name: 'G', memberCount: 50 },
          role: { id: 11, name: 'Member', rank: 1 },
        },
      ],
    }));

    assert.deepEqual(await roblox.getUserGroups(1), [
      { id: 10, name: 'G', role: 'Member', rank: 1, memberCount: 50 },
    ]);
  });

  test('그룹 직급을 읽는다 (미가입이면 0/Guest)', async () => {
    route('GET', /^\/v1\/users\/1\/groups\/roles$/, () => ({
      data: [{ group: { id: 10, name: 'G' }, role: { name: 'Manager', rank: 200 } }],
    }));

    assert.equal(await roblox.getRankInGroup(10, 1), 200);
    assert.equal(await roblox.getRankName(10, 1), 'Manager');

    routes.length = 0;
    route('GET', /^\/v1\/users\/1\/groups\/roles$/, () => ({ data: [] }));
    assert.equal(await roblox.getRankInGroup(10, 1), 0);
    assert.equal(await roblox.getRankName(10, 1), 'Guest');
  });

  test('뱃지 조회 한도를 허용값으로 맞춘다', async () => {
    route('GET', /^\/v1\/users\/1\/badges$/, () => ({ data: [{ id: 1, name: '뱃지' }] }));

    await roblox.getBadges(1, 500);
    assert.match(lastCall().url, /limit=100/);

    await roblox.getBadges(1, 3);
    assert.match(lastCall().url, /limit=10/);
  });

  test('뱃지가 막히면 안내 문구를 던진다', async () => {
    route('GET', /^\/v1\/users\/1\/badges$/, () => failWith(403, 'Invalid authentication data provided'));
    await assert.rejects(() => roblox.getBadges(1), /뱃지/);
  });

  test('닉네임 기록 한도를 보정한다', async () => {
    route('GET', /^\/v1\/users\/1\/username-history$/, () => ({ data: [{ name: 'Old' }] }));

    assert.deepEqual(await roblox.getNameHistory(1, 0), ['Old']);
    assert.match(lastCall().url, /limit=10/);
  });

  test('인벤토리는 종류를 합치고 중복을 지운다', async () => {
    route('GET', /^\/v2\/users\/1\/inventory\/\d+$/, () => ({
      data: [
        { assetId: 5, assetName: '모자' },
        { assetId: 6, assetName: '얼굴' },
      ],
    }));

    const summary = await roblox.getInventorySummary(1);
    assert.equal(summary.visible, true);
    assert.equal(summary.count, 2);
    assert.deepEqual(summary.items.map((item) => item.id), [5, 6]);
    assert.equal(calls.filter((call) => call.url.includes('/inventory/')).length, 3);
  });

  test('인벤토리가 비공개면 visible=false', async () => {
    route('GET', /^\/v2\/users\/1\/inventory\/\d+$/, () => failWith(403, 'Forbidden'));
    assert.deepEqual(await roblox.getInventorySummary(1), { visible: false, count: 0, items: [] });
  });

  test('그룹 정보를 옮긴다 (소유자 없음 처리)', async () => {
    route('GET', /^\/v1\/groups\/10$/, () => ({
      id: 10,
      name: '그룹',
      description: undefined,
      memberCount: 5,
      owner: null,
    }));

    const group = await roblox.getGroupInfo(10);
    assert.equal(group.name, '그룹');
    assert.equal(group.description, '');
    assert.equal(group.ownerName, '알 수 없음');
  });

  test('직급 목록을 옮긴다', async () => {
    route('GET', /^\/v1\/groups\/10\/roles$/, () => ({
      roles: [{ id: 1, name: 'Member', rank: 1, memberCount: 3 }],
    }));

    assert.deepEqual(await roblox.getGroupRoles(10), [{ id: 1, name: 'Member', rank: 1, memberCount: 3 }]);
  });

  test('직급별 멤버 조회 — 중첩 응답을 읽고 파라미터를 지킨다', async () => {
    route('GET', /^\/v1\/groups\/10\/users/, () => ({
      data: [
        { user: { userId: 1, username: 'A', displayName: '에이' }, role: { id: 3, name: 'Manager', rank: 200 } },
      ],
    }));

    assert.deepEqual(await roblox.getRoleMembers(10, 3, 20), [
      { userId: 1, username: 'A', displayName: '에이' },
    ]);
    assert.match(lastCall().url, /roleId=3/);
    assert.match(lastCall().url, /limit=25/);
  });

  test('직급별 멤버 — roleId 필터가 무시되면 Open Cloud 필터를 쓴다', async () => {
    // 실제 API 처럼 roleId 를 무시하고 다른 역할의 멤버를 돌려주는 경우
    route('GET', /^\/v1\/groups\/10\/users/, () => ({
      data: [
        { user: { userId: 9, username: 'Wrong' }, role: { id: 1, name: 'Member', rank: 1 } },
      ],
      nextPageCursor: null,
    }));
    route('GET', /^\/cloud\/v2\/groups\/10\/memberships$/, () => ({
      groupMemberships: [
        { path: 'groups/10/memberships/5', user: 'users/5', role: 'groups/10/roles/3', state: 'MEMBER' },
      ],
    }));
    route('POST', /^\/v1\/users$/, () => ({
      data: [{ id: 5, name: 'Boss', displayName: '보스' }],
    }));

    const members = await roblox.getRoleMembers(10, 3, 20);
    assert.deepEqual(members, [{ userId: 5, username: 'Boss', displayName: '보스' }]);
  });

  test('직급별 멤버 — Open Cloud 도 안 되면 커서로 넘기며 직접 거른다', async () => {
    let page = 0;
    route('GET', /^\/v1\/groups\/10\/users/, () => {
      page += 1;
      if (page === 1) {
        return {
          data: [
            { user: { userId: 1, username: 'A' }, role: { id: 1, name: 'Member', rank: 1 } },
            { user: { userId: 0, username: '' }, role: { id: 3, name: 'Manager', rank: 200 } },
          ],
          nextPageCursor: 'next-page',
        };
      }
      return {
        data: [{ user: { userId: 2, username: 'B' }, role: { id: 3, name: 'Manager', rank: 200 } }],
        nextPageCursor: null,
      };
    });
    route('GET', /^\/cloud\/v2\/groups\/10\/memberships$/, () => {
      throw new Error('cloud unavailable');
    });

    const members = await roblox.getRoleMembers(10, 3, 20);
    assert.deepEqual(members, [{ userId: 2, username: 'B', displayName: 'B' }]);
  });

  test('findRole 은 같은 번호의 구분선 역할을 건너뛴다', () => {
    const roles = [
      { id: 1, name: '-----------------[수뇌부]---------------------', rank: 162, memberCount: 0 },
      { id: 2, name: '콘텐츠 크리에이터', rank: 162, memberCount: 14 },
      { id: 3, name: '관리자', rank: 110, memberCount: 57 },
    ];

    assert.equal(roblox.findRole(roles, '162')?.id, 2);
    assert.equal(roblox.findRole(roles, '관리자')?.id, 3);
    assert.equal(roblox.findRole(roles, '없는직급'), null);
    assert.equal(roblox.isDividerRole('-----------------[수뇌부]---------------------'), true);
    assert.equal(roblox.isDividerRole('관리자'), false);
  });

  test('그룹 검색 결과를 요청한 개수만큼 자른다', async () => {
    route('GET', /^\/v1\/groups\/search$/, () => ({
      data: Array.from({ length: 10 }, (_value, index) => ({
        id: index + 1,
        name: `그룹${index + 1}`,
        memberCount: 100,
        description: '',
      })),
    }));

    const groups = await roblox.searchGroups('그룹', 3);
    assert.equal(groups.length, 3);
    assert.match(lastCall().url, /limit=10/);
  });

  test('그룹 게임 조회 실패는 빈 배열', async () => {
    route('GET', /^\/v2\/groups\/1\/games$/, () => failWith(500, 'Internal Server Error'));
    assert.deepEqual(await roblox.getGroupGames(1), []);
  });

  test('그룹 게임의 placeId 를 꺼낸다', async () => {
    route('GET', /^\/v2\/groups\/1\/games$/, () => ({
      data: [{ id: 100, name: '게임', rootPlace: { id: 99 } }],
    }));
    assert.deepEqual(await roblox.getGroupGames(1), [{ id: 100, name: '게임', placeId: 99 }]);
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
      route('POST', /^\/v1\/presence\/users$/, () => ({
        userPresences: [{ userPresenceType: type, lastOnline: '방금', lastLocation: '어딘가' }],
      }));

      const presence = await roblox.getPresence(1);
      assert.equal(presence.label, label);
    });
  }

  test('접속 정보가 없으면 알 수 없음', async () => {
    route('POST', /^\/v1\/presence\/users$/, () => ({ userPresences: [] }));
    assert.deepEqual(await roblox.getPresence(1), { label: '알 수 없음' });
  });
});

describe('그룹 관리 (Open Cloud)', () => {
  const roles = [
    { id: '11', displayName: 'Guest', rank: 0 },
    { id: '12', displayName: 'Member', rank: 1 },
    { id: '13', displayName: 'Manager', rank: 200 },
    { id: '14', displayName: 'Owner', rank: 255 },
  ];

  function rankRoute(rank: number) {
    route('GET', /^\/v1\/users\/100\/groups\/roles$/, () => ({
      data: rank ? [{ group: { id: 10, name: 'G' }, role: { name: 'Member', rank } }] : [],
    }));
  }

  test('Open Cloud 역할 목록은 x-api-key 로 읽는다', async () => {
    route('GET', /^\/cloud\/v2\/groups\/10\/roles$/, () => ({ groupRoles: roles }));
    route('PATCH', /^\/cloud\/v2\/groups\/10\/memberships\/100$/, () => ({}));

    await roblox.setRank(10, 100, 200);
    assert.match(calls[0]!.url, /\/cloud\/v2\/groups\/10\/roles\?maxPageSize=100$/);
    assert.equal(calls[0]!.headers['x-api-key'], 'test-key');
  });

  test('setRank 는 역할 경로로 PATCH 한다', async () => {
    route('GET', /^\/cloud\/v2\/groups\/10\/roles$/, () => ({ groupRoles: roles }));
    route('PATCH', /^\/cloud\/v2\/groups\/10\/memberships\/100$/, () => ({ path: 'groups/10/memberships/100' }));

    await roblox.setRank(10, 100, 200);

    const patch = calls.find((call) => call.method === 'PATCH')!;
    assert.equal(patch.url, 'https://apis.roblox.com/cloud/v2/groups/10/memberships/100');
    assert.deepEqual(patch.body, { role: 'groups/10/roles/13' });
    assert.equal(patch.headers['x-api-key'], 'test-key');
  });

  test('0~255 정수만 허용한다', async () => {
    await assert.rejects(() => roblox.setRank(1, 100, -1), /0~255/);
    await assert.rejects(() => roblox.setRank(1, 100, 256), /0~255/);
    await assert.rejects(() => roblox.setRank(1, 100, 1.5), /0~255/);
    assert.equal(calls.length, 0);
  });

  test('직급 0 은 추방과 같아 거부한다', async () => {
    await assert.rejects(() => roblox.setRank(10, 100, 0), /Guest/);
    assert.equal(calls.length, 0);
  });

  test('없는 직급 번호는 역할을 찾지 못했다고 알린다', async () => {
    route('GET', /^\/cloud\/v2\/groups\/10\/roles$/, () => ({ groupRoles: roles }));
    await assert.rejects(() => roblox.setRank(10, 100, 77), /역할을 그룹에서 찾지 못했습니다/);
  });

  test('잘못된 사용자 ID 는 API 호출 전에 거부한다', async () => {
    await assert.rejects(() => roblox.setRank(1, 0, 10), /ID/);
    assert.equal(calls.length, 0);
  });

  test('승급/강등/추방도 ID 를 검사한다', async () => {
    await assert.rejects(() => roblox.promote(1, -1), /ID/);
    await assert.rejects(() => roblox.demote(0, 5), /ID/);
    await assert.rejects(() => roblox.exile(1, 0), /ID/);
  });

  test('promote 는 다음 직급으로 올린다', async () => {
    rankRoute(1);
    route('GET', /^\/v1\/groups\/10\/roles$/, () => ({
      roles: [
        { id: 1, name: 'Guest', rank: 0 },
        { id: 2, name: 'Member', rank: 1 },
        { id: 3, name: 'Manager', rank: 200 },
        { id: 4, name: 'Owner', rank: 255 },
      ],
    }));
    route('GET', /^\/cloud\/v2\/groups\/10\/roles$/, () => ({ groupRoles: roles }));
    route('PATCH', /^\/cloud\/v2\/groups\/10\/memberships\/100$/, () => ({}));

    await roblox.promote(10, 100);
    assert.deepEqual(calls.find((call) => call.method === 'PATCH')!.body, { role: 'groups/10/roles/13' });
  });

  test('promote 는 소유자 직급으로는 올리지 않는다', async () => {
    rankRoute(200);
    route('GET', /^\/v1\/groups\/10\/roles$/, () => ({
      roles: [
        { id: 3, name: 'Manager', rank: 200 },
        { id: 4, name: 'Owner', rank: 255 },
      ],
    }));

    await assert.rejects(() => roblox.promote(10, 100), /최고 직급/);
    assert.equal(calls.filter((call) => call.method === 'PATCH').length, 0);
  });

  test('demote 는 한 단계 내린다', async () => {
    rankRoute(200);
    route('GET', /^\/v1\/groups\/10\/roles$/, () => ({
      roles: [
        { id: 2, name: 'Member', rank: 1 },
        { id: 3, name: 'Manager', rank: 200 },
      ],
    }));
    route('GET', /^\/cloud\/v2\/groups\/10\/roles$/, () => ({ groupRoles: roles }));
    route('PATCH', /^\/cloud\/v2\/groups\/10\/memberships\/100$/, () => ({}));

    await roblox.demote(10, 100);
    assert.deepEqual(calls.find((call) => call.method === 'PATCH')!.body, { role: 'groups/10/roles/12' });
  });

  test('가장 낮은 직급은 강등하지 않는다', async () => {
    rankRoute(1);
    route('GET', /^\/v1\/groups\/10\/roles$/, () => ({ roles: [{ id: 2, name: 'Member', rank: 1 }] }));

    await assert.rejects(() => roblox.demote(10, 100), /가장 낮은 직급/);
  });

  test('미가입자는 승급/강등할 수 없다', async () => {
    rankRoute(0);
    await assert.rejects(() => roblox.promote(10, 100), /가입하지 않은/);
    await assert.rejects(() => roblox.demote(10, 100), /가입하지 않은/);
  });

  test('그룹 추방은 Open Cloud 미지원을 알린다', async () => {
    await assert.rejects(() => roblox.exile(10, 100), /공식 지원하지 않습니다/);
    assert.equal(calls.length, 0);
  });

  test('그룹 자금 조회는 Open Cloud 미지원을 알린다', async () => {
    await assert.rejects(() => roblox.getGroupFunds(10), /공식 지원하지 않습니다/);
    assert.equal(calls.length, 0);
  });

  test('가입 요청을 읽고 닉네임을 채운다', async () => {
    route('GET', /^\/cloud\/v2\/groups\/10\/join-requests$/, () => ({
      groupJoinRequests: [
        { path: 'groups/10/join-requests/1', user: 'users/1' },
        { path: 'groups/10/join-requests/2', user: 'users/2' },
      ],
    }));
    route('POST', /^\/v1\/users$/, () => ({
      data: [
        { id: 1, name: 'A', displayName: 'A' },
        { id: 2, name: 'B', displayName: 'B' },
      ],
    }));

    assert.deepEqual(await roblox.getJoinRequests(10, 50), [
      { userId: 1, username: 'A' },
      { userId: 2, username: 'B' },
    ]);
    assert.match(calls[0]!.url, /maxPageSize=20$/);
    assert.equal(calls[0]!.headers['x-api-key'], 'test-key');
  });

  test('audit log 는 legacy-groups API 키로 읽는다', async () => {
    route('GET', /^\/legacy-groups\/v1\/groups\/10\/audit-log$/, () => ({
      data: [
        {
          actor: { user: { userId: 7, username: 'Moderator' } },
          actionType: 'ChangeRank',
          created: '2026-01-01T00:00:00Z',
          description: { TargetId: 123, Rank: 'Manager' },
        },
      ],
    }));

    const entries = await roblox.getAuditLogEntries(10, 25);
    assert.equal(entries.length, 1);
    assert.equal(entries[0]?.actionType, 'ChangeRank');
    assert.equal(entries[0]?.actorName, 'Moderator');
    assert.equal(entries[0]?.actorId, 7);
    assert.equal(entries[0]?.created.toISOString(), '2026-01-01T00:00:00.000Z');
    assert.match(entries[0]?.description ?? '', /TargetId: 123/);

    assert.match(lastCall().url, /limit=25/);
    assert.match(lastCall().url, /sortOrder=Desc/);
    assert.equal(lastCall().headers['x-api-key'], 'test-key');
  });

  test('checkGroupAccess 는 Open Cloud 그룹 조회로 점검한다', async () => {
    route('GET', /^\/cloud\/v2\/groups\/10$/, () => ({ id: '10', displayName: '점검 그룹', memberCount: 42 }));

    assert.deepEqual(await roblox.checkGroupAccess(10), { id: 10, name: '점검 그룹', memberCount: 42 });
    assert.equal(lastCall().headers['x-api-key'], 'test-key');
  });

  test('checkGroupAccess 실패는 그대로 던진다', async () => {
    route('GET', /^\/cloud\/v2\/groups\/10$/, () => failWith(401, 'Unauthorized'));
    await assert.rejects(() => roblox.checkGroupAccess(10), /401/);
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

describe('API 키 설정', () => {
  test('키가 없으면 Open Cloud 호출 전에 안내한다', async () => {
    delete process.env.ROBLOX_API_KEY;

    await assert.rejects(() => roblox.checkGroupAccess(10), /ROBLOX_API_KEY/);
    assert.equal(calls.length, 0);
  });
});
