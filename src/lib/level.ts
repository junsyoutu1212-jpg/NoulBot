/**
 * 활동 경험치와 레벨 계산
 *
 * 채팅·출석·미니게임으로 쌓인 경험치(xp)를 레벨로 바꿉니다.
 * 레벨 L 에 도달하는 데 필요한 누적 경험치는 `50 * (L-1) * L` 입니다.
 * (1→0, 2→100, 3→300, 4→600, 5→1,000 …)
 *
 * 계산은 전부 순수 함수라 테스트에서 쉽게 검증할 수 있습니다.
 */

export const MAX_LEVEL = 100;

/** 레벨에 도달하는 데 필요한 누적 경험치 */
export function xpForLevel(level: number): number {
  const target = Math.trunc(level);
  if (!Number.isFinite(target) || target <= 1) return 0;
  const capped = Math.min(MAX_LEVEL, target);
  return 50 * (capped - 1) * capped;
}

/** 경험치로 현재 레벨을 구합니다. (1 ~ MAX_LEVEL) */
export function levelFromXp(xp: number): number {
  const value = Number.isFinite(xp) ? Math.max(0, Math.floor(xp)) : 0;

  let level = 1;
  while (level < MAX_LEVEL && value >= xpForLevel(level + 1)) {
    level += 1;
  }
  return level;
}

export interface LevelProgress {
  level: number;
  /** 현재 레벨에서 쌓은 경험치 */
  current: number;
  /** 다음 레벨까지 필요한 경험치 (최고 레벨이면 0) */
  needed: number;
  /** 진행률 0~100 */
  percent: number;
  /** 다음 레벨에 필요한 총 경험치 (최고 레벨이면 현재 값) */
  nextTotal: number;
  isMax: boolean;
}

/** 레벨 진행 상황 */
export function levelProgress(xp: number): LevelProgress {
  const value = Number.isFinite(xp) ? Math.max(0, Math.floor(xp)) : 0;
  const level = levelFromXp(value);
  const isMax = level >= MAX_LEVEL;

  const floor = xpForLevel(level);
  const ceiling = isMax ? floor : xpForLevel(level + 1);
  const needed = isMax ? 0 : ceiling - floor;
  const current = Math.min(needed || Number.MAX_SAFE_INTEGER, value - floor);

  return {
    level,
    current,
    needed,
    percent: isMax || needed <= 0 ? 100 : Math.min(100, Math.max(0, Math.round((current / needed) * 100))),
    nextTotal: isMax ? value : ceiling,
    isMax,
  };
}
