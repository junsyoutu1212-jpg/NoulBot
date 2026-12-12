import { ChannelType, EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS } from '../../lib/constants';
import { ensureGuild, ensureStaff } from '../../lib/guards';
import { logEvent } from '../../services/logger';
import * as store from '../../services/store';
import type { BotCommand } from '../../types/command';

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('감사로그감시')
    .setDescription('그룹 감사 로그를 주기적으로 확인합니다. (관리자)')
    .addSubcommand((subcommand) =>
      subcommand
        .setName('켜기')
        .setDescription('감사 로그 감시를 켭니다.')
        .addChannelOption((option) =>
          option
            .setName('채널')
            .setDescription('보안 로그를 보낼 채널 (지정하면 보안 로그 채널도 함께 설정)')
            .addChannelTypes(ChannelType.GuildText)
            .setRequired(false),
        )
        .addIntegerOption((option) =>
          option.setName('주기').setDescription('확인 주기(초, 기본 60)').setMinValue(30).setMaxValue(600).setRequired(false),
        ),
    )
    .addSubcommand((subcommand) => subcommand.setName('끄기').setDescription('감사 로그 감시를 끕니다.'))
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
      const channel = interaction.options.getChannel('채널');
      const interval = interaction.options.getInteger('주기');

      config.enabled = true;
      if (interval) config.intervalSec = interval;
      if (channel) {
        config.channelId = channel.id;
        store.setLogChannel(guildId, 'security', channel.id);
      }
      store.save();
    } else if (subcommand === '끄기') {
      config.enabled = false;
      store.save();
    }

    const logChannel = store.getLogChannel(guildId, 'security');

    const embed = new EmbedBuilder()
      .setTitle('감사 로그 감시')
      .setColor(config.enabled ? COLORS.success : COLORS.warning)
      .addFields(
        { name: '상태', value: config.enabled ? '켜짐' : '꺼짐', inline: true },
        { name: '주기', value: `${config.intervalSec}초`, inline: true },
        { name: '보안 로그 채널', value: logChannel ? `<#${logChannel}>` : '설정 안 됨', inline: true },
      )
      .setFooter({ text: '감시는 봇이 켜져 있는 동안 30초마다 설정된 주기를 확인합니다.' });

    await interaction.editReply({ embeds: [embed] });

    await logEvent(interaction.client, guildId, 'security', {
      title: '⚙️ 감사 로그 감시 설정',
      description: `${interaction.user.tag} 님이 감사 로그 감시를 ${config.enabled ? '켰습니다' : '껐습니다'}.`,
      color: COLORS.info,
    });
  },
};

export default command;
