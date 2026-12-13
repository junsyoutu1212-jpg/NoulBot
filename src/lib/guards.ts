import { EmbedBuilder, MessageFlags, PermissionFlagsBits } from 'discord.js';
import type { ChatInputCommandInteraction, GuildMember } from 'discord.js';

import { COLORS } from './constants';
import { describeError, resolveUser, type RobloxUser } from '../services/roblox';

/**
 * 권한이 있는 관리자인지 (서버 소유자·관리자·지정 역할·역할 관리/서버 관리 권한)
 *
 * `adminRoleId` 는 쉼표로 구분된 여러 역할 ID 를 받을 수 있습니다.
 * (예: `123456789012345678,234567890123456789`) 그중 하나라도 가지고 있으면 관리자입니다.
 */
export function isStaff(member: GuildMember | null, adminRoleId: string): boolean {
  if (!member) return false;

  // 서버 소유자는 항상 관리자입니다.
  if (member.guild?.ownerId && member.id === member.guild.ownerId) return true;

  const adminRoleIds = String(adminRoleId ?? '')
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean);

  if (adminRoleIds.some((id) => member.roles?.cache?.has(id))) return true;

  const permissions = member.permissions;
  if (!permissions) return false;

  // discord.js 의 has() 는 Administrator 를 다른 권한으로 자동 확장하지 않으므로 따로 확인합니다.
  return (
    permissions.has(PermissionFlagsBits.Administrator) ||
    permissions.has(PermissionFlagsBits.ManageRoles) ||
    permissions.has(PermissionFlagsBits.ManageGuild)
  );
}

/**
 * 오류 임베드로 응답합니다. (이미 defer 했으면 editReply)
 *
 * 디스코드 응답은 이미 만료되었거나(Unknown interaction) 권한이 없어 실패할 수 있습니다.
 * 오류를 알리는 도중에 또 예외가 나서 명령 라우터가 "오류 처리 실패"로 번지지 않도록
 * 실패해도 조용히 넘어갑니다.
 */
export async function respondError(
  interaction: ChatInputCommandInteraction,
  message: string,
): Promise<void> {
  const embed = new EmbedBuilder().setColor(COLORS.danger).setDescription(message);

  try {
    if (interaction.deferred || interaction.replied) {
      await interaction.editReply({ embeds: [embed] });
      return;
    }

    await interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
  } catch {
    try {
      await interaction.followUp({ embeds: [embed], flags: MessageFlags.Ephemeral });
    } catch {
      // 응답할 수 없는 상태(만료된 상호작용 등) — 로그만 남기고 조용히 종료합니다.
      console.error('[응답] 오류 메시지를 전달하지 못했습니다:', message);
    }
  }
}

/** 서버 안에서만 쓸 수 있게 합니다. */
export async function ensureGuild(interaction: ChatInputCommandInteraction): Promise<boolean> {
  if (interaction.inGuild()) return true;
  await respondError(interaction, '서버 안에서만 사용할 수 있는 명령어입니다.');
  return false;
}

/** 관리자만 쓸 수 있게 합니다. */
export async function ensureStaff(interaction: ChatInputCommandInteraction): Promise<boolean> {
  if (!(await ensureGuild(interaction))) return false;

  const member = interaction.member as GuildMember | null;
  if (!isStaff(member, interaction.client.config.adminRoleId)) {
    await respondError(
      interaction,
      '이 명령어는 관리자만 사용할 수 있습니다. (관리자 역할, "역할 관리" 권한, 서버 소유자)',
    );
    return false;
  }

  return true;
}

/** 닉네임 옵션을 로블록스 사용자로 바꿉니다. 실패하면 오류를 응답하고 null. */
export async function resolveRobloxTarget(
  interaction: ChatInputCommandInteraction,
  optionName = '닉네임',
): Promise<RobloxUser | null> {
  const input = interaction.options.getString(optionName, true);

  try {
    return await resolveUser(input);
  } catch (error) {
    await respondError(interaction, describeError(error));
    return null;
  }
}

/** 명령어 실행자의 디스코드 멤버 */
export function memberOf(interaction: ChatInputCommandInteraction): GuildMember | null {
  return (interaction.member as GuildMember | null) ?? null;
}

/** 이 상호작용이 이미 응답되었는지 (defer 포함) */
export function hasResponded(interaction: ChatInputCommandInteraction): boolean {
  return Boolean(interaction.deferred || interaction.replied);
}
