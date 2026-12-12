import { ChannelType, EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS } from '../../lib/constants';
import { ensureGuild, ensureStaff } from '../../lib/guards';
import { logEvent } from '../../services/logger';
import * as store from '../../services/store';
import type { LogCategory } from '../../services/store';
import type { BotCommand } from '../../types/command';

const CATEGORY_LABELS: Record<LogCategory, string> = {
  auth: '인증',
  security: '보안',
  group: '그룹',
  user: '유저',
  fun: '재미',
  economy: '경제',
  shop: '상점',
  system: '시스템',
};

const CHOICES = [
  { name: '인증 (가입·인증·해제)', value: 'auth' },
  { name: '보안 (블랙리스트·추방·경고)', value: 'security' },
  { name: '그룹 (직급·가입·통계)', value: 'group' },
  { name: '유저 (정보 조회)', value: 'user' },
  { name: '재미 (게임·배틀)', value: 'fun' },
  { name: '경제 (포인트·베팅)', value: 'economy' },
  { name: '상점 (구매·칭호)', value: 'shop' },
  { name: '시스템 (오류·설정)', value: 'system' },
] as const;

function listEmbed(guildId: string): EmbedBuilder {
  const settings = store.getGuild(guildId);
  const lines = (Object.keys(CATEGORY_LABELS) as LogCategory[]).map((category) => {
    const channelId = settings.logChannels[category];
    return `• **${CATEGORY_LABELS[category]}** (${category}) — ${channelId ? `<#${channelId}>` : '설정 안 됨'}`;
  });

  return new EmbedBuilder()
    .setTitle('상세 로그 채널')
    .setColor(COLORS.info)
    .setDescription(lines.join('\n'))
    .setFooter({ text: '/상세로그설정 설정 카테고리:<분류> 채널:<채널> 로 지정합니다.' });
}

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('상세로그설정')
    .setDescription('분류별 상세 로그 채널을 지정합니다. (관리자)')
    .addSubcommand((subcommand) =>
      subcommand
        .setName('설정')
        .setDescription('분류의 로그 채널을 지정합니다.')
        .addStringOption((option) =>
          option
            .setName('카테고리')
            .setDescription('로그 분류')
            .setRequired(true)
            .addChoices(...CHOICES.map((choice) => ({ name: choice.name, value: choice.value }))),
        )
        .addChannelOption((option) =>
          option
            .setName('채널')
            .setDescription('로그를 보낼 채널')
            .addChannelTypes(ChannelType.GuildText)
            .setRequired(true),
        ),
    )
    .addSubcommand((subcommand) =>
      subcommand
        .setName('해제')
        .setDescription('분류의 로그 채널을 해제합니다.')
        .addStringOption((option) =>
          option
            .setName('카테고리')
            .setDescription('로그 분류')
            .setRequired(true)
            .addChoices(...CHOICES.map((choice) => ({ name: choice.name, value: choice.value }))),
        ),
    )
    .addSubcommand((subcommand) => subcommand.setName('목록').setDescription('설정된 로그 채널을 봅니다.')),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;
    const guildId = interaction.guildId;
    if (!guildId) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    if (!(await ensureStaff(interaction))) return;

    const subcommand = interaction.options.getSubcommand();

    if (subcommand === '목록') {
      await interaction.editReply({ embeds: [listEmbed(guildId)] });
      return;
    }

    const category = interaction.options.getString('카테고리', true) as LogCategory;

    if (subcommand === '해제') {
      store.setLogChannel(guildId, category, null);
    } else {
      const channel = interaction.options.getChannel('채널', true);
      store.setLogChannel(guildId, category, channel.id);
    }

    await interaction.editReply({ embeds: [listEmbed(guildId)] });

    await logEvent(interaction.client, guildId, 'system', {
      title: '⚙️ 상세 로그 설정 변경',
      description: `${interaction.user.tag} 님이 **${CATEGORY_LABELS[category]}** 로그 채널을 바꿨습니다.`,
      color: COLORS.info,
    });
  },
};

export default command;
