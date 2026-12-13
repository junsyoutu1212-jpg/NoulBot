import assert from 'node:assert/strict';
import { PermissionFlagsBits } from 'discord.js';
import fs from 'node:fs';
import { after, afterEach, beforeEach, describe, test } from 'node:test';

import * as store from '../../src/services/store';
import {
  adminMember,
  createRobloxStubber,
  groupInfo,
  lastDescription,
  lastFieldValues,
  lastFooter,
  loadCommand,
  roleList,
  staffInteraction,
  userInfo,
} from '../helpers/command';
import {
  createButton,
  createGuild,
  createInteraction,
  createMember,
  createSendableChannel,
  lastContent,
  lastEmbed,
} from '../helpers/fakes';
import { dataFilePath, removeTempDataDir, useTempDataDir } from '../helpers/sandbox';

const dataDir = useTempDataDir('commands-expansion');
const GUILD = 'guild-1';
const stubber = createRobloxStubber();

const 부대원목록 = loadCommand('../../src/commands/group/부대원목록');
const 부대통계 = loadCommand('../../src/commands/group/부대통계');
const 승급기록 = loadCommand('../../src/commands/group/승급기록');
const 비인증목록 = loadCommand('../../src/commands/group/비인증목록');
const 부대명언 = loadCommand('../../src/commands/group/부대명언');
const 활동왕 = loadCommand('../../src/commands/group/활동왕');
const 호출 = loadCommand('../../src/commands/group/호출');
const 건의 = loadCommand('../../src/commands/group/건의');

const 인증통계 = loadCommand('../../src/commands/security/인증통계');
const 경고초기화 = loadCommand('../../src/commands/security/경고초기화');
const 닉네임동기화 = loadCommand('../../src/commands/security/닉네임동기화');
const 계정연결기록 = loadCommand('../../src/commands/security/계정연결기록');
const 위험유저조회 = loadCommand('../../src/commands/security/위험유저조회');
const 보안잠금 = loadCommand('../../src/commands/security/보안잠금');

const 유저검색 = loadCommand('../../src/commands/user/유저검색');
const 내정보 = loadCommand('../../src/commands/user/내정보');
const 계정나이 = loadCommand('../../src/commands/user/계정나이');
const 경험치조회 = loadCommand('../../src/commands/user/경험치조회');
const 레벨랭킹 = loadCommand('../../src/commands/user/레벨랭킹');
const 칭호목록 = loadCommand('../../src/commands/user/칭호목록');

const 송금 = loadCommand('../../src/commands/fun/송금');
const 포인트지급 = loadCommand('../../src/commands/fun/포인트지급');
const 일일미션 = loadCommand('../../src/commands/fun/일일미션');
const 홀짝 = loadCommand('../../src/commands/fun/홀짝');
const 하이로우 = loadCommand('../../src/commands/fun/하이로우');
const 보물상자 = loadCommand('../../src/commands/fun/보물상자');
const 낚시 = loadCommand('../../src/commands/fun/낚시');
const 도감 = loadCommand('../../src/commands/fun/도감');
const 결투 = loadCommand('../../src/commands/fun/결투');
const 복권 = loadCommand('../../src/commands/fun/복권');

function resetStore(): void {
  store.saveNow();
  fs.rmSync(dataFilePath(dataDir), { force: true });
  store.reloadFromDisk();
  stubber.restoreAll();
}

beforeEach(resetStore);
afterEach(() => stubber.restoreAll());
after(() => removeTempDataDir(dataDir));

function stubBasics(): void {
  stubber.stub('getGroup', groupInfo());
  stubber.stub('getRoles', roleList());
}

function stubUser(id = 1001, name = 'TestUser', extra: Record<string, unknown> = {}): void {
  stubber.stub('getIdFromUsername', id);
  stubber.stub('getUserInfo', (requested: number) => userInfo(requested, { name, ...extra }));
}

/* ------------------------------------------------------------------ 그룹 */
describe('부대 운영 명령어', () => {
  test('/부대원목록 은 인증 멤버와 그룹 직급을 보여준다', async () => {
    stubBasics();
    stubber.stub('getGroups', [{ Id: 1234567, Name: '테스트 그룹', Role: 'Manager', Rank: 200, MemberCount: 5 }]);
    store.setVerified('user-2', 1001, 'TestUser');

    const guild = createGuild({ members: [createMember({ id: 'user-2' })] });
    const interaction = createInteraction({ guild, values: {} });
    await 부대원목록.execute(interaction);

    assert.match(lastDescription(interaction), /<@user-2>/);
    assert.match(lastDescription(interaction), /Manager/);
    assert.match(lastFooter(interaction), /그룹 가입 1명/);
  });

  test('/부대원목록 은 인증자가 없으면 안내한다', async () => {
    const interaction = createInteraction();
    await 부대원목록.execute(interaction);

    assert.match(lastDescription(interaction), /인증한 부대원이 없습니다/);
  });

  test('/부대통계 는 인증·경고·포인트 요약을 보여준다', async () => {
    stubBasics();
    store.setVerified('user-2', 1001, 'TestUser');
    store.addWarning(GUILD, { userId: 'user-2', moderatorId: 'admin', reason: '테스트' });
    store.addPoints(GUILD, 'user-2', 750);

    const guild = createGuild({ members: [createMember({ id: 'user-2' }), createMember({ id: 'user-3' })] });
    const interaction = createInteraction({ guild });
    await 부대통계.execute(interaction);

    const text = lastFieldValues(interaction);
    assert.match(text, /인증 \*\*1명\*\* \/ 서버 인원 2명 \(50%\)/);
    assert.match(text, /총 1건/);
    assert.match(text, /합계 750P/);
  });

  test('/승급기록 은 봇 로그의 직급 변경을 보여준다', async () => {
    store.addLog({
      at: new Date().toISOString(),
      guildId: GUILD,
      category: 'group',
      title: '🏅 직급 변경',
      description: 'admin 님이 TestUser 님의 직급을 바꿨습니다.',
    });
    store.addLog({
      at: new Date().toISOString(),
      guildId: GUILD,
      category: 'group',
      title: '⬆️ 승급',
      description: 'admin 님이 TestUser 님을 승급했습니다.',
    });

    const interaction = createInteraction({ values: { 개수: 5 } });
    await 승급기록.execute(interaction);

    assert.match(lastDescription(interaction), /직급 변경/);
    assert.match(lastDescription(interaction), /승급/);
    assert.match(lastFooter(interaction), /최근 2건/);
  });

  test('/승급기록 은 봇 로그가 없으면 로블록스 감사 로그를 읽는다', async () => {
    stubber.stub('getAuditLog', {
      data: [
        {
          actionType: 'ChangeRank',
          actor: { user: { username: 'admin', userId: 1 } },
          created: new Date().toISOString(),
          description: { TargetName: 'TestUser', NewRole: 'Manager' },
        },
      ],
    });

    const interaction = createInteraction();
    await 승급기록.execute(interaction);

    assert.match(lastDescription(interaction), /ChangeRank/);
    assert.match(lastFooter(interaction), /최근 1건/);
  });

  test('/비인증목록 은 관리자만 쓸 수 있다', async () => {
    const interaction = createInteraction({ member: createMember({ id: 'user-1' }) });
    await 비인증목록.execute(interaction);

    assert.match(lastDescription(interaction), /관리자만/);
  });

  test('/비인증목록 은 미인증 멤버만 보여준다', async () => {
    store.setVerified('user-2', 1001, 'TestUser');

    const guild = createGuild({
      members: [createMember({ id: 'user-2' }), createMember({ id: 'user-3' })],
      me: adminMember('bot-1'),
    });
    const interaction = staffInteraction({ guild });
    await 비인증목록.execute(interaction);

    const description = lastDescription(interaction);
    assert.match(description, /user-3/);
    assert.doesNotMatch(description, /user-2/);
    assert.match(lastFooter(interaction), /미인증 1명 \/ 전체 2명/);
  });

  test('/부대명언 은 등록과 무작위 조회를 한다', async () => {
    const first = createInteraction({ values: { 문구: '오늘도 최선을 다하자' } });
    await 부대명언.execute(first);
    assert.match(lastDescription(first), /등록했습니다/);

    const again = createInteraction({ values: { 문구: '오늘도 최선을 다하자' } });
    await 부대명언.execute(again);
    assert.match(lastDescription(again), /이미 등록된 명언/);

    const view = createInteraction();
    await 부대명언.execute(view);
    assert.match(lastDescription(view), /오늘도 최선을 다하자/);
  });

  test('/부대명언 은 비어 있으면 안내한다', async () => {
    const interaction = createInteraction();
    await 부대명언.execute(interaction);
    assert.match(lastDescription(interaction), /아직 등록된 명언이 없습니다/);
  });

  test('/활동왕 은 주간 점수 순으로 보여준다', async () => {
    for (let i = 0; i < 6; i += 1) store.recordMessage(GUILD, 'user-2');
    store.recordGame(GUILD, 'user-3');

    const interaction = createInteraction();
    await 활동왕.execute(interaction);

    const description = lastDescription(interaction);
    assert.match(description, /<@user-2>/);
    assert.ok(description.indexOf('user-2') < description.indexOf('user-3'));
    assert.match(lastFooter(interaction), /참가 2명/);
  });

  test('/활동왕 은 기록이 없으면 안내한다', async () => {
    const interaction = createInteraction();
    await 활동왕.execute(interaction);
    assert.match(lastDescription(interaction), /활동 기록이 아직 없습니다/);
  });

  test('/호출 은 직급 멤버를 멘션해 공지한다', async () => {
    stubBasics();
    stubber.stub('getPlayers', [
      { userId: 1001, username: 'TestUser', displayName: 'TestUser' },
      { userId: 1002, username: 'Other', displayName: 'Other' },
    ]);
    store.setVerified('user-2', 1001, 'TestUser');

    const sent: any[] = [];
    const channel = createSendableChannel('channel-1', sent);
    const interaction = staffInteraction({ channel, values: { 직급: 'Manager', 내용: '집합!' } });
    await 호출.execute(interaction);

    assert.equal(sent.length, 1);
    assert.match(String(sent[0].content), /<@user-2>/);
    assert.match(String(sent[0].content), /집합!/);
    assert.deepEqual(sent[0].allowedMentions.users, ['user-2']);
  });

  test('/호출 은 관리자만 쓸 수 있다', async () => {
    const interaction = createInteraction({ member: createMember({ id: 'user-1' }), values: { 직급: 'Manager', 내용: '집합!' } });
    await 호출.execute(interaction);
    assert.match(lastDescription(interaction), /관리자만/);
  });

  test('/건의 는 익명 여부에 따라 작성자를 가린다', async () => {
    const anonymous = createInteraction({ values: { 내용: '규칙을 바꿔 주세요', 익명: true } });
    await 건의.execute(anonymous);
    assert.match(lastDescription(anonymous), /익명/);

    const named = createInteraction({ values: { 내용: '상점 가격 조정', 익명: false } });
    await 건의.execute(named);
    assert.match(lastDescription(named), /실명/);

    const logs = store.getLogs(GUILD, 'system', 5);
    assert.ok(logs.some((log) => log.description.includes('규칙을 바꿔 주세요')));
    assert.ok(logs.some((log) => log.title.includes('익명')));
  });
});

/* ---------------------------------------------------------------- 보안 */
describe('인증·보안 명령어', () => {
  test('/인증통계 는 전체·최근·차단 현황을 보여준다', async () => {
    store.setVerified('user-2', 1001, 'TestUser');
    store.setVerified('user-3', 1002, 'Other');
    store.addBlacklist({ robloxId: 3001, robloxName: 'Bad', reason: '어뷰징', addedBy: 'admin' });

    const interaction = createInteraction();
    await 인증통계.execute(interaction);

    const text = lastFieldValues(interaction);
    assert.match(text, /전체 인증=2명/);
    assert.match(text, /최근 7일=2명/);
    assert.match(text, /블랙리스트=1명/);
  });

  test('/경고초기화 는 경고를 모두 지운다', async () => {
    store.addWarning(GUILD, { userId: 'user-2', moderatorId: 'admin', reason: '1' });
    store.addWarning(GUILD, { userId: 'user-2', moderatorId: 'admin', reason: '2' });

    const target = { id: 'user-2', tag: 'user-2#0001', bot: false };
    const interaction = staffInteraction({ values: { 대상: target, 사유: '선처' } });
    await 경고초기화.execute(interaction);

    assert.match(lastDescription(interaction), /2건/);
    assert.equal(store.countWarnings(GUILD, 'user-2'), 0);
  });

  test('/경고초기화 는 경고가 없으면 안내한다', async () => {
    const target = { id: 'user-9', tag: 'user-9#0001', bot: false };
    const interaction = staffInteraction({ values: { 대상: target } });
    await 경고초기화.execute(interaction);

    assert.match(lastDescription(interaction), /경고가 없습니다/);
  });

  test('/닉네임동기화 는 로블록스 닉네임으로 별명을 바꾼다', async () => {
    store.setVerified('user-2', 1001, 'TestUser');
    const member = createMember({ id: 'user-2' });

    const guild = createGuild({
      members: [member],
      me: createMember({ id: 'bot-1', permissions: [PermissionFlagsBits.ManageNicknames] }),
    });
    const interaction = staffInteraction({ guild });
    await 닉네임동기화.execute(interaction);

    assert.deepEqual(member.nicknames, ['TestUser']);
    assert.match(lastFooter(interaction), /변경 1명/);
  });

  test('/닉네임동기화 는 권한이 없으면 안내한다', async () => {
    store.setVerified('user-2', 1001, 'TestUser');
    const guild = createGuild({
      members: [createMember({ id: 'user-2' })],
      me: createMember({ id: 'bot-1', permissions: [] }),
    });
    const interaction = staffInteraction({ guild });
    await 닉네임동기화.execute(interaction);

    assert.match(lastDescription(interaction), /별명 관리/);
  });

  test('/계정연결기록 은 재인증 이력을 보여준다', async () => {
    store.setVerified('user-2', 1000, 'OldName');
    store.setVerified('user-2', 1001, 'NewName');

    const target = { id: 'user-2', tag: 'user-2#0001', bot: false };
    const interaction = staffInteraction({ values: { 대상: target } });
    await 계정연결기록.execute(interaction);

    assert.match(lastFieldValues(interaction), /NewName/);
    assert.match(lastFieldValues(interaction), /OldName/);
    assert.match(lastFooter(interaction), /재인증 1회/);
  });

  test('/계정연결기록 은 연결이 없으면 안내한다', async () => {
    const target = { id: 'user-9', tag: 'user-9#0001', bot: false };
    const interaction = staffInteraction({ values: { 대상: target } });
    await 계정연결기록.execute(interaction);

    assert.match(lastDescription(interaction), /연결되어 있지 않습니다/);
  });

  test('/위험유저조회 는 경고 누적을 찾아낸다', async () => {
    store.setVerified('user-2', 1001, 'TestUser');
    for (let i = 0; i < 3; i += 1) {
      store.addWarning(GUILD, { userId: 'user-2', moderatorId: 'admin', reason: `사유 ${i}` });
    }
    stubUser(1001, 'TestUser', { created: new Date(Date.now() - 400 * 86_400_000) });
    stubber.stub('getGroups', [{ Id: 1234567, Name: '테스트 그룹', Role: 'Member', Rank: 1 }]);

    const interaction = staffInteraction();
    await 위험유저조회.execute(interaction);

    assert.match(lastDescription(interaction), /경고 3건 누적/);
    assert.match(lastFooter(interaction), /경고 기준 3건/);
  });

  test('/위험유저조회 는 신규 계정을 알려준다', async () => {
    store.setVerified('user-2', 1001, 'TestUser');
    stubUser(1001, 'TestUser', { created: new Date(Date.now() - 3 * 86_400_000) });
    stubber.stub('getGroups', [{ Id: 1234567, Name: '테스트 그룹', Role: 'Member', Rank: 1 }]);

    const interaction = staffInteraction();
    await 위험유저조회.execute(interaction);

    assert.match(lastDescription(interaction), /계정 생성 3일/);
  });

  test('/보안잠금 은 잠그고 다시 풀 수 있다', async () => {
    const lockInteraction = staffInteraction({ values: { 사유: '레이드 대응' } });
    await 보안잠금.execute(lockInteraction);

    assert.equal(store.getLockdown(GUILD).active, true);
    assert.match(String(lastEmbed(lockInteraction)?.title), /보안 잠금/);

    const unlockInteraction = staffInteraction({ values: { 해제: true } });
    await 보안잠금.execute(unlockInteraction);

    assert.equal(store.getLockdown(GUILD).active, false);
    assert.match(String(lastEmbed(unlockInteraction)?.title), /해제/);
  });

  test('/보안잠금 은 이미 잠겨 있으면 알려준다', async () => {
    store.setLockdown(GUILD, { active: true, by: 'admin' });

    const interaction = staffInteraction();
    await 보안잠금.execute(interaction);

    assert.match(lastDescription(interaction), /이미 잠겨 있습니다/);
  });
});

/* ------------------------------------------------------------------ 유저 */
describe('유저 정보 명령어', () => {
  test('/유저검색 은 프로필·가입일·직급을 한 번에 보여준다', async () => {
    stubBasics();
    stubUser(1001, 'TestUser', { created: new Date('2024-01-15T00:00:00Z') });
    stubber.stub('getGroups', [{ Id: 1234567, Name: '테스트 그룹', Role: 'Manager', Rank: 200 }]);

    const interaction = createInteraction({ values: { 닉네임: 'TestUser' } });
    await 유저검색.execute(interaction);

    const fields = lastFieldValues(interaction);
    assert.match(fields, /로블록스 ID=1001/);
    assert.match(fields, /Manager/);
    assert.match(fields, /연결된 디스코드 계정 없음/);
  });

  test('/유저검색 은 없는 닉네임을 안내한다', async () => {
    stubber.stub('getIdFromUsername', null);

    const interaction = createInteraction({ values: { 닉네임: 'Nobody' } });
    await 유저검색.execute(interaction);

    assert.match(lastDescription(interaction), /찾지 못했습니다/);
  });

  test('/내정보 는 인증·직급·포인트·경고를 보여준다', async () => {
    stubBasics();
    stubber.stub('getGroups', [{ Id: 1234567, Name: '테스트 그룹', Role: 'Manager', Rank: 200 }]);
    store.setVerified('user-1', 1001, 'TestUser');
    store.addPoints(GUILD, 'user-1', 1_500);
    store.addWarning(GUILD, { userId: 'user-1', moderatorId: 'admin', reason: '테스트' });
    const wallet = store.getWallet(GUILD, 'user-1');
    wallet.titles.push('그룹의 별');
    wallet.equippedTitle = '그룹의 별';
    store.saveWallet(wallet, GUILD);

    const interaction = createInteraction();
    await 내정보.execute(interaction);

    const fields = lastFieldValues(interaction);
    assert.match(fields, /TestUser/);
    assert.match(fields, /Manager/);
    assert.match(fields, /1,500P/);
    assert.match(fields, /경고=1건/);
    assert.match(fields, /그룹의 별/);
  });

  test('/내정보 는 미인증이면 안내한다', async () => {
    const interaction = createInteraction();
    await 내정보.execute(interaction);

    assert.match(lastFieldValues(interaction), /미인증/);
  });

  test('/계정나이 는 생성일과 경과 일수를 보여준다', async () => {
    stubUser(1001, 'TestUser', { created: new Date(Date.now() - 100 * 86_400_000) });
    store.setVerified('user-1', 1001, 'TestUser');

    const interaction = createInteraction();
    await 계정나이.execute(interaction);

    assert.match(lastDescription(interaction), /경과: \*\*100일\*\*/);
    assert.match(lastFieldValues(interaction), /신규 계정 기준=30일 이상/);
  });

  test('/계정나이 는 닉네임으로도 조회한다', async () => {
    stubUser(1001, 'TestUser', { created: new Date(Date.now() - 10 * 86_400_000) });

    const interaction = createInteraction({ values: { 닉네임: 'TestUser' } });
    await 계정나이.execute(interaction);

    assert.match(lastDescription(interaction), /경과/);
  });

  test('/계정나이 는 연결도 닉네임도 없으면 안내한다', async () => {
    const interaction = createInteraction();
    await 계정나이.execute(interaction);

    assert.match(lastDescription(interaction), /닉네임을 입력하거나/);
  });

  test('/경험치조회 는 레벨과 진행률을 보여준다', async () => {
    store.addXp(GUILD, 'user-1', 150);

    const interaction = createInteraction();
    await 경험치조회.execute(interaction);

    const description = lastDescription(interaction);
    assert.match(description, /Lv\.2/);
    assert.match(description, /25%/);
    assert.match(lastFieldValues(interaction), /총 경험치=150XP/);
  });

  test('/레벨랭킹 은 경험치 순으로 정렬한다', async () => {
    store.addXp(GUILD, 'user-2', 400);
    store.addXp(GUILD, 'user-3', 100);

    const interaction = createInteraction();
    await 레벨랭킹.execute(interaction);

    const description = lastDescription(interaction);
    assert.ok(description.indexOf('user-2') < description.indexOf('user-3'));
    assert.match(description, /Lv\.3/);
  });

  test('/레벨랭킹 은 기록이 없으면 안내한다', async () => {
    const interaction = createInteraction();
    await 레벨랭킹.execute(interaction);
    assert.match(lastDescription(interaction), /활동 기록이 없습니다/);
  });

  test('/칭호목록 은 보유 칭호와 착용 상태를 보여준다', async () => {
    const wallet = store.getWallet(GUILD, 'user-1');
    wallet.titles.push('그룹의 별', '전설의 시작');
    wallet.equippedTitle = '그룹의 별';
    store.saveWallet(wallet, GUILD);

    const interaction = createInteraction();
    await 칭호목록.execute(interaction);

    assert.match(lastDescription(interaction), /그룹의 별/);
    assert.match(lastDescription(interaction), /← 착용 중/);
  });

  test('/칭호목록 은 가진 칭호를 착용한다', async () => {
    const wallet = store.getWallet(GUILD, 'user-1');
    wallet.titles.push('그룹의 별', '전설의 시작');
    store.saveWallet(wallet, GUILD);

    const interaction = createInteraction({ values: { 장착: '전설의 시작' } });
    await 칭호목록.execute(interaction);

    assert.match(lastDescription(interaction), /착용했습니다/);
    assert.equal(store.getWallet(GUILD, 'user-1').equippedTitle, '전설의 시작');
  });

  test('/칭호목록 은 없는 칭호를 안내한다', async () => {
    const interaction = createInteraction({ values: { 장착: '없는칭호' } });
    await 칭호목록.execute(interaction);

    assert.match(lastDescription(interaction), /가지고 있지 않습니다/);
  });
});

/* ------------------------------------------------------------ 경제·미니게임 */
describe('경제·미니게임 명령어', () => {
  test('/송금 은 인증된 유저에게 포인트를 보낸다', async () => {
    store.addPoints(GUILD, 'user-1', 1_000);
    store.setVerified('user-2', 1001, 'TestUser');
    const target = { id: 'user-2', tag: 'user-2#0001', bot: false, displayName: '받는이' };

    const interaction = createInteraction({ values: { 대상: target, 금액: 300 } });
    await 송금.execute(interaction);

    assert.match(lastDescription(interaction), /300P/);
    assert.equal(store.getWallet(GUILD, 'user-1').points, 700);
    assert.equal(store.getWallet(GUILD, 'user-2').points, 300);
  });

  test('/송금 은 미인증 유저·자신·봇을 막는다', async () => {
    store.addPoints(GUILD, 'user-1', 1_000);

    const unverified = createInteraction({
      values: { 대상: { id: 'user-9', tag: 'user-9#0001', bot: false }, 금액: 100 },
    });
    await 송금.execute(unverified);
    assert.match(lastDescription(unverified), /인증하지 않았습니다/);

    const self = createInteraction({
      values: { 대상: { id: 'user-1', tag: 'user-1#0001', bot: false }, 금액: 100 },
    });
    await 송금.execute(self);
    assert.match(lastDescription(self), /자신에게는/);

    const bot = createInteraction({
      values: { 대상: { id: 'bot-1', tag: 'bot#0001', bot: true }, 금액: 100 },
    });
    await 송금.execute(bot);
    assert.match(lastDescription(bot), /봇에게는/);

    assert.equal(store.getWallet(GUILD, 'user-1').points, 1_000);
  });

  test('/포인트지급 은 관리자가 지급·회수한다', async () => {
    const target = { id: 'user-2', tag: 'user-2#0001', bot: false };

    const give = staffInteraction({ values: { 대상: target, 금액: 500, 사유: '이벤트' } });
    await 포인트지급.execute(give);
    assert.equal(store.getWallet(GUILD, 'user-2').points, 500);

    const take = staffInteraction({ values: { 대상: target, 금액: -200 } });
    await 포인트지급.execute(take);
    assert.equal(store.getWallet(GUILD, 'user-2').points, 300);
    assert.match(lastDescription(take), /회수/);
  });

  test('/포인트지급 은 관리자만 쓸 수 있다', async () => {
    const target = { id: 'user-2', tag: 'user-2#0001', bot: false };
    const interaction = createInteraction({
      member: createMember({ id: 'user-1' }),
      values: { 대상: target, 금액: 500 },
    });

    await 포인트지급.execute(interaction);
    assert.match(lastDescription(interaction), /관리자만/);
    assert.equal(store.getWallet(GUILD, 'user-2').points, 0);
  });

  test('/일일미션 은 진행 상황을 보여준다', async () => {
    const interaction = createInteraction();
    await 일일미션.execute(interaction);

    const description = lastDescription(interaction);
    assert.match(description, /출석 체크/);
    assert.match(description, /대화 5회/);
    assert.match(description, /진행 0\/5/);
  });

  test('/일일미션 은 달성한 보상을 받는다', async () => {
    for (let i = 0; i < 5; i += 1) store.recordMessage(GUILD, 'user-1');

    const interaction = createInteraction({ values: { 보상: 'chat' } });
    await 일일미션.execute(interaction);

    assert.match(lastDescription(interaction), /대화 5회 \+120P/);
    assert.equal(store.getWallet(GUILD, 'user-1').points, 120);

    const again = createInteraction({ values: { 보상: 'all' } });
    await 일일미션.execute(again);
    assert.match(lastDescription(again), /이미 받음/);
    assert.equal(store.getWallet(GUILD, 'user-1').points, 120);
  });

  test('/홀짝 은 포인트가 모자라면 베팅하지 않는다', async () => {
    const interaction = createInteraction({ values: { 선택: '홀', 베팅: 100 } });
    await 홀짝.execute(interaction);

    assert.match(lastDescription(interaction), /포인트가 부족/);
  });

  test('/홀짝 은 결과와 정산을 보여준다', async () => {
    store.addPoints(GUILD, 'user-1', 1_000);

    const interaction = createInteraction({ values: { 선택: '홀', 베팅: 100 } });
    await 홀짝.execute(interaction);

    assert.match(String(lastEmbed(interaction)?.title), /홀짝 — \d+/);
    assert.match(lastDescription(interaction), /나: \*\*홀\*\*/);
    // 이기든 지든 베팅한 100P 는 이미 빠져 있고, 이기면 200P 가 돌아옵니다.
    const points = store.getWallet(GUILD, 'user-1').points;
    assert.ok(points === 900 || points === 1_100, `예상 밖 잔액: ${points}`);
  });

  test('/하이로우 는 카드 두 장과 결과를 보여준다', async () => {
    store.addPoints(GUILD, 'user-1', 1_000);

    const interaction = createInteraction({ values: { 예상: '높음', 베팅: 100 } });
    await 하이로우.execute(interaction);

    const fields = lastFieldValues(interaction);
    assert.match(fields, /현재 카드=/);
    assert.match(fields, /다음 카드=/);
    assert.match(fields, /결과=/);
    const points = store.getWallet(GUILD, 'user-1').points;
    assert.ok(points === 900 || points === 1_000 || points === 1_100, `예상 밖 잔액: ${points}`);
  });

  test('/보물상자 는 한 번 열고 쿨타임을 지킨다', async () => {
    const first = createInteraction();
    await 보물상자.execute(first);

    assert.match(String(lastEmbed(first)?.title), /보물상자/);
    assert.ok(store.getWallet(GUILD, 'user-1').points >= 50);

    const second = createInteraction();
    await 보물상자.execute(second);
    assert.match(lastDescription(second), /분\*\* 뒤에/);
  });

  test('/낚시 는 수집품과 포인트를 주고 쿨타임을 지킨다', async () => {
    const first = createInteraction();
    await 낚시.execute(first);

    assert.match(String(lastEmbed(first)?.title), /낚았습니다/);
    assert.ok(Object.keys(store.getWallet(GUILD, 'user-1').collection).length === 1);

    const second = createInteraction();
    await 낚시.execute(second);
    assert.match(lastDescription(second), /분\*\* 뒤에/);
  });

  test('/도감 은 모은 수집품과 빈 칸을 보여준다', async () => {
    const empty = createInteraction();
    await 도감.execute(empty);
    assert.match(lastFooter(empty), /수집 0\/11종/);
    assert.match(lastDescription(empty), /\?\?\?/);

    store.addCollectible(GUILD, 'user-1', 'carp', 2);
    const filled = createInteraction();
    await 도감.execute(filled);
    assert.match(lastDescription(filled), /잉어/);
    assert.match(lastFooter(filled), /수집 1\/11종/);
  });

  test('/결투 는 자신·봇과 할 수 없다', async () => {
    const self = createInteraction({
      values: { 대상: { id: 'user-1', tag: 'user-1#0001', bot: false }, 베팅: 100 },
    });
    await 결투.execute(self);
    assert.match(lastDescription(self), /자신과는/);

    const bot = createInteraction({
      values: { 대상: { id: 'bot-1', tag: 'bot#0001', bot: true }, 베팅: 100 },
    });
    await 결투.execute(bot);
    assert.match(lastDescription(bot), /봇과는/);
  });

  test('/결투 는 수락하면 양쪽 포인트로 승부를 낸다', async () => {
    store.addPoints(GUILD, 'user-1', 1_000);
    store.addPoints(GUILD, 'user-2', 1_000);

    const target = { id: 'user-2', tag: 'user-2#0001', bot: false, displayName: '상대' };
    const interaction = createInteraction({ values: { 대상: target, 베팅: 100 } });
    await 결투.execute(interaction);

    assert.match(lastDescription(interaction), /결투를 신청했습니다/);

    const button = createButton('duel_accept', 'user-2');
    await interaction.collector.emit('collect', button);

    const a = store.getWallet(GUILD, 'user-1').points;
    const b = store.getWallet(GUILD, 'user-2').points;
    assert.equal(a + b, 2_000); // 걸린 200P 는 이긴 쪽이 가져갑니다.
    assert.deepEqual([a, b].sort((x, y) => x - y), [900, 1_100]);
    assert.ok(button.updates.length > 0);
  });

  test('/결투 는 거절하면 포인트가 그대로다', async () => {
    store.addPoints(GUILD, 'user-1', 1_000);
    store.addPoints(GUILD, 'user-2', 1_000);

    const target = { id: 'user-2', tag: 'user-2#0001', bot: false, displayName: '상대' };
    const interaction = createInteraction({ values: { 대상: target, 베팅: 100 } });
    await 결투.execute(interaction);

    const button = createButton('duel_decline', 'user-2');
    await interaction.collector.emit('collect', button);

    assert.equal(store.getWallet(GUILD, 'user-1').points, 1_000);
    assert.equal(store.getWallet(GUILD, 'user-2').points, 1_000);
  });

  test('/결투 는 신청자가 아닌 사람의 수락을 막는다', async () => {
    store.addPoints(GUILD, 'user-1', 1_000);
    store.addPoints(GUILD, 'user-2', 1_000);

    const target = { id: 'user-2', tag: 'user-2#0001', bot: false, displayName: '상대' };
    const interaction = createInteraction({ values: { 대상: target, 베팅: 100 } });
    await 결투.execute(interaction);

    const stranger = createButton('duel_accept', 'user-3');
    await interaction.collector.emit('collect', stranger);

    assert.match(String(stranger.replies[0]?.content), /신청받은 사람만/);
    assert.equal(store.getWallet(GUILD, 'user-1').points, 1_000);
  });

  test('/복권 은 포인트가 모자라면 사지 않는다', async () => {
    const interaction = createInteraction({ values: { 개수: 2 } });
    await 복권.execute(interaction);

    assert.match(lastDescription(interaction), /포인트가 부족/);
  });

  test('/복권 은 당첨 번호와 결과를 보여준다', async () => {
    store.addPoints(GUILD, 'user-1', 1_000);

    const interaction = createInteraction({ values: { 개수: 2 } });
    await 복권.execute(interaction);

    assert.match(lastDescription(interaction), /오늘의 당첨 번호/);
    assert.match(lastFooter(interaction), /2장 구매 \(-200P\)/);
    assert.equal(store.getWallet(GUILD, 'user-1').daily.games, 1);

    // 당첨금이 있으면 잔액이 800P 보다 많습니다.
    const points = store.getWallet(GUILD, 'user-1').points;
    assert.ok(points >= 800);
  });
});
