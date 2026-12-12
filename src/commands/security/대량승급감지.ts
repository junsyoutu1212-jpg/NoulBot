import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS } from '../../lib/constants';
import { ensureGuild, ensureStaff } from '../../lib/guards';
import { logEvent } from '../../services/logger';
import * as store from '../../services/store';
import type { BotCommand } from '../../types/command';

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('대량승급감지')
    .setDescription('짧은 시간에 많은 직급 변경이 일어나면 경고합니다. (관리자)')
    .addSubcommand((subcommand) => subcommand.setName('상태').setDescription('현재 설정을 봅니다.'))
    .addSubcommand((subcommand) =>
      subcommand
        .setName('설정')
        .setDescription('감지 기준을 바꿉니다.')
        .addBooleanOption((option) => option.setName('사용').setDescription('감지 사용 여부').setRequired(false))
        .addIntegerOption((option) =>
          option.setName('임계값').setDescription('창 안에서 몇 건 이상이면 경고할지').setMinValue(2).setMaxValue(50).setRequired(false),
        )
        .addIntegerOption((option) =>
          option.setName('시간').setDescription('판정 창(초)').setMinValue(10).setMaxValue(3600).setRequired(false),
        ),
    ),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;
    const guildId = interaction.guildId;
    if (!guildId) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    if (!(await ensureStaff(interaction))) return;

    const settings = store.getGuild(guildId);
    const config = settings.monitors.auditLog;
    const subcommand = interaction.options.getSubcommand();

    if (subcommand === '상태') {
      const embed = new EmbedBuilder()
        .setTitle('대량 승급/강등 감지')
        .setColor(config.enabled ? COLORS.success : COLORS.warning)
        .addFields(
          { name: '감사 로그 감시', value: config.enabled ? '켜짐' : '꺼짐', inline: true },
          { name: '임계값', value: `${config.massRankThreshold}건`, inline: true },
          { name: '판정 창', value: `${config.massRankWindowSec}초`, inline: true },
        )
        .setFooter({ text: '감사 로그 감시가 꺼져 있으면 이 감지도 동작하지 않습니다.' });
      await interaction.editReply({ embeds: [embed] });
      return;
    }

    const use = interaction.options.getBoolean('사용');
    const threshold = interaction.options.getInteger('임계값');
    const windowSec = interaction.options.getInteger('시간');

    if (use !== null && use !== undefined) config.enabled = use;
    if (threshold) config.massRankThreshold = threshold;
    if (windowSec) config.massRankWindowSec = windowSec;
    store.save();

    await interaction.editReply({
      embeds: [
        new EmbedBuilder()
          .setTitle('대량 승급 감지 설정 변경')
          .setColor(COLORS.success)
          .addFields(
            { name: '감사 로그 감시', value: config.enabled ? '켜짐' : '꺼짐', inline: true },
            { name: '임계값', value: `${config.massRankThreshold}건`, inline: true },
            { name: '판정 창', value: `${config.massRankWindowSec}초`, inline: true },
          ),
      ],
    });

    await logEvent(interaction.client, guildId, 'security', {
      title: '⚙️ 대량 승급 감지 설정',
      description: `${interaction.user.tag} 님이 설정을 바꿨습니다. (감시 ${config.enabled ? '켜짐' : '꺼짐'}, ${config.massRankThreshold}건/${config.massRankWindowSec}초)`,
      color: COLORS.info,
    });
  },
};

export default command;
