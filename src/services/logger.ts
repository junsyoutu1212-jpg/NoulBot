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
  if (!guildId) return;

  // 이름이 빈 필드는 디스코드가 거부하므로 저장과 전송 모두에서 걸러냅니다.
  const fields = (payload.fields ?? []).filter((field) => Boolean(field?.name));

  // 기록은 항상 남기되, 저장소 오류가 명령 실행을 방해하지 않게 합니다.
  try {
    addLog({
      at: new Date().toISOString(),
      guildId,
      category,
      title: payload.title,
      description: payload.description ?? '',
      fields: fields.map((field) => ({ name: field.name, value: field.value ?? '' })),
      color: payload.color,
    });
  } catch (error) {
    console.error('[로그] 기록 저장 실패:', error);
  }

  let channelId: string | undefined;
  try {
    channelId = getLogChannel(guildId, category);
  } catch (error) {
    console.error('[로그] 채널 설정을 읽지 못했습니다:', error);
    return;
  }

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

    if (fields.length) {
      embed.addFields(
        fields.slice(0, 25).map((field) => ({
          name: truncate(field.name || '항목', 256),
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
