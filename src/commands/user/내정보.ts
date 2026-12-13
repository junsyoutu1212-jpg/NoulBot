import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS, formatNumber } from '../../lib/constants';
import { levelProgress } from '../../lib/level';
import { ensureGuild } from '../../lib/guards';
import { describeError, getGroupMembership } from '../../services/roblox';
import * as store from '../../services/store';
import type { BotCommand } from '../../types/command';

const command: BotCommand = {
  data: new SlashCommandBuilder().setName('내정보').setDescription('내 인증 계정·직급·포인트·경고·칭호를 한눈에 봅니다.'),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;
    const guildId = interaction.guildId;
    if (!guildId) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const link = store.getVerified(interaction.user.id);
    const wallet = store.getWallet(guildId, interaction.user.id);
    const warnings = store.countWarnings(guildId, interaction.user.id);
    const progress = levelProgress(wallet.xp);

    let rankText = '인증 필요 (`/인증`)';
    if (link) {
      try {
        const membership = await getGroupMembership(interaction.client.config.groupId, link.robloxId);
        rankText = membership ? `**${membership.role}** (${membership.rank})` : '미가입 (Guest)';
      } catch (error) {
        rankText = describeError(error);
      }
    }

    await interaction.editReply({
      embeds: [
        new EmbedBuilder()
          .setTitle(`${interaction.user.displayName} 님의 정보`)
          .setColor(COLORS.primary)
          .setThumbnail(interaction.user.displayAvatarURL())
          .addFields(
            { name: '인증 계정', value: link ? `**${link.robloxName}** (${link.robloxId})` : '미인증', inline: true },
            { name: '그룹 직급', value: rankText, inline: true },
            { name: '레벨', value: `Lv.${progress.level} (${formatNumber(wallet.xp)}XP)`, inline: true },
            { name: '포인트', value: `${formatNumber(wallet.points)}P`, inline: true },
            { name: '경고', value: `${formatNumber(warnings)}건`, inline: true },
            { name: '칭호', value: wallet.equippedTitle ? `「${wallet.equippedTitle}」` : '없음', inline: true },
            {
              name: '오늘 활동',
              value: `대화 ${formatNumber(wallet.daily.messages)} · 게임 ${formatNumber(wallet.daily.games)} · 출석 ${wallet.daily.checkIn ? '완료' : '미완료'}`,
              inline: false,
            },
          )
          .setFooter({ text: `연속 출석 ${wallet.streak}일 · 보유 칭호 ${wallet.titles.length}개` }),
      ],
    });
  },
};

export default command;
