import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS, discordTime, truncate } from '../../lib/constants';
import { ensureGuild, respondError } from '../../lib/guards';
import { describeError, getAuditLogEntries } from '../../services/roblox';
import * as store from '../../services/store';
import type { BotCommand } from '../../types/command';

/** 직급 변경으로 볼 수 있는 봇 로그 제목 */
const RANK_TITLE = /직급|승급|강등|초기화/u;

/** 로블록스 감사 로그에서 직급 변경으로 볼 액션 */
const RANK_ACTION = /rank|role|member/i;

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('승급기록')
    .setDescription('최근 직급 변경·승급·강등 기록을 보여줍니다.')
    .addIntegerOption((option) =>
      option.setName('개수').setDescription('표시할 기록 (기본 10, 최대 25)').setMinValue(1).setMaxValue(25).setRequired(false),
    ),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;
    const guildId = interaction.guildId;
    if (!guildId) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const limit = interaction.options.getInteger('개수') ?? 10;

    // 봇이 기록한 직급 변경 로그를 먼저 보여 줍니다. (누가 시켰는지 남아 있음)
    const botLogs = store
      .getLogs(guildId, 'group', 200)
      .filter((log) => RANK_TITLE.test(log.title))
      .slice(0, limit);

    if (botLogs.length) {
      const lines = botLogs.map((log) => {
        const when = discordTime(new Date(log.at), 'R');
        const detail = truncate(log.description.replace(/\n/g, ' '), 160);
        return `• ${when} **${log.title}** — ${detail}`;
      });

      await interaction.editReply({
        embeds: [
          new EmbedBuilder()
            .setTitle('직급 변경 기록 (봇)')
            .setColor(COLORS.primary)
            .setDescription(truncate(lines.join('\n'), 4000))
            .setFooter({ text: `최근 ${botLogs.length}건 · 로블록스 감사 로그는 /감사로그감시 참고` }),
        ],
      });
      return;
    }

    // 봇 기록이 없으면 로블록스 감사 로그에서 읽습니다.
    try {
      const entries = (await getAuditLogEntries(interaction.client.config.groupId, 100))
        .filter((entry) => RANK_ACTION.test(entry.actionType))
        .slice(0, limit);

      const lines = entries.map(
        (entry) => `• ${discordTime(entry.created, 'R')} **${entry.actorName}** — ${entry.actionType} ${truncate(entry.description, 120)}`,
      );

      await interaction.editReply({
        embeds: [
          new EmbedBuilder()
            .setTitle('직급 변경 기록 (로블록스 감사 로그)')
            .setColor(COLORS.info)
            .setDescription(truncate(lines.join('\n') || '표시할 직급 변경 기록이 없습니다.', 4000))
            .setFooter({ text: `최근 ${entries.length}건` }),
        ],
      });
    } catch (error) {
      await respondError(interaction, describeError(error));
    }
  },
};

export default command;
