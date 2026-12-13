import 'dotenv/config';

import path from 'node:path';

import { REST, Routes } from 'discord.js';

import { collectCommands } from './lib/commandLoader';

/**
 * 슬래시 명령어 등록 스크립트
 * 사용법: npm run deploy
 *
 * - `DISCORD_GUILD_ID` 가 있으면 그 서버에 길드 명령어로 등록합니다. (즉시 반영)
 * - 없으면 전역 명령어로 등록합니다. (반영에 몇 분~최대 1시간)
 *
 * 디스코드는 길드·전역 모두 애플리케이션당 슬래시 명령어 100개까지만 허용합니다.
 * (NoulBot 은 99개 + 채팅 포인트 자동 적립 1개 = 100개)
 */

const DISCORD_TOKEN = process.env.DISCORD_TOKEN?.trim();
const DISCORD_CLIENT_ID = process.env.DISCORD_CLIENT_ID?.trim();
const DISCORD_GUILD_ID = process.env.DISCORD_GUILD_ID?.trim();

if (!DISCORD_TOKEN || !DISCORD_CLIENT_ID) {
  console.error('[설정 오류] .env 에 DISCORD_TOKEN 과 DISCORD_CLIENT_ID 를 채워 주세요.');
  process.exit(1);
}

const loaded = collectCommands(path.join(__dirname, 'commands'));
const body = loaded.map((entry) => entry.command.data.toJSON());

if (body.length > 100) {
  console.error(`[오류] 명령어가 ${body.length}개입니다. 디스코드는 100개까지만 허용합니다.`);
  process.exit(1);
}

const rest = new REST().setToken(DISCORD_TOKEN);
const route = DISCORD_GUILD_ID
  ? Routes.applicationGuildCommands(DISCORD_CLIENT_ID, DISCORD_GUILD_ID)
  : Routes.applicationCommands(DISCORD_CLIENT_ID);

const MODE = DISCORD_GUILD_ID ? `길드(${DISCORD_GUILD_ID})` : '전역';

rest
  .put(route, { body })
  .then((registered) => {
    const list = registered as { id: string; name: string }[];
    console.log(`[NoulBot] ${MODE} 명령어 ${list.length}개를 등록했습니다.`);
    for (const command of list) {
      console.log(` - /${command.name}`);
    }
  })
  .catch((error: unknown) => {
    console.error('[NoulBot] 명령어 등록 실패:', error);
    process.exit(1);
  });
