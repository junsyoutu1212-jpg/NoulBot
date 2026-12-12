import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS, truncate } from '../../lib/constants';
import { ensureGuild, ensureStaff } from '../../lib/guards';
import * as store from '../../services/store';
import type { BotCommand } from '../../types/command';

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('인증로그')
    .setDescription('최근 인증 기록을 보여줍니다. (관리자)')
    .addIntegerOption((option) =>
      option
        .setName('개수')
        .setDescription('가져올 기록 수 (기본 10, 최대 25)')
        .setMinValue(1)
        .setMaxValue(25)
        .setRequired(false),
    ),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;
    const guildId = interaction.guildId;
    if (!guildId) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    if (!(await ensureStaff(interaction))) return;

    const limit = interaction.options.getInteger('개수') ?? 10;
    const logs = store.getLogs(guildId, 'auth', limit);
    const verifiedCount = store.listVerified().length;

    if (!logs.length) {
      await interaction.editReply({ embeds: [new EmbedBuilder().setColor(COLORS.info).setDescription('아직 인증 기록이 없습니다.')] });
      return;
    }

    const lines = logs.map((log) => {
      const stamp = Math.floor(Date.parse(log.at) / 1000);
      return `• <t:${stamp}:t> **${truncate(log.title, 60)}** — ${truncate(log.description, 120)}`;
    });

    const embed = new EmbedBuilder()
      .setTitle('인증 기록')
      .setColor(COLORS.info)
      .setDescription(lines.join('\n').slice(0, 4000))
      .setFooter({ text: `전체 인증 인원: ${verifiedCount}명 · 최근 ${logs.length}건` });

    await interaction.editReply({ embeds: [embed] });
  },
};

export default command;
