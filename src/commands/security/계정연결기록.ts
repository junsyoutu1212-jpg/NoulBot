import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS, discordTime, formatNumber, truncate } from '../../lib/constants';
import { ensureGuild, ensureStaff, respondError } from '../../lib/guards';
import * as store from '../../services/store';
import type { BotCommand } from '../../types/command';

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('계정연결기록')
    .setDescription('재인증·닉네임 변경 등 계정 연결 이력을 자세히 보여줍니다. (관리자)')
    .addUserOption((option) =>
      option.setName('대상').setDescription('한 사람의 이력 (비우면 최근 연결 전체)').setRequired(false),
    ),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;
    const guildId = interaction.guildId;
    if (!guildId) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    if (!(await ensureStaff(interaction))) return;

    const target = interaction.options.getUser('대상');

    if (target) {
      const link = store.getVerified(target.id);
      if (!link) {
        await respondError(interaction, `${target} 님은 로블록스 계정이 연결되어 있지 않습니다.`);
        return;
      }

      const history = [...link.previous]
        .reverse()
        .map(
          (entry, index) =>
            `${index + 1}. **${entry.robloxName}** (${entry.robloxId}) — 해제 ${discordTime(new Date(entry.at), 'R')}`,
        );

      await interaction.editReply({
        embeds: [
          new EmbedBuilder()
            .setTitle(`${target.tag} 계정 연결 기록`)
            .setColor(COLORS.primary)
            .addFields(
              {
                name: '현재 연결',
                value: `**${link.robloxName}** (${link.robloxId}) · ${discordTime(new Date(link.verifiedAt), 'R')}`,
                inline: false,
              },
              { name: '이전 연결', value: truncate(history.join('\n') || '이전 연결 없음', 1024), inline: false },
            )
            .setFooter({ text: `재인증 ${formatNumber(link.previous.length)}회` }),
        ],
      });
      return;
    }

    const links = [...store.listVerified()]
      .sort((a, b) => new Date(b.verifiedAt).getTime() - new Date(a.verifiedAt).getTime())
      .slice(0, 15);

    const lines = links.map((link) => {
      const reLinked = link.previous.length ? ` · 재인증 ${link.previous.length}회` : '';
      return `• <@${link.discordId}> → **${link.robloxName}** (${link.robloxId}) ${discordTime(new Date(link.verifiedAt), 'R')}${reLinked}`;
    });

    await interaction.editReply({
      embeds: [
        new EmbedBuilder()
          .setTitle('최근 계정 연결')
          .setColor(COLORS.info)
          .setDescription(truncate(lines.join('\n') || '연결 기록이 없습니다.', 4000))
          .setFooter({ text: `전체 인증 ${formatNumber(store.listVerified().length)}명 · 최근 15건` }),
      ],
    });
  },
};

export default command;
