import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  addDaysToKey,
  BOT_TIME_ZONE,
  COLORS,
  currentYear,
  discordTime,
  formatNumber,
  isValidMonthDay,
  MAX_DESCRIPTION,
  relativeTime,
  shortTime,
  todayKey,
  truncate,
} from '../../src/lib/constants';

describe('truncate', () => {
  test('빈 값은 -', () => {
    assert.equal(truncate(null), '-');
    assert.equal(truncate(undefined), '-');
    assert.equal(truncate(''), '-');
  });

  test('한도 이하면 그대로', () => {
    assert.equal(truncate('안녕하세요', 10), '안녕하세요');
    assert.equal(truncate('12345', 5), '12345');
  });

  test('한도를 넘으면 말줄임표를 붙여 자른다', () => {
    const result = truncate('가나다라마바사', 5);
    assert.equal(result, '가나다라…');
    assert.equal(result.length, 5);
  });

  test('한도가 1 이면 말줄임표만', () => {
    assert.equal(truncate('abc', 1), '…');
  });

  test('이상한 한도는 기본값으로 처리한다', () => {
    assert.equal(truncate('abc', Number.NaN), 'abc');
    assert.equal(truncate('abc', -5), '…');
  });

  test('숫자도 문자열로 바꾼다', () => {
    assert.equal(truncate(123 as never), '123');
  });

  test('기본 한도는 임베드 필드 길이', () => {
    const long = 'a'.repeat(2000);
    assert.equal(truncate(long).length, 1024);
  });
});

describe('formatNumber', () => {
  test('천 단위 구분', () => {
    assert.equal(formatNumber(1234567), '1,234,567');
    assert.equal(formatNumber(0), '0');
  });

  test('NaN·Infinity 는 0', () => {
    assert.equal(formatNumber(Number.NaN), '0');
    assert.equal(formatNumber(Number.POSITIVE_INFINITY), '0');
  });

  test('소수는 버린다', () => {
    assert.equal(formatNumber(12.9), '12');
  });
});

describe('날짜 키', () => {
  test('한국 시간 자정에 날짜가 바뀐다', () => {
    assert.equal(todayKey(new Date('2026-01-01T14:59:59Z')), '2026-01-01');
    assert.equal(todayKey(new Date('2026-01-01T15:00:00Z')), '2026-01-02');
  });

  test('UTC 로는 같은 날이어도 한국 날짜를 쓴다', () => {
    assert.equal(todayKey(new Date('2026-06-30T16:30:00Z')), '2026-07-01');
  });

  test('기본 시간대는 Asia/Seoul', () => {
    assert.equal(BOT_TIME_ZONE, 'Asia/Seoul');
  });

  test('잘못된 Date 는 예외', () => {
    assert.throws(() => todayKey(new Date('nope')), /유효한 Date/);
  });

  test('addDaysToKey 는 월·연 경계를 넘는다', () => {
    assert.equal(addDaysToKey('2026-01-01', -1), '2025-12-31');
    assert.equal(addDaysToKey('2026-02-28', 1), '2026-03-01');
    assert.equal(addDaysToKey('2026-12-31', 1), '2027-01-01');
    assert.equal(addDaysToKey('2024-02-28', 1), '2024-02-29');
  });

  test('형식이 아니면 그대로 돌려준다', () => {
    assert.equal(addDaysToKey('오늘', 1), '오늘');
  });

  test('currentYear 는 한국 시간 기준', () => {
    assert.equal(currentYear(new Date('2026-12-31T14:59:00Z')), 2026);
    assert.equal(currentYear(new Date('2026-12-31T15:00:00Z')), 2027);
  });
});

describe('월/일 검사', () => {
  test('실제 달력 날짜만 허용', () => {
    assert.equal(isValidMonthDay(1, 31), true);
    assert.equal(isValidMonthDay(2, 29), true);
    assert.equal(isValidMonthDay(2, 30), false);
    assert.equal(isValidMonthDay(4, 31), false);
    assert.equal(isValidMonthDay(12, 31), true);
  });

  test('범위를 벗어나거나 정수가 아니면 false', () => {
    assert.equal(isValidMonthDay(13, 1), false);
    assert.equal(isValidMonthDay(0, 1), false);
    assert.equal(isValidMonthDay(1, 0), false);
    assert.equal(isValidMonthDay(1.5, 1), false);
    assert.equal(isValidMonthDay(1, Number.NaN), false);
  });
});

describe('디스코드 시각 표기', () => {
  const date = new Date('2026-01-02T03:04:05Z');

  test('Date 와 밀리초 숫자 모두 처리', () => {
    assert.equal(discordTime(date, 'f'), `<t:${Math.floor(date.getTime() / 1000)}:f>`);
    assert.equal(discordTime(date.getTime(), 'R'), `<t:${Math.floor(date.getTime() / 1000)}:R>`);
  });

  test('ISO 문자열도 처리', () => {
    assert.equal(discordTime('2026-01-02T03:04:05Z', 'D'), `<t:${Math.floor(date.getTime() / 1000)}:D>`);
  });

  test('잘못된 값은 -', () => {
    assert.equal(discordTime(new Date('nope'), 'f'), '-');
    assert.equal(discordTime(Number.NaN, 'f'), '-');
    assert.equal(discordTime('nope', 'f'), '-');
  });

  test('relativeTime / shortTime', () => {
    assert.match(relativeTime(date), /:R>$/);
    assert.match(shortTime(date), /:t>$/);
    assert.equal(relativeTime(new Date('nope')), '-');
  });
});

describe('색상 상수', () => {
  test('모든 색상은 24비트 정수', () => {
    for (const value of Object.values(COLORS)) {
      assert.ok(Number.isInteger(value));
      assert.ok(value >= 0 && value <= 0xffffff);
    }
  });

  test('설명 한도는 4096', () => {
    assert.equal(MAX_DESCRIPTION, 4096);
  });
});
