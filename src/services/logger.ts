import { EmbedBuilder } from 'discord.js';
import type { Client } from 'discord.js';

import { MAX_DESCRIPTION, truncate } from '../lib/constants';
import { addLog, getLogChannel } from './store';
import type { LogCategory } from './store';

export interface LogField {
  name: string;
  value: string;
  inline?: boolean;
}

export interface LogPayload {
  title: string;
  description?: string;
  fields?: LogField[];
  color?: number;
}

/**
 * 상세 임베드 로거
 *
 * 채널은 `/상세로그설정` 으로 카테고리별로 지정합니다.
 * - auth: 인증, group: 직급·그룹, security: 보안 경고
 * - economy/shop: 포인트·상점, system: 봇 상태
 * 채널이 없으면 기록만 남기고 전송은 건너뜁니다.
 */
export async function logEvent(
  client: Client,
  guildId: string,
  category: LogCategory,
  payload: LogPayload,
): Promise<void> {
  addLog({
    at: new Date().toISOString(),
    guildId,
    category,
    title: payload.title,
    description: payload.description ?? '',
    fields: payload.fields?.map((field) => ({ name: field.name, value: field.value })),
    color: payload.color,
  });

  const channelId = getLogChannel(guildId, category);
  if (!channelId) return;

  try {
    const channel = await client.channels.fetch(channelId);
    if (!channel || !channel.isSendable()) return;

    const embed = new EmbedBuilder()
      .setTitle(truncate(payload.title, 256))
      .setTimestamp()
      .setColor(payload.color ?? 0x5865f2);

    if (payload.description) {
      embed.setDescription(truncate(payload.description, MAX_DESCRIPTION));
    }

    if (payload.fields?.length) {
      embed.addFields(
        payload.fields.slice(0, 25).map((field) => ({
          name: truncate(field.name, 256),
          value: truncate(field.value),
          inline: field.inline ?? true,
        })),
      );
    }

    await channel.send({ embeds: [embed] });
  } catch (error) {
    console.error(`[로그] ${category} 채널 전송 실패:`, error);
  }
}
