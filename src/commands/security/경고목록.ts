import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';
import type { GuildMember } from 'discord.js';

import { COLORS, truncate } from '../../lib/constants';
import { ensureGuild, isStaff, respondError } from '../../lib/guards';
import * as store from '../../services/store';
import type { BotCommand } from '../../types/command';

/** 누적 경고가 이 횟수에 닿으면 타임아웃 대상입니다. (`/경고` 와 같은 값) */
const TIMEOUT_THRESHOLD = 3;
const MAX_SHOWN = 15;

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('경고목록')
    .setDescription('유저의 경고 목록을 봅니다. (본인 또는 관리자)')
    .addUserOption((option) =>
      option.setName('유저').setDescription('경고를 볼 유저 (비우면 본인)').setRequired(false),
    ),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;
    const guildId = interaction.guildId;
    if (!guildId) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const target = interaction.options.getUser('유저') ?? interaction.user;
    const member = interaction.member as GuildMember | null;

    if (target.id !== interaction.user.id && !isStaff(member, interaction.client.config.adminRoleId)) {
      await respondError(interaction, '다른 유저의 경고는 관리자만 볼 수 있습니다.');
      return;
    }

    const warnings = store.listWarnings(guildId, target.id).sort((a, b) => a.id - b.id);

    if (!warnings.length) {
      await interaction.editReply({
        embeds: [
          new EmbedBuilder()
            .setColor(COLORS.success)
            .setDescription(`<@${target.id}> 님에게 등록된 경고가 없습니다.`)
            .setFooter({ text: '경고 0회' }),
        ],
      });
      return;
    }

    const shown = warnings.slice(0, MAX_SHOWN);
    const lines = shown.map((warning) => {
      const stamp = Math.floor(Date.parse(warning.timestamp) / 1000);
      return `**#${warning.id}** · <t:${stamp}:D> · <@${warning.moderatorId}>\n${truncate(warning.reason, 200)}`;
    });

    const embed = new EmbedBuilder()
      .setTitle(`⚠️ ${target.tag} 님의 경고`)
      .setColor(warnings.length >= TIMEOUT_THRESHOLD ? COLORS.danger : COLORS.warning)
      .setDescription(lines.join('\n\n').slice(0, 4000))
      .setFooter({
        text:
          `총 ${warnings.length}회` +
          (warnings.length > MAX_SHOWN ? ` · 최근 ${MAX_SHOWN}건만 표시` : '') +
          (warnings.length >= TIMEOUT_THRESHOLD ? ` · ${TIMEOUT_THRESHOLD}회 이상 (타임아웃 대상)` : ''),
      });

    await interaction.editReply({ embeds: [embed] });
  },
};

export default command;
