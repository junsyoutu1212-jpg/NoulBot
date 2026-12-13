/**
 * 테스트용 로블록스 서버 대역(fake fetch).
 *
 * `roblox.ts` 는 모든 요청을 Node 의 `fetch` 로 보냅니다. 이 모듈은 그 `fetch` 를
 * 가짜 라우터로 바꿔, 실제 서비스 코드(URL 조립·응답 해석·오류 처리)를 그대로
 * 통과시키면서 로블록스 응답만 지정할 수 있게 합니다.
 *
 * 사용법:
 *   const stubber = createRobloxStubber();
 *   stubber.stub('getUserInfo', { id: 1001, name: 'TestUser', ... });
 *   ...
 *   stubber.restoreAll();
 *
 * `stub` 이름은 예전 noblox 래퍼와 같은 이름을 씁니다. 테스트 본문을 그대로 두고
 * HTTP 응답만 바꿔 끼우기 위한 것입니다.
 * (실제 API 응답 모양은 tests/unit/roblox.test.ts 에서 따로 검증합니다.)
 */

export const TEST_GROUP_ID = 1234567;

const DEFAULT_ROLES = [
  { id: 1, name: 'Guest', rank: 0, memberCount: 100 },
  { id: 2, name: 'Member', rank: 1, memberCount: 60 },
  { id: 3, name: 'Manager', rank: 200, memberCount: 5 },
  { id: 4, name: 'Owner', rank: 255, memberCount: 1 },
];

interface RecordedRequest {
  method: string;
  url: string;
  body: any;
}

type StubValue = any;

class HttpError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload ?? {}), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function statusFromMessage(message: string): number {
  const match = /\b(400|401|403|404|429|500|502|503|504)\b/.exec(message);
  return match ? Number(match[1]) : 500;
}

function isoDate(value: unknown): string | undefined {
  if (!value) return undefined;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? undefined : value.toISOString();
  return String(value);
}

function rankNameFor(rank: number, roles: { name: string; rank: number }[]): string {
  const role = roles.find((item) => item.rank === rank);
  if (role) return role.name;
  return rank === 0 ? 'Guest' : `직급 ${rank}`;
}

export interface RobloxStubber {
  /** 예전 noblox 함수 이름으로 응답을 지정합니다. */
  stub(name: string, value: StubValue): any[];
  /** 특정 요청을 지정한 HTTP 오류로 실패시킵니다. */
  fail(method: string, pathPattern: RegExp, status: number, message?: string): void;
  /** 기록된 HTTP 요청 */
  readonly requests: RecordedRequest[];
  /** 직급 변경(PATCH memberships) 내역 — [그룹 ID, 유저 ID, 직급] */
  readonly rankWrites: [number, number, number][];
  restoreAll(): void;
}

export function createRobloxStubber(): RobloxStubber {
  const values = new Map<string, StubValue>();
  const failures: { method: string; pattern: RegExp; status: number; message: string }[] = [];
  const requests: RecordedRequest[] = [];
  const rankWrites: [number, number, number][] = [];
  const nameRegistry = new Map<number, string>();
  const rankOverrides = new Map<number, number>();

  process.env.ROBLOX_API_KEY = process.env.ROBLOX_API_KEY || 'test-api-key';

  const resolveStub = async (name: string, ...args: any[]): Promise<any> => {
    const value = values.get(name);
    if (typeof value === 'function') return await value(...args);
    return value;
  };

  const hasStub = (name: string): boolean => values.has(name);

  const roles = async (): Promise<{ id: number; name: string; rank: number; memberCount?: number }[]> => {
    if (!hasStub('getRoles')) return DEFAULT_ROLES;
    const value = await resolveStub('getRoles', TEST_GROUP_ID);
    return Array.isArray(value) ? value : DEFAULT_ROLES;
  };

  const group = async (): Promise<any> => {
    const value = await resolveStub('getGroup', TEST_GROUP_ID);
    if (!value) return null;
    return value;
  };

  const userInfo = async (id: number): Promise<any> => {
    if (!hasStub('getUserInfo')) return null;
    return await resolveStub('getUserInfo', id);
  };

  const batchNames = async (ids: number[]): Promise<{ id: number; name: string }[]> => {
    const result: { id: number; name: string }[] = [];
    for (const id of ids) {
      let name = nameRegistry.get(id);
      if (!name) {
        const info = await userInfo(id).catch(() => null);
        name = info?.name;
      }
      if (name) result.push({ id, name });
    }
    return result;
  };

  const handle = async (method: string, url: URL, body: any): Promise<Response> => {
    const path = url.pathname;
    let match: RegExpExecArray | null;

    // 공통 실패 규칙
    for (const failure of failures) {
      if (failure.method === method && failure.pattern.test(path)) {
        throw new HttpError(failure.status, failure.message);
      }
    }

    /* ---------------------------------------------------- 사용자 API */
    if (method === 'POST' && path === '/v1/usernames/users') {
      const name = String(body?.usernames?.[0] ?? '');
      let id = await resolveStub('getIdFromUsername', name);
      if (!id) {
        // 이름 → ID 를 모르면 등록된 사용자 중 같은 이름을 찾습니다.
        for (const [userId, userName] of nameRegistry) {
          if (userName.toLowerCase() === name.toLowerCase()) {
            id = userId;
            break;
          }
        }
      }
      if (!id) return jsonResponse({ data: [] });
      nameRegistry.set(Number(id), name);
      return jsonResponse({
        data: [{ id: Number(id), name, displayName: name, requestedUsername: name }],
      });
    }

    if (method === 'POST' && path === '/v1/users') {
      const ids = Array.isArray(body?.userIds) ? body.userIds.map(Number) : [];
      return jsonResponse({ data: await batchNames(ids) });
    }

    if (method === 'GET' && (match = /^\/v1\/users\/(\d+)$/.exec(path))) {
      const id = Number(match[1]);
      const info = await userInfo(id);
      if (!info) throw new HttpError(404, 'The user id is invalid.');
      nameRegistry.set(id, String(info.name ?? `user${id}`));
      return jsonResponse({
        id: Number(info.id ?? id),
        name: String(info.name ?? ''),
        displayName: String(info.displayName ?? info.name ?? ''),
        created: isoDate(info.created),
        isBanned: Boolean(info.isBanned),
        hasVerifiedBadge: Boolean(info.hasVerifiedBadge),
      });
    }

    if (method === 'GET' && (match = /^\/v1\/users\/(\d+)\/username-history$/.exec(path))) {
      const id = Number(match[1]);
      const value = (await resolveStub('getUsernameHistory', id, Number(url.searchParams.get('limit') ?? 10))) ?? [];
      return jsonResponse({
        data: (Array.isArray(value) ? value : []).map((entry: any) =>
          typeof entry === 'string' ? { name: entry } : { name: String(entry?.name ?? '') },
        ),
      });
    }

    /* ------------------------------------------------------ 그룹 API */
    if (method === 'GET' && (match = /^\/v1\/groups\/(\d+)$/.exec(path))) {
      const value = await group();
      if (!value) throw new HttpError(404, 'Group not found');
      return jsonResponse({
        id: Number(value.id ?? Number(match[1])),
        name: String(value.name ?? ''),
        description: String(value.description ?? ''),
        memberCount: Number(value.memberCount ?? 0),
        owner: { userId: 0, username: value.ownerName ?? value.owner?.username ?? '알 수 없음' },
      });
    }

    if (method === 'GET' && /^\/v1\/groups\/\d+\/roles$/.exec(path)) {
      return jsonResponse({ groupId: TEST_GROUP_ID, roles: await roles() });
    }

    if (method === 'GET' && /^\/v1\/groups\/\d+\/users$/.exec(path)) {
      const roleId = Number(url.searchParams.get('roleId') ?? 0);
      const limit = Number(url.searchParams.get('limit') ?? 10);
      const value = (await resolveStub('getPlayers', TEST_GROUP_ID, roleId, 'Asc', limit)) ?? [];
      const list = Array.isArray(value) ? value : [];
      const roleList = await roles();
      const role = roleList.find((item: any) => Number(item.id) === roleId);

      // 실제 API 처럼 `{ user, role }` 중첩 구조로 돌려줍니다.
      return jsonResponse({
        data: list.map((entry: any) => ({
          user: {
            userId: Number(entry.userId ?? entry.user?.userId ?? 0),
            username: String(entry.username ?? entry.user?.username ?? ''),
            displayName: String(entry.displayName ?? entry.user?.displayName ?? entry.username ?? ''),
          },
          role: {
            id: Number(entry.roleId ?? entry.role?.id ?? roleId),
            name: String(entry.roleName ?? entry.role?.name ?? role?.name ?? ''),
            rank: Number(entry.rank ?? entry.role?.rank ?? role?.rank ?? 0),
          },
        })),
        nextPageCursor: null,
      });
    }

    if (method === 'GET' && /^\/cloud\/v2\/groups\/\d+\/memberships$/.exec(path)) {
      const filter = String(url.searchParams.get('filter') ?? '');
      const matchRole = /roles\/(\d+)/.exec(filter);
      const roleId = matchRole ? Number(matchRole[1]) : 0;
      const value = (await resolveStub('getRoleMemberships', TEST_GROUP_ID, roleId)) ?? [];
      const list = Array.isArray(value) ? value : [];

      return jsonResponse({
        groupMemberships: list.map((entry: any) => ({
          path: `groups/${TEST_GROUP_ID}/memberships/${entry.userId}`,
          user: `users/${entry.userId}`,
          role: `groups/${TEST_GROUP_ID}/roles/${roleId}`,
          state: entry.state ?? 'MEMBER',
        })),
      });
    }

    if (method === 'GET' && /^\/v1\/groups\/search$/.exec(path)) {
      const keyword = String(url.searchParams.get('keyword') ?? '');
      const limit = Number(url.searchParams.get('limit') ?? 10);
      const value = (await resolveStub('searchGroups', keyword, true, limit)) ?? [];
      return jsonResponse({ data: Array.isArray(value) ? value : [] });
    }

    if (method === 'GET' && (match = /^\/v[12]\/users\/(\d+)\/groups\/roles$/.exec(path))) {
      const userId = Number(match[1]);

      if (hasStub('getGroups')) {
        const value = (await resolveStub('getGroups', userId)) ?? [];
        return jsonResponse({
          data: (Array.isArray(value) ? value : []).map((entry: any) => ({
            group: {
              id: Number(entry.Id ?? entry.id ?? 0),
              name: String(entry.Name ?? entry.name ?? ''),
              memberCount: Number(entry.MemberCount ?? entry.memberCount ?? 0),
            },
            role: {
              id: Number(entry.RoleId ?? 0),
              name: String(entry.Role ?? entry.role ?? 'Member'),
              rank: Number(entry.Rank ?? entry.rank ?? 0),
            },
          })),
        });
      }

      const rankValue = await resolveStub('getRankInGroup', TEST_GROUP_ID, userId);
      const rank = rankOverrides.has(userId) ? rankOverrides.get(userId)! : Number(rankValue ?? 0);
      if (!rank) return jsonResponse({ data: [] });

      const roleName =
        (await resolveStub('getRankNameInGroup', TEST_GROUP_ID, userId)) ?? rankNameFor(rank, await roles());
      const groupValue = await group();

      return jsonResponse({
        data: [
          {
            group: {
              id: Number(groupValue?.id ?? TEST_GROUP_ID),
              name: String(groupValue?.name ?? '테스트 그룹'),
              memberCount: Number(groupValue?.memberCount ?? 0),
            },
            role: { id: 0, name: String(roleName), rank },
          },
        ],
      });
    }

    /* ------------------------------------------------- 썸네일/아바타 */
    if (method === 'GET' && path === '/v1/users/avatar') {
      const id = Number(url.searchParams.get('userIds')?.split(',')[0] ?? 0);
      let value = (await resolveStub('getPlayerThumbnail', id, '420x420', 'png', false, 'body')) ?? [];
      if (!Array.isArray(value)) value = [value];
      const entry = value[0] ?? {};
      return jsonResponse({
        data: [
          {
            targetId: id,
            state: entry.state ?? 'Completed',
            imageUrl: entry.imageUrl,
          },
        ],
      });
    }

    if (method === 'GET' && (match = /^\/v1\/users\/(\d+)\/avatar$/.exec(path))) {
      const id = Number(match[1]);
      const value = (await resolveStub('getAvatar', id)) ?? { assets: [] };
      return jsonResponse(value);
    }

    /* -------------------------------------------------- 친구/뱃지/기타 */
    if (method === 'GET' && (match = /^\/v1\/users\/(\d+)\/friends$/.exec(path))) {
      const id = Number(match[1]);
      const value = (await resolveStub('getFriends', id)) ?? { data: [] };
      return jsonResponse(Array.isArray(value) ? { data: value } : value);
    }

    if (method === 'GET' && (match = /^\/v1\/users\/(\d+)\/badges$/.exec(path))) {
      const id = Number(match[1]);
      const value = (await resolveStub('getPlayerBadges', id, Number(url.searchParams.get('limit') ?? 10))) ?? [];
      return jsonResponse({ data: Array.isArray(value) ? value : [] });
    }

    if (method === 'GET' && (match = /^\/v2\/users\/(\d+)\/inventory\/(\d+)$/.exec(path))) {
      const id = Number(match[1]);
      const value = (await resolveStub('getInventory', id, ['Hat', 'Face', 'Gear'], 'Asc', 15)) ?? [];
      return jsonResponse({
        data: (Array.isArray(value) ? value : []).map((item: any) => ({
          assetId: Number(item.assetId ?? item.id ?? 0),
          assetName: String(item.name ?? ''),
        })),
      });
    }

    if (method === 'POST' && path === '/v1/presence/users') {
      const ids = Array.isArray(body?.userIds) ? body.userIds.map(Number) : [];
      const value = (await resolveStub('getPresences', ids)) ?? { userPresences: [] };
      const presences = Array.isArray(value?.userPresences) ? value.userPresences : [];
      return jsonResponse({
        userPresences: presences.map((presence: any, index: number) => ({
          userId: ids[index] ?? 0,
          ...presence,
        })),
      });
    }

    if (method === 'GET' && /^\/v2\/groups\/\d+\/games$/.exec(path)) {
      const value = (await resolveStub('getGroupGames', TEST_GROUP_ID)) ?? [];
      return jsonResponse({ data: Array.isArray(value) ? value : [] });
    }

    /* -------------------------------------------------- Open Cloud API */
    if (method === 'GET' && (match = /^\/cloud\/v2\/groups\/(\d+)$/.exec(path))) {
      const value = await group();
      return jsonResponse({
        path: `groups/${match[1]}`,
        id: String(match[1]),
        displayName: String(value?.name ?? '테스트 그룹'),
        memberCount: Number(value?.memberCount ?? 0),
      });
    }

    if (method === 'GET' && /^\/cloud\/v2\/groups\/\d+\/roles$/.exec(path)) {
      const list = await roles();
      return jsonResponse({
        groupRoles: list.map((role: any) => ({
          path: `groups/${TEST_GROUP_ID}/roles/${role.id}`,
          id: String(role.id),
          displayName: role.name,
          rank: role.rank,
          memberCount: role.memberCount ?? 0,
        })),
      });
    }

    if (method === 'GET' && /^\/cloud\/v2\/groups\/\d+\/join-requests$/.exec(path)) {
      const value = (await resolveStub('getJoinRequests', TEST_GROUP_ID, 20)) ?? { data: [] };
      const requests = Array.isArray(value?.data) ? value.data : [];
      for (const request of requests) {
        const id = Number(request?.requester?.userId ?? 0);
        if (id) nameRegistry.set(id, String(request?.requester?.username ?? `user${id}`));
      }
      return jsonResponse({
        groupJoinRequests: requests.map((request: any) => ({
          path: `groups/${TEST_GROUP_ID}/join-requests/${request?.requester?.userId}`,
          user: `users/${request?.requester?.userId}`,
          createTime: new Date().toISOString(),
        })),
      });
    }

    if (method === 'PATCH' && (match = /^\/cloud\/v2\/groups\/(\d+)\/memberships\/(\d+)$/.exec(path))) {
      const groupId = Number(match[1]);
      const userId = Number(match[2]);
      const rolePath = String(body?.role ?? '');
      const roleId = Number(rolePath.split('/').pop());
      const list = await roles();
      const role = list.find((item: any) => Number(item.id) === roleId);
      rankWrites.push([groupId, userId, Number(role?.rank ?? 0)]);
      if (role) rankOverrides.set(userId, Number(role.rank));
      return jsonResponse({
        path: `groups/${groupId}/memberships/${userId}`,
        user: `users/${userId}`,
        role: rolePath,
        roles: [rolePath],
      });
    }

    if (method === 'GET' && (match = /^\/cloud\/v2\/users\/(\d+)$/.exec(path))) {
      const id = Number(match[1]);
      const info = await userInfo(id);
      if (!info) throw new HttpError(404, 'The user id is invalid.');
      return jsonResponse({
        path: `users/${id}`,
        id: String(info.id ?? id),
        name: String(info.name ?? ''),
        displayName: String(info.displayName ?? info.name ?? ''),
        about: info.description === undefined || info.description === null ? '' : String(info.description),
      });
    }

    if (method === 'GET' && /^\/legacy-groups\/v1\/groups\/\d+\/audit-log$/.exec(path)) {
      const value = (await resolveStub('getAuditLog', TEST_GROUP_ID, '', undefined, 'Desc', 25)) ?? { data: [] };
      return jsonResponse(Array.isArray(value) ? { data: value } : value);
    }

    throw new HttpError(404, `Unhandled fake request: ${method} ${path}`);
  };

  const fakeFetch = async (input: any, init?: any): Promise<Response> => {
    const url = new URL(typeof input === 'string' ? input : String(input?.url ?? input));
    const method = String(init?.method ?? 'GET').toUpperCase();
    let body: any;

    if (typeof init?.body === 'string') {
      try {
        body = JSON.parse(init.body);
      } catch {
        body = init.body;
      }
    }

    requests.push({ method, url: url.toString(), body });

    try {
      return await handle(method, url, body);
    } catch (error) {
      if (error instanceof HttpError) {
        return jsonResponse({ errors: [{ code: 0, message: error.message }] }, error.status);
      }
      const message = error instanceof Error ? error.message : String(error);
      return jsonResponse({ errors: [{ code: 0, message }] }, statusFromMessage(message));
    }
  };

  globalThis.fetch = fakeFetch as typeof fetch;

  return {
    stub(name, value) {
      values.set(name, value);

      // 예전 테스트는 반환된 배열에 호출 인자를 기록해 검사했습니다.
      // 직급 변경/추방은 이제 HTTP 로 나가므로, 기록 배열을 그대로 돌려줍니다.
      if (name === 'promote' || name === 'demote' || name === 'setRank') return rankWrites as any;
      if (name === 'exile') {
        const calls: any[] = [];
        return calls;
      }
      return [];
    },
    fail(method, pathPattern, status, message = 'Request failed') {
      failures.push({ method, pattern: pathPattern, status, message });
    },
    requests,
    rankWrites,
    restoreAll() {
      values.clear();
      failures.length = 0;
      requests.length = 0;
      rankWrites.length = 0;
      nameRegistry.clear();
      rankOverrides.clear();
    },
  };
}
