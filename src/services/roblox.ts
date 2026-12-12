import noblox from 'noblox.js';

/**
 * noblox.js 래퍼 + 로블록스 공개 API 도우미
 * 명령어 파일은 되도록 이 모듈만 사용해서 로블록스에 접근합니다.
 */

export class RobloxError extends Error {
  constructor(message: string, readonly original?: unknown) {
    super(message);
    this.name = 'RobloxError';
  }
}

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

  if (/ENOTFOUND|EAI_AGAIN|ETIMEDOUT|ECONNRESET|ECONNREFUSED|socket hang up|network/i.test(message)) {
    return '로블록스 서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.';
  }
  if (/InvalidCookie|401|Unauthorized|NotLoggedIn/i.test(message)) {
    return '로블록스 봇 계정 쿠키가 만료되었거나 권한이 없습니다. `.env` 의 `ROBLOX_COOKIE` 를 갱신해 주세요.';
  }
  if (/429|TooManyRequests|rate limit/i.test(message)) {
    return '로블록스 요청 한도에 걸렸습니다. 잠시 후 다시 시도해 주세요.';
  }
  if (/403|Forbidden|not authorized|Insufficient/i.test(message)) {
    return '로블록스 쪽 권한이 부족합니다. 봇 계정의 그룹 권한(멤버 관리·직급)을 확인해 주세요.';
  }
  if (/404|not found|does not exist/i.test(message)) {
    return '로블록스에서 대상을 찾지 못했습니다. 닉네임이나 ID 를 확인해 주세요.';
  }
  if (/^5\d\d\b|Internal Server Error|Service Unavailable|Bad Gateway/i.test(message)) {
    return '로블록스 서버에 일시적인 문제가 있습니다. 잠시 후 다시 시도해 주세요.';
  }

  return message.slice(0, 300) || '알 수 없는 로블록스 오류입니다.';
}

/** 로블록스 ID 는 1 이상의 안전한 정수여야 합니다. */
function assertUserId(userId: number): number {
  if (!Number.isSafeInteger(userId) || userId <= 0) {
    throw new RobloxError('로블록스 ID 가 올바르지 않습니다.');
  }
  return userId;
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
    const resolved = await noblox.getIdFromUsername(trimmed);
    userId = resolved || null;
  }

  if (!userId) {
    throw new RobloxError(`로블록스 닉네임 \`${trimmed}\` 을(를) 찾지 못했습니다.`);
  }

  return getUser(userId);
}

export async function getUser(userId: number): Promise<RobloxUser> {
  const info = await noblox.getUserInfo(assertUserId(userId));
  return {
    id: info.id,
    name: info.name,
    displayName: info.displayName,
    description: info.description ?? '',
    created: info.created,
    isBanned: info.isBanned,
    hasVerifiedBadge: info.hasVerifiedBadge,
  };
}

/** 아바타 이미지 URL (아직 생성 중이거나 없으면 null) */
export async function getAvatarImage(userId: number): Promise<string | null> {
  const result = await noblox.getPlayerThumbnail(assertUserId(userId), '420x420', 'png', false, 'body');
  const entry = Array.isArray(result) ? result[0] : result;
  const url = entry?.imageUrl;

  if (!url || entry?.state === 'Pending' || entry?.state === 'Blocked') {
    return null;
  }

  return /^https?:\/\//i.test(url) ? url : null;
}

export interface WearingItem {
  id: number;
  name: string;
  type: string;
}

export async function getWearingItems(userId: number): Promise<WearingItem[]> {
  const avatar = await noblox.getAvatar(userId);
  return (avatar.assets ?? []).map((asset) => ({
    id: asset.id,
    name: asset.name,
    type: asset.assetType?.name ?? '기타',
  }));
}

export async function getFriends(userId: number): Promise<{ id: number; name: string }[]> {
  const friends = await noblox.getFriends(userId);
  return (friends.data ?? []).map((friend) => ({ id: friend.id, name: friend.name }));
}

export interface UserGroup {
  id: number;
  name: string;
  role: string;
  rank: number;
  memberCount: number;
}

export async function getUserGroups(userId: number): Promise<UserGroup[]> {
  const groups = await noblox.getGroups(userId);
  return (groups ?? []).map((group) => ({
    id: group.Id,
    name: group.Name,
    role: group.Role,
    rank: group.Rank,
    memberCount: group.MemberCount,
  }));
}

export async function getBadges(userId: number, limit = 10): Promise<{ id: number; name: string }[]> {
  const count = Math.min(100, Math.max(1, Math.trunc(limit) || 10));
  const badges = await noblox.getPlayerBadges(assertUserId(userId), count);
  return (badges ?? []).map((badge) => ({ id: badge.id, name: badge.name }));
}

export async function getNameHistory(userId: number, limit = 10): Promise<string[]> {
  const count = Math.min(100, Math.max(1, Math.trunc(limit) || 10));
  const history = await noblox.getUsernameHistory(assertUserId(userId), count as never);
  return (history ?? []).map((entry) => entry.name);
}

export interface InventorySummary {
  visible: boolean;
  count: number;
  items: { id: number; name: string; type: string }[];
}

export async function getInventorySummary(userId: number): Promise<InventorySummary> {
  try {
    const items = await noblox.getInventory(userId, ['Hat', 'Face', 'Gear'], 'Asc', 15);
    return {
      visible: true,
      count: items.length,
      items: items.map((item) => ({ id: item.assetId, name: item.name, type: 'asset' })),
    };
  } catch {
    return { visible: false, count: 0, items: [] };
  }
}

const PRESENCE_LABELS: Record<number, string> = {
  0: '오프라인',
  1: '온라인 (웹)',
  2: '게임 플레이 중',
  3: '스튜디오 작업 중',
};

export async function getPresence(userId: number): Promise<RobloxPresence> {
  const result = await noblox.getPresences([userId]);
  const presence = result.userPresences?.[0];
  if (!presence) return { label: '알 수 없음' };

  const type = Number(presence.userPresenceType ?? 0);
  return {
    label: PRESENCE_LABELS[type] ?? '알 수 없음',
    lastOnline: presence.lastOnline,
    location: presence.lastLocation,
  };
}

/* ------------------------------------------------------------------- 그룹 */

export async function getGroupInfo(groupId: number): Promise<RobloxGroupInfo> {
  const group = await noblox.getGroup(groupId);
  return {
    id: group.id,
    name: group.name,
    description: group.description ?? '',
    memberCount: group.memberCount,
    ownerName: group.owner?.username ?? '알 수 없음',
  };
}

export async function getGroupRoles(groupId: number): Promise<RobloxGroupRole[]> {
  const roles = await noblox.getRoles(groupId);
  return (roles ?? []).map((role) => ({
    id: role.id,
    name: role.name,
    rank: role.rank,
    memberCount: role.memberCount,
  }));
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
      const byRank = roles.find((role) => role.rank === numeric);
      if (byRank) return byRank;
    }
  }

  const lowered = trimmed.toLowerCase();
  return roles.find((role) => role.name.trim().toLowerCase() === lowered) ?? null;
}

export async function getRankInGroup(groupId: number, userId: number): Promise<number> {
  return noblox.getRankInGroup(assertUserId(groupId), assertUserId(userId));
}

export async function setRank(groupId: number, userId: number, rank: number): Promise<void> {
  await noblox.setRank(assertUserId(groupId), assertUserId(userId), assertRank(rank));
}

export async function promote(groupId: number, userId: number): Promise<void> {
  await noblox.promote(assertUserId(groupId), assertUserId(userId));
}

export async function demote(groupId: number, userId: number): Promise<void> {
  await noblox.demote(assertUserId(groupId), assertUserId(userId));
}

export async function exile(groupId: number, userId: number): Promise<void> {
  await noblox.exile(assertUserId(groupId), assertUserId(userId));
}

export interface JoinRequest {
  userId: number;
  username: string;
}

export async function getJoinRequests(groupId: number, limit = 20): Promise<JoinRequest[]> {
  const count = Math.min(100, Math.max(1, Math.trunc(limit) || 20));
  const page = await noblox.getJoinRequests(assertUserId(groupId), 'Asc', count as never);
  return (page.data ?? []).map((request) => ({
    userId: request.requester.userId,
    username: request.requester.username,
  }));
}



export async function getGroupFunds(groupId: number): Promise<number> {
  return noblox.getGroupFunds(groupId);
}

export interface AuditEntry {
  actionType: string;
  actorName: string;
  actorId: number;
  created: Date;
  description: string;
  raw: unknown;
}

export async function getAuditLogEntries(groupId: number, limit = 25): Promise<AuditEntry[]> {
  const count = Math.min(100, Math.max(1, Math.trunc(limit) || 25));
  const page = await noblox.getAuditLog(assertUserId(groupId), '', undefined, 'Desc', count as never);
  return (page.data ?? []).map((entry) => ({
    actionType: entry.actionType,
    actorName: entry.actor?.user?.username ?? '알 수 없음',
    actorId: entry.actor?.user?.userId ?? 0,
    created: entry.created ?? new Date(),
    description: stringifyDescription(entry.description),
    raw: entry.description,
  }));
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

/** 그룹에서의 직급 이름 (미가입이면 "Guest") */
export async function getRankName(groupId: number, userId: number): Promise<string> {
  return noblox.getRankNameInGroup(groupId, userId);
}

/** 특정 직급(역할)에 속한 멤버 목록 */
export async function getRoleMembers(
  groupId: number,
  roleId: number,
  limit = 20,
): Promise<RoleMember[]> {
  const count = Math.min(100, Math.max(1, Math.trunc(limit) || 20));
  const players = await noblox.getPlayers(assertUserId(groupId), assertRoleId(roleId), 'Asc', count);
  return (players ?? []).map((player) => ({
    userId: player.userId,
    username: player.username,
    displayName: player.displayName,
  }));
}

export async function searchGroups(keyword: string, limit = 5): Promise<
  { id: number; name: string; memberCount: number; description: string }[]
> {
  const groups = await noblox.searchGroups(keyword, true, limit);
  return (groups ?? []).map((group) => ({
    id: group.id,
    name: group.name,
    memberCount: group.memberCount,
    description: group.description ?? '',
  }));
}

export async function getGroupGames(
  groupId: number,
): Promise<{ id: number; name: string; placeId?: number }[]> {
  try {
    const games = await noblox.getGroupGames(groupId);
    return (games ?? []).map((game) => ({
      id: game.id,
      name: game.name,
      placeId: game.rootPlace?.id,
    }));
  } catch {
    return [];
  }
}
