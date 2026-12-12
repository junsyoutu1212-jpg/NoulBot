import { EmbedBuilder, SlashCommandBuilder } from 'discord.js';

import { COLORS, formatNumber } from '../../lib/constants';
import { ensureGuild } from '../../lib/guards';
import type { BotCommand } from '../../types/command';

/** Wispbyte 무료 플랜 메모리 한도 (MB) */
const MEMORY_LIMIT_MB = 512;

function formatUptime(ms: number): string {
  const totalMinutes = Math.floor(ms / 60000);
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;

  const parts: string[] = [];
  if (days) parts.push(`${days}일`);
  if (hours) parts.push(`${hours}시간`);
  parts.push(`${minutes}분`);

  return parts.join(' ');
}

function memoryBar(percent: number): string {
  const filled = Math.min(10, Math.max(0, Math.round((percent / 100) * 10)));
  return `${'▰'.repeat(filled)}${'▱'.repeat(10 - filled)}`;
}

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('봇정보')
    .setDescription('NoulBot 의 실행 상태(핑·가동 시간·메모리·명령어 수)를 보여줍니다.'),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;

    await interaction.deferReply();

    const client = interaction.client;
    const ping = Math.round(client.ws.ping);
    const uptimeMs = client.uptime ?? 0;
    const startedStamp = Math.floor((Date.now() - uptimeMs) / 1000);

    const memory = process.memoryUsage();
    const rssMb = memory.rss / 1024 / 1024;
    const heapMb = memory.heapUsed / 1024 / 1024;
    const memoryPercent = (rssMb / MEMORY_LIMIT_MB) * 100;

    const embed = new EmbedBuilder()
      .setTitle('🤖 NoulBot 상태')
      .setColor(ping >= 0 && ping < 150 ? COLORS.success : COLORS.warning)
      .addFields(
        { name: 'WebSocket 핑', value: `${ping}ms`, inline: true },
        { name: '가동 시간', value: formatUptime(uptimeMs), inline: true },
        { name: '시작', value: `<t:${startedStamp}:R>`, inline: true },
        {
          name: '메모리 (RSS)',
          value: `${rssMb.toFixed(1)}MB / ${MEMORY_LIMIT_MB}MB (${memoryPercent.toFixed(1)}%)\n${memoryBar(memoryPercent)}`,
        },
        { name: '힙 사용', value: `${heapMb.toFixed(1)}MB`, inline: true },
        { name: '명령어', value: `${formatNumber(client.commands.size)}개`, inline: true },
        { name: '서버', value: `${formatNumber(client.guilds.cache.size)}개`, inline: true },
        { name: 'Node.js', value: process.version, inline: true },
      )
      .setTimestamp();

    await interaction.editReply({ embeds: [embed] });
  },
};

export default command;
