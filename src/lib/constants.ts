/** 임베드 색상 */
export const COLORS = {
  primary: 0x5865f2,
  success: 0x57f287,
  warning: 0xfee75c,
  danger: 0xed4245,
  info: 0x00a2ff,
  economy: 0xf1c40f,
  fun: 0xeb459e,
  security: 0x992d22,
} as const;

/** 임베드 필드 값 최대 길이 */
export const MAX_FIELD = 1024;

/** 임베드 설명 최대 길이 */
export const MAX_DESCRIPTION = 4096;

export function truncate(text: string | undefined | null, max = MAX_FIELD): string {
  if (!text) return '-';
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

export function formatNumber(value: number): string {
  return value.toLocaleString('ko-KR');
}

/** 디스코드 상대 시간 표기 */
export function relativeTime(date: Date | number): string {
  const seconds = Math.floor((typeof date === 'number' ? date : date.getTime()) / 1000);
  return `<t:${seconds}:R>`;
}

/** 디스코드 절대 시간 표기 */
export function shortTime(date: Date | number): string {
  const seconds = Math.floor((typeof date === 'number' ? date : date.getTime()) / 1000);
  return `<t:${seconds}:t>`;
}

export function todayKey(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}
