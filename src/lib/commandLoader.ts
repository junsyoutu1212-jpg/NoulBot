import fs from 'node:fs';
import path from 'node:path';

import type { BotCommand, CommandCategory } from '../types/command';

const CATEGORIES: CommandCategory[] = ['auth', 'security', 'group', 'user', 'fun'];

export interface LoadedCommand {
  command: BotCommand;
  category: CommandCategory | undefined;
  fileName: string;
  fullPath: string;
}

/** 명령어로 불러오지 않을 파일 (테스트·선언·임시 파일) */
function isCommandFile(name: string): boolean {
  if (!/\.(ts|js)$/.test(name)) return false;
  if (name.endsWith('.d.ts')) return false;
  if (name.startsWith('_') || name.startsWith('.')) return false;
  if (/\.(test|spec)\.[tj]s$/.test(name)) return false;
  return true;
}

/**
 * src/commands 아래의 명령어 파일을 모두 읽습니다.
 * 폴더 이름(auth/security/group/user/fun)이 곧 카테고리가 됩니다.
 *
 * - 파일은 이름순으로 읽어 실행 순서를 일정하게 유지합니다.
 * - 한 파일이 문법 오류 등으로 불러오지 못해도 봇 전체가 죽지 않고, 그 파일만 건너뜁니다.
 * - 같은 이름의 슬래시 명령어가 두 번 정의되면 뒤 파일을 건너뜁니다.
 *   (디스코드는 이름이 중복된 명령어를 등록하지 못하므로 조용히 덮어쓰지 않습니다.)
 */
export function collectCommands(dir: string, category?: CommandCategory): LoadedCommand[] {
  const result: LoadedCommand[] = [];
  const seen = new Set<string>();

  collectInto(dir, category, result, seen);
  return result;
}

function collectInto(
  dir: string,
  category: CommandCategory | undefined,
  result: LoadedCommand[],
  seen: Set<string>,
): void {
  let entries: fs.Dirent[];

  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch (error) {
    console.warn(`[명령어] 폴더를 읽지 못했습니다: ${dir}`, error);
    return;
  }

  // 파일 시스템 순서에 의존하지 않도록 이름순으로 정렬합니다.
  entries.sort((a, b) => a.name.localeCompare(b.name, 'ko'));

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);

    if (entry.isDirectory()) {
      if (entry.name.startsWith('.')) continue;
      const nextCategory = CATEGORIES.find((name) => name === entry.name) ?? category;
      collectInto(fullPath, nextCategory, result, seen);
      continue;
    }

    if (!isCommandFile(entry.name)) continue;

    let command: BotCommand;

    try {
      const imported = require(fullPath) as BotCommand | { default: BotCommand };
      command = 'default' in imported ? imported.default : imported;
    } catch (error) {
      console.error(`[명령어] ${entry.name} 을(를) 불러오지 못했습니다.`, error);
      continue;
    }

    if (!command?.data || typeof command.data.name !== 'string' || !command.data.name) {
      console.warn(`[명령어] ${entry.name} 은 data.name 이 없어 건너뜁니다.`);
      continue;
    }

    if (typeof command.execute !== 'function') {
      console.warn(`[명령어] /${command.data.name} (${entry.name}) 은 execute 가 없어 건너뜁니다.`);
      continue;
    }

    if (seen.has(command.data.name)) {
      console.warn(`[명령어] /${command.data.name} 이(가) 중복 정의되어 ${entry.name} 을(를) 건너뜁니다.`);
      continue;
    }

    seen.add(command.data.name);
    if (!command.category && category) command.category = category;

    result.push({ command, category: command.category, fileName: entry.name, fullPath });
  }
}
