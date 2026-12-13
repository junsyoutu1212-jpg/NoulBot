import { randomInt } from 'node:crypto';

import { describeError, getProfileAbout, getUser, resolveUser, type RobloxUser } from './roblox';
import * as store from './store';

/**
 * 인증 흐름 공용 로직
 * - 코드 발급(issueCode) / 코드 확인(confirmCode)
 * - 블랙리스트·부계정 차단 검사
 *
 * 코드를 발급할 때뿐 아니라 확인할 때도 블랙리스트/차단/부계정을 다시 검사합니다.
 * 발급과 확인 사이에 관리자가 제재를 걸었을 수도 있기 때문입니다.
 */

export const CODE_TTL_MS = 10 * 60 * 1000;

const CODE_PREFIX = 'NOUL-';
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 6;

/** 로블록스 닉네임 규칙 (영문·숫자·밑줄 3~20자) */
const ROBLOX_USERNAME = /^[A-Za-z0-9_]{3,20}$/;

export function generateCode(): string {
  let body = '';
  for (let i = 0; i < CODE_LENGTH; i += 1) {
    body += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  }
  return CODE_PREFIX + body;
}

export type IssueOutcome =
  | { ok: true; user: RobloxUser; code: string; expiresAt: number }
  | { ok: false; message: string };

/** 닉네임 입력을 검사합니다. (빈 값·너무 긴 값으로 API 를 부르지 않도록) */
export function normalizeUsername(input: unknown): string | null {
  const trimmed = String(input ?? '').trim().replace(/^@/, '');
  return ROBLOX_USERNAME.test(trimmed) ? trimmed : null;
}

/** 인증 코드를 발급합니다. */
export async function issueCode(
  discordId: string,
  username: string,
  guildId?: string,
): Promise<IssueOutcome> {
  if (!discordId || typeof discordId !== 'string') {
    return { ok: false, message: '사용자 정보를 확인하지 못했습니다. 다시 시도해 주세요.' };
  }

  const normalized = normalizeUsername(username);
  if (!normalized) {
    return {
      ok: false,
      message: '로블록스 닉네임은 영문·숫자·밑줄 3~20자로 입력해 주세요. (표시 이름이 아닌 @닉네임)',
    };
  }

  let user: RobloxUser;
  try {
    user = await resolveUser(normalized);
  } catch (error) {
    return { ok: false, message: describeError(error) };
  }

  if (!user.id || !user.name) {
    return { ok: false, message: '로블록스 계정 정보를 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.' };
  }

  if (user.isBanned) {
    return { ok: false, message: '차단된 로블록스 계정으로는 인증할 수 없습니다.' };
  }

  if (store.isBlacklisted(user.id)) {
    return { ok: false, message: '블랙리스트에 등록된 로블록스 계정입니다. 관리자에게 문의해 주세요.' };
  }

  if (guildId && store.getGuild(guildId).blockAltAccounts) {
    const existing = store.getVerifiedByRoblox(user.id);
    if (existing && existing.discordId !== discordId) {
      return {
        ok: false,
        message: `이 로블록스 계정은 이미 다른 디스코드 계정(<@${existing.discordId}>)에 연결되어 있습니다.`,
      };
    }
  }

  const code = generateCode();
  const expiresAt = Date.now() + CODE_TTL_MS;

  store.setPending({
    discordId,
    robloxId: user.id,
    robloxName: user.name,
    code,
    expiresAt,
  });

  return { ok: true, user, code, expiresAt };
}

export type ConfirmOutcome =
  | { ok: true; user: RobloxUser; code: string }
  | { ok: false; message: string };

/** 프로필 소개글의 코드를 확인하고 연결을 저장합니다. */
export async function confirmCode(discordId: string, guildId?: string): Promise<ConfirmOutcome> {
  const pending = store.getPending(discordId);

  if (!pending) {
    return {
      ok: false,
      message: '진행 중인 인증이 없습니다. 먼저 `/인증 시작 닉네임` 으로 코드를 발급받아 주세요.',
    };
  }

  let user: RobloxUser;
  try {
    user = await getUser(pending.robloxId);
  } catch (error) {
    return { ok: false, message: describeError(error) };
  }

  // 발급 후 계정이 정지되었거나 블랙리스트에 올랐을 수 있습니다.
  if (user.isBanned) {
    store.clearPending(discordId);
    return { ok: false, message: '차단된 로블록스 계정으로는 인증할 수 없습니다.' };
  }

  if (store.isBlacklisted(user.id)) {
    store.clearPending(discordId);
    return { ok: false, message: '블랙리스트에 등록된 로블록스 계정입니다. 관리자에게 문의해 주세요.' };
  }

  if (user.id !== pending.robloxId) {
    store.clearPending(discordId);
    return { ok: false, message: '인증 정보가 바뀌었습니다. `/인증 시작` 으로 다시 진행해 주세요.' };
  }

  const blockAlt = guildId ? store.getGuild(guildId).blockAltAccounts : true;
  if (blockAlt) {
    const existing = store.getVerifiedByRoblox(user.id);
    if (existing && existing.discordId !== discordId) {
      store.clearPending(discordId);
      return {
        ok: false,
        message: `이 로블록스 계정은 이미 다른 디스코드 계정(<@${existing.discordId}>)에 연결되어 있습니다.`,
      };
    }
  }

  // 프로필 소개(About)는 공개 API 가 비워 보내므로 Open Cloud 로 읽습니다.
  let about: { available: boolean; about: string };
  try {
    about = await getProfileAbout(pending.robloxId);
  } catch (error) {
    // 네트워크·서버 오류로 던져도 날것의 오류 대신 안내문을 보여 줍니다.
    return { ok: false, message: describeError(error) };
  }

  if (!about.available) {
    return {
      ok: false,
      message:
        '로블록스 프로필 소개(About)를 읽지 못했습니다.\n`ROBLOX_API_KEY` 에 `user.advanced:read` 스코프가 있는지, 프로필 소개의 공개 범위가 "모든 사용자"인지 확인해 주세요.',
    };
  }

  // 대소문자를 구분하지 않아, 코드를 소문자로 붙여 넣어도 인식합니다.
  const description = (about.about ?? '').toUpperCase();
  if (!description.includes(pending.code.toUpperCase())) {
    const expiresAt = Math.floor(pending.expiresAt / 1000);
    return {
      ok: false,
      message: `프로필 소개에서 코드 \`${pending.code}\` 를 찾지 못했습니다.\n코드를 저장했는지 확인한 뒤 다시 실행해 주세요. (만료: <t:${expiresAt}:R>)`,
    };
  }

  store.setVerified(discordId, user.id, user.name);
  return { ok: true, user, code: pending.code };
}
