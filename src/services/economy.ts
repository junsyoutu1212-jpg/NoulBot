import * as store from './store';

/**
 * 포인트 경제 도우미
 * - 모든 베팅(동전/주사위/슬롯/블랙잭)은 이 모듈을 거쳐 하루 한도를 지킵니다.
 */

export interface BetResult {
  ok: boolean;
  message?: string;
}

/** 베팅 금액을 검사하고 차감합니다. */
export function placeBet(guildId: string, userId: string, amount: number): BetResult {
  if (!Number.isInteger(amount) || amount <= 0) {
    return { ok: false, message: '베팅 금액은 1 이상의 정수여야 합니다.' };
  }

  const { antiAbuse } = store.getGuild(guildId);
  const limit = antiAbuse.betDailyLimit;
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

/** 베팅 결과로 포인트를 지급합니다. */
export function payout(guildId: string, userId: string, amount: number): number {
  if (amount <= 0) return 0;
  return store.addPoints(guildId, userId, amount).points;
}

/** 아이템을 하나 사용(소모)합니다. */
export function consumeItem(guildId: string, userId: string, itemId: string): boolean {
  const wallet = store.getWallet(guildId, userId);
  const count = wallet.inventory[itemId] ?? 0;
  if (count <= 0) return false;

  wallet.inventory[itemId] = count - 1;
  if (wallet.inventory[itemId] === 0) delete wallet.inventory[itemId];
  store.saveWallet(wallet, guildId);
  return true;
}

/** 상점에서 아이템을 구매합니다. */
export function buyItem(
  guildId: string,
  userId: string,
  itemId: string,
): { ok: boolean; message: string; title?: string } {
  const item = store.getShopItem(guildId, itemId);
  if (!item) return { ok: false, message: '상점에 없는 아이템입니다.' };

  if (!store.spendPoints(guildId, userId, item.price)) {
    return { ok: false, message: `포인트가 부족합니다. (필요: ${item.price.toLocaleString('ko-KR')}P)` };
  }

  const wallet = store.getWallet(guildId, userId);

  if (item.type === 'title') {
    const pool = item.titles?.length ? item.titles : ['새로운 칭호'];
    const title = pool[Math.floor(Math.random() * pool.length)] ?? '새로운 칭호';
    if (!wallet.titles.includes(title)) wallet.titles.push(title);
    wallet.equippedTitle = title;
    store.saveWallet(wallet, guildId);
    return { ok: true, message: `칭호 **${title}** 을(를) 얻었습니다.`, title };
  }

  wallet.inventory[item.id] = (wallet.inventory[item.id] ?? 0) + 1;
  store.saveWallet(wallet, guildId);
  return { ok: true, message: `**${item.name}** 을(를) 가방에 넣었습니다. (\`/가방\` 으로 확인)` };
}
