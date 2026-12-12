import fs from 'node:fs';
import path from 'node:path';

import type { CommandCategory } from '../types/command';
import { todayKey } from '../lib/constants';

/**
 * NoulBot 영구 저장소
 *
 * 네이티브 모듈(better-sqlite3 등) 없이 어디서나 동작하도록
 * JSON 파일 하나에 원자적으로(임시 파일 → rename) 저장합니다.
 * - Windows 에서도 Python/VS Build Tools 없이 설치됩니다.
 * - DATA_DIR 환경 변수로 저장 위치를 바꿀 수 있습니다. (기본: ./data)
 */

export type LogCategory = CommandCategory | 'economy' | 'shop' | 'system';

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

const dataDir = process.env.DATA_DIR?.trim() || path.join(process.cwd(), 'data');
const dataFile = path.join(dataDir, 'noulbot.json');
const tempFile = path.join(dataDir, 'noulbot.json.tmp');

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

function load(): Database {
  if (database) return database;

  try {
    const raw = fs.readFileSync(dataFile, 'utf8');
    const parsed = JSON.parse(raw) as Partial<Database>;
    database = {
      ...emptyDatabase(),
      ...parsed,
      verified: parsed.verified ?? {},
      pending: parsed.pending ?? {},
      blacklist: parsed.blacklist ?? {},
      guilds: parsed.guilds ?? {},
      wallets: parsed.wallets ?? {},
      logs: parsed.logs ?? [],
      raids: parsed.raids ?? {},
      warnings: parsed.warnings ?? {},
    };
  } catch {
    database = emptyDatabase();
  }

  return database;
}

function flush(): void {
  if (!database) return;
  try {
    fs.mkdirSync(dataDir, { recursive: true });
    fs.writeFileSync(tempFile, JSON.stringify(database, null, 2), 'utf8');
    fs.renameSync(tempFile, dataFile);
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
  }, 200);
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

function db(): Database {
  return load();
}

/* ------------------------------------------------------------------ 인증 */

export function getVerified(discordId: string): VerifiedUser | null {
  return db().verified[discordId] ?? null;
}

export function getVerifiedByRoblox(robloxId: number): VerifiedUser | null {
  return Object.values(db().verified).find((entry) => entry.robloxId === robloxId) ?? null;
}

export function listVerified(): VerifiedUser[] {
  return Object.values(db().verified);
}

export function setVerified(
  discordId: string,
  robloxId: number,
  robloxName: string,
): VerifiedUser {
  const previousEntry = db().verified[discordId];
  const entry: VerifiedUser = {
    discordId,
    robloxId,
    robloxName,
    verifiedAt: new Date().toISOString(),
    previous: previousEntry
      ? [
          ...previousEntry.previous,
          { robloxId: previousEntry.robloxId, robloxName: previousEntry.robloxName, at: previousEntry.verifiedAt },
        ]
      : [],
  };

  db().verified[discordId] = entry;
  delete db().pending[discordId];
  save();
  return entry;
}

export function removeVerified(discordId: string): VerifiedUser | null {
  const entry = db().verified[discordId] ?? null;
  if (entry) {
    delete db().verified[discordId];
    save();
  }
  return entry;
}

/* --------------------------------------------------------------- 인증 코드 */

export function setPending(entry: PendingVerification): PendingVerification {
  db().pending[entry.discordId] = entry;
  save();
  return entry;
}

export function getPending(discordId: string): PendingVerification | null {
  const entry = db().pending[discordId];
  if (!entry) return null;

  if (entry.expiresAt <= Date.now()) {
    delete db().pending[discordId];
    save();
    return null;
  }

  return entry;
}

export function clearPending(discordId: string): void {
  if (db().pending[discordId]) {
    delete db().pending[discordId];
    save();
  }
}

/* ------------------------------------------------------------- 블랙리스트 */

export function addBlacklist(entry: BlacklistEntry): BlacklistEntry {
  db().blacklist[String(entry.robloxId)] = entry;
  save();
  return entry;
}

export function removeBlacklist(robloxId: number): BlacklistEntry | null {
  const key = String(robloxId);
  const entry = db().blacklist[key] ?? null;
  if (entry) {
    delete db().blacklist[key];
    save();
  }
  return entry;
}

export function isBlacklisted(robloxId: number): boolean {
  return Boolean(db().blacklist[String(robloxId)]);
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
  };
}

export function getGuild(guildId: string): GuildSettings {
  const stored = db().guilds[guildId];

  if (stored) {
    const defaults = defaultGuild();
    stored.logChannels ??= {};
    stored.commandPermissions ??= {};
    stored.lockedRoles ??= {};
    stored.shop ??= {};
    stored.antiAbuse = { ...defaults.antiAbuse, ...stored.antiAbuse };
    stored.monitors = {
      auditLog: { ...defaults.monitors.auditLog, ...stored.monitors?.auditLog },
      cursor: { ...stored.monitors?.cursor },
    };
    return stored;
  }

  const created = defaultGuild();
  db().guilds[guildId] = created;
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
  const settings = getGuild(guildId);
  if (channelId) settings.logChannels[category] = channelId;
  else delete settings.logChannels[category];
  save();
}

export function getLogChannel(guildId: string, category: LogCategory): string | undefined {
  const settings = getGuild(guildId);
  return settings.logChannels[category] ?? settings.defaultLogChannel;
}

export function clearLogChannels(guildId: string): void {
  const settings = getGuild(guildId);
  settings.logChannels = {};
  save();
}

export function setCommandRoles(guildId: string, commandName: string, roleIds: string[]): void {
  const settings = getGuild(guildId);
  if (roleIds.length) settings.commandPermissions[commandName] = roleIds;
  else delete settings.commandPermissions[commandName];
  save();
}

export function getCommandRoles(guildId: string, commandName: string): string[] {
  return getGuild(guildId).commandPermissions[commandName] ?? [];
}

/* --------------------------------------------------------------- 역할 잠금 */

export function lockRole(guildId: string, roleId: string, addedBy: string): void {
  const settings = getGuild(guildId);
  settings.lockedRoles[roleId] = { addedBy, addedAt: new Date().toISOString() };
  save();
}

export function unlockRole(guildId: string, roleId: string): boolean {
  const settings = getGuild(guildId);
  const existed = Boolean(settings.lockedRoles[roleId]);
  delete settings.lockedRoles[roleId];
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

export function getWallet(guildId: string, userId: string): Wallet {
  const key = walletKey(guildId, userId);
  const existing = db().wallets[key];
  if (existing) {
    const wallet: Wallet = {
      ...existing,
      userId,
      points: existing.points ?? 0,
      streak: existing.streak ?? 0,
      messages: existing.messages ?? 0,
      betTotal: existing.betTotal ?? 0,
      inventory: existing.inventory ?? {},
      titles: existing.titles ?? [],
    };
    db().wallets[key] = wallet;
    return wallet;
  }

  const wallet: Wallet = {
    userId,
    points: 0,
    streak: 0,
    messages: 0,
    betTotal: 0,
    inventory: {},
    titles: [],
  };
  db().wallets[key] = wallet;
  save();
  return wallet;
}

export function saveWallet(wallet: Wallet, guildId: string): void {
  db().wallets[walletKey(guildId, wallet.userId)] = wallet;
  save();
}

export function addPoints(guildId: string, userId: string, amount: number): Wallet {
  const wallet = getWallet(guildId, userId);
  wallet.points = Math.max(0, wallet.points + amount);
  saveWallet(wallet, guildId);
  return wallet;
}

export function spendPoints(guildId: string, userId: string, amount: number): boolean {
  const wallet = getWallet(guildId, userId);
  if (wallet.points < amount) return false;
  wallet.points -= amount;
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
  const wallet = getWallet(guildId, userId);
  const today = todayKey();
  if (wallet.betDate !== today) {
    wallet.betDate = today;
    wallet.betTotal = 0;
  }
  wallet.betTotal += amount;
  saveWallet(wallet, guildId);
}

export function getTopWallets(guildId: string, limit = 10): Wallet[] {
  return Object.entries(db().wallets)
    .filter(([key]) => key.startsWith(`${guildId}:`))
    .map(([, wallet]) => wallet)
    .sort((a, b) => b.points - a.points)
    .slice(0, limit);
}

export function checkIn(guildId: string, userId: string): { wallet: Wallet; reward: number; streak: number } {
  const wallet = getWallet(guildId, userId);
  const today = todayKey();
  if (wallet.lastCheckIn === today) {
    return { wallet, reward: 0, streak: wallet.streak };
  }

  const yesterday = todayKey(new Date(Date.now() - 86400000));
  wallet.streak = wallet.lastCheckIn === yesterday ? wallet.streak + 1 : 1;
  wallet.lastCheckIn = today;
  const reward = 50 + Math.min(wallet.streak, 10) * 10;
  wallet.points += reward;
  saveWallet(wallet, guildId);

  return { wallet, reward, streak: wallet.streak };
}

/* ------------------------------------------------------------------ 상점 */

export function getShopItems(guildId: string): ShopItem[] {
  const custom = Object.values(getGuild(guildId).shop);
  return [...DEFAULT_SHOP, ...custom];
}

export function getShopItem(guildId: string, itemId: string): ShopItem | null {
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
  return db()
    .logs.filter((log) => log.guildId === guildId && (!category || log.category === category))
    .slice(-limit)
    .reverse();
}

/* ------------------------------------------------------------------ 경고 */

export function listWarnings(guildId: string, userId?: string): WarningEntry[] {
  const all = db().warnings[guildId] ?? [];
  return userId ? all.filter((warning) => warning.userId === userId) : [...all];
}

export function countWarnings(guildId: string, userId: string): number {
  return (db().warnings[guildId] ?? []).filter((warning) => warning.userId === userId).length;
}

/** 경고를 추가하고 서버 안에서 매겨진 번호를 돌려줍니다. */
export function addWarning(
  guildId: string,
  entry: { userId: string; moderatorId: string; reason: string },
): WarningEntry {
  const list = db().warnings[guildId] ?? (db().warnings[guildId] = []);
  const id = list.reduce((max, warning) => Math.max(max, warning.id), 0) + 1;

  const record: WarningEntry = {
    id,
    userId: entry.userId,
    moderatorId: entry.moderatorId,
    reason: entry.reason,
    timestamp: new Date().toISOString(),
  };

  list.push(record);
  save();
  return record;
}

/** 번호로 경고 하나를 지웁니다. 그 유저의 경고가 아니면 null. */
export function removeWarning(guildId: string, userId: string, id: number): WarningEntry | null {
  const list = db().warnings[guildId] ?? [];
  const index = list.findIndex((warning) => warning.userId === userId && warning.id === id);
  if (index < 0) return null;

  const [removed] = list.splice(index, 1);
  save();
  return removed ?? null;
}

/** 한 유저의 경고를 모두 지우고 지운 개수를 돌려줍니다. */
export function clearWarnings(guildId: string, userId: string): number {
  const list = db().warnings[guildId] ?? [];
  const remaining = list.filter((warning) => warning.userId !== userId);
  const removed = list.length - remaining.length;

  if (removed > 0) {
    db().warnings[guildId] = remaining;
    save();
  }

  return removed;
}

/* ------------------------------------------------------------------ 레이드 */

export function getRaid(guildId: string): RaidState {
  return db().raids[guildId] ?? { locked: false, until: 0 };
}

export function setRaid(guildId: string, state: RaidState): void {
  db().raids[guildId] = state;
  save();
}
