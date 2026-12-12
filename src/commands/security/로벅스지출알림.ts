import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS, formatNumber } from '../../lib/constants';
import { ensureGuild, ensureStaff } from '../../lib/guards';
import * as store from '../../services/store';
import type { BotCommand } from '../../types/command';

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('로벅스지출알림')
    .setDescription('그룹 자금(로벅스) 지출을 감시해 알립니다. (관리자)')
    .addSubcommand((subcommand) =>
      subcommand
        .setName('켜기')
        .setDescription('지출 알림을 켭니다.')
        .addIntegerOption((option) =>
          option
            .setName('임계값')
            .setDescription('이 금액 이상 지출만 알림 (0 = 모두 알림)')
            .setMinValue(0)
            .setRequired(false),
        ),
    )
    .addSubcommand((subcommand) => subcommand.setName('끄기').setDescription('지출 알림을 끕니다.'))
    .addSubcommand((subcommand) => subcommand.setName('상태').setDescription('현재 설정을 봅니다.')),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;
    const guildId = interaction.guildId;
    if (!guildId) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    if (!(await ensureStaff(interaction))) return;

    const settings = store.getGuild(guildId);
    const config = settings.monitors.auditLog;
    const subcommand = interaction.options.getSubcommand();

    if (subcommand === '켜기') {
      config.robuxAlertEnabled = true;
      const threshold = interaction.options.getInteger('임계값');
      if (threshold !== null && threshold !== undefined) config.robuxThreshold = threshold;
      if (!config.enabled) {
        config.enabled = true;
        config.robuxAlertEnabled = true;
      }
      store.save();
    } else if (subcommand === '끄기') {
      config.robuxAlertEnabled = false;
      store.save();
    }

    await interaction.editReply({
      embeds: [
        new EmbedBuilder()
          .setTitle('로벅스 지출 알림')
          .setColor(config.robuxAlertEnabled ? COLORS.success : COLORS.warning)
          .addFields(
            { name: '상태', value: config.robuxAlertEnabled ? '켜짐' : '꺼짐', inline: true },
            {
              name: '임계값',
              value: config.robuxThreshold > 0 ? `${formatNumber(config.robuxThreshold)} R$ 이상` : '모든 지출',
              inline: true,
            },
          )
          .setFooter({ text: '알림은 감사 로그 감시가 켜져 있을 때 함께 동작합니다.' }),
      ],
    });
  },
};

export default command;
