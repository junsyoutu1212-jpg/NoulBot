import assert from 'node:assert/strict';
import fs from 'node:fs';
import { after, afterEach, beforeEach, describe, test } from 'node:test';
import { PermissionFlagsBits } from 'discord.js';

import * as store from '../../src/services/store';
import {
  createNobloxStubber,
  groupInfo,
  lastDescription,
  lastFieldValues,
  lastFooter,
  loadCommand,
  staffInteraction,
  userInfo,
} from '../helpers/command';
import { createAutocompleteInteraction, createClient, createGuild, createInteraction, createMember, lastEmbed } from '../helpers/fakes';
import { dataFilePath, removeTempDataDir, useTempDataDir } from '../helpers/sandbox';

const dataDir = useTempDataDir('commands-security');
const GUILD = 'guild-1';
const stubber = createNobloxStubber();

const 블랙리스트추가 = loadCommand('../../src/commands/security/블랙리스트추가');
const 블랙리스트해제 = loadCommand('../../src/commands/security/블랙리스트해제');
const 블랙리스트목록 = loadCommand('../../src/commands/security/블랙리스트목록');
const 그룹추방 = loadCommand('../../src/commands/security/그룹추방');
const 대량승급감지 = loadCommand('../../src/commands/security/대량승급감지');
const 감사로그감시 = loadCommand('../../src/commands/security/감사로그감시');
const 로벅스지출알림 = loadCommand('../../src/commands/security/로벅스지출알림');
const 역할잠금 = loadCommand('../../src/commands/security/역할잠금');
const 명령어권한설정 = loadCommand('../../src/commands/security/명령어권한설정');
const 보안점검 = loadCommand('../../src/commands/security/보안점검');
const 안티어뷰징 = loadCommand('../../src/commands/security/안티어뷰징');
const 상세로그설정 = loadCommand('../../src/commands/security/상세로그설정');
const 경고 = loadCommand('../../src/commands/security/경고');
const 경고해제 = loadCommand('../../src/commands/security/경고해제');
const 경고목록 = loadCommand('../../src/commands/security/경고목록');

function resetStore(): void {
  store.saveNow();
  fs.rmSync(dataFilePath(dataDir), { force: true });
  store.reloadFromDisk();
  stubber.restoreAll();
}

beforeEach(resetStore);
afterEach(() => stubber.restoreAll());
after(() => removeTempDataDir(dataDir));

function stubLookup(id = 1001, name = 'BadUser'): void {
  stubber.stub('getIdFromUsername', id);
  stubber.stub('getUserInfo', (requested: number) => userInfo(requested, { name }));
}

function role(id = 'role-1') {
  return { id, name: `역할-${id}`, toString: () => `<@&${id}>` };
}

describe('블랙리스트', () => {
  test('/블랙리스트추가 는 계정을 등록한다', async () => {
    stubLookup();
    const interaction = staffInteraction({ values: { 닉네임: 'BadUser', 사유: '어뷰징' } });

    await 블랙리스트추가.execute(interaction);

    assert.equal(store.isBlacklisted(1001), true);
    assert.match(lastDescription(interaction) || lastFieldValues(interaction), /BadUser/);
    assert.ok(store.getLogs(GUILD, 'security').some((log) => log.title.includes('블랙리스트 추가')));
  });

  test('/블랙리스트추가 는 추방 옵션도 처리한다', async () => {
    stubLookup();
    const exileCalls = stubber.stub('exile', null);

    const interaction = staffInteraction({ values: { 닉네임: 'BadUser', 사유: '사유', 추방: true } });
    await 블랙리스트추가.execute(interaction);

    assert.deepEqual(exileCalls[0], [1234567, 1001]);
  });

  test('/블랙리스트추가 는 이미 등록된 계정을 안내', async () => {
    stubLookup();
    store.addBlacklist({ robloxId: 1001, robloxName: 'BadUser', reason: 'x', addedBy: 'a', addedAt: '2026-01-01' });

    const interaction = staffInteraction({ values: { 닉네임: 'BadUser', 사유: '사유' } });
    await 블랙리스트추가.execute(interaction);
    assert.match(lastDescription(interaction), /이미 블랙리스트/);
  });

  test('/블랙리스트해제 는 계정을 지운다', async () => {
    stubLookup();
    store.addBlacklist({ robloxId: 1001, robloxName: 'BadUser', reason: 'x', addedBy: 'a', addedAt: '2026-01-01' });

    const interaction = staffInteraction({ values: { 닉네임: 'BadUser' } });
    await 블랙리스트해제.execute(interaction);

    assert.equal(store.isBlacklisted(1001), false);
  });

  test('/블랙리스트해제 는 없는 계정을 안내', async () => {
    stubLookup();
    const interaction = staffInteraction({ values: { 닉네임: 'BadUser' } });
    await 블랙리스트해제.execute(interaction);
    assert.match(lastDescription(interaction), /블랙리스트에 없습니다/);
  });

  test('/블랙리스트목록 은 비어 있으면 안내', async () => {
    const interaction = staffInteraction();
    await 블랙리스트목록.execute(interaction);
    assert.match(lastDescription(interaction), /비어 있습니다/);
  });

  test('/블랙리스트목록 은 등록된 계정을 보여준다', async () => {
    store.addBlacklist({ robloxId: 1001, robloxName: 'BadUser', reason: '어뷰징', addedBy: 'a', addedAt: '2026-01-01' });

    const interaction = staffInteraction();
    await 블랙리스트목록.execute(interaction);

    assert.match(lastDescription(interaction), /BadUser/);
    assert.match(lastFooter(interaction), /총 1개/);
  });
});

describe('/그룹추방', () => {
  test('추방하고 블랙리스트에 추가할 수 있다', async () => {
    stubLookup();
    const exileCalls = stubber.stub('exile', null);
    const interaction = staffInteraction({ values: { 닉네임: 'BadUser', 사유: '규칙 위반', 블랙리스트: true } });

    await 그룹추방.execute(interaction);

    assert.deepEqual(exileCalls[0], [1234567, 1001]);
    assert.equal(store.isBlacklisted(1001), true);
    assert.ok(store.getLogs(GUILD, 'security').some((log) => log.title.includes('그룹 추방')));
  });

  test('추방 실패는 안내 문구로', async () => {
    stubLookup();
    stubber.stub('exile', () => {
      throw new Error('404 not found');
    });

    const interaction = staffInteraction({ values: { 닉네임: 'BadUser' } });
    await 그룹추방.execute(interaction);
    assert.match(lastDescription(interaction), /찾지 못했습니다/);
  });
});

describe('감시 설정', () => {
  test('/감사로그감시 켜기 는 주기와 채널을 저장한다', async () => {
    const interaction = staffInteraction({
      values: { __subcommand: '켜기', 채널: { id: 'ch-security' }, 주기: 120 },
    });

    await 감사로그감시.execute(interaction);

    const config = store.getGuild(GUILD).monitors.auditLog;
    assert.equal(config.enabled, true);
    assert.equal(config.intervalSec, 120);
    assert.equal(store.getLogChannel(GUILD, 'security'), 'ch-security');
  });

  test('/감사로그감시 끄기 와 상태', async () => {
    store.getGuild(GUILD).monitors.auditLog.enabled = true;
    store.save();

    const off = staffInteraction({ values: { __subcommand: '끄기' } });
    await 감사로그감시.execute(off);
    assert.equal(store.getGuild(GUILD).monitors.auditLog.enabled, false);

    const status = staffInteraction({ values: { __subcommand: '상태' } });
    await 감사로그감시.execute(status);
    assert.match(lastFieldValues(status), /상태=꺼짐/);
  });

  test('/대량승급감지 설정 을 바꾼다', async () => {
    const interaction = staffInteraction({
      values: { __subcommand: '설정', 사용: true, 임계값: 7, 시간: 120 },
    });

    await 대량승급감지.execute(interaction);

    const config = store.getGuild(GUILD).monitors.auditLog;
    assert.equal(config.massRankThreshold, 7);
    assert.equal(config.massRankWindowSec, 120);
    assert.equal(config.enabled, true);
  });

  test('/대량승급감지 상태 를 보여준다', async () => {
    const interaction = staffInteraction({ values: { __subcommand: '상태' } });
    await 대량승급감지.execute(interaction);
    assert.match(lastFieldValues(interaction), /임계값=5건/);
  });

  test('/로벅스지출알림 켜기/끄기/상태', async () => {
    const on = staffInteraction({ values: { __subcommand: '켜기', 임계값: 1000 } });
    await 로벅스지출알림.execute(on);

    const config = store.getGuild(GUILD).monitors.auditLog;
    assert.equal(config.robuxAlertEnabled, true);
    assert.equal(config.robuxThreshold, 1000);
    assert.equal(config.enabled, true);

    const off = staffInteraction({ values: { __subcommand: '끄기' } });
    await 로벅스지출알림.execute(off);
    assert.equal(store.getGuild(GUILD).monitors.auditLog.robuxAlertEnabled, false);
  });
});

describe('/역할잠금', () => {
  test('잠그고 목록에 보여준다', async () => {
    const lock = staffInteraction({ values: { __subcommand: '잠금', 역할: role('role-x') } });
    await 역할잠금.execute(lock);
    assert.equal(store.listLockedRoles(GUILD).length, 1);

    const list = staffInteraction({ values: { __subcommand: '목록' } });
    await 역할잠금.execute(list);
    assert.match(lastDescription(list), /role-x/);
  });

  test('잠금 해제', async () => {
    store.lockRole(GUILD, 'role-x', 'admin');
    const interaction = staffInteraction({ values: { __subcommand: '해제', 역할: role('role-x') } });

    await 역할잠금.execute(interaction);
    assert.equal(store.listLockedRoles(GUILD).length, 0);
  });

  test('잠기지 않은 역할 해제는 안내', async () => {
    const interaction = staffInteraction({ values: { __subcommand: '해제', 역할: role('role-x') } });
    await 역할잠금.execute(interaction);
    assert.match(lastDescription(interaction), /잠겨 있지 않았습니다/);
  });
});

describe('/명령어권한설정', () => {
  function clientWith(commandNames: string[]) {
    return createClient({ commands: commandNames.map((name) => [name, { data: { name } }]) });
  }

  test('역할을 추가하고 목록에서 보여준다', async () => {
    const interaction = staffInteraction({
      client: clientWith(['직급변경']),
      values: { __subcommand: '설정', 명령어: '직급변경', 역할: role('role-a') },
    });

    await 명령어권한설정.execute(interaction);
    assert.deepEqual(store.getCommandRoles(GUILD, '직급변경'), ['role-a']);

    const list = staffInteraction({ client: clientWith(['직급변경']), values: { __subcommand: '목록' } });
    await 명령어권한설정.execute(list);
    assert.match(lastDescription(list), /role-a/);
  });

  test('이미 허용된 역할은 중복 추가하지 않는다', async () => {
    store.setCommandRoles(GUILD, '직급변경', ['role-a']);
    const interaction = staffInteraction({
      client: clientWith(['직급변경']),
      values: { __subcommand: '설정', 명령어: '직급변경', 역할: role('role-a') },
    });

    await 명령어권한설정.execute(interaction);
    assert.match(lastDescription(interaction), /이미/);
    assert.deepEqual(store.getCommandRoles(GUILD, '직급변경'), ['role-a']);
  });

  test('없는 명령어는 안내', async () => {
    const interaction = staffInteraction({
      client: clientWith([]),
      values: { __subcommand: '설정', 명령어: '없음', 역할: role('role-a') },
    });

    await 명령어권한설정.execute(interaction);
    assert.match(lastDescription(interaction), /찾을 수 없습니다/);
  });

  test('해제하면 제한이 사라진다', async () => {
    store.setCommandRoles(GUILD, '직급변경', ['role-a']);
    const interaction = staffInteraction({
      client: clientWith(['직급변경']),
      values: { __subcommand: '해제', 명령어: '/직급변경' },
    });

    await 명령어권한설정.execute(interaction);
    assert.deepEqual(store.getCommandRoles(GUILD, '직급변경'), []);
  });

  test('자동완성은 명령어 이름을 제안한다', async () => {
    const client = clientWith(['직급변경', '지갑']);
    const interaction = createAutocompleteInteraction({
      focused: { name: '명령어', value: '지' },
      client,
    });

    await 명령어권한설정.autocomplete(interaction);
    assert.deepEqual(interaction.responded[0], [{ name: '/지갑', value: '지갑' }]);
  });
});

describe('/보안점검', () => {
  test('점검 항목을 보여준다', async () => {
    stubber.stub('getCurrentUser', 'BotAccount');
    stubber.stub('getGroup', groupInfo());
    store.lockRole(GUILD, 'role-x', 'admin');

    const me = createMember({ id: 'bot', permissions: [PermissionFlagsBits.ManageRoles] });
    const guild = createGuild({ id: GUILD, me });
    const interaction = staffInteraction({ guild });

    await 보안점검.execute(interaction);

    const text = lastDescription(interaction);
    assert.match(text, /로블록스 로그인: BotAccount/);
    assert.match(text, /테스트 그룹/);
    assert.match(text, /잠긴 역할: 1개/);
  });

  test('로그인 실패도 점검 결과에 표시한다', async () => {
    stubber.stub('getCurrentUser', () => {
      throw new Error('InvalidCookie');
    });
    stubber.stub('getGroup', groupInfo());

    const interaction = staffInteraction({ guild: createGuild({ id: GUILD }) });
    await 보안점검.execute(interaction);

    assert.match(lastDescription(interaction), /로그인 실패/);
  });
});

describe('/안티어뷰징', () => {
  test('상태를 보여준다', async () => {
    const interaction = staffInteraction({ values: { __subcommand: '상태' } });
    await 안티어뷰징.execute(interaction);
    assert.match(lastFieldValues(interaction), /도배 기준=8초 \/ 6개/);
  });

  test('설정을 바꾼다', async () => {
    const interaction = staffInteraction({
      values: {
        __subcommand: '설정',
        채팅포인트: false,
        메시지당포인트: 5,
        쿨타임: 10,
        도배개수: 10,
        베팅한도: 0,
        자동잠금: false,
      },
    });

    await 안티어뷰징.execute(interaction);

    const config = store.getGuild(GUILD).antiAbuse;
    assert.equal(config.chatPointsEnabled, false);
    assert.equal(config.pointsPerMessage, 5);
    assert.equal(config.pointCooldownSec, 10);
    assert.equal(config.spamMaxMessages, 10);
    assert.equal(config.betDailyLimit, 0);
    assert.equal(config.raidAutoLockdown, false);
  });

  test('관리자가 아니면 거부', async () => {
    const interaction = createInteraction({ values: { __subcommand: '상태' } });
    await 안티어뷰징.execute(interaction);
    assert.match(lastDescription(interaction), /관리자만/);
  });
});

describe('/상세로그설정', () => {
  test('분류별 채널을 설정하고 해제한다', async () => {
    const set = staffInteraction({
      values: { __subcommand: '설정', 카테고리: 'auth', 채널: { id: 'ch-auth' } },
    });
    await 상세로그설정.execute(set);
    assert.equal(store.getLogChannel(GUILD, 'auth'), 'ch-auth');

    const list = staffInteraction({ values: { __subcommand: '목록' } });
    await 상세로그설정.execute(list);
    assert.match(lastDescription(list), /ch-auth/);

    const unset = staffInteraction({ values: { __subcommand: '해제', 카테고리: 'auth' } });
    await 상세로그설정.execute(unset);
    assert.equal(store.getLogChannel(GUILD, 'auth'), undefined);
  });
});

describe('/경고', () => {
  function guildWith(target: ReturnType<typeof createMember>) {
    const me = createMember({ id: 'bot', permissions: [PermissionFlagsBits.ModerateMembers] });
    return createGuild({ id: GUILD, members: [target], me });
  }

  test('경고를 저장하고 로그를 남긴다', async () => {
    const target = createMember({ id: 'target-1' });
    const interaction = staffInteraction({
      guild: guildWith(target),
      values: { 유저: { id: 'target-1', tag: 'target#0001' }, 사유: '규칙 위반' },
    });

    await 경고.execute(interaction);

    assert.equal(store.countWarnings(GUILD, 'target-1'), 1);
    assert.match(lastFieldValues(interaction), /누적=1회/);
    assert.ok(store.getLogs(GUILD, 'security').some((log) => log.title.includes('경고 부여')));
  });

  test('3회 누적이면 10분 타임아웃을 건다', async () => {
    const target = createMember({ id: 'target-1' });
    store.addWarning(GUILD, { userId: 'target-1', moderatorId: 'm', reason: '1' });
    store.addWarning(GUILD, { userId: 'target-1', moderatorId: 'm', reason: '2' });

    const interaction = staffInteraction({
      guild: guildWith(target),
      values: { 유저: { id: 'target-1', tag: 'target#0001' }, 사유: '3번째' },
    });
    await 경고.execute(interaction);

    assert.equal(target.timeouts.length, 1);
    assert.equal(target.timeouts[0]?.ms, 600_000);
    assert.match(lastFieldValues(interaction), /타임아웃 적용/);
  });

  test('봇에게는 경고할 수 없다', async () => {
    const interaction = staffInteraction({
      guild: guildWith(createMember({ id: 'target-1' })),
      values: { 유저: { id: 'target-1', tag: 't', bot: true }, 사유: '사유' },
    });
    await 경고.execute(interaction);
    assert.match(lastDescription(interaction), /봇에게는/);
  });

  test('자기 자신에게는 경고할 수 없다', async () => {
    const me = createMember({ id: 'admin-1' });
    const interaction = staffInteraction({
      guild: createGuild({ id: GUILD, members: [me] }),
      userId: 'admin-1',
      values: { 유저: { id: 'admin-1', tag: 'me' }, 사유: '사유' },
    });
    await 경고.execute(interaction);
    assert.match(lastDescription(interaction), /자기 자신/);
  });

  test('서버에 없는 유저는 안내', async () => {
    const interaction = staffInteraction({
      guild: createGuild({ id: GUILD }),
      values: { 유저: { id: 'ghost', tag: 'g' }, 사유: '사유' },
    });
    await 경고.execute(interaction);
    assert.match(lastDescription(interaction), /서버에 없는/);
  });

  test('타임아웃 권한이 없으면 건너뛴다', async () => {
    const target = createMember({ id: 'target-1' });
    const me = createMember({ id: 'bot', permissions: [] });
    const guild = createGuild({ id: GUILD, members: [target], me });
    store.addWarning(GUILD, { userId: 'target-1', moderatorId: 'm', reason: '1' });
    store.addWarning(GUILD, { userId: 'target-1', moderatorId: 'm', reason: '2' });

    const interaction = staffInteraction({
      guild,
      values: { 유저: { id: 'target-1', tag: 't' }, 사유: '3' },
    });
    await 경고.execute(interaction);

    assert.equal(target.timeouts.length, 0);
    assert.match(lastFieldValues(interaction), /권한 없음/);
  });
});

describe('/경고해제', () => {
  test('번호로 하나를 지운다', async () => {
    const warning = store.addWarning(GUILD, { userId: 'target-1', moderatorId: 'm', reason: '사유' });
    const interaction = staffInteraction({ values: { 유저: { id: 'target-1', tag: 't' }, 번호: warning.id } });

    await 경고해제.execute(interaction);
    assert.equal(store.countWarnings(GUILD, 'target-1'), 0);
    assert.match(lastDescription(interaction), /지웠습니다/);
  });

  test('없는 번호는 안내', async () => {
    const interaction = staffInteraction({ values: { 유저: { id: 'target-1', tag: 't' }, 번호: 99 } });
    await 경고해제.execute(interaction);
    assert.match(lastDescription(interaction), /찾지 못했습니다/);
  });

  test('전체 옵션으로 모두 지운다', async () => {
    store.addWarning(GUILD, { userId: 'target-1', moderatorId: 'm', reason: '1' });
    store.addWarning(GUILD, { userId: 'target-1', moderatorId: 'm', reason: '2' });

    const interaction = staffInteraction({ values: { 유저: { id: 'target-1', tag: 't' }, 전체: true } });
    await 경고해제.execute(interaction);

    assert.equal(store.countWarnings(GUILD, 'target-1'), 0);
    assert.match(lastDescription(interaction), /2건/);
  });

  test('아무 옵션도 없으면 사용법을 보여준다', async () => {
    store.addWarning(GUILD, { userId: 'target-1', moderatorId: 'm', reason: '1' });
    const interaction = staffInteraction({ values: { 유저: { id: 'target-1', tag: 't' } } });

    await 경고해제.execute(interaction);
    assert.match(String(lastEmbed(interaction)?.title ?? ''), /경고 해제 방법/);
    assert.match(lastDescription(interaction), /번호.*전체/s);
  });
});

describe('/경고목록', () => {
  test('본인 경고는 누구나 볼 수 있다', async () => {
    store.addWarning(GUILD, { userId: 'user-1', moderatorId: 'm', reason: '내 경고' });
    const interaction = createInteraction({ values: {} });

    await 경고목록.execute(interaction);
    assert.match(lastDescription(interaction), /내 경고/);
  });

  test('다른 사람의 경고는 관리자만 볼 수 있다', async () => {
    store.addWarning(GUILD, { userId: 'other', moderatorId: 'm', reason: '남의 경고' });
    const denied = createInteraction({ values: { 유저: { id: 'other', tag: 'o' } } });

    await 경고목록.execute(denied);
    assert.match(lastDescription(denied), /관리자만/);

    const allowed = staffInteraction({ values: { 유저: { id: 'other', tag: 'o' } } });
    await 경고목록.execute(allowed);
    assert.match(lastDescription(allowed), /남의 경고/);
  });

  test('경고가 없으면 안내', async () => {
    const interaction = createInteraction({ values: {} });
    await 경고목록.execute(interaction);
    assert.match(lastDescription(interaction), /경고가 없습니다/);
  });

  test('경고가 3회 이상이면 타임아웃 대상 표시', async () => {
    for (let i = 0; i < 3; i += 1) {
      store.addWarning(GUILD, { userId: 'user-1', moderatorId: 'm', reason: `경고${i}` });
    }

    const interaction = createInteraction({ values: {} });
    await 경고목록.execute(interaction);
    assert.match(lastFooter(interaction), /타임아웃 대상/);
  });
});
