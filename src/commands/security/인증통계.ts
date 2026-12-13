import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS, discordTime, formatNumber } from '../../lib/constants';
import { ensureGuild } from '../../lib/guards';
import * as store from '../../services/store';
import type { BotCommand } from '../../types/command';

const DAY = 24 * 60 * 60 * 1000;

const command: BotCommand = {
  data: new SlashCommandBuilder().setName('인증통계').setDescription('전체 인증 수, 최근 7일 신규 인증, 차단 현황을 보여줍니다.'),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;
    const guildId = interaction.guildId;
    if (!guildId) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const links = store.listVerified();
    const now = Date.now();
    const recent = links.filter((link) => {
      const at = new Date(link.verifiedAt).getTime();
      return Number.isFinite(at) && now - at <= 7 * DAY;
    });

    const blacklist = store.listBlacklist();

    const reVerifications = links.reduce((sum, link) => sum + link.previous.length, 0);
    const newest = [...recent].sort(
      (a, b) => new Date(b.verifiedAt).getTime() - new Date(a.verifiedAt).getTime(),
    )[0];

    await interaction.editReply({
      embeds: [
        new EmbedBuilder()
          .setTitle('인증 통계')
          .setColor(COLORS.primary)
          .addFields(
            { name: '전체 인증', value: `${formatNumber(links.length)}명`, inline: true },
            { name: '최근 7일', value: `${formatNumber(recent.length)}명`, inline: true },
            { name: '재인증', value: `${formatNumber(reVerifications)}건`, inline: true },
            { name: '블랙리스트', value: `${formatNumber(blacklist.length)}명`, inline: true },
            {
              name: '최근 인증',
              value: newest ? `<@${newest.discordId}> — ${newest.robloxName} (${discordTime(new Date(newest.verifiedAt), 'R')})` : '없음',
              inline: false,
            },
          )
          .setFooter({ text: '인증 코드 대기 현황은 /인증로그 에서 확인할 수 있습니다.' }),
      ],
    });
  },
};

export default command;
