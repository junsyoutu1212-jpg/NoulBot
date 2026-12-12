import { randomInt } from 'node:crypto';

import { describeError, getUser, resolveUser, type RobloxUser } from './roblox';
import * as store from './store';

/**
 * 인증 흐름 공용 로직
 * - 코드 발급(issueCode) / 코드 확인(confirmCode)
 * - 블랙리스트·부계정 차단 검사
 */

export const CODE_TTL_MS = 10 * 60 * 1000;

const CODE_PREFIX = 'NOUL-';
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 6;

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

/** 인증 코드를 발급합니다. */
export async function issueCode(
  discordId: string,
  username: string,
  guildId?: string,
): Promise<IssueOutcome> {
  let user: RobloxUser;

  try {
    user = await resolveUser(username);
  } catch (error) {
    return { ok: false, message: describeError(error) };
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
export async function confirmCode(discordId: string): Promise<ConfirmOutcome> {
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

  if (!(user.description ?? '').includes(pending.code)) {
    const expiresAt = Math.floor(pending.expiresAt / 1000);
    return {
      ok: false,
      message: `프로필 소개에서 코드 \`${pending.code}\` 를 찾지 못했습니다.\n코드를 저장했는지 확인한 뒤 다시 실행해 주세요. (만료: <t:${expiresAt}:R>)`,
    };
  }

  store.setVerified(discordId, user.id, user.name);
  return { ok: true, user, code: pending.code };
}
