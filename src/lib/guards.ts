import { EmbedBuilder, MessageFlags, PermissionFlagsBits } from 'discord.js';
import type { ChatInputCommandInteraction, GuildMember } from 'discord.js';

import { COLORS } from './constants';
import { describeError, resolveUser, type RobloxUser } from '../services/roblox';

/** 권한이 있는 관리자인지 (관리자 역할 또는 역할 관리/서버 관리 권한) */
export function isStaff(member: GuildMember | null, adminRoleId: string): boolean {
  if (!member) return false;
  if (adminRoleId && member.roles.cache.has(adminRoleId)) return true;
  return (
    member.permissions.has(PermissionFlagsBits.ManageRoles) ||
    member.permissions.has(PermissionFlagsBits.ManageGuild)
  );
}

/** 오류 임베드로 응답합니다. (이미 defer 했으면 editReply) */
export async function respondError(
  interaction: ChatInputCommandInteraction,
  message: string,
): Promise<void> {
  const embed = new EmbedBuilder().setColor(COLORS.danger).setDescription(message);

  if (interaction.deferred || interaction.replied) {
    await interaction.editReply({ embeds: [embed] });
    return;
  }

  await interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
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
    await respondError(interaction, '이 명령어는 관리자만 사용할 수 있습니다. (관리자 역할 또는 "역할 관리" 권한)');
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
