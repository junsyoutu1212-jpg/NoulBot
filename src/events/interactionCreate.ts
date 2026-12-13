import { ApplicationCommandOptionType, MessageFlags } from 'discord.js';
import type {
  ChatInputCommandInteraction,
  Client,
  CommandInteractionOption,
  GuildMember,
  Interaction,
} from 'discord.js';

import { COLORS } from '../lib/constants';
import { isStaff } from '../lib/guards';
import { logEvent } from '../services/logger';
import * as store from '../services/store';

/**
 * 비상 잠금 중에 막히는 명령어 (직급·인증·경제 변경)
 * `/보안잠금` 자체는 항상 실행되어야 잠금을 풀 수 있습니다.
 */
const LOCKDOWN_BLOCKED = new Set([
  '직급변경',
  '승급',
  '강등',
  '대량직급변경',
  '그룹직급초기화',
  '인증',
  '재인증',
  '인증해제',
  '강제인증',
  '강제인증해제',
  '상점',
  '칭호뽑기',
  '송금',
  '포인트지급',
]);

/**
 * 슬래시 명령어 라우터
 * - 블랙리스트 사용자 차단
 * - `/명령어권한설정` 역할 제한
 * - 카테고리별 상세 로그 + 오류 처리
 */
export async function handleInteraction(client: Client, interaction: Interaction): Promise<void> {
  if (interaction.isAutocomplete()) {
    const command = client.commands.get(interaction.commandName);
    if (!command?.autocomplete) {
      await interaction.respond([]).catch(() => {});
      return;
    }

    try {
      await command.autocomplete(interaction);
    } catch (error) {
      console.error(`[자동완성 오류] /${interaction.commandName}`, error);
    }
    return;
  }

  if (!interaction.isChatInputCommand()) return;

  const command = client.commands.get(interaction.commandName);
  if (!command) return;

  const guildId = interaction.guildId;
  const member = interaction.member as GuildMember | null;

  const link = store.getVerified(interaction.user.id);
  if (link && store.isBlacklisted(link.robloxId)) {
    await interaction
      .reply({
        content: '블랙리스트에 등록된 로블록스 계정과 연결된 사용자입니다. 관리자에게 문의해 주세요.',
        flags: MessageFlags.Ephemeral,
      })
      .catch(() => {});

    if (guildId) {
      await logEvent(client, guildId, 'security', {
        title: '⛔ 블랙리스트 사용자 명령 시도',
        description: `${interaction.user.tag} 님이 \`/${interaction.commandName}\` 을(를) 시도했습니다.`,
        fields: [{ name: '연결된 로블록스', value: `${link.robloxName} (${link.robloxId})`, inline: true }],
        color: COLORS.danger,
      });
    }
    return;
  }

  if (guildId && member && !isStaff(member, client.config.adminRoleId)) {
    const allowedRoles = store.getCommandRoles(guildId, command.data.name);
    if (allowedRoles.length && !allowedRoles.some((roleId) => member.roles.cache.has(roleId))) {
      await interaction
        .reply({ content: '이 명령어를 사용할 수 있는 역할이 아닙니다.', flags: MessageFlags.Ephemeral })
        .catch(() => {});
      return;
    }
  }

  // 비상 잠금(`/보안잠금`)이 켜져 있으면 민감한 기능은 잠금 해제 전까지 막습니다.
  if (guildId && LOCKDOWN_BLOCKED.has(interaction.commandName)) {
    const lockdown = store.getLockdown(guildId);
    if (lockdown.active) {
      await interaction
        .reply({
          content:
            '🔒 비상 잠금이 켜져 있어 이 명령어를 쓸 수 없습니다. 관리자는 `/보안잠금 해제` 로 풀 수 있습니다.',
          flags: MessageFlags.Ephemeral,
        })
        .catch(() => {});
      return;
    }
  }

  try {
    await command.execute(interaction);
  } catch (error) {
    console.error(`[명령 오류] /${interaction.commandName}`, error);

    const payload = {
      content: '명령을 처리하는 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.',
      flags: MessageFlags.Ephemeral,
    } as const;

    if (interaction.replied || interaction.deferred) {
      await interaction.followUp(payload).catch(() => {});
    } else {
      await interaction.reply(payload).catch(() => {});
    }

    if (guildId) {
      const detail = error instanceof Error ? error.stack ?? error.message : String(error);
      await logEvent(client, guildId, 'system', {
        title: '⚠️ 명령 실행 오류',
        description: `\`/${interaction.commandName}\` 실행 중 오류가 발생했습니다.\n\`\`\`${detail.slice(0, 900)}\`\`\``,
        color: COLORS.danger,
      });
    }
    return;
  }

  // 명령은 성공했으므로, 사용 기록 저장/전송이 실패해도 오류 응답을 보내지 않습니다.
  if (guildId) {
    try {
      await logEvent(client, guildId, command.category ?? 'system', {
        title: `/${command.data.name} 사용`,
        description: `채널: <#${interaction.channelId}>`,
        fields: [
          { name: '사용자', value: `${interaction.user.tag} (${interaction.user.id})`, inline: true },
          { name: '옵션', value: optionsSummary(interaction), inline: false },
        ],
        color: COLORS.primary,
      });
    } catch (error) {
      console.error(`[로그] /${interaction.commandName} 사용 기록 실패:`, error);
    }
  }
}

function optionsSummary(interaction: ChatInputCommandInteraction): string {
  const parts: string[] = [];

  const walk = (options: readonly CommandInteractionOption[]): void => {
    for (const option of options) {
      if (
        option.type === ApplicationCommandOptionType.Subcommand ||
        option.type === ApplicationCommandOptionType.SubcommandGroup
      ) {
        parts.push(`[${option.name}]`);
        if (Array.isArray(option.options)) walk(option.options);
        continue;
      }

      const value = (option as { value?: unknown }).value;
      if (value === undefined) continue;
      parts.push(`${option.name}: ${String(value)}`);
    }
  };

  walk(interaction.options.data);
  return parts.join(', ').slice(0, 300) || '-';
}
