import 'dotenv/config';

import path from 'node:path';

import {
  Client,
  Collection,
  Events,
  GatewayIntentBits,
} from 'discord.js';
import type { GuildMember } from 'discord.js';

import { collectCommands } from './lib/commandLoader';
import { handleGuildMemberAdd } from './events/guildMemberAdd';
import { handleGuildMemberUpdate } from './events/guildMemberUpdate';
import { handleInteraction } from './events/interactionCreate';
import { handleMessage } from './events/messageCreate';
import { startMonitors, stopMonitors } from './services/monitors';
import { checkGroupAccess } from './services/roblox';
import { resumeRaidLocks } from './services/security';
import { saveNow } from './services/store';
import type { BotCommand, BotConfig } from './types/command';

/**
 * NoulBot 진입점
 * - .env 검증, Open Cloud API 키 점검, 명령어/이벤트 등록, 감시 시작
 */

function fail(message: string): never {
  console.error(`[설정 오류] ${message}`);
  process.exit(1);
}

function requireEnv(key: string): string {
  const value = process.env[key];
  if (!value || !value.trim()) {
    fail(`.env 에 ${key} 값이 없습니다. .env.example 을 참고해 채워 주세요.`);
  }
  return value.trim();
}

const DISCORD_TOKEN = requireEnv('DISCORD_TOKEN');
requireEnv('ROBLOX_API_KEY');
const ROBLOX_GROUP_ID = requireEnv('ROBLOX_GROUP_ID');

const groupId = Number(ROBLOX_GROUP_ID);
if (!Number.isInteger(groupId) || groupId <= 0) {
  fail('ROBLOX_GROUP_ID 는 그룹 주소에 있는 숫자여야 합니다.');
}

const verifiedRoleId = process.env.VERIFIED_ROLE_ID?.trim() ?? '';
const adminRoleId = process.env.ADMIN_ROLE_ID?.trim() ?? '';

if (!verifiedRoleId) console.warn('[설정] VERIFIED_ROLE_ID 가 비어 있어 인증 역할을 지급하지 않습니다.');
if (!adminRoleId) console.warn('[설정] ADMIN_ROLE_ID 가 비어 있어 "역할 관리" 권한으로만 관리자 명령을 쓸 수 있습니다.');

const config: BotConfig = { groupId, verifiedRoleId, adminRoleId };

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    // 채팅 포인트·도배/매크로 감지는 메시지 본문이 필요합니다.
    // (Developer Portal > Bot > Privileged Gateway Intents 에서 켜 둔 상태)
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildMembers,
  ],
});

client.commands = new Collection<string, BotCommand>();
client.config = config;

for (const loaded of collectCommands(path.join(__dirname, 'commands'))) {
  client.commands.set(loaded.command.data.name, loaded.command);
  console.log(`[명령어] /${loaded.command.data.name} (${loaded.category ?? '기타'})`);
}

console.log(`[명령어] 총 ${client.commands.size}개 로드`);

client.once(Events.ClientReady, (readyClient) => {
  console.log(`[NoulBot] 디스코드 로그인 완료: ${readyClient.user.tag} (서버 ${readyClient.guilds.cache.size}개)`);
  startMonitors(readyClient);

  // 재시작 전에 켜 둔 레이드 잠금이 남아 있으면 이어서 해제합니다.
  void resumeRaidLocks(readyClient).catch((error) => {
    console.error('[NoulBot] 레이드 잠금 복구 실패:', error);
  });
});

client.on(Events.InteractionCreate, (interaction) => {
  void handleInteraction(client, interaction).catch((error) => {
    console.error('[NoulBot] 상호작용 처리 실패:', error);
  });
});

client.on(Events.MessageCreate, (message) => {
  void handleMessage(client, message).catch((error) => {
    console.error('[NoulBot] 메시지 처리 실패:', error);
  });
});

client.on(Events.GuildMemberAdd, (member) => {
  void handleGuildMemberAdd(client, member).catch((error) => {
    console.error('[NoulBot] 입장 처리 실패:', error);
  });
});

client.on(Events.GuildMemberUpdate, (oldMember, newMember) => {
  void handleGuildMemberUpdate(client, oldMember as GuildMember, newMember).catch((error) => {
    console.error('[NoulBot] 역할 변경 처리 실패:', error);
  });
});

client.on(Events.Error, (error) => {
  console.error('[Discord] 클라이언트 오류:', error);
});

async function start(): Promise<void> {
  // Open Cloud API 키가 해당 그룹에 접근할 수 있는지 먼저 확인합니다.
  try {
    const group = await checkGroupAccess(groupId);
    console.log(`[NoulBot] Open Cloud API 연결 확인: ${group.name} (${group.memberCount.toLocaleString('ko-KR')}명)`);
  } catch (error) {
    console.error('[NoulBot] Open Cloud API 점검 실패:', (error as Error).message);
    fail(
      `ROBLOX_API_KEY 로 그룹 ${groupId} 에 접근하지 못했습니다. 키가 유효한지, ` +
        'group:read·group:write·legacy-group:manage 스코프와 그룹 권한이 있는지 확인해 주세요.',
    );
  }

  try {
    await client.login(DISCORD_TOKEN);
  } catch (error) {
    console.error('[NoulBot] 디스코드 로그인 실패:', error);
    console.error(
      '[NoulBot] Developer Portal > Bot 에서 SERVER MEMBERS INTENT 와 MESSAGE CONTENT INTENT 를 켜 주세요.',
    );
    process.exit(1);
  }
}

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    console.log(`[NoulBot] ${signal} 수신, 종료합니다.`);
    stopMonitors();
    saveNow();
    client.destroy();
    process.exit(0);
  });
}

process.on('unhandledRejection', (reason) => {
  console.error('[NoulBot] 처리되지 않은 Promise 거부:', reason);
});

// 예상하지 못한 예외로 프로세스가 죽기 전에 데이터를 잃지 않도록 저장하고 종료합니다.
process.on('uncaughtException', (error) => {
  console.error('[NoulBot] 처리되지 않은 예외:', error);
  try {
    stopMonitors();
    saveNow();
  } catch (flushError) {
    console.error('[NoulBot] 종료 전 저장 실패:', flushError);
  } finally {
    process.exit(1);
  }
});

void handleInteraction; // 이벤트 핸들러 참조 유지

start().catch((error) => {
  console.error('[NoulBot] 시작 실패:', error);
  process.exit(1);
});
