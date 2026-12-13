import fs from 'node:fs';
import path from 'node:path';

import type { CommandCategory } from '../types/command';
import { addDaysToKey, MAX_POINTS, todayKey, weekKey } from '../lib/constants';

/**
 * NoulBot 영구 저장소
 *
 * 네이티브 모듈(better-sqlite3 등) 없이 어디서나 동작하도록
 * JSON 파일 하나에 원자적으로(임시 파일 → rename) 저장합니다.
 * - Windows 에서도 Python/VS Build Tools 없이 설치됩니다.
 * - DATA_DIR 환경 변수로 저장 위치를 바꿀 수 있습니다. (기본: ./data)
 *
 * 모든 쓰기는 `save()` 를 거쳐 200ms 안에 한 번만 디스크에 기록됩니다.
 * 봇 종료 시에는 `saveNow()` 로 즉시 기록합니다.
 */

export type LogCategory = CommandCategory | 'economy' | 'shop' | 'system';

export const LOG_CATEGORIES: readonly LogCategory[] = [
  'auth',
  'security',
  'group',
  'user',
  'fun',
  'economy',
  'shop',
  'system',
];

export interface VerifiedUser {
  discordId: string;
  robloxId: number;
  robloxName: string;
  verifiedAt: string;
  /** 재인증으로 바뀐 이전 연결 기록 */
  previous: { robloxId: number; robloxName: string; at: string }[];
}

export interface PendingVerification {
  discordId: string;
  robloxId: number;
  robloxName: string;
  code: string;
  expiresAt: number;
}

export interface BlacklistEntry {
  robloxId: number;
  robloxName: string;
  reason: string;
  addedBy: string;
  addedAt: string;
}

export interface AntiAbuseConfig {
  chatPointsEnabled: boolean;
  /** 메시지 1개당 포인트 */
  pointsPerMessage: number;
  /** 같은 사용자가 포인트를 다시 받기까지의 쿨타임(초) */
  pointCooldownSec: number;
  /** 도배 판정: 창(초) */
  spamWindowSec: number;
  /** 도배 판정: 창 안의 최대 메시지 수 */
  spamMaxMessages: number;
  /** 같은 내용 반복 허용 횟수 */
  duplicateLimit: number;
  /** 하루 베팅 한도 (포인트) */
  betDailyLimit: number;
  /** 레이드 판정: 창(초) */
  raidWindowSec: number;
  /** 레이드 판정: 창 안의 최대 참가자 수 */
  raidJoinThreshold: number;
  /** 레이드 시 자동 잠금 */
  raidAutoLockdown: boolean;
}

export interface MonitorSettings {
  auditLog: {
    enabled: boolean;
    channelId?: string;
    intervalSec: number;
    /** 대량 승급/강등 판정: 창(초) 안의 변경 수 */
    massRankThreshold: number;
    massRankWindowSec: number;
    /** 로벅스 지출 알림 기준 */
    robuxAlertEnabled: boolean;
    robuxThreshold: number;
  };
  /** 마지막으로 처리한 감사 로그 (중복 알림 방지) */
  cursor: {
    auditKey?: string;
    lastPollAt?: string;
  };
}

export interface GuildSettings {
  logChannels: Partial<Record<LogCategory, string>>;
  defaultLogChannel?: string;
  /** 명령어 이름 -> 허용 역할 ID 목록 */
  commandPermissions: Record<string, string[]>;
  lockedRoles: Record<string, { addedBy: string; addedAt: string }>;
  antiAbuse: AntiAbuseConfig;
  monitors: MonitorSettings;
  /** 한 로블록스 계정을 여러 디스코드 계정에 연결하지 못하게 함 */
  blockAltAccounts: boolean;
  /** 그룹 기념일 (월/일) */
  anniversary?: { month: number; day: number; year?: number };
  /** 서버 전용 상점 아이템 */
  shop: Record<string, ShopItem>;
  /** 부대명언 */
  quotes: QuoteEntry[];
  /** 비상 잠금 (`/보안잠금`) */
  lockdown: LockdownState;
}

export interface ShopItem {
  id: string;
  name: string;
  price: number;
  description: string;
  /** title: 칭호, item: 소모품, role: 디스코드 역할 */
  type: 'title' | 'item' | 'role';
  /** type === 'title' 일 때 뽑을 수 있는 칭호 목록 */
  titles?: string[];
  /** type === 'role' 일 때 지급할 역할 ID */
  roleId?: string;
}

/** 하루 단위 활동 기록 (일일 미션·송금 한도) */
export interface DailyStats {
  /** YYYY-MM-DD */
  date: string;
  messages: number;
  games: number;
  checkIn: boolean;
  /** 오늘 받은 미션 보상 ID */
  claimed: string[];
  /** 오늘 보낸 송금 (포인트) */
  sent: number;
  /** 오늘 받은 송금 (포인트) */
  received: number;
}

/** 주 단위 활동 기록 (활동왕 순위) */
export interface WeeklyStats {
  /** YYYY-Www */
  key: string;
  messages: number;
  games: number;
  checkIns: number;
  /** 이번 주에 번 포인트 */
  earned: number;
}

export interface Wallet {
  userId: string;
  points: number;
  streak: number;
  lastCheckIn?: string;
  lastMessageAt?: number;
  messages: number;
  betDate?: string;
  betTotal: number;
  inventory: Record<string, number>;
  titles: string[];
  equippedTitle?: string;
  /** 활동 경험치 (레벨 계산용) */
  xp: number;
  /** 평생 획득 포인트 (통계용) */
  totalEarned: number;
  /** 낚시 도감: 수집품 ID -> 개수 */
  collection: Record<string, number>;
  /** 쿨타임: 기능 이름 -> 마지막 사용 시각(ms) */
  cooldowns: Record<string, number>;
  daily: DailyStats;
  weekly: WeeklyStats;
}

export interface QuoteEntry {
  id: number;
  userId: string;
  text: string;
  at: string;
}

export interface LockdownState {
  active: boolean;
  at?: string;
  by?: string;
  reason?: string;
}

export interface RaidState {
  locked: boolean;
  until: number;
  previousVerificationLevel?: number;
}

export interface WarningEntry {
  /** 서버 안에서 매겨지는 경고 번호 */
  id: number;
  /** 경고를 받은 디스코드 유저 */
  userId: string;
  /** 경고를 준 관리자 */
  moderatorId: string;
  reason: string;
  timestamp: string;
}

export interface LogRecord {
  at: string;
  guildId: string;
  category: LogCategory;
  title: string;
  description: string;
  fields?: { name: string; value: string }[];
  color?: number;
}

interface Database {
  version: number;
  /** discordId -> 인증 정보 */
  verified: Record<string, VerifiedUser>;
  /** discordId -> 진행 중인 인증 */
  pending: Record<string, PendingVerification>;
  blacklist: Record<string, BlacklistEntry>;
  guilds: Record<string, GuildSettings>;
  /** `${guildId}:${userId}` -> 지갑 */
  wallets: Record<string, Wallet>;
  logs: LogRecord[];
  raids: Record<string, RaidState>;
  /** guildId -> 경고 목록 (번호는 서버마다 1부터) */
  warnings: Record<string, WarningEntry[]>;
}

const MAX_LOGS = 1000;
const MAX_PREVIOUS_LINKS = 10;
const MAX_WARNING_REASON = 300;
const SAVE_DEBOUNCE_MS = 200;

/* --------------------------------------------------------------- 경로/로드 */

/**
 * 데이터 경로는 모듈을 불러오는 시점이 아니라 처음 쓸 때 계산합니다.
 * 이렇게 해야 테스트나 운영 중 `DATA_DIR` 변경이 즉시 반영되고,
 * 다른 모듈을 import 하는 것만으로 폴더가 만들어지지 않습니다.
 */
function dataPaths(): { dir: string; file: string; temp: string } {
  const dir = process.env.DATA_DIR?.trim() || path.join(process.cwd(), 'data');
  return { dir, file: path.join(dir, 'noulbot.json'), temp: path.join(dir, 'noulbot.json.tmp') };
}

/** 저장 파일의 실제 경로 (운영 점검·백업용) */
export function getDataFilePath(): string {
  return dataPaths().file;
}

export const DEFAULT_ANTI_ABUSE: AntiAbuseConfig = {
  chatPointsEnabled: true,
  pointsPerMessage: 2,
  pointCooldownSec: 30,
  spamWindowSec: 8,
  spamMaxMessages: 6,
  duplicateLimit: 3,
  betDailyLimit: 5000,
  raidWindowSec: 60,
  raidJoinThreshold: 10,
  raidAutoLockdown: true,
};

export const DEFAULT_MONITORS: MonitorSettings = {
  auditLog: {
    enabled: false,
    intervalSec: 60,
    massRankThreshold: 5,
    massRankWindowSec: 300,
    robuxAlertEnabled: false,
    robuxThreshold: 0,
  },
  cursor: {},
};

export const DEFAULT_SHOP: ShopItem[] = [
  {
    id: 'title_random',
    name: '칭호 뽑기',
    price: 300,
    description: '무작위 칭호를 한 개 뽑습니다. (`/칭호뽑기` 로도 이용할 수 있어요)',
    type: 'title',
    titles: [
      '초보 모험가',
      '그룹의 별',
      '로블록스 장인',
      '소문난 잔치',
      '새벽의 지킴이',
      '전설의 시작',
      '행운의 주인공',
      '조용한 관찰자',
    ],
  },
  {
    id: 'lucky_charm',
    name: '행운의 부적',
    price: 500,
    description: '슬롯머신에서 한 번 다시 돌릴 수 있는 부적입니다.',
    type: 'item',
  },
  {
    id: 'quiz_ticket',
    name: '퀴즈 응모권',
    price: 200,
    description: '퀴즈 정답 포인트를 2배로 받습니다.',
    type: 'item',
  },
  {
    id: 'name_badge',
    name: '명예의 휘장',
    price: 1000,
    description: '명예의 전당에 내 이름을 남긴 표식입니다.',
    type: 'item',
  },
];

function emptyDatabase(): Database {
  return {
    version: 1,
    verified: {},
    pending: {},
    blacklist: {},
    guilds: {},
    wallets: {},
    logs: [],
    raids: {},
    warnings: {},
  };
}

let database: Database | null = null;
let saveTimer: NodeJS.Timeout | null = null;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * 읽을 수 없는 파일은 지우지 않고 옆에 `.corrupt-<시각>` 으로 옮겨 둡니다.
 * 운영 중 갑자기 모든 기록이 사라진 것처럼 보이는 일을 막고,
 * 나중에 원인을 확인할 수 있게 하기 위해서입니다.
 */
function quarantineCorruptFile(reason: unknown): void {
  const { file } = dataPaths();
  try {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backup = `${file}.corrupt-${stamp}`;
    fs.renameSync(file, backup);
    console.error(`[저장소] 데이터 파일을 읽지 못해 백업했습니다: ${backup}`, reason);
  } catch (error) {
    console.error('[저장소] 손상된 데이터 파일 백업 실패:', error);
  }
}

function load(): Database {
  if (database) return database;

  const { file } = dataPaths();

  try {
    const raw = fs.readFileSync(file, 'utf8');
    const parsed: unknown = JSON.parse(raw);

    if (!isRecord(parsed)) {
      throw new TypeError('데이터 파일의 최상위 값이 객체가 아닙니다.');
    }

    database = {
      ...emptyDatabase(),
      ...parsed,
      version: typeof parsed.version === 'number' ? parsed.version : 1,
      verified: isRecord(parsed.verified) ? normalizeVerifiedMap(parsed.verified) : {},
      pending: isRecord(parsed.pending) ? recordsOnly<PendingVerification>(parsed.pending) : {},
      blacklist: isRecord(parsed.blacklist) ? recordsOnly<BlacklistEntry>(parsed.blacklist) : {},
      guilds: isRecord(parsed.guilds) ? (parsed.guilds as Database['guilds']) : {},
      wallets: isRecord(parsed.wallets) ? recordsOnly<Wallet>(parsed.wallets) : {},
      logs: Array.isArray(parsed.logs) ? parsed.logs.filter((item): item is LogRecord => isRecord(item)) : [],
      raids: isRecord(parsed.raids) ? (parsed.raids as Database['raids']) : {},
      warnings: isRecord(parsed.warnings) ? normalizeWarningMap(parsed.warnings) : {},
    };
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code !== 'ENOENT') quarantineCorruptFile(error);
    database = emptyDatabase();
  }

  return database;
}

function flush(): void {
  if (!database) return;
  const { dir, file, temp } = dataPaths();

  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(temp, JSON.stringify(database, null, 2), 'utf8');
    fs.renameSync(temp, file);
  } catch (error) {
    console.error('[저장소] 저장 실패:', error);
  }
}

/** 변경 사항을 저장합니다. (짧게 모아서 한 번에 기록) */
export function save(): void {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    flush();
  }, SAVE_DEBOUNCE_MS);
  saveTimer.unref?.();
}

/** 즉시 저장합니다. (봇 종료 시 사용) */
export function saveNow(): void {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  flush();
}

/**
 * 메모리 캐시를 버리고 디스크에서 다시 읽습니다.
 * 백업 복원이나 테스트에서 파일을 직접 바꾼 뒤 사용합니다.
 */
export function reloadFromDisk(): void {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  database = null;
  load();
}

function db(): Database {
  return load();
}

/* ------------------------------------------------------------------ 숫자 */

/** 유한한 정수만 통과시키고, 아니면 null 을 돌려줍니다. */
function toInteger(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return Math.trunc(value);
}

/** 소수·NaN·Infinity 를 허용하지 않는 정수 검사 (포인트 증감 금액용) */
function toStrictInteger(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) return null;
  return value;
}

function clampPoints(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(MAX_POINTS, Math.max(0, Math.trunc(value)));
}

function normalizeId(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function normalizeRobloxId(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value <= 0) return null;
  return value;
}

/**
 * 저장 파일의 인증 기록을 항상 같은 모양으로 맞춥니다.
 *
 * 예전 버전에서 저장한 파일이나 손으로 고친 파일에는 `previous` 가 없을 수 있는데,
 * 그대로 돌려주면 `/다중계정조회` 처럼 `entry.previous.length` 를 읽는 곳이 예외로 죽습니다.
 * 읽을 수 없는 기록(ID 누락·0 이하)은 버립니다.
 */
function normalizeVerifiedEntry(raw: unknown): VerifiedUser | null {
  if (!isRecord(raw)) return null;

  const discordId = normalizeId(raw.discordId);
  const robloxId = normalizeRobloxId(raw.robloxId);
  if (!discordId || robloxId === null) return null;

  const previous = Array.isArray(raw.previous)
    ? raw.previous
        .map((item) => {
          if (!isRecord(item)) return null;
          const prevId = normalizeRobloxId(item.robloxId);
          if (prevId === null) return null;
          return {
            robloxId: prevId,
            robloxName: String(item.robloxName ?? '').trim() || String(prevId),
            at: typeof item.at === 'string' && item.at ? item.at : new Date(0).toISOString(),
          };
        })
        .filter((item): item is { robloxId: number; robloxName: string; at: string } => item !== null)
        .slice(-MAX_PREVIOUS_LINKS)
    : [];

  return {
    discordId,
    robloxId,
    robloxName: typeof raw.robloxName === 'string' && raw.robloxName.trim() ? raw.robloxName.trim() : String(robloxId),
    verifiedAt: typeof raw.verifiedAt === 'string' && raw.verifiedAt ? raw.verifiedAt : new Date(0).toISOString(),
    previous,
  };
}

function normalizeVerifiedMap(raw: Record<string, unknown>): Record<string, VerifiedUser> {
  const result: Record<string, VerifiedUser> = {};

  for (const [key, value] of Object.entries(raw)) {
    const entry = normalizeVerifiedEntry(value);
    if (entry) result[key] = entry;
  }

  return result;
}

/** 값이 모두 객체인 맵만 남깁니다. (손으로 고친 파일의 null·문자열 항목 방어) */
function recordsOnly<T>(raw: Record<string, unknown>): Record<string, T> {
  const result: Record<string, T> = {};

  for (const [key, value] of Object.entries(raw)) {
    if (isRecord(value)) result[key] = value as T;
  }

  return result;
}

/** 서버별 경고 목록: 배열이 아닌 값과 객체가 아닌 항목을 걸러 냅니다. */
function normalizeWarningMap(raw: Record<string, unknown>): Record<string, WarningEntry[]> {
  const result: Record<string, WarningEntry[]> = {};

  for (const [guildId, value] of Object.entries(raw)) {
    if (!Array.isArray(value)) continue;
    result[guildId] = value.filter((entry): entry is WarningEntry => isRecord(entry));
  }

  return result;
}

/* ------------------------------------------------------------------ 인증 */

export function getVerified(discordId: string): VerifiedUser | null {
  const key = normalizeId(discordId);
  if (!key) return null;
  return db().verified[key] ?? null;
}

export function getVerifiedByRoblox(robloxId: number): VerifiedUser | null {
  const id = normalizeRobloxId(robloxId);
  if (id === null) return null;
  return Object.values(db().verified).find((entry) => entry.robloxId === id) ?? null;
}

export function listVerified(): VerifiedUser[] {
  return Object.values(db().verified);
}

/**
 * 디스코드 계정과 로블록스 계정을 연결합니다.
 * 이미 연결이 있었다면 이전 기록에 남기고(최근 10개), 대기 중인 인증은 지웁니다.
 */
export function setVerified(
  discordId: string,
  robloxId: number,
  robloxName: string,
): VerifiedUser {
  const key = normalizeId(discordId);
  const id = normalizeRobloxId(robloxId);
  if (!key) throw new TypeError('setVerified: discordId 가 비어 있습니다.');
  if (id === null) throw new TypeError('setVerified: robloxId 는 1 이상의 정수여야 합니다.');

  const name = String(robloxName ?? '').trim() || String(id);
  const previousEntry = db().verified[key];

  // 같은 로블록스 계정의 닉네임만 바뀐 경우(동기화·입장 갱신)에는
  // 이전 계정 기록에 같은 ID 를 남기지 않습니다. 계정을 바꾼 경우에만 쌓습니다.
  const previous = previousEntry
    ? previousEntry.robloxId === id
      ? [...previousEntry.previous].slice(-MAX_PREVIOUS_LINKS)
      : [
          ...previousEntry.previous,
          { robloxId: previousEntry.robloxId, robloxName: previousEntry.robloxName, at: previousEntry.verifiedAt },
        ].slice(-MAX_PREVIOUS_LINKS)
    : [];

  const entry: VerifiedUser = {
    discordId: key,
    robloxId: id,
    robloxName: name,
    verifiedAt: new Date().toISOString(),
    previous,
  };

  db().verified[key] = entry;
  delete db().pending[key];
  save();
  return entry;
}

export function removeVerified(discordId: string): VerifiedUser | null {
  const key = normalizeId(discordId);
  const entry = key ? db().verified[key] ?? null : null;
  if (entry) {
    delete db().verified[key];
    save();
  }
  return entry;
}

/* --------------------------------------------------------------- 인증 코드 */

export function setPending(entry: PendingVerification): PendingVerification {
  const key = normalizeId(entry.discordId);
  const id = normalizeRobloxId(entry.robloxId);
  if (!key) throw new TypeError('setPending: discordId 가 비어 있습니다.');
  if (id === null) throw new TypeError('setPending: robloxId 는 1 이상의 정수여야 합니다.');
  if (!entry.code) throw new TypeError('setPending: code 가 비어 있습니다.');

  const record: PendingVerification = {
    discordId: key,
    robloxId: id,
    robloxName: String(entry.robloxName ?? '').trim() || String(id),
    code: entry.code,
    expiresAt: Math.floor(entry.expiresAt),
  };

  db().pending[key] = record;
  save();
  return record;
}

/** 만료된 대기 코드는 읽는 순간 정리하고 null 을 돌려줍니다. */
export function getPending(discordId: string): PendingVerification | null {
  const key = normalizeId(discordId);
  if (!key) return null;

  const entry = db().pending[key];
  if (!entry) return null;

  if (!Number.isFinite(entry.expiresAt) || entry.expiresAt <= Date.now()) {
    delete db().pending[key];
    save();
    return null;
  }

  return entry;
}

export function clearPending(discordId: string): void {
  const key = normalizeId(discordId);
  if (key && db().pending[key]) {
    delete db().pending[key];
    save();
  }
}

/** 만료된 대기 코드를 한 번에 정리하고 지운 개수를 돌려줍니다. */
export function pruneExpiredPending(now = Date.now()): number {
  const pending = db().pending;
  let removed = 0;

  for (const [key, entry] of Object.entries(pending)) {
    if (!Number.isFinite(entry.expiresAt) || entry.expiresAt <= now) {
      delete pending[key];
      removed += 1;
    }
  }

  if (removed > 0) save();
  return removed;
}

/* ------------------------------------------------------------- 블랙리스트 */

export function addBlacklist(entry: BlacklistEntry): BlacklistEntry {
  const id = normalizeRobloxId(entry.robloxId);
  if (id === null) throw new TypeError('addBlacklist: robloxId 는 1 이상의 정수여야 합니다.');

  const record: BlacklistEntry = {
    robloxId: id,
    robloxName: String(entry.robloxName ?? '').trim() || String(id),
    reason: String(entry.reason ?? '').trim().slice(0, MAX_WARNING_REASON) || '사유 없음',
    addedBy: String(entry.addedBy ?? '').trim() || '알 수 없음',
    addedAt: entry.addedAt || new Date().toISOString(),
  };

  db().blacklist[String(id)] = record;
  save();
  return record;
}

export function removeBlacklist(robloxId: number): BlacklistEntry | null {
  const id = normalizeRobloxId(robloxId);
  if (id === null) return null;

  const key = String(id);
  const entry = db().blacklist[key] ?? null;
  if (entry) {
    delete db().blacklist[key];
    save();
  }
  return entry;
}

export function isBlacklisted(robloxId: number): boolean {
  const id = normalizeRobloxId(robloxId);
  if (id === null) return false;
  return Boolean(db().blacklist[String(id)]);
}

export function listBlacklist(): BlacklistEntry[] {
  return Object.values(db().blacklist);
}

/* --------------------------------------------------------------- 서버 설정 */

function defaultGuild(): GuildSettings {
  return {
    logChannels: {},
    commandPermissions: {},
    lockedRoles: {},
    antiAbuse: { ...DEFAULT_ANTI_ABUSE },
    monitors: {
      auditLog: { ...DEFAULT_MONITORS.auditLog },
      cursor: {},
    },
    blockAltAccounts: true,
    shop: {},
    quotes: [],
    lockdown: { active: false },
  };
}

/**
 * 서버 설정을 돌려줍니다. (없으면 기본값으로 만들어 저장)
 *
 * 반환값은 저장소의 실제 객체이므로, 호출한 쪽에서 값을 바꾼 뒤 `save()` 해야 합니다.
 * 저장 파일에 일부 항목이 빠져 있어도 기본값으로 채워 항상 완전한 모양을 유지합니다.
 */
export function getGuild(guildId: string): GuildSettings {
  const key = normalizeId(guildId);
  if (!key) throw new TypeError('getGuild: guildId 가 비어 있습니다.');

  const stored = db().guilds[key];

  if (stored && isRecord(stored)) {
    const defaults = defaultGuild();
    if (!isRecord(stored.logChannels)) stored.logChannels = {};
    if (!isRecord(stored.commandPermissions)) stored.commandPermissions = {};
    if (!isRecord(stored.lockedRoles)) stored.lockedRoles = {};
    if (!isRecord(stored.shop)) stored.shop = {};
    if (!Array.isArray(stored.quotes)) stored.quotes = [];
    if (!isRecord(stored.lockdown)) stored.lockdown = { active: false };

    const antiAbuse = isRecord(stored.antiAbuse) ? stored.antiAbuse : {};
    stored.antiAbuse = { ...defaults.antiAbuse, ...(antiAbuse as Partial<AntiAbuseConfig>) };
    stored.monitors = {
      auditLog: { ...defaults.monitors.auditLog, ...(stored.monitors?.auditLog ?? {}) },
      cursor: { ...(stored.monitors?.cursor ?? {}) },
    };
    if (typeof stored.blockAltAccounts !== 'boolean') stored.blockAltAccounts = defaults.blockAltAccounts;
    return stored;
  }

  const created = defaultGuild();
  db().guilds[key] = created;
  save();
  return created;
}

export function updateGuild(guildId: string, patch: Partial<GuildSettings>): GuildSettings {
  const current = getGuild(guildId);
  Object.assign(current, patch);
  save();
  return current;
}

export function setLogChannel(guildId: string, category: LogCategory, channelId: string | null): void {
  if (!LOG_CATEGORIES.includes(category)) {
    throw new TypeError(`setLogChannel: 알 수 없는 로그 분류입니다. (${String(category)})`);
  }

  const settings = getGuild(guildId);
  if (channelId) settings.logChannels[category] = channelId;
  else delete settings.logChannels[category];
  save();
}

export function getLogChannel(guildId: string, category: LogCategory): string | undefined {
  const settings = getGuild(guildId);
  if (!LOG_CATEGORIES.includes(category)) return settings.defaultLogChannel;
  return settings.logChannels[category] ?? settings.defaultLogChannel;
}

export function clearLogChannels(guildId: string): void {
  const settings = getGuild(guildId);
  settings.logChannels = {};
  save();
}

export function setCommandRoles(guildId: string, commandName: string, roleIds: string[]): void {
  const settings = getGuild(guildId);
  const name = String(commandName ?? '').trim();
  if (!name) return;

  const cleaned = [...new Set(roleIds.map((id) => String(id).trim()).filter(Boolean))];
  if (cleaned.length) settings.commandPermissions[name] = cleaned;
  else delete settings.commandPermissions[name];
  save();
}

export function getCommandRoles(guildId: string, commandName: string): string[] {
  return getGuild(guildId).commandPermissions[String(commandName ?? '').trim()] ?? [];
}

/* --------------------------------------------------------------- 역할 잠금 */

export function lockRole(guildId: string, roleId: string, addedBy: string): void {
  const key = normalizeId(roleId);
  if (!key) return;

  const settings = getGuild(guildId);
  settings.lockedRoles[key] = { addedBy, addedAt: new Date().toISOString() };
  save();
}

export function unlockRole(guildId: string, roleId: string): boolean {
  const key = normalizeId(roleId);
  if (!key) return false;

  const settings = getGuild(guildId);
  const existed = Boolean(settings.lockedRoles[key]);
  delete settings.lockedRoles[key];
  save();
  return existed;
}

export function listLockedRoles(guildId: string): { roleId: string; addedBy: string; addedAt: string }[] {
  const settings = getGuild(guildId);
  return Object.entries(settings.lockedRoles).map(([roleId, value]) => ({ roleId, ...value }));
}

/* ------------------------------------------------------------------ 경제 */

function walletKey(guildId: string, userId: string): string {
  return `${guildId}:${userId}`;
}

/**
 * 저장 파일이 오래되었거나 손으로 고쳐졌어도 지갑이 항상 올바른 모양이 되게 합니다.
 * (음수 포인트, NaN, 문자열 인벤토리 값 등을 막습니다.)
 */
function normalizeWallet(raw: Partial<Wallet>, userId: string): Wallet {
  const inventory: Record<string, number> = {};
  if (isRecord(raw.inventory)) {
    for (const [itemId, count] of Object.entries(raw.inventory)) {
      const value = toInteger(count);
      if (value !== null && value > 0) inventory[itemId] = value;
    }
  }

  const collection: Record<string, number> = {};
  if (isRecord(raw.collection)) {
    for (const [itemId, count] of Object.entries(raw.collection)) {
      const value = toInteger(count);
      if (value !== null && value > 0) collection[itemId] = value;
    }
  }

  const cooldowns: Record<string, number> = {};
  if (isRecord(raw.cooldowns)) {
    for (const [key, value] of Object.entries(raw.cooldowns)) {
      const at = toInteger(value);
      if (at !== null && at > 0) cooldowns[key] = at;
    }
  }

  const titles = Array.isArray(raw.titles)
    ? [...new Set(raw.titles.filter((title): title is string => typeof title === 'string' && Boolean(title)))]
    : [];

  const today = todayKey();
  const week = weekKey();
  const rawDaily: Record<string, unknown> = isRecord(raw.daily) ? raw.daily : {};
  const rawWeekly: Record<string, unknown> = isRecord(raw.weekly) ? raw.weekly : {};
  const sameDay = rawDaily.date === today;
  const sameWeek = rawWeekly.key === week;

  return {
    ...raw,
    userId,
    points: clampPoints(toInteger(raw.points) ?? 0),
    streak: Math.max(0, toInteger(raw.streak) ?? 0),
    messages: Math.max(0, toInteger(raw.messages) ?? 0),
    lastMessageAt: toInteger(raw.lastMessageAt) ?? undefined,
    betTotal: Math.max(0, toInteger(raw.betTotal) ?? 0),
    inventory,
    titles,
    equippedTitle: typeof raw.equippedTitle === 'string' ? raw.equippedTitle : undefined,
    xp: clampPoints(toInteger(raw.xp) ?? 0),
    totalEarned: clampPoints(toInteger(raw.totalEarned) ?? 0),
    collection,
    cooldowns,
    daily: {
      date: today,
      messages: sameDay ? Math.max(0, toInteger(rawDaily.messages) ?? 0) : 0,
      games: sameDay ? Math.max(0, toInteger(rawDaily.games) ?? 0) : 0,
      checkIn: sameDay ? Boolean(rawDaily.checkIn) : false,
      claimed: sameDay && Array.isArray(rawDaily.claimed) ? rawDaily.claimed.filter((id): id is string => typeof id === 'string') : [],
      sent: sameDay ? Math.max(0, toInteger(rawDaily.sent) ?? 0) : 0,
      received: sameDay ? Math.max(0, toInteger(rawDaily.received) ?? 0) : 0,
    },
    weekly: {
      key: week,
      messages: sameWeek ? Math.max(0, toInteger(rawWeekly.messages) ?? 0) : 0,
      games: sameWeek ? Math.max(0, toInteger(rawWeekly.games) ?? 0) : 0,
      checkIns: sameWeek ? Math.max(0, toInteger(rawWeekly.checkIns) ?? 0) : 0,
      earned: sameWeek ? Math.max(0, toInteger(rawWeekly.earned) ?? 0) : 0,
    },
  };
}

export function getWallet(guildId: string, userId: string): Wallet {
  const key = walletKey(guildId, userId);
  const existing = db().wallets[key];

  if (existing && isRecord(existing)) {
    const wallet = normalizeWallet(existing, userId);
    db().wallets[key] = wallet;
    return wallet;
  }

  const wallet = normalizeWallet({}, userId);
  db().wallets[key] = wallet;
  save();
  return wallet;
}

export function saveWallet(wallet: Wallet, guildId: string): void {
  if (!wallet?.userId) return;
  db().wallets[walletKey(guildId, wallet.userId)] = normalizeWallet(wallet, wallet.userId);
  save();
}

/** 포인트를 더합니다. (0 이하·NaN 은 무시) */
export function addPoints(guildId: string, userId: string, amount: number): Wallet {
  const wallet = getWallet(guildId, userId);
  const delta = toStrictInteger(amount);
  if (delta === null || delta <= 0) return wallet;

  wallet.points = clampPoints(wallet.points + delta);
  wallet.totalEarned = clampPoints(wallet.totalEarned + delta);
  wallet.weekly.earned = clampPoints(wallet.weekly.earned + delta);
  saveWallet(wallet, guildId);
  return wallet;
}

/** 경험치를 더합니다. (레벨·활동 기록용) */
export function addXp(guildId: string, userId: string, amount: number): Wallet {
  const wallet = getWallet(guildId, userId);
  const delta = toStrictInteger(amount);
  if (delta === null || delta <= 0) return wallet;

  wallet.xp = clampPoints(wallet.xp + delta);
  saveWallet(wallet, guildId);
  return wallet;
}

/** 메시지 활동 기록 (메시지 수·일간/주간·경험치) */
export function recordMessage(guildId: string, userId: string): Wallet {
  const wallet = getWallet(guildId, userId);
  wallet.messages += 1;
  wallet.daily.messages += 1;
  wallet.weekly.messages += 1;
  wallet.xp = clampPoints(wallet.xp + 1);
  wallet.lastMessageAt = Date.now();
  saveWallet(wallet, guildId);
  return wallet;
}

/** 미니게임 참여 기록 */
export function recordGame(guildId: string, userId: string): Wallet {
  const wallet = getWallet(guildId, userId);
  wallet.daily.games += 1;
  wallet.weekly.games += 1;
  wallet.xp = clampPoints(wallet.xp + 5);
  saveWallet(wallet, guildId);
  return wallet;
}

/** 송금 기록 (하루 송금 한도 검사용) */
export function recordTransfer(guildId: string, fromId: string, toId: string, amount: number): void {
  const delta = toStrictInteger(amount);
  if (delta === null || delta <= 0) return;

  const from = getWallet(guildId, fromId);
  from.daily.sent += delta;
  saveWallet(from, guildId);

  const to = getWallet(guildId, toId);
  to.daily.received += delta;
  saveWallet(to, guildId);
}

/** 오늘의 활동 기록 (날짜가 바뀌면 초기화된 상태로 돌려줍니다) */
export function getDaily(guildId: string, userId: string): DailyStats {
  return getWallet(guildId, userId).daily;
}

/** 이번 주 활동 기록 */
export function getWeekly(guildId: string, userId: string): WeeklyStats {
  return getWallet(guildId, userId).weekly;
}

/** 쿨타임이 끝나기까지 남은 시간(ms). 사용 가능하면 0. */
export function cooldownLeft(guildId: string, userId: string, key: string, cooldownMs: number): number {
  const wallet = getWallet(guildId, userId);
  const last = wallet.cooldowns[key] ?? 0;
  const now = Date.now();
  if (!Number.isFinite(last) || last <= 0 || last > now) return 0; // 시계가 거꾸로 가도 막지 않습니다.
  return Math.max(0, last + cooldownMs - now);
}

/** 쿨타임을 지금 시각으로 기록합니다. */
export function touchCooldown(guildId: string, userId: string, key: string): void {
  const wallet = getWallet(guildId, userId);
  wallet.cooldowns[key] = Date.now();
  saveWallet(wallet, guildId);
}

/** 수집품을 도감에 더합니다. (새로 얻은 것인지 함께 돌려줍니다) */
export function addCollectible(
  guildId: string,
  userId: string,
  itemId: string,
  count = 1,
): { isNew: boolean; total: number } {
  const wallet = getWallet(guildId, userId);
  const amount = Math.max(1, toInteger(count) ?? 1);
  const isNew = !wallet.collection[itemId];

  wallet.collection[itemId] = clampPoints((wallet.collection[itemId] ?? 0) + amount);
  saveWallet(wallet, guildId);

  return { isNew, total: wallet.collection[itemId] };
}

/** 오늘의 미션 보상을 받습니다. (이미 받았으면 false) */
export function claimMissionReward(
  guildId: string,
  userId: string,
  missionId: string,
  reward: number,
): { ok: boolean; wallet: Wallet } {
  const wallet = getWallet(guildId, userId);
  if (wallet.daily.claimed.includes(missionId)) return { ok: false, wallet };

  wallet.daily.claimed.push(missionId);
  saveWallet(wallet, guildId);

  return { ok: true, wallet: addPoints(guildId, userId, reward) };
}

/**
 * 포인트를 차감합니다. 잔액이 부족하거나 금액이 올바르지 않으면 false.
 *
 * 금액이 음수·소수·NaN 이면 차감 대신 포인트가 늘어날 수 있으므로,
 * 반드시 1 이상의 정수만 통과시킵니다.
 */
export function spendPoints(guildId: string, userId: string, amount: number): boolean {
  const wallet = getWallet(guildId, userId);
  const cost = toStrictInteger(amount);
  if (cost === null || cost <= 0) return false;

  wallet.points = clampPoints(wallet.points);
  if (wallet.points < cost) return false;

  wallet.points = clampPoints(wallet.points - cost);
  saveWallet(wallet, guildId);
  return true;
}

export function getBetTotal(guildId: string, userId: string): number {
  const wallet = getWallet(guildId, userId);
  const today = todayKey();

  if (wallet.betDate !== today) {
    wallet.betDate = today;
    wallet.betTotal = 0;
    saveWallet(wallet, guildId);
  }

  return wallet.betTotal;
}

export function addBetTotal(guildId: string, userId: string, amount: number): void {
  const delta = toStrictInteger(amount);
  if (delta === null || delta <= 0) return;

  const wallet = getWallet(guildId, userId);
  const today = todayKey();

  if (wallet.betDate !== today) {
    wallet.betDate = today;
    wallet.betTotal = 0;
  }

  wallet.betTotal = clampPoints(wallet.betTotal + delta);
  saveWallet(wallet, guildId);
}

/**
 * 베팅이 취소·무효가 되어 걸었던 금액을 돌려줄 때, 하루 베팅 합계에서도 뺍니다.
 * (포인트 반환만 하고 한도를 그대로 두면, 상대가 수락하지 못해 취소된 판 때문에
 *  하루 한도가 줄어드는 문제가 생깁니다.)
 */
export function refundBet(guildId: string, userId: string, amount: number): void {
  const delta = toStrictInteger(amount);
  if (delta === null || delta <= 0) return;

  const wallet = getWallet(guildId, userId);
  const today = todayKey();

  if (wallet.betDate !== today) {
    wallet.betDate = today;
    wallet.betTotal = 0;
    saveWallet(wallet, guildId);
    return;
  }

  wallet.betTotal = Math.max(0, wallet.betTotal - delta);
  saveWallet(wallet, guildId);
}

export function getTopWallets(guildId: string, limit = 10): Wallet[] {
  const count = Math.min(100, Math.max(1, toInteger(limit) ?? 10));

  return Object.entries(db().wallets)
    .filter(([key, wallet]) => key.startsWith(`${guildId}:`) && isRecord(wallet))
    // 지갑 객체에 userId 가 없더라도 키(`guildId:userId`)에서 되살립니다.
    .map(([key, wallet]) => normalizeWallet(wallet, key.slice(guildId.length + 1)))
    .sort((a, b) => b.points - a.points)
    .slice(0, count);
}

/** 서버의 모든 지갑 (순위 계산용, 상한 5,000개) */
export function listWallets(guildId: string, limit = 5_000): Wallet[] {
  const count = Math.min(5_000, Math.max(1, toInteger(limit) ?? 5_000));

  return Object.entries(db().wallets)
    .filter(([key, wallet]) => key.startsWith(`${guildId}:`) && isRecord(wallet))
    .map(([key, wallet]) => normalizeWallet(wallet, key.slice(guildId.length + 1)))
    .slice(0, count);
}

/**
 * 출석 체크. 하루에 한 번만 보상하고, 연속 출석일수에 따라 50~150P 를 줍니다.
 * 이미 출석했다면 reward 0 을 돌려줍니다.
 */
export function checkIn(guildId: string, userId: string): { wallet: Wallet; reward: number; streak: number } {
  const wallet = getWallet(guildId, userId);
  const today = todayKey();

  if (wallet.lastCheckIn === today) {
    return { wallet, reward: 0, streak: wallet.streak };
  }

  const yesterday = addDaysToKey(today, -1);
  wallet.streak = Math.min(100_000, wallet.lastCheckIn === yesterday ? wallet.streak + 1 : 1);
  wallet.lastCheckIn = today;

  const reward = 50 + Math.min(wallet.streak, 10) * 10;
  wallet.points = clampPoints(wallet.points + reward);
  wallet.totalEarned = clampPoints(wallet.totalEarned + reward);
  wallet.weekly.earned = clampPoints(wallet.weekly.earned + reward);
  wallet.weekly.checkIns += 1;
  wallet.daily.checkIn = true;
  wallet.xp = clampPoints(wallet.xp + 25);
  saveWallet(wallet, guildId);

  return { wallet, reward, streak: wallet.streak };
}

/* ------------------------------------------------------------------ 상점 */

export function isShopItemId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-z0-9_]{1,32}$/i.test(value);
}

export function getShopItems(guildId: string): ShopItem[] {
  const custom = Object.values(getGuild(guildId).shop).filter(
    (item): item is ShopItem => isRecord(item) && isShopItemId(item.id) && typeof item.name === 'string',
  );
  return [...DEFAULT_SHOP, ...custom];
}

export function getShopItem(guildId: string, itemId: string): ShopItem | null {
  if (typeof itemId !== 'string') return null;
  return getShopItems(guildId).find((item) => item.id === itemId) ?? null;
}

/* ------------------------------------------------------------------ 로그 */

export function addLog(record: LogRecord): void {
  const logs = db().logs;
  logs.push(record);
  if (logs.length > MAX_LOGS) logs.splice(0, logs.length - MAX_LOGS);
  save();
}

export function getLogs(guildId: string, category?: LogCategory, limit = 10): LogRecord[] {
  const count = Math.min(MAX_LOGS, Math.max(1, toInteger(limit) ?? 10));

  return db()
    .logs.filter((log) => isRecord(log) && log.guildId === guildId && (!category || log.category === category))
    .slice(-count)
    .reverse();
}

/* ------------------------------------------------------------------ 경고 */

/** 서버의 경고 배열. 손으로 고친 파일에서 배열이 아니면 빈 배열로 고칩니다. */
function warningList(guildId: string): WarningEntry[] {
  const stored = db().warnings[guildId];
  if (!Array.isArray(stored)) {
    db().warnings[guildId] = [];
    return db().warnings[guildId];
  }
  return stored;
}

export function listWarnings(guildId: string, userId?: string): WarningEntry[] {
  const all = warningList(guildId).filter((entry) => isRecord(entry));
  const filtered = userId ? all.filter((warning) => warning.userId === userId) : all;
  return filtered.map((warning) => ({ ...warning }));
}

export function countWarnings(guildId: string, userId: string): number {
  return warningList(guildId).filter((warning) => isRecord(warning) && warning.userId === userId).length;
}

/** 경고를 추가하고 서버 안에서 매겨진 번호를 돌려줍니다. */
export function addWarning(
  guildId: string,
  entry: { userId: string; moderatorId: string; reason: string },
): WarningEntry {
  const list = warningList(guildId);
  const id = list.reduce((max, warning) => Math.max(max, toInteger(warning?.id) ?? 0), 0) + 1;

  const record: WarningEntry = {
    id,
    userId: entry.userId,
    moderatorId: entry.moderatorId,
    reason: String(entry.reason ?? '').trim().slice(0, MAX_WARNING_REASON) || '사유 없음',
    timestamp: new Date().toISOString(),
  };

  list.push(record);
  save();
  return record;
}

/** 번호로 경고 하나를 지웁니다. 그 유저의 경고가 아니면 null. */
export function removeWarning(guildId: string, userId: string, id: number): WarningEntry | null {
  const list = warningList(guildId);
  const index = list.findIndex((warning) => isRecord(warning) && warning.userId === userId && warning.id === id);
  if (index < 0) return null;

  const [removed] = list.splice(index, 1);
  save();
  return removed ?? null;
}

/** 한 유저의 경고를 모두 지우고 지운 개수를 돌려줍니다. */
export function clearWarnings(guildId: string, userId: string): number {
  const list = warningList(guildId);
  const remaining = list.filter((warning) => !isRecord(warning) || warning.userId !== userId);
  const removed = list.length - remaining.length;

  if (removed > 0) {
    db().warnings[guildId] = remaining;
    save();
  }

  return removed;
}

/* ------------------------------------------------------------------ 레이드 */

/** 레이드 잠금 상태의 복사본을 돌려줍니다. (호출한 쪽이 저장 없이 바꾸지 못하게) */
export function getRaid(guildId: string): RaidState {
  const stored = db().raids[guildId];
  if (!stored || !isRecord(stored)) return { locked: false, until: 0 };

  return {
    locked: Boolean(stored.locked),
    until: toInteger(stored.until) ?? 0,
    ...(toInteger(stored.previousVerificationLevel) !== null
      ? { previousVerificationLevel: toInteger(stored.previousVerificationLevel) as number }
      : {}),
  };
}

export function setRaid(guildId: string, state: RaidState): void {
  const until = toInteger(state.until) ?? 0;
  const level = toInteger(state.previousVerificationLevel);

  db().raids[guildId] = {
    locked: Boolean(state.locked),
    until: Math.max(0, until),
    ...(level !== null && level >= 0 && level <= 4 ? { previousVerificationLevel: level } : {}),
  };
  save();
}

/* ------------------------------------------------------------- 부대명언 */

const MAX_QUOTES = 200;
const MAX_QUOTE_LENGTH = 200;

/** 부대명언을 추가합니다. (같은 내용은 다시 넣지 않고 기존 것을 돌려줍니다) */
export function addQuote(
  guildId: string,
  entry: { userId: string; text: string },
): { entry: QuoteEntry; created: boolean } {
  const settings = getGuild(guildId);
  const text = String(entry.text ?? '').trim().slice(0, MAX_QUOTE_LENGTH);

  if (!text) throw new TypeError('addQuote: 문구가 비어 있습니다.');

  const existing = settings.quotes.find((quote) => quote.text === text);
  if (existing) return { entry: existing, created: false };

  const quote: QuoteEntry = {
    id: settings.quotes.reduce((max, item) => Math.max(max, toInteger(item.id) ?? 0), 0) + 1,
    userId: String(entry.userId ?? '').trim() || '알 수 없음',
    text,
    at: new Date().toISOString(),
  };

  settings.quotes.push(quote);
  // 오래된 명언부터 버립니다. (512MB 환경에서 저장 파일이 무한히 커지지 않게)
  if (settings.quotes.length > MAX_QUOTES) {
    settings.quotes.splice(0, settings.quotes.length - MAX_QUOTES);
  }
  save();

  return { entry: quote, created: true };
}

export function listQuotes(guildId: string): QuoteEntry[] {
  return [...getGuild(guildId).quotes];
}

/* --------------------------------------------------------------- 비상 잠금 */

/** 비상 잠금 상태 */
export function getLockdown(guildId: string): LockdownState {
  const state = getGuild(guildId).lockdown;
  return {
    active: Boolean(state?.active),
    ...(state?.at ? { at: state.at } : {}),
    ...(state?.by ? { by: state.by } : {}),
    ...(state?.reason ? { reason: state.reason } : {}),
  };
}

/** 비상 잠금을 켜거나 끕니다. */
export function setLockdown(
  guildId: string,
  state: { active: boolean; by?: string; reason?: string },
): LockdownState {
  const settings = getGuild(guildId);

  settings.lockdown = state.active
    ? {
        active: true,
        at: new Date().toISOString(),
        ...(state.by ? { by: state.by } : {}),
        ...(state.reason ? { reason: String(state.reason).slice(0, 200) } : {}),
      }
    : { active: false };

  save();
  return getLockdown(guildId);
}
