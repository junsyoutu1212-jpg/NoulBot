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

/**
 * src/commands 아래의 명령어 파일을 모두 읽습니다.
 * 폴더 이름(auth/security/group/user/fun)이 곧 카테고리가 됩니다.
 */
export function collectCommands(dir: string, category?: CommandCategory): LoadedCommand[] {
  const result: LoadedCommand[] = [];

  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);

    if (entry.isDirectory()) {
      const nextCategory = CATEGORIES.find((name) => name === entry.name) ?? category;
      result.push(...collectCommands(fullPath, nextCategory));
      continue;
    }

    if (!/\.(ts|js)$/.test(entry.name) || entry.name.endsWith('.d.ts')) continue;

    const imported = require(fullPath) as BotCommand | { default: BotCommand };
    const command = 'default' in imported ? imported.default : imported;

    if (!command?.data || typeof command.execute !== 'function') {
      console.warn(`[명령어] ${entry.name} 은 data/execute 가 없어 건너뜁니다.`);
      continue;
    }

    if (!command.category && category) command.category = category;

    result.push({ command, category: command.category, fileName: entry.name, fullPath });
  }

  return result;
}
