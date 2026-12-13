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

/**
 * 보상·베팅 등 포인트 계산에 쓰는 안전 한도.
 * JSON 숫자는 2^53 이상에서 정밀도를 잃으므로 그보다 훨씬 낮게 잡습니다.
 */
export const MAX_POINTS = 1_000_000_000_000;

/** 디스코드 슬래시 명령어 옵션 최대 길이 */
export const MAX_NAME_LENGTH = 20;

/**
 * 날짜 경계를 계산할 때 쓰는 시간대.
 * 기본값은 한국 시간이라 자정(00:00 KST)에 출석·베팅 한도가 초기화됩니다.
 * 서버가 UTC 로 돌아도 사용자 기준 날짜가 유지됩니다.
 */
export const BOT_TIME_ZONE = process.env.BOT_TIME_ZONE?.trim() || 'Asia/Seoul';

const dayFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: BOT_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** 긴 문자열을 임베드 한도에 맞게 자릅니다. (빈 값은 '-') */
export function truncate(text: string | undefined | null, max = MAX_FIELD): string {
  if (text === undefined || text === null) return '-';
  const value = String(text);
  if (!value) return '-';

  const limit = Number.isFinite(max) ? Math.max(1, Math.floor(max)) : MAX_FIELD;
  if (value.length <= limit) return value;
  if (limit === 1) return '…';
  return `${value.slice(0, limit - 1)}…`;
}

/** 숫자를 한국어 형식으로 표시합니다. (NaN·Infinity 는 0) */
export function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return '0';
  return Math.trunc(value).toLocaleString('ko-KR');
}

function toUnixSeconds(date: Date | number): number | null {
  const milliseconds = typeof date === 'number' ? date : date.getTime();
  if (!Number.isFinite(milliseconds)) return null;
  return Math.floor(milliseconds / 1000);
}

/** 디스코드 상대 시간 표기 (`<t:...:R>`) */
export function relativeTime(date: Date | number): string {
  return discordTime(date, 'R');
}

/** 디스코드 절대 시간 표기 (`<t:...:t>`) */
export function shortTime(date: Date | number): string {
  return discordTime(date, 't');
}

/** 디스코드 시각 표기. 잘못된 날짜는 '-' 로 돌려줍니다. */
export function discordTime(
  date: Date | number | string,
  style: 't' | 'T' | 'd' | 'D' | 'f' | 'F' | 'R' = 'f',
): string {
  const value = typeof date === 'string' ? new Date(date) : date;
  const seconds =
    typeof value === 'number' ? (Number.isFinite(value) ? Math.floor(value / 1000) : null) : toUnixSeconds(value);
  return seconds === null ? '-' : `<t:${seconds}:${style}>`;
}

/**
 * `YYYY-MM-DD` 형식의 날짜 키를 돌려줍니다.
 *
 * `toISOString()` 은 UTC 기준이라 한국 시간 오전 9시에 날짜가 바뀌어 버립니다.
 * 출석·연속 출석·하루 베팅 한도는 사용자가 사는 시간대의 자정에 초기화되어야 하므로
 * `BOT_TIME_ZONE`(기본 Asia/Seoul) 기준 달력 날짜를 사용합니다.
 */
export function todayKey(now: Date = new Date()): string {
  if (!(now instanceof Date) || Number.isNaN(now.getTime())) {
    throw new TypeError('todayKey: 유효한 Date 가 필요합니다.');
  }
  return dayFormatter.format(now);
}

/** 현재 시간대 기준 연도 (기념일 주년 계산용) */
export function currentYear(now: Date = new Date()): number {
  return Number(todayKey(now).slice(0, 4));
}

/**
 * 주차 키 (`YYYY-Www`) 를 돌려줍니다. ISO 8601 방식(월요일 시작)입니다.
 * 주간 활동 순위가 주가 바뀔 때 초기화되도록 하는 기준입니다.
 */
export function weekKey(now: Date = new Date()): string {
  const key = todayKey(now);
  const [year, month, day] = key.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));

  // 목요일 기준으로 다시 계산하면 ISO 주차의 연도 경계가 맞습니다.
  const dayNumber = date.getUTCDay() || 7; // 일요일=7
  date.setUTCDate(date.getUTCDate() + 4 - dayNumber);
  const isoYear = date.getUTCFullYear();
  const yearStart = Date.UTC(isoYear, 0, 1);
  const week = Math.ceil(((date.getTime() - yearStart) / 86_400_000 + 1) / 7);

  return `${isoYear}-W${String(week).padStart(2, '0')}`;
}

/**
 * 월/일이 실제 달력에 존재하는지 확인합니다.
 * (예: 2월 31일, 13월 1일 같은 값이 조용히 다음 달로 넘어가는 것을 막습니다.)
 */
export function isValidMonthDay(month: number, day: number): boolean {
  if (!Number.isInteger(month) || !Number.isInteger(day)) return false;
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;

  // 윤년(2024)을 기준으로 하면 2월 29일까지 허용됩니다.
  const probe = new Date(Date.UTC(2024, month - 1, day));
  return probe.getUTCMonth() === month - 1 && probe.getUTCDate() === day;
}

/** `YYYY-MM-DD` 키를 하루 더한 키로 바꿉니다. (시간대 영향 없음) */
export function addDaysToKey(key: string, days: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (!match) return key;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return date.toISOString().slice(0, 10);
}
