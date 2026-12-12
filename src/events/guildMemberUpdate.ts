import type { Client, GuildMember } from 'discord.js';

import { COLORS } from '../lib/constants';
import { logEvent } from '../services/logger';
import * as store from '../services/store';

/**
 * 역할 잠금 보호
 * `/역할잠금` 으로 잠근 역할이 누군가에게 지급되면 즉시 회수하고 보안 로그를 남깁니다.
 */
export async function handleGuildMemberUpdate(
  client: Client,
  oldMember: GuildMember,
  newMember: GuildMember,
): Promise<void> {
  const guildId = newMember.guild.id;
  const settings = store.getGuild(guildId);
  const lockedRoles = settings.lockedRoles;
  if (!Object.keys(lockedRoles).length) return;

  const added = newMember.roles.cache.filter(
    (role) => !oldMember.roles.cache.has(role.id) && lockedRoles[role.id],
  );

  for (const role of added.values()) {
    try {
      await newMember.roles.remove(role.id, '잠긴 역할 자동 회수');
      await logEvent(client, guildId, 'security', {
        title: '🔒 잠긴 역할 회수',
        description: `${newMember} 님에게 지급된 **${role.name}** 역할을 회수했습니다.`,
        fields: [
          { name: '대상', value: `${newMember.user.tag} (${newMember.id})`, inline: true },
          { name: '역할', value: `${role.name} (${role.id})`, inline: true },
        ],
        color: COLORS.warning,
      });
    } catch (error) {
      console.error('[역할잠금] 회수 실패:', error);
    }
  }
}
