import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS, formatNumber } from '../../lib/constants';
import { ensureGuild, ensureStaff, respondError } from '../../lib/guards';
import { logEvent } from '../../services/logger';
import * as store from '../../services/store';
import type { BotCommand } from '../../types/command';

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('경고초기화')
    .setDescription('한 유저의 누적 경고를 모두 지웁니다. (관리자)')
    .addUserOption((option) => option.setName('대상').setDescription('경고를 지울 디스코드 유저').setRequired(true))
    .addStringOption((option) =>
      option.setName('사유').setDescription('초기화 사유 (기록용)').setRequired(false).setMaxLength(200),
    ),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;
    const guildId = interaction.guildId;
    if (!guildId) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    if (!(await ensureStaff(interaction))) return;

    const target = interaction.options.getUser('대상', true);
    const reason = (interaction.options.getString('사유') ?? '').trim();

    if (!target || target.bot) {
      await respondError(interaction, '유저를 지정해 주세요. (봇 계정은 제외)');
      return;
    }

    try {
      const removed = store.clearWarnings(guildId, target.id);

      if (!removed) {
        await interaction.editReply({
          embeds: [
            new EmbedBuilder().setColor(COLORS.warning).setDescription(`${target} 님은 경고가 없습니다.`),
          ],
        });
        return;
      }

      await interaction.editReply({
        embeds: [
          new EmbedBuilder()
            .setTitle('경고 초기화 완료')
            .setColor(COLORS.success)
            .setDescription(`${target} 님의 경고 **${formatNumber(removed)}건**을 지웠습니다.`)
            .setFooter({ text: reason ? `사유: ${reason}` : '사유 없음' }),
        ],
      });

      await logEvent(interaction.client, guildId, 'security', {
        title: '🧽 경고 초기화',
        description: `${interaction.user.tag} 님이 ${target} 님의 경고 ${removed}건을 초기화했습니다.`,
        fields: reason ? [{ name: '사유', value: reason, inline: false }] : [],
        color: COLORS.success,
      });
    } catch (error) {
      await respondError(interaction, error instanceof Error ? error.message : '경고를 초기화하지 못했습니다.');
    }
  },
};

export default command;
