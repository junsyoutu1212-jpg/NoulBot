import assert from 'node:assert/strict';
import fs from 'node:fs';
import { after, afterEach, beforeEach, describe, test } from 'node:test';
import { Collection, PermissionFlagsBits } from 'discord.js';

import { handleGuildMemberAdd } from '../../src/events/guildMemberAdd';
import { handleGuildMemberUpdate } from '../../src/events/guildMemberUpdate';
import { handleInteraction } from '../../src/events/interactionCreate';
import { handleMessage } from '../../src/events/messageCreate';
import { resetTracking } from '../../src/services/security';
import * as store from '../../src/services/store';
import {
  createClient,
  createEmoji,
  createGuild,
  createInteraction,
  createMember,
  createMessage,
  lastContent,
} from '../helpers/fakes';
import { dataFilePath, removeTempDataDir, useTempDataDir } from '../helpers/sandbox';
import { createRobloxStubber } from '../helpers/roblox';

const dataDir = useTempDataDir('events');
const GUILD = 'guild-1';

const stubber = createRobloxStubber();

function stubNoblox(name: string, value: any): void {
  stubber.stub(name, value);
}

function resetStore(): void {
  store.saveNow();
  resetTracking();
  fs.rmSync(dataFilePath(dataDir), { force: true });
  store.reloadFromDisk();
}

beforeEach(() => {
  stubber.restoreAll();
  resetStore();
});

afterEach(() => {
  stubber.restoreAll();
});

after(() => removeTempDataDir(dataDir));

function fakeCommand(options: {
  name?: string;
  category?: 'auth' | 'security' | 'group' | 'user' | 'fun';
  execute?: (interaction: any) => Promise<unknown>;
  autocomplete?: (interaction: any) => Promise<unknown>;
}) {
  return {
    data: { name: options.name ?? '테스트' },
    category: options.category ?? 'group',
    execute: options.execute ?? (async () => {}),
    ...(options.autocomplete ? { autocomplete: options.autocomplete } : {}),
  };
}

function chatInteraction(options: {
  commandName: string;
  client: ReturnType<typeof createClient>;
  values?: Record<string, any>;
  member?: any;
  deferred?: boolean;
  replied?: boolean;
}) {
  const interaction = createInteraction({
    values: options.values ?? {},
    member: options.member,
    client: options.client,
    deferred: options.deferred,
    replied: options.replied,
  });

  return Object.assign(interaction, {
    commandName: options.commandName,
    isChatInputCommand: () => true,
    isAutocomplete: () => false,
  });
}

describe('interactionCreate', () => {
  test('자동완성 핸들러가 없으면 빈 목록으로 응답한다', async () => {
    const client = createClient({ commands: [['테스트', fakeCommand({})]] });
    const responded: any[] = [];
    const interaction = {
      commandName: '테스트',
      isAutocomplete: () => true,
      isChatInputCommand: () => false,
      respond: async (items: any[]) => responded.push(items),
    };

    await handleInteraction(client as any, interaction as any);
    assert.deepEqual(responded, [[]]);
  });

  test('자동완성 핸들러가 있으면 호출한다', async () => {
    let called = 0;
    const client = createClient({
      commands: [['테스트', fakeCommand({ autocomplete: async () => { called += 1; } })]],
    });

    await handleInteraction(
      client as any,
      { commandName: '테스트', isAutocomplete: () => true, isChatInputCommand: () => false } as any,
    );
    assert.equal(called, 1);
  });

  test('자동완성에서 예외가 나도 조용히 넘어간다', async () => {
    const client = createClient({
      commands: [
        [
          '테스트',
          fakeCommand({
            autocomplete: async () => {
              throw new Error('자동완성 실패');
            },
          }),
        ],
      ],
    });

    await assert.doesNotReject(() =>
      handleInteraction(
        client as any,
        { commandName: '테스트', isAutocomplete: () => true, isChatInputCommand: () => false } as any,
      ),
    );
  });

  test('채팅 명령어가 아니면 무시한다', async () => {
    const client = createClient();
    await handleInteraction(client as any, {
      isAutocomplete: () => false,
      isChatInputCommand: () => false,
    } as any);
  });

  test('등록되지 않은 명령어는 무시한다', async () => {
    const client = createClient();
    const interaction = chatInteraction({ commandName: '없는명령', client });
    await handleInteraction(client as any, interaction as any);

    assert.equal(interaction.calls.length, 0);
  });

  test('블랙리스트에 연결된 사용자는 명령을 실행할 수 없다', async () => {
    let executed = 0;
    const client = createClient({
      commands: [['테스트', fakeCommand({ execute: async () => { executed += 1; } })]],
    });
    store.setVerified('user-1', 555, 'Bad');
    store.addBlacklist({ robloxId: 555, robloxName: 'Bad', reason: '사유', addedBy: 'a', addedAt: '2026-01-01' });

    const interaction = chatInteraction({ commandName: '테스트', client });
    await handleInteraction(client as any, interaction as any);

    assert.equal(executed, 0);
    assert.match(lastContent(interaction) ?? '', /블랙리스트/);
    assert.ok(store.getLogs(GUILD, 'security').some((log) => log.title.includes('블랙리스트')));
  });

  test('허용 역할이 없는 멤버는 거부한다', async () => {
    let executed = 0;
    const client = createClient({
      commands: [['테스트', fakeCommand({ execute: async () => { executed += 1; } })]],
    });
    store.setCommandRoles(GUILD, '테스트', ['role-allowed']);

    const member = createMember({ id: 'user-1', roleIds: [] });
    const interaction = chatInteraction({ commandName: '테스트', client, member });
    await handleInteraction(client as any, interaction as any);

    assert.equal(executed, 0);
    assert.match(lastContent(interaction) ?? '', /역할/);
  });

  test('허용 역할을 가진 멤버는 실행한다', async () => {
    let executed = 0;
    const client = createClient({
      commands: [['테스트', fakeCommand({ execute: async () => { executed += 1; } })]],
    });
    store.setCommandRoles(GUILD, '테스트', ['role-allowed']);

    const member = createMember({ id: 'user-1', roleIds: ['role-allowed'] });
    const interaction = chatInteraction({ commandName: '테스트', client, member });
    await handleInteraction(client as any, interaction as any);

    assert.equal(executed, 1);
  });

  test('관리자는 역할 제한을 통과한다', async () => {
    let executed = 0;
    const client = createClient({
      commands: [['테스트', fakeCommand({ execute: async () => { executed += 1; } })]],
    });
    store.setCommandRoles(GUILD, '테스트', ['role-allowed']);

    const member = createMember({ id: 'user-1', permissions: [PermissionFlagsBits.Administrator] });
    const interaction = chatInteraction({ commandName: '테스트', client, member });
    await handleInteraction(client as any, interaction as any);

    assert.equal(executed, 1);
  });

  test('성공한 명령은 사용 로그를 남긴다 (하위 명령·옵션 포함)', async () => {
    const client = createClient({
      commands: [['테스트', fakeCommand({ name: '테스트', category: 'group' })]],
    });
    const interaction = chatInteraction({
      commandName: '테스트',
      client,
      values: { 대상: 'Someone', 금액: 10 },
    });

    await handleInteraction(client as any, interaction as any);

    const logs = store.getLogs(GUILD, 'group');
    assert.equal(logs.length, 1);
    assert.match(logs[0]?.title ?? '', /\/테스트 사용/);
    assert.match(logs[0]?.fields?.find((field) => field.name === '옵션')?.value ?? '', /대상: Someone/);
  });

  test('명령 실행 중 오류가 나면 사용자에게 알리고 시스템 로그를 남긴다', async () => {
    const client = createClient({
      commands: [
        [
          '테스트',
          fakeCommand({
            execute: async () => {
              throw new Error('일부러 실패');
            },
          }),
        ],
      ],
    });

    const interaction = chatInteraction({ commandName: '테스트', client });
    await handleInteraction(client as any, interaction as any);

    assert.match(lastContent(interaction) ?? '', /오류가 발생했습니다/);
    assert.ok(store.getLogs(GUILD, 'system').some((log) => log.title.includes('명령 실행 오류')));
  });

  test('이미 defer 한 뒤 오류가 나면 followUp 으로 알린다', async () => {
    const client = createClient({
      commands: [
        [
          '테스트',
          fakeCommand({
            execute: async () => {
              throw new Error('실패');
            },
          }),
        ],
      ],
    });

    const interaction = chatInteraction({ commandName: '테스트', client, deferred: true });
    await handleInteraction(client as any, interaction as any);

    assert.equal(interaction.calls.at(-1)?.method, 'followUp');
  });

  test('응답 실패(만료된 상호작용)도 조용히 넘어간다', async () => {
    const client = createClient({
      commands: [
        [
          '테스트',
          fakeCommand({
            execute: async () => {
              throw new Error('실패');
            },
          }),
        ],
      ],
    });

    const interaction = createInteraction({ values: {}, client, failReply: true });
    Object.assign(interaction, {
      commandName: '테스트',
      isChatInputCommand: () => true,
      isAutocomplete: () => false,
    });

    await assert.doesNotReject(() => handleInteraction(client as any, interaction as any));
  });
});

describe('messageCreate', () => {
  const client = () => createClient();

  test('DM·봇·시스템 메시지는 무시한다', async () => {
    await handleMessage(client() as any, createMessage({ inGuild: false }) as any);
    await handleMessage(client() as any, createMessage({ authorBot: true }) as any);
    await handleMessage(client() as any, createMessage({ system: true }) as any);

    assert.equal(store.getWallet(GUILD, 'user-1').messages, 0);
  });

  test('채팅 포인트가 꺼져 있으면 아무 것도 하지 않는다', async () => {
    const settings = store.getGuild(GUILD);
    settings.antiAbuse.chatPointsEnabled = false;
    store.save();

    await handleMessage(client() as any, createMessage() as any);
    assert.equal(store.getWallet(GUILD, 'user-1').points, 0);
  });

  test('메시지를 보내면 포인트와 메시지 수가 오른다', async () => {
    await handleMessage(client() as any, createMessage() as any);

    const wallet = store.getWallet(GUILD, 'user-1');
    assert.equal(wallet.points, 2);
    assert.equal(wallet.messages, 1);
  });

  test('쿨타임 안의 두 번째 메시지는 포인트가 없다', async () => {
    await handleMessage(client() as any, createMessage({ content: '첫번째' }) as any);
    await handleMessage(client() as any, createMessage({ content: '두번째' }) as any);

    const wallet = store.getWallet(GUILD, 'user-1');
    assert.equal(wallet.points, 2);
    assert.equal(wallet.messages, 2);
  });

  test('시계가 뒤로 가도 포인트를 준다', async () => {
    const wallet = store.getWallet(GUILD, 'user-1');
    wallet.lastMessageAt = Date.now() + 60_000;
    store.saveWallet(wallet, GUILD);

    await handleMessage(client() as any, createMessage() as any);
    assert.equal(store.getWallet(GUILD, 'user-1').points, 2);
  });

  test('블랙리스트에 연결된 사용자는 적립하지 않는다', async () => {
    store.setVerified('user-1', 777, 'Bad');
    store.addBlacklist({ robloxId: 777, robloxName: 'Bad', reason: '사유', addedBy: 'a', addedAt: '2026-01-01' });

    await handleMessage(client() as any, createMessage() as any);
    assert.equal(store.getWallet(GUILD, 'user-1').points, 0);
  });

  test('매크로(같은 내용 반복)는 포인트를 주지 않고 로그를 남긴다', async () => {
    for (let i = 0; i < 3; i += 1) {
      await handleMessage(client() as any, createMessage({ content: '같은말' }) as any);
    }

    assert.equal(store.getWallet(GUILD, 'user-1').points, 2);
    const logs = store.getLogs(GUILD, 'security');
    assert.ok(logs.some((log) => log.title.includes('매크로')));
  });

  test('도배 메시지는 로그를 남긴다', async () => {
    for (let i = 0; i <= store.DEFAULT_ANTI_ABUSE.spamMaxMessages; i += 1) {
      await handleMessage(client() as any, createMessage({ content: `내용-${i}` }) as any);
    }

    assert.ok(store.getLogs(GUILD, 'security').some((log) => log.title.includes('도배')));
  });

  test('메시지당 포인트가 0 이어도 최소 1P 를 준다', async () => {
    const settings = store.getGuild(GUILD);
    settings.antiAbuse.pointsPerMessage = 0;
    store.save();

    await handleMessage(client() as any, createMessage() as any);
    assert.equal(store.getWallet(GUILD, 'user-1').points, 1);
  });

  // [비활성화 2026-12-14] 지정 사용자 자동 이모지 반응 기능이 꺼져 있어 테스트도 건너뜁니다.
  // 기능을 다시 켜면 describe.skip 을 describe 로 되돌리세요.
  describe.skip('자동 이모지 반응', () => {
    const REACT_USER = '1024272755786518529';

    function guildWithEmojis(...names: string[]) {
      return createGuild({
        id: GUILD,
        emojis: names.map((name, index) => createEmoji(name, `emoji-id-${index}`)),
      });
    }

    test('대상 사용자의 메시지에 emoji_10, emoji_11 을 순서대로 반응한다', async () => {
      const guild = guildWithEmojis('emoji_10', 'emoji_11');
      const client = createClient({ guild });
      const message = createMessage({ authorId: REACT_USER, guild });

      await handleMessage(client as any, message as any);

      assert.deepEqual(message.reacts, [
        '<:emoji_10:emoji-id-0>',
        '<:emoji_11:emoji-id-1>',
      ]);
    });

    test('캐시에 이모지가 없으면 길드 이모지를 새로 받아 찾는다', async () => {
      const guild = createGuild({ id: GUILD });
      const fetched = new Collection<string, any>([
        ['emoji-id-0', createEmoji('emoji_10', 'emoji-id-0')],
        ['emoji-id-1', createEmoji('emoji_11', 'emoji-id-1')],
      ]);
      let fetchCalls = 0;
      guild.emojis.fetch = async () => {
        fetchCalls += 1;
        for (const [id, emoji] of fetched) guild.emojis.cache.set(id, emoji);
        return guild.emojis.cache;
      };

      const client = createClient({ guild });
      const message = createMessage({ authorId: REACT_USER, guild });

      await handleMessage(client as any, message as any);

      assert.equal(fetchCalls, 1);
      assert.deepEqual(message.reacts, [
        '<:emoji_10:emoji-id-0>',
        '<:emoji_11:emoji-id-1>',
      ]);
    });

    test('이모지가 없으면 그 이모지만 건너뛴다', async () => {
      const guild = guildWithEmojis('emoji_10');
      const client = createClient({ guild });
      const message = createMessage({ authorId: REACT_USER, guild });

      await handleMessage(client as any, message as any);

      assert.deepEqual(message.reacts, ['<:emoji_10:emoji-id-0>']);
    });

    test('이모지 목록을 받는 데 실패해도 예외를 던지지 않는다', async () => {
      const guild = createGuild({ id: GUILD });
      guild.emojis.fetch = async () => {
        throw new Error('권한 없음');
      };
      const client = createClient({ guild });
      const message = createMessage({ authorId: REACT_USER, guild });

      await assert.doesNotReject(() => handleMessage(client as any, message as any));
      assert.deepEqual(message.reacts, []);
    });

    test('반응에 실패해도 봇이 죽지 않는다', async () => {
      const guild = guildWithEmojis('emoji_10', 'emoji_11');
      const client = createClient({ guild });
      const message = createMessage({ authorId: REACT_USER, guild });
      let attempts = 0;
      message.react = async () => {
        attempts += 1;
        throw new Error('권한 없음');
      };

      await assert.doesNotReject(() => handleMessage(client as any, message as any));
      assert.equal(attempts, 2);
    });

    test('다른 사용자와 봇의 메시지에는 반응하지 않는다', async () => {
      const guild = guildWithEmojis('emoji_10', 'emoji_11');
      const client = createClient({ guild });
      const other = createMessage({ authorId: 'user-1', guild });
      const bot = createMessage({ authorId: REACT_USER, authorBot: true, guild });

      await handleMessage(client as any, other as any);
      await handleMessage(client as any, bot as any);

      assert.deepEqual(other.reacts, []);
      assert.deepEqual(bot.reacts, []);
    });

    test('채팅 포인트가 꺼져 있어도 대상 사용자 메시지에는 반응한다', async () => {
      const settings = store.getGuild(GUILD);
      settings.antiAbuse.chatPointsEnabled = false;
      store.save();

      const guild = guildWithEmojis('emoji_10', 'emoji_11');
      const client = createClient({ guild });
      const message = createMessage({ authorId: REACT_USER, guild });

      await handleMessage(client as any, message as any);

      assert.equal(message.reacts.length, 2);
      assert.equal(store.getWallet(GUILD, REACT_USER).points, 0);
    });
  });
});

describe('guildMemberAdd', () => {
  function memberFor(guild: ReturnType<typeof createGuild>, id = 'new-member') {
    const member = createMember({ id });
    member.guild = guild;
    guild.members.cache.set(id, member);
    return member;
  }

  test('새 멤버 입장을 로그로 남긴다', async () => {
    const guild = createGuild({ id: GUILD, memberCount: 10 });
    const client = createClient({ guild });

    await handleGuildMemberAdd(client as any, memberFor(guild) as any);

    assert.ok(store.getLogs(GUILD, 'auth').some((log) => log.title.includes('새 멤버')));
  });

  test('짧은 시간에 여러 명이 들어오면 자동 잠금', async () => {
    const guild = createGuild({ id: GUILD, memberCount: 10, verificationLevel: 1 });
    const client = createClient({ guild });

    const settings = store.getGuild(GUILD);
    settings.antiAbuse.raidJoinThreshold = 2;
    store.save();

    await handleGuildMemberAdd(client as any, memberFor(guild, 'm1') as any);
    await handleGuildMemberAdd(client as any, memberFor(guild, 'm2') as any);

    assert.equal(guild.verificationLevel, 3);
    assert.equal(store.getRaid(GUILD).locked, true);
  });

  test('레이드 자동 잠금이 꺼져 있으면 잠그지 않는다', async () => {
    const guild = createGuild({ id: GUILD, memberCount: 10 });
    const client = createClient({ guild });

    const settings = store.getGuild(GUILD);
    settings.antiAbuse.raidJoinThreshold = 2;
    settings.antiAbuse.raidAutoLockdown = false;
    store.save();

    await handleGuildMemberAdd(client as any, memberFor(guild, 'm1') as any);
    await handleGuildMemberAdd(client as any, memberFor(guild, 'm2') as any);

    assert.equal(store.getRaid(GUILD).locked, false);
    assert.equal(store.getLogs(GUILD, 'auth').length, 2);
  });

  test('인증한 적 있는 멤버는 역할을 다시 받고 닉네임이 갱신된다', async () => {
    store.setVerified('new-member', 1001, 'OldName');
    stubNoblox('getUserInfo', async (id: number) => ({
      id,
      name: 'NewName',
      displayName: 'NewName',
      description: '',
      isBanned: false,
    }));

    const guild = createGuild({ id: GUILD });
    const member = memberFor(guild);
    const client = createClient({ guild });

    await handleGuildMemberAdd(client as any, member as any);

    assert.ok(member.addedRoles.includes('role-verified'));
    assert.equal(store.getVerified('new-member')?.robloxName, 'NewName');
    assert.ok(store.getLogs(GUILD, 'auth').some((log) => log.title.includes('인증 역할')));
  });

  test('인증 역할 ID 가 없으면 역할을 주지 않는다', async () => {
    store.setVerified('new-member', 1001, 'OldName');
    stubNoblox('getUserInfo', async (id: number) => ({
      id,
      name: 'OldName',
      displayName: 'OldName',
      description: '',
      isBanned: false,
    }));

    const guild = createGuild({ id: GUILD });
    const member = memberFor(guild);
    const client = createClient({ guild, config: { verifiedRoleId: '' } });

    await handleGuildMemberAdd(client as any, member as any);
    assert.deepEqual(member.addedRoles, []);
  });

  test('역할 지급이 실패해도 예외를 던지지 않는다', async () => {
    store.setVerified('new-member', 1001, 'OldName');
    stubNoblox('getUserInfo', async (id: number) => ({
      id,
      name: 'OldName',
      displayName: 'OldName',
      description: '',
      isBanned: false,
    }));

    const guild = createGuild({ id: GUILD });
    const member = memberFor(guild);
    member.roles.add = async () => {
      throw new Error('권한 없음');
    };
    const client = createClient({ guild });

    await assert.doesNotReject(() => handleGuildMemberAdd(client as any, member as any));
  });

  test('로블록스 조회가 실패해도 역할은 지급한다', async () => {
    store.setVerified('new-member', 1001, 'OldName');
    stubNoblox('getUserInfo', async () => {
      throw new Error('429');
    });

    const guild = createGuild({ id: GUILD });
    const member = memberFor(guild);
    const client = createClient({ guild });

    await handleGuildMemberAdd(client as any, member as any);
    assert.ok(member.addedRoles.includes('role-verified'));
  });
});

describe('guildMemberUpdate', () => {
  function pair(options: { roleIdsBefore?: string[]; roleIdsAfter?: string[]; botCanManage?: boolean } = {}) {
    const guild = createGuild({ id: GUILD });
    const me = createMember({
      id: 'bot-user',
      permissions: options.botCanManage === false ? [] : [PermissionFlagsBits.ManageRoles],
    });
    me.guild = guild;
    guild.members.me = me;

    const oldMember = createMember({ id: 'member-1', roleIds: options.roleIdsBefore ?? [] });
    const newMember = createMember({ id: 'member-1', roleIds: options.roleIdsAfter ?? [] });
    oldMember.guild = guild;
    newMember.guild = guild;

    return { guild, oldMember, newMember };
  }

  test('잠긴 역할이 없으면 아무 것도 하지 않는다', async () => {
    const { guild, oldMember, newMember } = pair({ roleIdsAfter: ['role-x'] });
    const client = createClient({ guild });

    await handleGuildMemberUpdate(client as any, oldMember as any, newMember as any);
    assert.deepEqual(newMember.removedRoles, []);
  });

  test('잠긴 역할이 지급되면 회수하고 로그를 남긴다', async () => {
    store.lockRole(GUILD, 'role-locked', 'admin');
    const { guild, oldMember, newMember } = pair({ roleIdsAfter: ['role-locked'] });
    const client = createClient({ guild });
    newMember.roles.cache.get('role-locked')!.name = '중요 역할';

    await handleGuildMemberUpdate(client as any, oldMember as any, newMember as any);

    assert.deepEqual(newMember.removedRoles, ['role-locked']);
    assert.ok(store.getLogs(GUILD, 'security').some((log) => log.title.includes('잠긴 역할')));
  });

  test('잠기지 않은 역할은 그대로 둔다', async () => {
    store.lockRole(GUILD, 'role-locked', 'admin');
    const { guild, oldMember, newMember } = pair({ roleIdsAfter: ['role-free'] });
    const client = createClient({ guild });

    await handleGuildMemberUpdate(client as any, oldMember as any, newMember as any);
    assert.deepEqual(newMember.removedRoles, []);
  });

  test('봇에 역할 관리 권한이 없으면 시도하지 않는다', async () => {
    store.lockRole(GUILD, 'role-locked', 'admin');
    const { guild, oldMember, newMember } = pair({ roleIdsAfter: ['role-locked'], botCanManage: false });
    const client = createClient({ guild });

    await handleGuildMemberUpdate(client as any, oldMember as any, newMember as any);
    assert.deepEqual(newMember.removedRoles, []);
  });

  test('회수 실패도 예외를 던지지 않는다', async () => {
    store.lockRole(GUILD, 'role-locked', 'admin');
    const { guild, oldMember, newMember } = pair({ roleIdsAfter: ['role-locked'] });
    newMember.roles.remove = async () => {
      throw new Error('권한 없음');
    };
    const client = createClient({ guild });

    await assert.doesNotReject(() => handleGuildMemberUpdate(client as any, oldMember as any, newMember as any));
  });
});
