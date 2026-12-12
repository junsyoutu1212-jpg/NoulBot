import 'dotenv/config';

import path from 'node:path';

import { REST, Routes } from 'discord.js';

import { collectCommands } from './lib/commandLoader';

/**
 * 슬래시 명령어 등록 스크립트
 * 사용법: npm run deploy
 *
 * 전역(global) 명령어로 등록합니다. 반영에 몇 분~최대 1시간 걸릴 수 있습니다.
 */

const DISCORD_TOKEN = process.env.DISCORD_TOKEN?.trim();
const DISCORD_CLIENT_ID = process.env.DISCORD_CLIENT_ID?.trim();

if (!DISCORD_TOKEN || !DISCORD_CLIENT_ID) {
  console.error('[설정 오류] .env 에 DISCORD_TOKEN 과 DISCORD_CLIENT_ID 를 채워 주세요.');
  process.exit(1);
}

const loaded = collectCommands(path.join(__dirname, 'commands'));
const body = loaded.map((entry) => entry.command.data.toJSON());

if (body.length > 100) {
  console.warn(`[경고] 명령어가 ${body.length}개입니다. 디스코드는 전역 명령어 100개까지만 허용합니다.`);
}

const rest = new REST().setToken(DISCORD_TOKEN);

rest
  .put(Routes.applicationCommands(DISCORD_CLIENT_ID), { body })
  .then((registered) => {
    const list = registered as { id: string; name: string }[];
    console.log(`[NoulBot] 슬래시 명령어 ${list.length}개를 등록했습니다.`);
    for (const command of list) {
      console.log(` - /${command.name}`);
    }
  })
  .catch((error: unknown) => {
    console.error('[NoulBot] 명령어 등록 실패:', error);
    process.exit(1);
  });
