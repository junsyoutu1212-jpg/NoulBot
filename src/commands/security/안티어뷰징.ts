import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS } from '../../lib/constants';
import { ensureGuild, ensureStaff } from '../../lib/guards';
import { logEvent } from '../../services/logger';
import * as store from '../../services/store';
import type { BotCommand } from '../../types/command';

function summary(config: store.AntiAbuseConfig): EmbedBuilder {
  return new EmbedBuilder()
    .setTitle('안티어뷰징 설정')
    .setColor(COLORS.security)
    .addFields(
      { name: '채팅 포인트', value: config.chatPointsEnabled ? '켜짐' : '꺼짐', inline: true },
      { name: '메시지당 포인트', value: `${config.pointsPerMessage}P`, inline: true },
      { name: '포인트 쿨타임', value: `${config.pointCooldownSec}초`, inline: true },
      { name: '도배 기준', value: `${config.spamWindowSec}초 / ${config.spamMaxMessages}개`, inline: true },
      { name: '반복 메시지', value: `${config.duplicateLimit}회`, inline: true },
      { name: '베팅 한도', value: config.betDailyLimit > 0 ? `${config.betDailyLimit.toLocaleString('ko-KR')}P/일` : '무제한', inline: true },
      { name: '레이드 기준', value: `${config.raidWindowSec}초 / ${config.raidJoinThreshold}명`, inline: true },
      { name: '레이드 자동 잠금', value: config.raidAutoLockdown ? '켜짐' : '꺼짐', inline: true },
    );
}

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('안티어뷰징')
    .setDescription('도배·매크로·베팅·레이드 보호 설정을 관리합니다. (관리자)')
    .addSubcommand((subcommand) => subcommand.setName('상태').setDescription('현재 설정을 봅니다.'))
    .addSubcommand((subcommand) =>
      subcommand
        .setName('설정')
        .setDescription('보호 설정을 바꿉니다. (비워 둔 항목은 그대로)')
        .addBooleanOption((option) => option.setName('채팅포인트').setDescription('채팅 포인트 적립 사용').setRequired(false))
        .addIntegerOption((option) =>
          option.setName('메시지당포인트').setDescription('메시지 1개당 포인트').setMinValue(1).setMaxValue(100).setRequired(false),
        )
        .addIntegerOption((option) =>
          option.setName('쿨타임').setDescription('포인트 쿨타임(초)').setMinValue(5).setMaxValue(600).setRequired(false),
        )
        .addIntegerOption((option) =>
          option.setName('도배시간').setDescription('도배 판정 창(초)').setMinValue(3).setMaxValue(60).setRequired(false),
        )
        .addIntegerOption((option) =>
          option.setName('도배개수').setDescription('창 안의 최대 메시지 수').setMinValue(2).setMaxValue(50).setRequired(false),
        )
        .addIntegerOption((option) =>
          option.setName('반복한도').setDescription('같은 내용 반복 허용 횟수').setMinValue(2).setMaxValue(20).setRequired(false),
        )
        .addIntegerOption((option) =>
          option.setName('베팅한도').setDescription('하루 베팅 한도 포인트 (0 = 무제한)').setMinValue(0).setRequired(false),
        )
        .addIntegerOption((option) =>
          option.setName('레이드기준').setDescription('레이드 판정 인원').setMinValue(3).setMaxValue(100).setRequired(false),
        )
        .addIntegerOption((option) =>
          option.setName('레이드시간').setDescription('레이드 판정 창(초)').setMinValue(10).setMaxValue(600).setRequired(false),
        )
        .addBooleanOption((option) => option.setName('자동잠금').setDescription('레이드 시 자동 잠금').setRequired(false)),
    ),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;
    const guildId = interaction.guildId;
    if (!guildId) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    if (!(await ensureStaff(interaction))) return;

    const settings = store.getGuild(guildId);
    const config = settings.antiAbuse;
    const subcommand = interaction.options.getSubcommand();

    if (subcommand === '상태') {
      await interaction.editReply({ embeds: [summary(config)] });
      return;
    }

    const chatPoints = interaction.options.getBoolean('채팅포인트');
    const perMessage = interaction.options.getInteger('메시지당포인트');
    const cooldown = interaction.options.getInteger('쿨타임');
    const spamWindow = interaction.options.getInteger('도배시간');
    const spamMax = interaction.options.getInteger('도배개수');
    const duplicate = interaction.options.getInteger('반복한도');
    const betLimit = interaction.options.getInteger('베팅한도');
    const raidThreshold = interaction.options.getInteger('레이드기준');
    const raidWindow = interaction.options.getInteger('레이드시간');
    const autoLock = interaction.options.getBoolean('자동잠금');

    if (chatPoints !== null && chatPoints !== undefined) config.chatPointsEnabled = chatPoints;
    if (perMessage) config.pointsPerMessage = perMessage;
    if (cooldown) config.pointCooldownSec = cooldown;
    if (spamWindow) config.spamWindowSec = spamWindow;
    if (spamMax) config.spamMaxMessages = spamMax;
    if (duplicate) config.duplicateLimit = duplicate;
    if (betLimit !== null && betLimit !== undefined) config.betDailyLimit = betLimit;
    if (raidThreshold) config.raidJoinThreshold = raidThreshold;
    if (raidWindow) config.raidWindowSec = raidWindow;
    if (autoLock !== null && autoLock !== undefined) config.raidAutoLockdown = autoLock;

    store.save();

    await interaction.editReply({ embeds: [summary(config)] });

    await logEvent(interaction.client, guildId, 'security', {
      title: '⚙️ 안티어뷰징 설정 변경',
      description: `${interaction.user.tag} 님이 보호 설정을 바꿨습니다.`,
      color: COLORS.info,
    });
  },
};

export default command;
