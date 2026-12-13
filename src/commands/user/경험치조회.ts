import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS, formatNumber } from '../../lib/constants';
import { levelProgress } from '../../lib/level';
import { ensureGuild } from '../../lib/guards';
import * as store from '../../services/store';
import type { BotCommand } from '../../types/command';

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('경험치조회')
    .setDescription('채팅·출석·게임으로 쌓은 활동 레벨과 경험치를 확인합니다.')
    .addUserOption((option) => option.setName('대상').setDescription('다른 사람의 레벨 (비우면 내 것)').setRequired(false)),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;
    const guildId = interaction.guildId;
    if (!guildId) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const target = interaction.options.getUser('대상') ?? interaction.user;
    const wallet = store.getWallet(guildId, target.id);
    const progress = levelProgress(wallet.xp);

    const bar = '█'.repeat(Math.round(progress.percent / 10)).padEnd(10, '░');

    await interaction.editReply({
      embeds: [
        new EmbedBuilder()
          .setTitle(`${target.displayName} 님의 활동 레벨`)
          .setColor(COLORS.economy)
          .setDescription(
            progress.isMax
              ? `**Lv.${progress.level}** · 최고 레벨입니다!\n${bar} 100%`
              : `**Lv.${progress.level}**\n${bar} ${progress.percent}%\n다음 레벨까지 **${formatNumber(progress.needed - progress.current)}XP**`,
          )
          .addFields(
            { name: '총 경험치', value: `${formatNumber(wallet.xp)}XP`, inline: true },
            { name: '누적 대화', value: `${formatNumber(wallet.messages)}회`, inline: true },
            { name: '연속 출석', value: `${wallet.streak}일`, inline: true },
          )
          .setFooter({ text: '대화 1XP · 출석 25XP · 상금 20P당 1XP · 게임 5XP' }),
      ],
    });
  },
};

export default command;
