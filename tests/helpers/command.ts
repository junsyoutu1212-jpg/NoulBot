import { PermissionFlagsBits } from 'discord.js';

import {
  createInteraction,
  createMember,
  lastEmbed,
  type InteractionOptions,
  type MockInteraction,
} from './fakes';

/**
 * 명령어 테스트 공용 도구.
 * - 관리자 멤버로 상호작용을 만들고
 * - 로블록스(noblox.js) 응답을 바꿔치기합니다.
 */

const noblox = require('noblox.js') as Record<string, any>;

export interface NobloxStubber {
  /** noblox 함수를 바꿔치기하고 호출 인자를 기록합니다. */
  stub(name: string, value: any): any[];
  restoreAll(): void;
}

export function createNobloxStubber(): NobloxStubber {
  const restores: (() => void)[] = [];

  return {
    stub(name, value) {
      const calls: any[] = [];
      const original = noblox[name];

      noblox[name] = async (...args: any[]) => {
        calls.push(args);
        return typeof value === 'function' ? value(...args) : value;
      };

      restores.push(() => {
        noblox[name] = original;
      });
      return calls;
    },
    restoreAll() {
      while (restores.length) restores.pop()!();
    },
  };
}

export function adminMember(id = 'admin-1') {
  return createMember({ id, permissions: [PermissionFlagsBits.Administrator] });
}

export function staffInteraction(options: InteractionOptions = {}): MockInteraction {
  return createInteraction({ ...options, member: options.member ?? adminMember() });
}

export function userInfo(id = 1001, overrides: Record<string, any> = {}) {
  return {
    id,
    name: 'TestUser',
    displayName: 'Test User',
    description: '',
    isBanned: false,
    hasVerifiedBadge: false,
    ...overrides,
  };
}

export function roleList() {
  return [
    { id: 1, name: 'Guest', rank: 0, memberCount: 100 },
    { id: 2, name: 'Member', rank: 1, memberCount: 60 },
    { id: 3, name: 'Manager', rank: 200, memberCount: 5 },
    { id: 4, name: 'Owner', rank: 255, memberCount: 1 },
  ];
}

export function groupInfo() {
  return {
    id: 1234567,
    name: '테스트 그룹',
    description: '설명',
    memberCount: 166,
    ownerName: 'Owner',
  };
}

/** 마지막 응답 임베드의 설명 */
export function lastDescription(interaction: MockInteraction): string {
  const embed = lastEmbed(interaction);
  return String(embed?.description ?? '');
}

/** 마지막 응답 임베드의 필드 값 모음 */
export function lastFieldValues(interaction: MockInteraction): string {
  const embed = lastEmbed(interaction);
  const fields = Array.isArray(embed?.fields) ? embed.fields : [];
  return fields.map((field: any) => `${field.name}=${field.value}`).join(' | ');
}

/** 마지막 응답 임베드의 footer 텍스트 */
export function lastFooter(interaction: MockInteraction): string {
  const embed = lastEmbed(interaction);
  return String(embed?.footer?.text ?? '');
}

/** 명령어 모듈의 기본 export 를 불러옵니다. */
export function loadCommand(relativePath: string): any {
  return require(relativePath).default;
}
