import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS } from '../../lib/constants';
import { ensureGuild, ensureStaff, respondError } from '../../lib/guards';
import { logEvent } from '../../services/logger';
import * as store from '../../services/store';
import type { BotCommand } from '../../types/command';

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('부계정차단')
    .setDescription('한 로블록스 계정을 여러 디스코드 계정에 연결하지 못하게 합니다. (관리자)')
    .addSubcommand((subcommand) => subcommand.setName('켜기').setDescription('부계정 연결 차단을 켭니다.'))
    .addSubcommand((subcommand) => subcommand.setName('끄기').setDescription('부계정 연결 차단을 끕니다.'))
    .addSubcommand((subcommand) => subcommand.setName('상태').setDescription('현재 설정을 확인합니다.')),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;
    const guildId = interaction.guildId;
    if (!guildId) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const subcommand = interaction.options.getSubcommand();

    if (subcommand === '상태') {
      const settings = store.getGuild(guildId);
      const embed = new EmbedBuilder()
        .setTitle('부계정 차단 설정')
        .setColor(settings.blockAltAccounts ? COLORS.success : COLORS.warning)
        .setDescription(
          settings.blockAltAccounts
            ? '켜짐 — 한 로블록스 계정은 디스코드 계정 하나에만 연결할 수 있습니다.'
            : '꺼짐 — 같은 로블록스 계정을 여러 디스코드 계정에 연결할 수 있습니다.',
        );
      await interaction.editReply({ embeds: [embed] });
      return;
    }

    if (!(await ensureStaff(interaction))) return;

    const enabled = subcommand === '켜기';
    const settings = store.getGuild(guildId);
    settings.blockAltAccounts = enabled;
    store.save();

    await interaction.editReply({
      embeds: [
        new EmbedBuilder()
          .setTitle(enabled ? '부계정 차단 켜짐' : '부계정 차단 꺼짐')
          .setColor(enabled ? COLORS.success : COLORS.warning)
          .setDescription(enabled ? '이제 한 로블록스 계정은 하나의 디스코드 계정에만 연결할 수 있습니다.' : '이제 같은 계정으로 여러 디스코드 계정을 인증할 수 있습니다.'),
      ],
    });

    await logEvent(interaction.client, guildId, 'security', {
      title: '⚙️ 부계정 차단 설정 변경',
      description: `${interaction.user.tag} 님이 부계정 차단을 **${enabled ? '켜짐' : '꺼짐'}** 으로 바꿨습니다.`,
      color: COLORS.info,
    });
  },
};

export default command;
