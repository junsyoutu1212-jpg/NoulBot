/**
 * 로블록스 연동 계층 (Roblox Open Cloud API + 공개 Web API)
 *
 * - 공개 정보(사용자·그룹·아바타·썸네일·소속 그룹·역할·멤버·프레즌스·게임 등)는
 *   쿠키 없이 Roblox 공개 Web API 를 `fetch` 로 호출합니다.
 * - 그룹 관리(직급 변경·가입 요청·그룹 정보 확인)와 감사 로그는
 *   `ROBLOX_API_KEY` 를 `x-api-key` 헤더로 보내는 Roblox Open Cloud API 를 씁니다.
 * - Open Cloud 가 공식 지원하지 않는 기능(그룹 추방, 그룹 자금 조회)은
 *   거짓 성공을 만들지 않고 `RobloxError` 로 분명히 알립니다.
 *
 * 명령어 파일은 되도록 이 모듈만 사용해서 로블록스에 접근합니다.
 */

export class RobloxError extends Error {
  constructor(message: string, readonly original?: unknown) {
    super(message);
    this.name = 'RobloxError';
  }
}

/** Open Cloud 가 공식 지원하지 않는 기능을 요청했을 때 던집니다. */
export class RobloxUnsupportedError extends RobloxError {
  constructor(feature: string, hint: string) {
    super(`Roblox Open Cloud API에서는 ${feature} 기능을 공식 지원하지 않습니다. ${hint}`);
    this.name = 'RobloxUnsupportedError';
  }
}

const USERS = 'https://users.roblox.com';
const GROUPS = 'https://groups.roblox.com';
const THUMBNAILS = 'https://thumbnails.roblox.com';
const AVATAR = 'https://avatar.roblox.com';
const FRIENDS = 'https://friends.roblox.com';
const BADGES = 'https://badges.roblox.com';
const INVENTORY = 'https://inventory.roblox.com';
const PRESENCE = 'https://presence.roblox.com';
const GAMES = 'https://games.roblox.com';
const APIS = 'https://apis.roblox.com';

const CLOUD = `${APIS}/cloud/v2`;
const LEGACY_GROUPS = `${APIS}/legacy-groups/v1`;

/** 로블록스 공개 Web API 가 허용하는 페이지 크기 */
const PAGE_SIZES = [10, 25, 50, 100];

export interface RobloxUser {
  id: number;
  name: string;
  displayName: string;
  description: string;
  created?: Date;
  isBanned: boolean;
  hasVerifiedBadge?: boolean;
}

export interface RobloxGroupRole {
  id: number;
  name: string;
  rank: number;
  memberCount?: number;
}

export interface RobloxGroupInfo {
  id: number;
  name: string;
  description: string;
  memberCount: number;
  ownerName: string;
}

export interface RobloxPresence {
  label: string;
  lastOnline?: string;
  location?: string;
}

/** 오류를 사용자에게 보여 줄 짧은 문장으로 바꿉니다. */
export function describeError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);

  if (/^Roblox Open Cloud API에서는/.test(message)) {
    return message.slice(0, 300);
  }
  if (/ROBLOX_API_KEY/.test(message)) {
    return message.slice(0, 300);
  }
  if (/ENOTFOUND|EAI_AGAIN|ETIMEDOUT|ECONNRESET|ECONNREFUSED|socket hang up|network|fetch failed/i.test(message)) {
    return '로블록스 서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.';
  }
  if (/401|Unauthorized|Invalid authentication/i.test(message)) {
    return '로블록스가 로그인 없는 요청을 거부했습니다(401). 공개 API 인증 정책이 바뀌었을 수 있어요.';
  }
  if (/403|Forbidden|not authorized|Insufficient|Token Validation/i.test(message)) {
    return '로블록스 쪽 권한이 부족합니다. API 키의 권한 스코프(group:read·group:write·legacy-group:manage)와 그룹 내 직급을 확인해 주세요.';
  }
  if (/429|TooManyRequests|rate limit/i.test(message)) {
    return '로블록스 요청 한도에 걸렸습니다. 잠시 후 다시 시도해 주세요.';
  }
  if (/404|not found|does not exist/i.test(message)) {
    return '로블록스에서 대상을 찾지 못했습니다. 닉네임이나 ID 를 확인해 주세요.';
  }
  if (/^5\d\d\b|Internal Server Error|Service Unavailable|Bad Gateway/i.test(message)) {
    return '로블록스 서버에 일시적인 문제가 있습니다. 잠시 후 다시 시도해 주세요.';
  }

  return message.slice(0, 300) || '알 수 없는 로블록스 오류입니다.';
}

/* ------------------------------------------------------------------ 요청 */

interface RequestOptions {
  method?: string;
  body?: unknown;
  /** `x-api-key` 헤더로 ROBLOX_API_KEY 를 보냅니다. */
  apiKey?: boolean;
  timeoutMs?: number;
}

function getApiKey(): string {
  const key = process.env.ROBLOX_API_KEY?.trim();
  if (!key) {
    throw new RobloxError(
      'ROBLOX_API_KEY 가 설정되지 않았습니다. `.env` 에 Roblox Open Cloud API 키를 넣어 주세요. (.env.example 참고)',
    );
  }
  return key;
}

function errorMessage(status: number, payload: unknown): string {
  const data = payload as
    | { errors?: { message?: string; code?: number }[]; message?: string; error?: string }
    | null;

  const detail =
    data?.errors?.[0]?.message ||
    data?.message ||
    data?.error ||
    (typeof payload === 'string' ? payload : '');

  return `${status}${detail ? ` ${detail}` : ''}`.trim();
}

async function requestJson<T>(url: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, apiKey = false, timeoutMs = 10_000 } = options;

  const headers: Record<string, string> = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (apiKey) headers['x-api-key'] = getApiKey();

  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    throw new RobloxError(
      `로블록스 서버에 연결하지 못했습니다. (${(error as Error)?.message ?? 'network'})`,
      error,
    );
  }

  const text = await response.text().catch(() => '');
  let payload: unknown = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = text;
    }
  }

  if (!response.ok) {
    throw new RobloxError(errorMessage(response.status, payload), payload);
  }

  return (payload ?? {}) as T;
}

/** 공개 API 페이지 크기를 허용값(10/25/50/100)으로 맞춥니다. */
function pageSize(limit: number, fallback = 10): number {
  const wanted = Number.isFinite(limit) ? Math.trunc(limit) : fallback;
  const found = PAGE_SIZES.find((size) => size >= wanted);
  return found ?? 100;
}

/** 페이지 응답에서 `data` 배열만 꺼냅니다. (커서는 쓰지 않습니다) */
function arrayData<T>(payload: { data?: T[] } | null | undefined): T[] {
  return Array.isArray(payload?.data) ? payload!.data : [];
}

/* ------------------------------------------------------------- 공통 검사 */

/** 로블록스 ID 는 1 이상의 안전한 정수여야 합니다. */
function assertUserId(userId: number): number {
  if (!Number.isSafeInteger(userId) || userId <= 0) {
    throw new RobloxError('로블록스 ID 가 올바르지 않습니다.');
  }
  return userId;
}

function assertGroupId(groupId: number): number {
  if (!Number.isSafeInteger(groupId) || groupId <= 0) {
    throw new RobloxError('그룹 ID 가 올바르지 않습니다.');
  }
  return groupId;
}

/** 직급 번호는 0(Guest)~255 사이의 정수입니다. */
function assertRank(rank: number): number {
  if (!Number.isInteger(rank) || rank < 0 || rank > 255) {
    throw new RobloxError('직급 번호는 0~255 사이의 정수여야 합니다.');
  }
  return rank;
}

/** 역할 ID 는 0(Guest 역할)부터 시작할 수 있습니다. */
function assertRoleId(roleId: number): number {
  if (!Number.isSafeInteger(roleId) || roleId < 0) {
    throw new RobloxError('역할 ID 가 올바르지 않습니다.');
  }
  return roleId;
}

/* ------------------------------------------------------------ 사용자 조회 */

interface RawUser {
  id?: number;
  name?: string;
  displayName?: string;
  description?: string;
  about?: string;
  created?: string;
  isBanned?: boolean;
  hasVerifiedBadge?: boolean;
}

function toUser(raw: RawUser, fallbackId = 0): RobloxUser {
  const id = Number(raw.id ?? fallbackId);
  return {
    id,
    name: String(raw.name ?? ''),
    displayName: String(raw.displayName ?? raw.name ?? ''),
    description: typeof raw.description === 'string' ? raw.description : '',
    created: raw.created ? new Date(raw.created) : undefined,
    isBanned: Boolean(raw.isBanned),
    hasVerifiedBadge: Boolean(raw.hasVerifiedBadge),
  };
}

/** 오류를 무시하고 Open Cloud 에서 소개(About)를 읽습니다. (없으면 빈 문자열) */
async function readAbout(userId: number): Promise<string> {
  try {
    const result = await requestJson<RawUser>(`${CLOUD}/users/${userId}`, { apiKey: true });
    return typeof result.about === 'string' ? result.about : '';
  } catch {
    return '';
  }
}

export interface ProfileAbout {
  /** 소개글을 읽을 권한이 있었는지 */
  available: boolean;
  about: string;
}

/**
 * 프로필 소개(About)를 읽습니다.
 *
 * Roblox 는 2026-08 부터 공개 API 의 `description` 을 비워 보내므로,
 * Open Cloud `GET /cloud/v2/users/{id}` 의 `about` 필드를 사용합니다.
 * (API 키에 `user.advanced:read` 스코프 필요, 사용자의 소개 공개 범위에 따름)
 */
export async function getProfileAbout(userId: number): Promise<ProfileAbout> {
  const uid = assertUserId(userId);

  try {
    const result = await requestJson<RawUser>(`${CLOUD}/users/${uid}`, { apiKey: true });
    return { available: true, about: typeof result.about === 'string' ? result.about : '' };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    // 키 권한/공개 범위 문제로 읽지 못한 경우 — 호출한 쪽이 안내할 수 있게 알립니다.
    if (/401|403|Unauthorized|Forbidden|scope|ROBLOX_API_KEY/i.test(message)) {
      return { available: false, about: '' };
    }
    throw error;
  }
}

/** 닉네임 또는 숫자 ID 로 사용자를 찾습니다. */
export async function resolveUser(input: string): Promise<RobloxUser> {
  const trimmed = String(input ?? '').trim().replace(/^@/, '');

  if (!trimmed) {
    throw new RobloxError('로블록스 닉네임이나 ID 를 입력해 주세요.');
  }
  if (trimmed.length > 20 && !/^\d+$/.test(trimmed)) {
    throw new RobloxError('로블록스 닉네임은 20자 이하여야 합니다.');
  }

  let userId: number | null = null;
  if (/^\d+$/.test(trimmed)) {
    const numeric = Number(trimmed);
    // 0 이나 2^53 이상의 값은 실제 로블록스 ID 가 아닙니다.
    if (Number.isSafeInteger(numeric) && numeric > 0) userId = numeric;
  } else {
    const result = await requestJson<{ data?: RawUser[] }>(`${USERS}/v1/usernames/users`, {
      method: 'POST',
      body: { usernames: [trimmed], excludeBannedUsers: false },
    });
    const found = arrayData(result)[0];
    userId = found?.id && Number.isSafeInteger(found.id) && found.id > 0 ? Number(found.id) : null;
  }

  if (!userId) {
    throw new RobloxError(`로블록스 닉네임 \`${trimmed}\` 을(를) 찾지 못했습니다.`);
  }

  return getUser(userId);
}

export async function getUser(userId: number): Promise<RobloxUser> {
  const uid = assertUserId(userId);
  const raw = await requestJson<RawUser>(`${USERS}/v1/users/${uid}`);
  const user = toUser(raw, uid);

  // 공개 API 는 2026-08 부터 소개글을 비워 보냅니다. Open Cloud 로 한 번 더 시도합니다.
  if (!user.description) {
    user.description = await readAbout(uid);
  }

  return user;
}

/** 여러 사용자의 닉네임을 한 번에 읽습니다. (실패하면 빈 Map) */
export async function getUsersByIds(userIds: number[]): Promise<Map<number, RobloxUser>> {
  const ids = Array.from(new Set(userIds.filter((id) => Number.isSafeInteger(id) && id > 0))).slice(0, 100);
  const result = new Map<number, RobloxUser>();
  if (!ids.length) return result;

  try {
    const payload = await requestJson<{ data?: RawUser[] }>(`${USERS}/v1/users`, {
      method: 'POST',
      body: { userIds: ids, excludeBannedUsers: false },
    });
    for (const raw of arrayData(payload)) {
      const user = toUser(raw);
      if (user.id) result.set(user.id, user);
    }
  } catch {
    // 이름을 못 읽어도 ID 는 남겨 두도록 호출한 쪽에서 처리합니다.
  }

  return result;
}

export async function getAvatarImage(userId: number): Promise<string | null> {
  const payload = await requestJson<{
    data?: { targetId?: number; imageUrl?: string; state?: string }[];
  }>(`${THUMBNAILS}/v1/users/avatar?userIds=${assertUserId(userId)}&size=420x420&format=Png&isCircular=false`);

  const entry = arrayData(payload)[0];
  const url = entry?.imageUrl;
  if (!url || entry?.state === 'Pending' || entry?.state === 'Blocked') return null;
  return /^https?:\/\//i.test(url) ? url : null;
}

export interface WearingItem {
  id: number;
  name: string;
  type: string;
}

interface RawAvatarAsset {
  id?: number;
  name?: string;
  assetType?: { name?: string };
}

export async function getWearingItems(userId: number): Promise<WearingItem[]> {
  const avatar = await requestJson<{ assets?: unknown }>(
    `${AVATAR}/v1/users/${assertUserId(userId)}/avatar`,
  );

  return (Array.isArray(avatar.assets) ? avatar.assets : []).map((raw) => {
    const asset = (raw ?? {}) as RawAvatarAsset;
    return {
      id: Number(asset.id ?? 0),
      name: String(asset.name ?? '이름 없음'),
      type: asset.assetType?.name ?? '기타',
    };
  });
}

export async function getFriends(userId: number): Promise<{ id: number; name: string }[]> {
  const uid = assertUserId(userId);

  let payload: { data?: { id?: number; name?: string }[] };
  try {
    payload = await requestJson(`${FRIENDS}/v1/users/${uid}/friends?limit=100&sortOrder=Asc`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (/401|403|Unauthorized|Forbidden/.test(message)) {
      throw new RobloxError(
        '로블록스가 로그인 없는 친구 목록 조회를 막았습니다. (공개 API 인증 정책) 친구 목록은 Roblox 웹에서 확인해 주세요.',
      );
    }
    throw error;
  }

  const friends = arrayData(payload).map((entry) => ({
    id: Number(entry.id ?? 0),
    name: String(entry.name ?? ''),
  }));

  // 친구 API 가 이름을 비워 보내는 경우가 있어 ID 로 한 번 더 채웁니다.
  if (friends.some((friend) => !friend.name)) {
    const names = await getUsersByIds(friends.map((friend) => friend.id));
    for (const friend of friends) {
      if (!friend.name) friend.name = names.get(friend.id)?.name ?? '';
    }
  }

  return friends.filter((friend) => friend.id > 0);
}

export interface UserGroup {
  id: number;
  name: string;
  role: string;
  rank: number;
  memberCount: number;
}

interface RawUserGroup {
  group?: { id?: number; name?: string; memberCount?: number };
  role?: { name?: string; rank?: number };
}

export async function getUserGroups(userId: number): Promise<UserGroup[]> {
  const payload = await requestJson<{ data?: RawUserGroup[] }>(
    `${GROUPS}/v1/users/${assertUserId(userId)}/groups/roles`,
  );

  return arrayData(payload).map((entry) => ({
    id: Number(entry.group?.id ?? 0),
    name: String(entry.group?.name ?? ''),
    role: String(entry.role?.name ?? 'Guest'),
    rank: Number(entry.role?.rank ?? 0),
    memberCount: Number(entry.group?.memberCount ?? 0),
  }));
}

export async function getBadges(userId: number, limit = 10): Promise<{ id: number; name: string }[]> {
  const uid = assertUserId(userId);

  try {
    const payload = await requestJson<{ data?: { id?: number; name?: string }[] }>(
      `${BADGES}/v1/users/${uid}/badges?limit=${pageSize(limit)}&sortOrder=Asc`,
    );
    return arrayData(payload).map((badge) => ({
      id: Number(badge.id ?? 0),
      name: String(badge.name ?? ''),
    }));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (/401|403|Unauthorized|Forbidden|Invalid authentication/.test(message)) {
      throw new RobloxError(
        '로블록스가 로그인 없는 뱃지 조회를 막았습니다. (공개 API 인증 정책) 뱃지는 Roblox 웹에서 확인해 주세요.',
      );
    }
    throw error;
  }
}

export async function getNameHistory(userId: number, limit = 10): Promise<string[]> {
  const payload = await requestJson<{ data?: { name?: string }[] }>(
    `${USERS}/v1/users/${assertUserId(userId)}/username-history?limit=${pageSize(limit)}&sortOrder=Asc`,
  );

  return arrayData(payload)
    .map((entry) => String(entry.name ?? ''))
    .filter(Boolean);
}

export interface InventorySummary {
  visible: boolean;
  count: number;
  items: { id: number; name: string; type: string }[];
}

/** 모자(8)·얼굴(18)·기어(19) 인벤토리를 합쳐 요약합니다. */
const INVENTORY_ASSET_TYPES = [8, 18, 19];

interface RawInventoryItem {
  assetId?: number;
  assetName?: string;
  /** API 버전에 따라 `name` 으로도 옵니다. */
  name?: string;
}

export async function getInventorySummary(userId: number): Promise<InventorySummary> {
  const uid = assertUserId(userId);
  const seen = new Set<number>();
  const items: { id: number; name: string; type: string }[] = [];

  try {
    for (const typeId of INVENTORY_ASSET_TYPES) {
      const payload = await requestJson<{ data?: RawInventoryItem[] }>(
        `${INVENTORY}/v2/users/${uid}/inventory/${typeId}?limit=10&sortOrder=Asc`,
      );

      for (const item of arrayData(payload)) {
        const id = Number(item.assetId ?? 0);
        if (!id || seen.has(id)) continue;
        seen.add(id);
        items.push({ id, name: String(item.assetName ?? item.name ?? '이름 없음'), type: 'asset' });
      }
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    // 비공개 인벤토리이거나 로그인 없이 볼 수 없는 경우 — 명령어가 안내 문구를 보여 줍니다.
    if (/401|403|Unauthorized|Forbidden/.test(message)) {
      return { visible: false, count: 0, items: [] };
    }
    throw error;
  }

  return { visible: true, count: items.length, items: items.slice(0, 15) };
}

const PRESENCE_LABELS: Record<number, string> = {
  0: '오프라인',
  1: '온라인 (웹)',
  2: '게임 플레이 중',
  3: '스튜디오 작업 중',
};

export async function getPresence(userId: number): Promise<RobloxPresence> {
  const payload = await requestJson<{
    userPresences?: { userPresenceType?: number; lastOnline?: string; lastLocation?: string }[];
  }>(`${PRESENCE}/v1/presence/users`, { method: 'POST', body: { userIds: [assertUserId(userId)] } });

  const presence = payload.userPresences?.[0];
  if (!presence) return { label: '알 수 없음' };

  const type = Number(presence.userPresenceType ?? 0);
  return {
    label: PRESENCE_LABELS[type] ?? '알 수 없음',
    lastOnline: presence.lastOnline,
    location: presence.lastLocation,
  };
}

/* -------------------------------------------------------------------- 그룹 */

export async function getGroupInfo(groupId: number): Promise<RobloxGroupInfo> {
  const group = await requestJson<{
    id?: number;
    name?: string;
    description?: string;
    memberCount?: number;
    owner?: { username?: string } | null;
  }>(`${GROUPS}/v1/groups/${assertGroupId(groupId)}`);

  return {
    id: Number(group.id ?? groupId),
    name: String(group.name ?? ''),
    description: String(group.description ?? ''),
    memberCount: Number(group.memberCount ?? 0),
    ownerName: group.owner?.username ?? '알 수 없음',
  };
}

/** Open Cloud 접근(API 키 + 그룹)이 되는지 확인합니다. 시작 점검에 씁니다. */
export async function checkGroupAccess(groupId: number): Promise<{ id: number; name: string; memberCount: number }> {
  const group = await requestJson<{ id?: string; displayName?: string; memberCount?: number }>(
    `${CLOUD}/groups/${assertGroupId(groupId)}`,
    { apiKey: true },
  );

  return {
    id: Number(group.id ?? groupId),
    name: String(group.displayName ?? ''),
    memberCount: Number(group.memberCount ?? 0),
  };
}

export async function getGroupRoles(groupId: number): Promise<RobloxGroupRole[]> {
  const payload = await requestJson<{
    roles?: unknown;
  }>(`${GROUPS}/v1/groups/${assertGroupId(groupId)}/roles`);

  const roles = Array.isArray(payload.roles) ? payload.roles : [];

  return roles.map((raw) => {
    const role = (raw ?? {}) as { id?: number; name?: string; rank?: number; memberCount?: number };
    return {
      id: Number(role.id ?? 0),
      name: String(role.name ?? ''),
      rank: Number(role.rank ?? 0),
      memberCount: Number(role.memberCount ?? 0),
    };
  });
}

/** Open Cloud 의 역할 목록 (직급 변경에 쓰는 역할 ID 포함) */
interface CloudRole {
  id: string;
  name: string;
  rank: number;
}

async function listCloudRoles(groupId: number): Promise<CloudRole[]> {
  const payload = await requestJson<{
    groupRoles?: unknown;
  }>(`${CLOUD}/groups/${assertGroupId(groupId)}/roles?maxPageSize=100`, { apiKey: true });

  const roles = Array.isArray(payload.groupRoles) ? payload.groupRoles : [];

  return roles.map((raw) => {
    const role = (raw ?? {}) as { id?: string; displayName?: string; rank?: number };
    return {
      id: String(role.id ?? ''),
      name: String(role.displayName ?? ''),
      rank: Number(role.rank ?? 0),
    };
  });
}

/** 이름 또는 번호로 직급을 찾습니다. */
export function findRole(roles: RobloxGroupRole[], query: string): RobloxGroupRole | null {
  if (!Array.isArray(roles)) return null;

  const trimmed = String(query ?? '').trim();
  if (!trimmed) return null;

  // 숫자로만 이루어진 입력은 직급 번호로 먼저 찾습니다.
  if (/^\d+$/.test(trimmed)) {
    const numeric = Number(trimmed);
    if (Number.isInteger(numeric) && numeric >= 0 && numeric <= 255) {
      const sameRank = roles.filter((role) => role.rank === numeric);
      // 같은 번호의 역할이 둘일 수 있습니다(구분선 역할). 실제 직급을 먼저 고릅니다.
      const byRank = sameRank.find((role) => !isDividerRole(role.name)) ?? sameRank[0];
      if (byRank) return byRank;
    }
  }

  const lowered = trimmed.toLowerCase();
  return roles.find((role) => role.name.trim().toLowerCase() === lowered) ?? null;
}

/**
 * `------[저위직]------` 처럼 이름이 구분선인 역할인지 확인합니다.
 * 대괄호·기호를 걷어냈을 때 글자가 남지 않으면 구분선으로 봅니다.
 */
export function isDividerRole(name: string): boolean {
  const trimmed = String(name ?? '').trim();
  if (!trimmed) return false;
  const withoutBrackets = trimmed.replace(/\[[^\]]*\]|\([^)]*\)|（[^）]*）/gu, '');
  return !/[\p{L}\p{N}]/u.test(withoutBrackets);
}

/** 그룹에서의 소속 정보 (미가입이면 null) */
async function findUserGroup(groupId: number, userId: number): Promise<UserGroup | null> {
  const groups = await getUserGroups(assertUserId(userId));
  return groups.find((group) => group.id === assertGroupId(groupId)) ?? null;
}

/** 한 번의 요청으로 직급 번호와 이름을 함께 읽습니다. (미가입이면 null) */
export async function getGroupMembership(groupId: number, userId: number): Promise<UserGroup | null> {
  return findUserGroup(groupId, userId);
}

export async function getRankInGroup(groupId: number, userId: number): Promise<number> {
  const membership = await findUserGroup(groupId, userId);
  return membership?.rank ?? 0;
}

/** 그룹에서의 직급 이름 (미가입이면 "Guest") */
export async function getRankName(groupId: number, userId: number): Promise<string> {
  const membership = await findUserGroup(groupId, userId);
  return membership?.role ?? 'Guest';
}

/**
 * 직급을 바꿉니다. (Roblox Open Cloud `PATCH /cloud/v2/groups/{id}/memberships/{userId}`)
 *
 * Open Cloud 는 역할을 리소스 경로(`groups/{id}/roles/{roleId}`)로 받으므로,
 * 직급 번호에 맞는 역할 ID 를 Open Cloud 역할 목록에서 먼저 찾습니다.
 */
export async function setRank(groupId: number, userId: number, rank: number): Promise<void> {
  const gid = assertGroupId(groupId);
  const uid = assertUserId(userId);
  const targetRank = assertRank(rank);

  if (targetRank === 0) {
    throw new RobloxError(
      '직급 0(Guest)으로는 바꿀 수 없습니다. 그룹에서 내보내기는 Roblox Open Cloud API에서 지원하지 않습니다.',
    );
  }

  const roles = await listCloudRoles(gid);
  // 같은 번호의 역할(구분선 등)이 둘일 수 있으므로 실제 직급 역할을 먼저 고릅니다.
  const role =
    roles.find((item) => item.rank === targetRank && !isDividerRole(item.name)) ??
    roles.find((item) => item.rank === targetRank);
  if (!role?.id) {
    throw new RobloxError(`직급 번호 ${targetRank} 에 해당하는 역할을 그룹에서 찾지 못했습니다. /직급목록 으로 확인해 주세요.`);
  }

  await requestJson(`${CLOUD}/groups/${gid}/memberships/${uid}`, {
    method: 'PATCH',
    apiKey: true,
    body: { role: `groups/${gid}/roles/${role.id}` },
  });
}

export async function promote(groupId: number, userId: number): Promise<void> {
  const gid = assertGroupId(groupId);
  const uid = assertUserId(userId);

  const current = await getRankInGroup(gid, uid);
  if (current <= 0) {
    throw new RobloxError('그룹에 가입하지 않은 사용자입니다. 그룹 가입 후 다시 시도해 주세요.');
  }

  const roles = await getGroupRoles(gid);
  const next = roles
    // 구분선 역할(`------[저위직]------`)은 실제 직급이 아니므로 건너뜁니다.
    .filter((role) => role.rank > current && role.rank < 255 && !isDividerRole(role.name))
    .sort((a, b) => a.rank - b.rank)[0];

  if (!next) {
    throw new RobloxError('이미 승급할 수 있는 최고 직급입니다.');
  }

  await setRank(gid, uid, next.rank);
}

export async function demote(groupId: number, userId: number): Promise<void> {
  const gid = assertGroupId(groupId);
  const uid = assertUserId(userId);

  const current = await getRankInGroup(gid, uid);
  if (current <= 0) {
    throw new RobloxError('그룹에 가입하지 않은 사용자입니다. 그룹 가입 후 다시 시도해 주세요.');
  }

  const roles = await getGroupRoles(gid);
  const lower = roles
    .filter((role) => role.rank < current && role.rank >= 1 && !isDividerRole(role.name))
    .sort((a, b) => b.rank - a.rank)[0];

  if (!lower) {
    throw new RobloxError('가장 낮은 직급이라 더 강등할 수 없습니다.');
  }

  await setRank(gid, uid, lower.rank);
}

/**
 * 그룹에서 내보내기(추방).
 *
 * Roblox Open Cloud Groups API 는 멤버 제거 엔드포인트를 공식 제공하지 않습니다.
 * (문서에 없고, 웹 전용 `DELETE /v1/groups/{id}/users/{userId}` 만 존재)
 * 거짓 성공을 만들지 않고 분명한 오류를 던집니다.
 */
export async function exile(groupId: number, userId: number): Promise<void> {
  assertGroupId(groupId);
  assertUserId(userId);

  throw new RobloxUnsupportedError(
    '그룹 멤버 추방',
    'Roblox 그룹 페이지(멤버 관리)에서 직접 내보내 주세요.',
  );
}

export interface JoinRequest {
  userId: number;
  username: string;
}

export async function getJoinRequests(groupId: number, limit = 20): Promise<JoinRequest[]> {
  const gid = assertGroupId(groupId);
  const count = Math.min(20, Math.max(1, Math.trunc(limit) || 20));

  const payload = await requestJson<{ groupJoinRequests?: unknown }>(
    `${CLOUD}/groups/${gid}/join-requests?maxPageSize=${count}`,
    { apiKey: true },
  );

  const requests = Array.isArray(payload.groupJoinRequests) ? payload.groupJoinRequests : [];
  const ids = requests
    .map((raw) => Number(String((raw as { user?: string } | null)?.user ?? '').split('/').pop()))
    .filter((id) => Number.isSafeInteger(id) && id > 0);

  const users = await getUsersByIds(ids);

  return ids.map((id) => ({
    userId: id,
    username: users.get(id)?.name ?? `사용자 ${id}`,
  }));
}

/**
 * 그룹 자금(로벅스) 조회.
 *
 * Roblox Open Cloud 에는 그룹 자금 조회 API 가 없습니다.
 * (웹 전용 `economy.roblox.com/v1/groups/{id}/currency` 는 쿠키 인증만 지원)
 */
export async function getGroupFunds(groupId: number): Promise<number> {
  assertGroupId(groupId);

  throw new RobloxUnsupportedError(
    '그룹 자금 조회',
    'Roblox 그룹 페이지의 자금(Payouts) 화면에서 확인해 주세요.',
  );
}

export interface AuditEntry {
  actionType: string;
  actorName: string;
  actorId: number;
  created: Date;
  description: string;
  raw: unknown;
}

/**
 * 그룹 감사 로그를 읽습니다.
 *
 * Open Cloud 의 `GET /legacy-groups/v1/groups/{groupId}/audit-log` 는
 * `x-api-key` + `legacy-group:manage` 스코프로 지원됩니다.
 */
export async function getAuditLogEntries(groupId: number, limit = 25): Promise<AuditEntry[]> {
  const gid = assertGroupId(groupId);
  const count = Math.min(100, Math.max(1, Math.trunc(limit) || 25));

  const page = await requestJson<{
    data?: {
      actionType?: string;
      actor?: { user?: { username?: string; userId?: number } };
      created?: string;
      description?: unknown;
    }[];
  }>(`${LEGACY_GROUPS}/groups/${gid}/audit-log?limit=${pageSize(count, 25)}&sortOrder=Desc`, {
    apiKey: true,
  });

  return (Array.isArray(page.data) ? page.data : []).map((raw) => ({
    actionType: String(raw.actionType ?? 'Unknown'),
    actorName: raw.actor?.user?.username ?? '알 수 없음',
    actorId: Number(raw.actor?.user?.userId ?? 0),
    created: entryDate(raw.created),
    description: stringifyDescription(raw.description),
    raw: raw.description,
  }));
}

/** 감사 로그 시각. 형식이 깨진 값은 현재 시각으로 대신해 정렬이 깨지지 않게 합니다. */
function entryDate(value: unknown): Date {
  if (!value) return new Date();
  const date = new Date(String(value));
  return Number.isNaN(date.getTime()) ? new Date() : date;
}

function stringifyDescription(description: unknown): string {
  if (!description) return '';
  if (typeof description === 'string') return description;
  try {
    const entries = Object.entries(description as Record<string, unknown>);
    return entries
      .map(([key, value]) => `${key}: ${typeof value === 'object' ? JSON.stringify(value) : String(value)}`)
      .join(', ')
      .slice(0, 300);
  } catch {
    return '';
  }
}

/** 감사 로그 설명(객체)을 한 줄 문자열로 바꿉니다. (테스트·디버깅용 공개) */
export { stringifyDescription };

export interface RoleMember {
  userId: number;
  username: string;
  displayName: string;
}

/** `groups/{id}/users` 응답 한 건 (중첩·평면 두 모양 모두 받습니다) */
interface RawRoleMember {
  userId?: number;
  username?: string;
  displayName?: string;
  user?: { userId?: number; username?: string; displayName?: string } | null;
  role?: { id?: number; name?: string; rank?: number } | null;
}

interface ParsedRoleMember extends RoleMember {
  roleId: number;
  roleRank: number;
}

/**
 * 멤버 응답을 읽습니다.
 *
 * Roblox 는 `{ user: { userId, username, displayName }, role: { id, name, rank } }`
 * 중첩 구조로 보냅니다. 예전 응답(평면 구조)도 함께 받아, 어느 쪽이 와도 이름이
 * 비지 않게 합니다. (예전에는 평면 구조만 읽어 이름이 모두 비어 보였습니다.)
 */
function parseRoleMember(raw: RawRoleMember): ParsedRoleMember | null {
  const user = raw?.user;
  const userId = Number(user?.userId ?? raw?.userId ?? 0);
  const username = String(user?.username ?? raw?.username ?? '').trim();
  const displayName = String(user?.displayName ?? raw?.displayName ?? username).trim();

  if (!Number.isSafeInteger(userId) || userId <= 0) return null;

  return {
    userId,
    username: username || `사용자 ${userId}`,
    displayName: displayName || username || `사용자 ${userId}`,
    roleId: Number(raw?.role?.id ?? NaN),
    roleRank: Number(raw?.role?.rank ?? NaN),
  };
}

function toRoleMembers(entries: ParsedRoleMember[], limit: number): RoleMember[] {
  const seen = new Set<number>();
  const result: RoleMember[] = [];

  for (const entry of entries) {
    if (seen.has(entry.userId)) continue;
    seen.add(entry.userId);
    result.push({ userId: entry.userId, username: entry.username, displayName: entry.displayName });
    if (result.length >= limit) break;
  }

  return result;
}

/** Open Cloud 멤버십 목록에서 한 직급의 멤버를 읽습니다. (API 키 필요) */
async function cloudRoleMembers(
  gid: number,
  rid: number,
  limit: number,
): Promise<RoleMember[] | null> {
  if (!process.env.ROBLOX_API_KEY?.trim()) return null;

  const filter = `role == 'groups/${gid}/roles/${rid}'`;
  const maxPageSize = Math.min(100, pageSize(limit, 50));

  const payload = await requestJson<{
    groupMemberships?: unknown;
  }>(
    `${CLOUD}/groups/${gid}/memberships?maxPageSize=${maxPageSize}&filter=${encodeURIComponent(filter)}`,
    { apiKey: true },
  );

  const memberships = Array.isArray(payload.groupMemberships) ? payload.groupMemberships : [];

  const ids = memberships
    .filter((raw) => String((raw as { state?: string } | null)?.state ?? '').toUpperCase() !== 'JOIN_REQUEST')
    .map((raw) => Number(String((raw as { user?: string } | null)?.user ?? '').split('/').pop()))
    .filter((id) => Number.isSafeInteger(id) && id > 0)
    .slice(0, Math.max(1, Math.trunc(limit)));

  if (!ids.length) return null;

  const users = await getUsersByIds(ids);
  return ids.map((id) => ({
    userId: id,
    username: users.get(id)?.name ?? `사용자 ${id}`,
    displayName: users.get(id)?.displayName ?? users.get(id)?.name ?? `사용자 ${id}`,
  }));
}

/**
 * 공개 API 멤버 목록을 커서로 넘기며 직급이 일치하는 멤버만 모읍니다.
 *
 * 2026-12 기준 `roleId` 필터가 서버에서 무시되어, 응답에 들어 있는
 * `role` 정보로 직접 걸러야 합니다. (페이지 상한을 두어 느려지지 않게 합니다.)
 */
async function scanRoleMembers(
  gid: number,
  rid: number,
  rank: number | undefined,
  limit: number,
  maxPages: number,
): Promise<{ members: RoleMember[]; complete: boolean }> {
  const collected: ParsedRoleMember[] = [];
  let byRankFallback: ParsedRoleMember[] = [];
  let cursor: string | null = null;
  let complete = true;
  for (let page = 0; page < maxPages; page += 1) {
    const query: string = `${GROUPS}/v1/groups/${gid}/users?limit=100&sortOrder=Asc${
      cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''
    }`;
    const payload: { data?: RawRoleMember[]; nextPageCursor?: string | null } = await requestJson(query);

    for (const raw of arrayData<RawRoleMember>(payload)) {
      const parsed = parseRoleMember(raw);
      if (!parsed) continue;
      if (Number.isFinite(parsed.roleId) && parsed.roleId === rid) collected.push(parsed);
      else if (rank !== undefined && parsed.roleRank === rank) byRankFallback.push(parsed);
    }

    if (collected.length >= limit) {
      complete = false;
      break;
    }

    cursor = payload.nextPageCursor ?? null;
    if (!cursor) break;
    if (page === maxPages - 1) complete = false;
  }

  // 역할 ID 로 하나도 못 찾았고 직급 번호가 일치하는 멤버가 있으면 그쪽을 씁니다.
  // (그룹 개편 후 역할 ID 가 달라졌을 때를 위한 안전장치)
  const chosen = collected.length ? collected : byRankFallback;

  return { members: toRoleMembers(chosen, limit), complete };
}

/**
 * 특정 직급(역할)에 속한 멤버 목록.
 *
 * 1) 공개 API 의 `roleId` 필터가 실제로 동작하면 그대로 사용 (가장 빠름)
 * 2) Open Cloud 멤버십 필터 (API 키가 있을 때, 정확함)
 * 3) 공개 API 를 커서로 넘기며 role 정보로 직접 필터링
 */
export async function listRoleMembers(
  groupId: number,
  roleId: number,
  limit = 20,
  roleRank?: number,
): Promise<{ members: RoleMember[]; complete: boolean }> {
  const gid = assertGroupId(groupId);
  const rid = assertRoleId(roleId);
  const count = Math.min(100, Math.max(1, Math.trunc(limit) || 20));
  const rank = Number.isFinite(roleRank) ? Math.trunc(roleRank as number) : undefined;

  // 1) 서버가 roleId 필터를 지켜 주는지 먼저 확인합니다.
  try {
    const payload = await requestJson<{ data?: RawRoleMember[] }>(
      `${GROUPS}/v1/groups/${gid}/users?roleId=${rid}&limit=${pageSize(count)}&sortOrder=Asc`,
    );
    const parsed = arrayData(payload)
      .map(parseRoleMember)
      .filter((entry): entry is ParsedRoleMember => Boolean(entry));

    const filterHonored = parsed.length > 0 && parsed.every((entry) => entry.roleId === rid);
    if (filterHonored) return { members: toRoleMembers(parsed, count), complete: parsed.length < count };
  } catch {
    // 아래 단계로 넘어갑니다.
  }

  // 2) Open Cloud 필터
  try {
    const cloud = await cloudRoleMembers(gid, rid, count);
    if (cloud?.length) return { members: cloud, complete: cloud.length < count };
  } catch {
    // 아래 단계로 넘어갑니다.
  }

  // 3) 직접 스캔 (4,000명 규모 그룹에서도 15페이지 = 1,500명까지 확인)
  return scanRoleMembers(gid, rid, rank, count, 15);
}

/** 특정 직급(역할)에 속한 멤버 목록 (간단 버전) */
export async function getRoleMembers(
  groupId: number,
  roleId: number,
  limit = 20,
  roleRank?: number,
): Promise<RoleMember[]> {
  const result = await listRoleMembers(groupId, roleId, limit, roleRank);
  return result.members;
}

export async function searchGroups(
  keyword: string,
  limit = 5,
): Promise<{ id: number; name: string; memberCount: number; description: string }[]> {
  const trimmed = String(keyword ?? '').trim();
  if (!trimmed) return [];

  const count = Math.max(1, Math.trunc(limit) || 5);
  const payload = await requestJson<{
    data?: { id?: number; name?: string; memberCount?: number; description?: string }[];
  }>(`${GROUPS}/v1/groups/search?keyword=${encodeURIComponent(trimmed)}&limit=${pageSize(count)}`);

  return arrayData(payload)
    .slice(0, count)
    .map((group) => ({
      id: Number(group.id ?? 0),
      name: String(group.name ?? ''),
      memberCount: Number(group.memberCount ?? 0),
      description: String(group.description ?? ''),
    }));
}

export async function getGroupGames(
  groupId: number,
): Promise<{ id: number; name: string; placeId?: number }[]> {
  try {
    const payload = await requestJson<{
      data?: { id?: number; name?: string; rootPlace?: { id?: number } }[];
    }>(`${GAMES}/v2/groups/${assertGroupId(groupId)}/games?accessFilter=Public&limit=10&sortOrder=Asc`);

    return arrayData(payload).map((game) => ({
      id: Number(game.id ?? 0),
      name: String(game.name ?? ''),
      placeId: game.rootPlace?.id ? Number(game.rootPlace.id) : undefined,
    }));
  } catch {
    return [];
  }
}
