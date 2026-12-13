import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS, formatNumber, truncate } from '../../lib/constants';
import { ensureGuild, respondError } from '../../lib/guards';
import { describeError, getGroupRoles } from '../../services/roblox';
import * as store from '../../services/store';
import type { BotCommand } from '../../types/command';

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('부대통계')
    .setDescription('인증률·경고·포인트 분포를 한 번에 보여줍니다.'),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;
    const guildId = interaction.guildId;
    if (!guildId) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const guild = interaction.guild;
    const links = store.listVerified();
    const inGuildLinks = links.filter((link) => guild?.members.cache.has(link.discordId));
    const cache = guild?.members.cache ? [...guild.members.cache.values()] : [];
    const humanMembers = cache.filter((member) => !member.user.bot).length;

    // 멤버 캐시가 일부만 로드된 경우, 서버 안 인원만 세면 인증률이 실제보다 낮게 나옵니다.
    // 캐시가 전체 인원을 담고 있을 때만 서버 기준으로 세고, 그 밖에는 저장소 전체 연결 수를 씁니다.
    const cacheComplete = Boolean(guild && guild.members.cache.size >= guild.memberCount);
    const verifiedCount = cacheComplete ? inGuildLinks.length : links.length;
    const rate = humanMembers > 0 ? Math.min(100, Math.round((verifiedCount / humanMembers) * 100)) : 0;

    const warnings = store.listWarnings(guildId);
    const warned = new Set(warnings.map((warning) => warning.userId));
    const wallets = store.listWallets(guildId);
    const totalPoints = wallets.reduce((sum, wallet) => sum + wallet.points, 0);
    const holders = wallets.filter((wallet) => wallet.points > 0).length;

    const embed = new EmbedBuilder()
      .setTitle('부대 통계')
      .setColor(COLORS.info)
      .addFields(
        {
          name: '인증',
          value: `인증 **${formatNumber(verifiedCount)}명** / 서버 인원 ${formatNumber(Math.max(0, humanMembers))}명 (${rate}%)`,
          inline: false,
        },
        {
          name: '경고',
          value: `총 ${formatNumber(warnings.length)}건 · 경고 보유 ${formatNumber(warned.size)}명`,
          inline: true,
        },
        {
          name: '포인트',
          value: `보유자 ${formatNumber(holders)}명 · 합계 ${formatNumber(totalPoints)}P`,
          inline: true,
        },
      );

    try {
      const roles = await getGroupRoles(interaction.client.config.groupId);
      const top = roles
        .filter((role) => role.rank > 0 && (role.memberCount ?? 0) > 0)
        .sort((a, b) => (b.memberCount ?? 0) - (a.memberCount ?? 0))
        .slice(0, 5)
        .map((role) => `\`${role.rank}\` ${role.name} — ${formatNumber(role.memberCount ?? 0)}명`);

      embed.addFields({ name: '그룹 직급 인원 (상위 5)', value: truncate(top.join('\n') || '직급 정보가 없습니다.', 1024) });
    } catch (error) {
      embed.addFields({ name: '그룹 직급 인원', value: truncate(describeError(error), 1024) });
    }

    await interaction.editReply({ embeds: [embed] });
  },
};

export default command;
