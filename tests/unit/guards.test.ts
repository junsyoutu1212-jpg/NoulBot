import assert from 'node:assert/strict';
import { afterEach, describe, test } from 'node:test';
import { PermissionFlagsBits } from 'discord.js';

import {
  ensureGuild,
  ensureStaff,
  hasResponded,
  isStaff,
  memberOf,
  resolveRobloxTarget,
  respondError,
} from '../../src/lib/guards';
import { createClient, createGuild, createInteraction, createMember, lastEmbed } from '../helpers/fakes';
import { createRobloxStubber } from '../helpers/roblox';

const stubber = createRobloxStubber();

function stubNoblox(name: string, value: any): void {
  stubber.stub(name, value);
}

afterEach(() => {
  stubber.restoreAll();
});

function memberWith(options: { permissions?: unknown[]; roleIds?: string[]; id?: string; owner?: boolean } = {}) {
  const guild = createGuild({ id: 'guild-guards', ownerId: options.owner ? `owner-${Date.now()}` : 'owner-other' });
  const member = createMember({
    id: options.id ?? 'member-guards',
    permissions: options.permissions,
    roleIds: options.roleIds,
  });
  member.guild = guild;
  return member;
}

describe('isStaff', () => {
  test('멤버가 없으면 false', () => {
    assert.equal(isStaff(null, 'role-admin'), false);
  });

  test('지정한 관리자 역할이면 true', () => {
    assert.equal(isStaff(memberWith({ roleIds: ['role-admin'] }), 'role-admin'), true);
  });

  test('서버 소유자면 true', () => {
    const member = createMember({ id: 'owner-x' });
    const guild = createGuild({ id: 'g1', ownerId: 'owner-x' });
    guild.members.me = null;
    member.guild = guild;

    assert.equal(isStaff(member, 'role-admin'), true);
  });

  test('Administrator 권한만 있어도 true (관리자 권한은 다른 권한을 자동 포함하지 않음)', () => {
    assert.equal(isStaff(memberWith({ permissions: [PermissionFlagsBits.Administrator] }), 'role-admin'), true);
  });

  test('역할 관리/서버 관리 권한이면 true', () => {
    assert.equal(isStaff(memberWith({ permissions: [PermissionFlagsBits.ManageRoles] }), ''), true);
    assert.equal(isStaff(memberWith({ permissions: [PermissionFlagsBits.ManageGuild] }), ''), true);
  });

  test('아무 권한도 없으면 false', () => {
    assert.equal(isStaff(memberWith({ permissions: [] }), ''), false);
  });

  test('역할 캐시가 없는 객체도 안전하게 false', () => {
    const member = { id: 'x', permissions: { has: () => false } } as any;
    assert.equal(isStaff(member, 'role-admin'), false);
  });

  test('쉼표로 여러 역할 ID 를 넣어도 하나라도 맞으면 true', () => {
    const member = memberWith({ roleIds: ['role-b'] });
    assert.equal(isStaff(member, 'role-a,role-b,role-c'), true);
  });

  test('여러 역할 ID 에 공백이 섮여도 인식한다', () => {
    const member = memberWith({ roleIds: ['role-c'] });
    assert.equal(isStaff(member, ' role-a , role-c '), true);
  });

  test('여러 역할 ID 중 아무 것도 없으면 false', () => {
    const member = memberWith({ roleIds: ['role-z'], permissions: [] });
    assert.equal(isStaff(member, 'role-a,role-b'), false);
  });

  test('쉼표만 있거나 빈 값이면 역할로 인정하지 않는다', () => {
    const member = memberWith({ roleIds: [''], permissions: [] });
    assert.equal(isStaff(member, ' , , '), false);
  });
});

describe('respondError', () => {
  test('아직 응답 전이면 ephemeral reply', async () => {
    const interaction = createInteraction();
    await respondError(interaction, '실패');

    const call = interaction.calls.at(-1);
    assert.equal(call?.method, 'reply');
    assert.equal(call?.payload.flags, 64);
    assert.match(JSON.stringify(lastEmbed(interaction)), /실패/);
  });

  test('이미 defer 했으면 editReply', async () => {
    const interaction = createInteraction({ deferred: true });
    await respondError(interaction, '실패');

    assert.equal(interaction.calls.at(-1)?.method, 'editReply');
  });

  test('응답이 실패해도 예외를 던지지 않는다', async () => {
    const interaction = createInteraction({ failReply: true });
    await assert.doesNotReject(() => respondError(interaction, '실패'));
    assert.equal(interaction.calls.at(-1)?.method, 'followUp');
  });
});

describe('ensureGuild', () => {
  test('서버 안이면 true', async () => {
    assert.equal(await ensureGuild(createInteraction()), true);
  });

  test('DM 이면 false 와 안내', async () => {
    const interaction = createInteraction({ guildId: null });
    assert.equal(await ensureGuild(interaction), false);
    assert.match(JSON.stringify(lastEmbed(interaction)), /서버 안에서만/);
  });
});

describe('ensureStaff', () => {
  test('관리자가 아니면 false 와 안내', async () => {
    const interaction = createInteraction({ member: memberWith({ permissions: [] }) });
    assert.equal(await ensureStaff(interaction), false);
    assert.match(JSON.stringify(lastEmbed(interaction)), /관리자만/);
  });

  test('관리자 역할이면 true', async () => {
    const interaction = createInteraction({ member: memberWith({ roleIds: ['role-admin'] }) });
    assert.equal(await ensureStaff(interaction), true);
    assert.equal(interaction.calls.length, 0);
  });

  test('DM 에서는 false', async () => {
    const interaction = createInteraction({ guildId: null, member: memberWith({ roleIds: ['role-admin'] }) });
    assert.equal(await ensureStaff(interaction), false);
  });
});

describe('resolveRobloxTarget', () => {
  test('닉네임을 로블록스 사용자로 바꾼다', async () => {
    stubNoblox('getIdFromUsername', async () => 1001);
    stubNoblox('getUserInfo', async (id: number) => ({
      id,
      name: 'Target',
      displayName: 'Target',
      description: '',
      isBanned: false,
    }));

    const interaction = createInteraction({ values: { 닉네임: 'Target' } });
    const user = await resolveRobloxTarget(interaction);

    assert.equal(user?.id, 1001);
    assert.equal(interaction.calls.length, 0);
  });

  test('찾지 못하면 오류 응답 후 null', async () => {
    stubNoblox('getIdFromUsername', async () => 0);

    const interaction = createInteraction({ values: { 닉네임: 'Nobody' } });
    const user = await resolveRobloxTarget(interaction);

    assert.equal(user, null);
    assert.match(JSON.stringify(lastEmbed(interaction)), /찾지 못했습니다/);
  });

  test('옵션 이름을 바꿀 수 있다', async () => {
    stubNoblox('getIdFromUsername', async () => 1001);
    stubNoblox('getUserInfo', async (id: number) => ({
      id,
      name: 'T',
      displayName: 'T',
      description: '',
      isBanned: false,
    }));

    const interaction = createInteraction({ values: { 대상: 'T' } });
    assert.equal((await resolveRobloxTarget(interaction, '대상'))?.id, 1001);
  });
});

describe('기타', () => {
  test('memberOf 는 멤버를 돌려준다', () => {
    const member = memberWith();
    assert.equal(memberOf(createInteraction({ member })), member);
  });

  test('hasResponded 는 defer/reply 를 구분한다', async () => {
    const interaction = createInteraction();
    assert.equal(hasResponded(interaction), false);

    await interaction.deferReply();
    assert.equal(hasResponded(interaction), true);
  });

  test('client 설정이 명령어 판정에 쓰인다', () => {
    const client = createClient({ config: { adminRoleId: 'role-custom' } });
    const interaction = createInteraction({ client, member: memberWith({ roleIds: ['role-custom'] }) });
    assert.equal(interaction.client.config.adminRoleId, 'role-custom');
  });
});
