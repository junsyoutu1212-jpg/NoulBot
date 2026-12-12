import { ChannelType, EmbedBuilder, SlashCommandBuilder } from 'discord.js';

import { COLORS, formatNumber } from '../../lib/constants';
import { ensureGuild } from '../../lib/guards';
import * as store from '../../services/store';
import type { BotCommand } from '../../types/command';

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('서버정보')
    .setDescription('이 디스코드 서버의 요약 정보를 보여줍니다.'),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;

    const guild = interaction.guild;
    if (!guild) return;

    await interaction.deferReply();

    const memberCount = guild.memberCount;

    const verifiedIds = new Set(store.listVerified().map((entry) => entry.discordId));
    let verifiedCount = 0;
    for (const id of verifiedIds) {
      if (guild.members.cache.has(id)) verifiedCount += 1;
    }
    const verifiedPercent = memberCount > 0 ? (verifiedCount / memberCount) * 100 : 0;

    const textChannels = guild.channels.cache.filter(
      (channel) => channel.type === ChannelType.GuildText,
    ).size;
    const voiceChannels = guild.channels.cache.filter(
      (channel) => channel.type === ChannelType.GuildVoice,
    ).size;

    const boostCount = guild.premiumSubscriptionCount ?? 0;
    const boostLevel = guild.premiumTier === 0 ? '없음' : `Level ${guild.premiumTier}`;

    const createdStamp = Math.floor(guild.createdAt.getTime() / 1000);

    const embed = new EmbedBuilder()
      .setTitle(guild.name)
      .setColor(COLORS.info)
      .setThumbnail(guild.iconURL({ size: 256 }))
      .addFields(
        { name: '서버 ID', value: guild.id, inline: true },
        { name: '소유자', value: `<@${guild.ownerId}>`, inline: true },
        { name: '멤버', value: `${formatNumber(memberCount)}명`, inline: true },
        {
          name: '인증 멤버',
          value: `${formatNumber(verifiedCount)}명 (${verifiedPercent.toFixed(1)}%)`,
          inline: true,
        },
        { name: '부스트', value: `${boostLevel} · ${formatNumber(boostCount)}개`, inline: true },
        {
          name: '채널',
          value: `텍스트 ${formatNumber(textChannels)} · 음성 ${formatNumber(voiceChannels)}`,
          inline: true,
        },
        { name: '개설일', value: `<t:${createdStamp}:D> (<t:${createdStamp}:R>)` },
      );

    const cacheNote =
      guild.members.cache.size < memberCount
        ? '멤버 목록이 일부만 불러와져 인증 인원이 실제보다 적게 보일 수 있습니다.'
        : `인증 인원은 NoulBot 저장소 기준 · 전체 ${formatNumber(verifiedIds.size)}명 연결됨`;

    embed.setFooter({ text: cacheNote });

    await interaction.editReply({ embeds: [embed] });
  },
};

export default command;
