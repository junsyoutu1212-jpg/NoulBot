import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS, currentYear, isValidMonthDay, todayKey } from '../../lib/constants';
import { ensureGuild, ensureStaff, respondError } from '../../lib/guards';
import { logEvent } from '../../services/logger';
import * as store from '../../services/store';
import type { BotCommand } from '../../types/command';

function daysUntil(month: number, day: number, now = new Date()): number {
  const [year, currentMonth, currentDay] = todayKey(now).split('-').map(Number);
  if (year === undefined || currentMonth === undefined || currentDay === undefined) return 0;

  const todayUtc = Date.UTC(year, currentMonth - 1, currentDay);
  let target = Date.UTC(year, month - 1, day);
  if (target < todayUtc) {
    target = Date.UTC(year + 1, month - 1, day);
  }

  return Math.round((target - todayUtc) / 86_400_000);
}

/** 기념일까지 남은 날짜 (테스트·표시용 공개) */
export { daysUntil };

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('그룹기념일')
    .setDescription('그룹 창설 기념일까지 남은 날짜를 알려줍니다.')
    .addSubcommand((subcommand) => subcommand.setName('조회').setDescription('기념일까지 남은 날짜를 봅니다.'))
    .addSubcommand((subcommand) =>
      subcommand
        .setName('설정')
        .setDescription('기념일을 설정합니다. (관리자)')
        .addIntegerOption((option) =>
          option.setName('월').setDescription('월 (1~12)').setRequired(true).setMinValue(1).setMaxValue(12),
        )
        .addIntegerOption((option) =>
          option.setName('일').setDescription('일 (1~31)').setRequired(true).setMinValue(1).setMaxValue(31),
        )
        .addIntegerOption((option) =>
          option.setName('연도').setDescription('창설 연도 (선택)').setRequired(false).setMinValue(2000).setMaxValue(2100),
        ),
    ),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;
    const guildId = interaction.guildId;
    if (!guildId) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const settings = store.getGuild(guildId);
    const subcommand = interaction.options.getSubcommand();

    if (subcommand === '설정') {
      if (!(await ensureStaff(interaction))) return;

      const month = interaction.options.getInteger('월', true);
      const day = interaction.options.getInteger('일', true);
      const year = interaction.options.getInteger('연도');

      if (!isValidMonthDay(month, day)) {
        await respondError(interaction, `${month}월에는 ${day}일이 없습니다. 날짜를 다시 확인해 주세요.`);
        return;
      }

      settings.anniversary = { month, day, ...(year ? { year } : {}) };
      store.save();

      await interaction.editReply({
        embeds: [
          new EmbedBuilder()
            .setTitle('그룹 기념일 설정')
            .setColor(COLORS.success)
            .setDescription(`매년 **${month}월 ${day}일** 로 설정했습니다.`),
        ],
      });

      await logEvent(interaction.client, guildId, 'group', {
        title: '🎂 그룹 기념일 설정',
        description: `${interaction.user.tag} 님이 기념일을 ${month}월 ${day}일로 설정했습니다.`,
        color: COLORS.info,
      });
      return;
    }

    if (!settings.anniversary) {
      await respondError(interaction, '기념일이 설정되지 않았습니다. 관리자가 `/그룹기념일 설정` 으로 등록할 수 있습니다.');
      return;
    }

    const { month, day, year } = settings.anniversary;
    const remaining = daysUntil(month, day);
    const yearsPassed = year ? currentYear() - year : null;

    const embed = new EmbedBuilder()
      .setTitle('그룹 기념일')
      .setColor(COLORS.fun)
      .addFields(
        { name: '날짜', value: `${month}월 ${day}일${year ? ` (${year}년 창설)` : ''}`, inline: true },
        { name: '남은 날짜', value: remaining === 0 ? '오늘! 🎉' : `${remaining}일`, inline: true },
      );

    if (yearsPassed !== null) {
      embed.addFields({ name: '올해', value: `${yearsPassed}주년`, inline: true });
    }

    await interaction.editReply({ embeds: [embed] });
  },
};

export default command;
