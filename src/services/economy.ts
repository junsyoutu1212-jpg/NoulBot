import { MAX_POINTS } from '../lib/constants';
import * as store from './store';

/**
 * 포인트 경제 도우미
 * - 모든 베팅(동전/주사위/슬롯/블랙잭)은 이 모듈을 거쳐 하루 한도를 지킵니다.
 * - 포인트 증감은 반드시 store 의 검증된 함수(addPoints/spendPoints)를 통합니다.
 */

/** 한 번에 걸 수 있는 최대 베팅 (명령어 옵션 상한과 같은 값) */
export const MAX_BET = 100_000;

/** 상점 아이템 가격의 현실적인 상한 (잘못된 설정으로 포인트가 새는 것을 방지) */
const MAX_ITEM_PRICE = 1_000_000_000;

export interface BetResult {
  ok: boolean;
  message?: string;
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0;
}

/** 베팅 금액을 검사하고 차감합니다. */
export function placeBet(guildId: string, userId: string, amount: number): BetResult {
  if (!isPositiveInteger(amount)) {
    return { ok: false, message: '베팅 금액은 1 이상의 정수여야 합니다.' };
  }

  if (amount > MAX_BET) {
    return { ok: false, message: `한 번에 최대 ${MAX_BET.toLocaleString('ko-KR')}P 까지 걸 수 있습니다.` };
  }

  const { antiAbuse } = store.getGuild(guildId);
  const limit = Number.isFinite(antiAbuse.betDailyLimit) ? Math.max(0, Math.trunc(antiAbuse.betDailyLimit)) : 0;
  const used = store.getBetTotal(guildId, userId);

  if (limit > 0 && used + amount > limit) {
    return {
      ok: false,
      message: `오늘 베팅 한도(${limit.toLocaleString('ko-KR')}P)를 넘습니다. (사용 ${used.toLocaleString('ko-KR')}P)`,
    };
  }

  if (!store.spendPoints(guildId, userId, amount)) {
    return { ok: false, message: '포인트가 부족합니다. `/지갑` 으로 잔액을 확인해 주세요.' };
  }

  store.addBetTotal(guildId, userId, amount);
  return { ok: true };
}

/** 베팅 결과로 포인트를 지급하고 지급 후 잔액을 돌려줍니다. */
export function payout(guildId: string, userId: string, amount: number): number {
  if (!Number.isFinite(amount) || amount <= 0) return store.getWallet(guildId, userId).points;

  const reward = Math.min(MAX_POINTS, Math.floor(amount));
  if (reward <= 0) return store.getWallet(guildId, userId).points;

  return store.addPoints(guildId, userId, reward).points;
}

/** 아이템을 하나 사용(소모)합니다. */
export function consumeItem(guildId: string, userId: string, itemId: string): boolean {
  if (typeof itemId !== 'string' || !itemId) return false;

  const wallet = store.getWallet(guildId, userId);
  const count = wallet.inventory[itemId] ?? 0;
  if (!Number.isInteger(count) || count <= 0) return false;

  if (count === 1) delete wallet.inventory[itemId];
  else wallet.inventory[itemId] = count - 1;

  store.saveWallet(wallet, guildId);
  return true;
}

/** 아이템 개수 (없으면 0) */
export function itemCount(guildId: string, userId: string, itemId: string): number {
  const count = store.getWallet(guildId, userId).inventory[itemId] ?? 0;
  return Number.isInteger(count) && count > 0 ? count : 0;
}

/**
 * 상점에서 아이템을 구매합니다.
 *
 * 가격은 저장된 설정에서 오기 때문에, 음수·NaN·소수 가격이면
 * 구매 대신 포인트가 늘어나는 사고가 날 수 있습니다. 반드시 검증합니다.
 */
export function buyItem(
  guildId: string,
  userId: string,
  itemId: string,
): { ok: boolean; message: string; title?: string; roleId?: string } {
  if (typeof itemId !== 'string' || !itemId.trim()) {
    return { ok: false, message: '아이템 ID 를 입력해 주세요.' };
  }

  const item = store.getShopItem(guildId, itemId.trim());
  if (!item) return { ok: false, message: '상점에 없는 아이템입니다.' };

  const price = item.price;
  if (!Number.isInteger(price) || price < 0 || price > MAX_ITEM_PRICE) {
    console.error(`[상점] 올바르지 않은 가격 설정: ${item.id} = ${String(price)}`);
    return { ok: false, message: '이 상품의 가격 설정이 올바르지 않습니다. 관리자에게 문의해 주세요.' };
  }

  if (item.type === 'role' && !item.roleId) {
    return { ok: false, message: '이 상품은 지급할 역할이 설정되지 않았습니다.' };
  }

  const wallet = store.getWallet(guildId, userId);

  if (item.type === 'title') {
    const pool = (item.titles?.length ? item.titles : ['새로운 칭호']).filter(
      (title): title is string => typeof title === 'string' && Boolean(title),
    );
    const available = pool.filter((title) => !wallet.titles.includes(title));

    // 모든 칭호를 이미 가졌다면 포인트를 차감하기 전에 알려 줍니다.
    if (pool.length > 0 && available.length === 0) {
      return { ok: false, message: '이미 이 상품의 모든 칭호를 가지고 있습니다.' };
    }

    if (price > 0 && !store.spendPoints(guildId, userId, price)) {
      return { ok: false, message: `포인트가 부족합니다. (필요: ${price.toLocaleString('ko-KR')}P)` };
    }

    const title = available[Math.floor(Math.random() * available.length)] ?? '새로운 칭호';
    const updated = store.getWallet(guildId, userId);
    if (!updated.titles.includes(title)) updated.titles.push(title);
    updated.equippedTitle = title;
    store.saveWallet(updated, guildId);

    return { ok: true, message: `칭호 **${title}** 을(를) 얻었습니다.`, title };
  }

  if (price > 0 && !store.spendPoints(guildId, userId, price)) {
    return { ok: false, message: `포인트가 부족합니다. (필요: ${price.toLocaleString('ko-KR')}P)` };
  }

  const updated = store.getWallet(guildId, userId);
  updated.inventory[item.id] = (updated.inventory[item.id] ?? 0) + 1;
  store.saveWallet(updated, guildId);

  return {
    ok: true,
    message: `**${item.name}** 을(를) 가방에 넣었습니다. (\`/가방\` 으로 확인)`,
    ...(item.type === 'role' && item.roleId ? { roleId: item.roleId } : {}),
  };
}
