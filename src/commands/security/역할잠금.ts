import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS, truncate } from '../../lib/constants';
import { ensureGuild, ensureStaff } from '../../lib/guards';
import { logEvent } from '../../services/logger';
import * as store from '../../services/store';
import type { BotCommand } from '../../types/command';

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('역할잠금')
    .setDescription('역할을 잠가 아무도 지급하지 못하게 합니다. (관리자)')
    .addSubcommand((subcommand) =>
      subcommand
        .setName('잠금')
        .setDescription('역할을 잠급니다.')
        .addRoleOption((option) => option.setName('역할').setDescription('잠글 역할').setRequired(true)),
    )
    .addSubcommand((subcommand) =>
      subcommand
        .setName('해제')
        .setDescription('역할 잠금을 풉니다.')
        .addRoleOption((option) => option.setName('역할').setDescription('잠금을 풀 역할').setRequired(true)),
    )
    .addSubcommand((subcommand) => subcommand.setName('목록').setDescription('잠긴 역할 목록을 봅니다.')),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;
    const guildId = interaction.guildId;
    if (!guildId) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    if (!(await ensureStaff(interaction))) return;

    const subcommand = interaction.options.getSubcommand();

    if (subcommand === '목록') {
      const locked = store.listLockedRoles(guildId);

      await interaction.editReply({
        embeds: [
          new EmbedBuilder()
            .setTitle('잠긴 역할')
            .setColor(locked.length ? COLORS.info : COLORS.success)
            .setDescription(
              locked.length
                ? truncate(locked.map((entry) => `• <@&${entry.roleId}> — ${entry.addedAt.slice(0, 10)}`).join('\n'), 4000)
                : '잠긴 역할이 없습니다.',
            ),
        ],
      });
      return;
    }

    const role = interaction.options.getRole('역할', true);

    if (subcommand === '잠금') {
      store.lockRole(guildId, role.id, interaction.user.tag);
      await interaction.editReply({
        embeds: [
          new EmbedBuilder()
            .setTitle('역할 잠금')
            .setColor(COLORS.success)
            .setDescription(`${role} 역할을 잠갔습니다. 이 역할이 지급되면 봇이 즉시 회수합니다.`),
        ],
      });
    } else {
      const existed = store.unlockRole(guildId, role.id);
      await interaction.editReply({
        embeds: [
          new EmbedBuilder()
            .setTitle('역할 잠금 해제')
            .setColor(COLORS.warning)
            .setDescription(existed ? `${role} 역할의 잠금을 풀었습니다.` : `${role} 역할은 잠겨 있지 않았습니다.`),
        ],
      });
    }

    await logEvent(interaction.client, guildId, 'security', {
      title: '🔒 역할 잠금 변경',
      description: `${interaction.user.tag} 님이 ${role} 역할을 ${subcommand === '잠금' ? '잠갔습니다' : '해제했습니다'}.`,
      color: COLORS.warning,
    });
  },
};

export default command;
