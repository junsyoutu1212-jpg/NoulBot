import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/**
 * 테스트용 임시 데이터 폴더.
 *
 * store.ts 는 처음 사용할 때 DATA_DIR 을 읽으므로, 각 테스트 파일 맨 위에서
 * 이 함수를 호출하면 그 파일의 저장소가 임시 폴더를 쓰게 됩니다.
 */
export function useTempDataDir(label: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `noulbot-${label.replace(/[^a-z0-9-]/gi, '_')}-`));
  process.env.DATA_DIR = dir;
  return dir;
}

export function removeTempDataDir(dir: string): void {
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch {
    // 이미 지워졌거나 잠겨 있으면 무시합니다.
  }
}

export function dataFilePath(dir: string): string {
  return path.join(dir, 'noulbot.json');
}

export function readDataFile(dir: string): Record<string, any> {
  return JSON.parse(fs.readFileSync(dataFilePath(dir), 'utf8')) as Record<string, any>;
}

export function writeDataFile(dir: string, value: unknown): void {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(dataFilePath(dir), JSON.stringify(value, null, 2), 'utf8');
}

/** 마이크로태스크·타이머 콜백을 모두 비웁니다. */
export async function flushAsync(rounds = 3): Promise<void> {
  for (let i = 0; i < rounds; i += 1) {
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
}

/** 모듈 export 를 잠시 바꿔치기하고 복구 함수를 돌려줍니다. */
export function stub<T extends object, K extends keyof T>(target: T, key: K, value: T[K]): () => void {
  const original = target[key];
  target[key] = value;
  return () => {
    target[key] = original;
  };
}
