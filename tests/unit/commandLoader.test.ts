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

/** 디스코드 슬래시 명령어 옵션 규칙 검사 (ApplicationCommandOptionType 숫자값 사용) */
function assertOptions(fileName: string, options: any[] | undefined, path: string): void {
  if (options === undefined) return;

  assert.ok(Array.isArray(options), `${fileName}: ${path} options 배열`);
  assert.ok(options.length <= 25, `${fileName}: ${path} 옵션 25개 이하`);

  const names = new Set<string>();
  let seenOptional = false;

  for (const option of options) {
    const label = `${fileName}: ${path}${option?.name ?? '?'}`;

    assert.ok(option && typeof option.name === 'string', `${label}: name`);
    assert.ok(option.name.length >= 1 && option.name.length <= 32, `${label}: 옵션 이름 1~32자`);
    assert.match(option.name, /^[-_\p{L}\p{N}]{1,32}$/u, `${label}: 옵션 이름 규칙`);
    assert.ok(!names.has(option.name), `${label}: 옵션 이름 중복`);
    names.add(option.name);

    assert.equal(typeof option.description, 'string', `${label}: description`);
    assert.ok(option.description.length >= 1 && option.description.length <= 100, `${label}: 설명 1~100자`);

    // 같은 단계에서는 필수 옵션이 선택 옵션보다 먼저 와야 합니다.
    if (option.required) assert.ok(!seenOptional, `${label}: 필수 옵션이 선택 옵션 뒤에 있음`);
    else seenOptional = true;

    // 1=SUB_COMMAND, 2=SUB_COMMAND_GROUP, 3=STRING, 4=INTEGER, 5=BOOLEAN,
    // 6=USER, 7=CHANNEL, 8=ROLE, 9=MENTIONABLE, 10=NUMBER, 11=ATTACHMENT
    assert.ok([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].includes(option.type), `${label}: 알 수 없는 type ${option.type}`);

    if (option.choices) {
      assert.ok([3, 4, 10].includes(option.type), `${label}: choices 는 STRING/INTEGER/NUMBER 만`);
      assert.ok(option.choices.length >= 1 && option.choices.length <= 25, `${label}: choices 25개 이하`);

      const values = new Set<string>();
      for (const choice of option.choices) {
        assert.ok(choice && typeof choice.name === 'string' && choice.name.length <= 100, `${label}: choice name`);
        const key = String(choice.value);
        assert.ok(!values.has(key), `${label}: choice 값 중복`);
        values.add(key);

        if (option.type === 3) assert.ok(typeof choice.value === 'string' && choice.value.length <= 100);
        else assert.equal(typeof choice.value, 'number', `${label}: choice 값은 숫자`);
      }
    }

    if (option.type === 3) {
      if (option.min_length !== undefined && option.max_length !== undefined) {
        assert.ok(option.min_length <= option.max_length, `${label}: min_length <= max_length`);
      }
      assert.ok((option.min_length ?? 0) >= 0 && (option.max_length ?? 0) <= 6_000, `${label}: 글자 수 범위`);
    }

    if (option.type === 4 || option.type === 10) {
      if (option.min_value !== undefined && option.max_value !== undefined) {
        assert.ok(option.min_value <= option.max_value, `${label}: min_value <= max_value`);
      }
    }

    if (option.type === 1 || option.type === 2) {
      // 하위 명령은 옵션이 없을 수도 있습니다. (예: /다중계정조회 요약)
      if (option.options !== undefined) {
        assert.ok(Array.isArray(option.options), `${label}: 하위 명령 options 는 배열`);
        assertOptions(fileName, option.options, `${path}${option.name}/`);
      }
    } else {
      assert.equal(option.options, undefined, `${label}: 일반 옵션에는 하위 options 를 둘 수 없음`);
    }
  }
}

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

  test('모든 명령어의 옵션이 디스코드 등록 규칙을 지킨다', () => {
    // 디스코드는 규칙을 어긴 명령어 하나 때문에 PUT 전체를 거절합니다.
    // (필수 옵션이 선택 옵션 뒤에 오는 경우가 가장 흔한 실패 원인입니다.)
    for (const entry of loaded) {
      const json = entry.command.data.toJSON();
      assertOptions(entry.fileName, json.options, '');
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
