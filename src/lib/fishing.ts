/**
 * 낚시 수집품 표
 *
 * `/낚시` 가 이 표에서 하나를 뽑고, `/도감` 이 표를 기준으로 모은 것을 보여 줍니다.
 * 무게(weight)의 합이 100 이 되도록 맞춰 두어 확률을 읽기 쉽게 했습니다.
 */

export type Rarity = '일반' | '희귀' | '영웅' | '전설';

export interface Fish {
  id: string;
  name: string;
  emoji: string;
  rarity: Rarity;
  /** 뽑힐 확률 (%) */
  weight: number;
  /** 낚았을 때 받는 포인트 */
  points: number;
}

export const FISH_TABLE: readonly Fish[] = [
  { id: 'minnow', name: '피라미', emoji: '🐟', rarity: '일반', weight: 26, points: 10 },
  { id: 'carp', name: '잉어', emoji: '🐠', rarity: '일반', weight: 20, points: 20 },
  { id: 'boot', name: '낡은 장화', emoji: '🥾', rarity: '일반', weight: 12, points: 5 },
  { id: 'trash', name: '캔', emoji: '🥫', rarity: '일반', weight: 10, points: 5 },
  { id: 'mackerel', name: '고등어', emoji: '🐟', rarity: '일반', weight: 10, points: 30 },
  { id: 'salmon', name: '연어', emoji: '🐡', rarity: '희귀', weight: 8, points: 80 },
  { id: 'eel', name: '민물장어', emoji: '🦈', rarity: '희귀', weight: 6, points: 120 },
  { id: 'sturgeon', name: '철갑상어', emoji: '🐋', rarity: '영웅', weight: 4, points: 300 },
  { id: 'goldfish', name: '황금 잉어', emoji: '🐠', rarity: '영웅', weight: 2.5, points: 500 },
  { id: 'coelacanth', name: '실러캔스', emoji: '🐳', rarity: '전설', weight: 1, points: 1_000 },
  { id: 'crownfish', name: '왕관 물고기', emoji: '👑', rarity: '전설', weight: 0.5, points: 2_000 },
];

/** 희귀도별 색 (임베드·도감 표시용) */
export const RARITY_LABELS: Record<Rarity, string> = {
  일반: '⚪ 일반',
  희귀: '🔵 희귀',
  영웅: '🟣 영웅',
  전설: '🟡 전설',
};

export function findFish(id: string): Fish | null {
  const key = String(id ?? '').trim();
  return FISH_TABLE.find((fish) => fish.id === key) ?? null;
}

/**
 * 무작위로 하나를 뽑습니다.
 * `random` 은 0 이상 1 미만의 값을 돌려주는 함수(기본 Math.random)이며,
 * 테스트에서는 고정값을 넣어 결과를 예측할 수 있습니다.
 */
export function rollFish(random: () => number = Math.random): Fish {
  const total = FISH_TABLE.reduce((sum, fish) => sum + fish.weight, 0);
  const roll = Math.max(0, Math.min(0.999999, Number(random()) || 0)) * total;

  let cumulative = 0;
  for (const fish of FISH_TABLE) {
    cumulative += fish.weight;
    if (roll < cumulative) return fish;
  }

  return FISH_TABLE[0]!;
}

/** 도감 표시 순서 (희귀도 높은 순, 같으면 이름순) */
export function sortedFish(): Fish[] {
  const order: Record<Rarity, number> = { 전설: 0, 영웅: 1, 희귀: 2, 일반: 3 };
  return [...FISH_TABLE].sort((a, b) => order[a.rarity] - order[b.rarity] || a.name.localeCompare(b.name, 'ko'));
}
