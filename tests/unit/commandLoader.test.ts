import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, describe, test } from 'node:test';

import { collectCommands } from '../../src/lib/commandLoader';

const COMMANDS_DIR = path.join(__dirname, '../../src/commands');
const EXPECTED_COUNTS: Record<string, number> = {
  auth: 10,
  security: 21,
  group: 23,
  user: 18,
  fun: 27,
};

const tmpDirs: string[] = [];

function makeTempTree(files: Record<string, string>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'noulbot-loader-'));
  tmpDirs.push(dir);

  for (const [relative, content] of Object.entries(files)) {
    const full = path.join(dir, relative);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content, 'utf8');
  }

  return dir;
}

function commandFile(name: string): string {
  return `module.exports = { data: { name: '${name}' }, execute: async () => {} };\n`;
}

after(() => {
  for (const dir of tmpDirs) fs.rmSync(dir, { recursive: true, force: true });
});

describe('실제 명령어 폴더', () => {
  const loaded = collectCommands(COMMANDS_DIR);

  test('99개 명령어를 모두 불러온다', () => {
    assert.equal(loaded.length, 99);
  });

  test('분류별 개수가 맞고 폴더와 일치한다', () => {
    const counts: Record<string, number> = {};

    for (const entry of loaded) {
      const folder = path.basename(path.dirname(entry.fullPath));
      assert.equal(entry.category, folder, `${entry.fileName} 의 카테고리`);
      counts[folder] = (counts[folder] ?? 0) + 1;
    }

    assert.deepEqual(counts, EXPECTED_COUNTS);
  });

  test('명령어 이름이 중복되지 않는다', () => {
    const names = loaded.map((entry) => entry.command.data.name);
    assert.equal(new Set(names).size, names.length);
  });

  test('모든 명령어의 data.toJSON() 이 디스코드 형식에 맞는다', () => {
    for (const entry of loaded) {
      const json = entry.command.data.toJSON();

      assert.ok(json.name, `${entry.fileName}: name`);
      assert.match(json.name, /^[a-z0-9가-힣_-]{1,32}$/i, `${entry.fileName}: 이름 규칙`);
      assert.ok(json.description, `${entry.fileName}: description`);
      assert.ok(json.description.length <= 100, `${entry.fileName}: 설명 100자 이하`);
      if (json.options) {
        assert.ok(Array.isArray(json.options));
        assert.ok(json.options.length <= 25, `${entry.fileName}: 옵션 25개 이하`);
      }
    }
  });

  test('모든 명령어에 execute 함수가 있다', () => {
    for (const entry of loaded) {
      assert.equal(typeof entry.command.execute, 'function', entry.fileName);
    }
  });

  test('자동완성이 있는 명령어는 함수다', () => {
    const withAutocomplete = loaded.filter((entry) => entry.command.autocomplete);

    assert.ok(withAutocomplete.length >= 2, '상점·명령어권한설정 등');
    for (const entry of withAutocomplete) {
      assert.equal(typeof entry.command.autocomplete, 'function');
    }
  });

  test('파일 이름과 명령어 이름이 크게 어긋나지 않는다', () => {
    for (const entry of loaded) {
      const base = entry.fileName.replace(/\.(ts|js)$/, '');
      assert.equal(base, entry.command.data.name, `${entry.fileName} → /${entry.command.data.name}`);
    }
  });
});

describe('불러오기 규칙', () => {
  test('폴더 이름이 카테고리가 된다', () => {
    const dir = makeTempTree({
      'auth/a.ts': commandFile('a'),
      'security/b.ts': commandFile('b'),
    });

    const loaded = collectCommands(dir);
    assert.deepEqual(
      loaded.map((entry) => [entry.command.data.name, entry.category]),
      [
        ['a', 'auth'],
        ['b', 'security'],
      ],
    );
  });

  test('분류가 아닌 하위 폴더는 부모 카테고리를 물려받는다', () => {
    const dir = makeTempTree({ 'fun/sub/c.ts': commandFile('c') });
    assert.equal(collectCommands(dir)[0]?.category, 'fun');
  });

  test('같은 이름의 명령어는 뒤 파일을 건너뛴다', () => {
    const dir = makeTempTree({
      'auth/one.ts': commandFile('same'),
      'auth/two.ts': commandFile('same'),
    });

    const loaded = collectCommands(dir);
    assert.equal(loaded.length, 1);
    assert.equal(loaded[0]?.fileName, 'one.ts');
  });

  test('data 나 execute 가 없는 파일은 건너뛴다', () => {
    const dir = makeTempTree({
      'auth/no-data.ts': `module.exports = { execute: async () => {} };\n`,
      'auth/no-execute.ts': `module.exports = { data: { name: 'x' } };\n`,
      'auth/ok.ts': commandFile('ok'),
    });

    const loaded = collectCommands(dir);
    assert.deepEqual(
      loaded.map((entry) => entry.command.data.name),
      ['ok'],
    );
  });

  test('문법 오류가 있는 파일이 있어도 나머지는 불러온다', () => {
    const dir = makeTempTree({
      'auth/broken.ts': '이건 타입스크립트가 아님 ???',
      'auth/ok.ts': commandFile('ok'),
    });

    const loaded = collectCommands(dir);
    assert.deepEqual(
      loaded.map((entry) => entry.command.data.name),
      ['ok'],
    );
  });

  test('테스트/선언/임시 파일은 무시한다', () => {
    const dir = makeTempTree({
      'auth/real.ts': commandFile('real'),
      'auth/real.test.ts': commandFile('test-file'),
      'auth/types.d.ts': 'export {};\n',
      'auth/_helper.ts': commandFile('helper'),
      'auth/.hidden.ts': commandFile('hidden'),
      'auth/readme.md': '문서',
    });

    const loaded = collectCommands(dir);
    assert.deepEqual(
      loaded.map((entry) => entry.command.data.name),
      ['real'],
    );
  });

  test('폴더가 없으면 빈 배열', () => {
    assert.deepEqual(collectCommands(path.join(os.tmpdir(), 'noulbot-없는-폴더-xyz')), []);
  });

  test('파일은 이름순으로 읽는다', () => {
    const dir = makeTempTree({
      'group/b.ts': commandFile('b'),
      'group/a.ts': commandFile('a'),
      'group/c.ts': commandFile('c'),
    });

    assert.deepEqual(
      collectCommands(dir).map((entry) => entry.command.data.name),
      ['a', 'b', 'c'],
    );
  });

  test('이미 category 가 있는 명령어는 폴더 값으로 덮어쓰지 않는다', () => {
    const dir = makeTempTree({
      'auth/custom.ts': `module.exports = { category: 'fun', data: { name: 'custom' }, execute: async () => {} };\n`,
    });

    assert.equal(collectCommands(dir)[0]?.category, 'fun');
  });
});
