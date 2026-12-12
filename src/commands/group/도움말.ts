import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS, truncate } from '../../lib/constants';
import type { BotCommand, CommandCategory } from '../../types/command';

const CATEGORY_TITLES: Record<CommandCategory, string> = {
  auth: '🔐 인증',
  security: '🛡️ 보안',
  group: '👑 그룹',
  user: '👤 유저',
  fun: '🎮 재밌는 것들 · 경제',
};

const ORDER: CommandCategory[] = ['auth', 'security', 'group', 'user', 'fun'];

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('도움말')
    .setDescription('NoulBot 의 모든 명령어를 분류별로 보여줍니다.'),

  async execute(interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const grouped = new Map<CommandCategory, string[]>();

    for (const entry of interaction.client.commands.values()) {
      const category = entry.category ?? 'group';
      const list = grouped.get(category) ?? [];
      list.push(entry.data.name);
      grouped.set(category, list);
    }

    const embed = new EmbedBuilder()
      .setTitle('NoulBot 도움말')
      .setColor(COLORS.primary)
      .setDescription(
        [
          '로블록스 그룹 관리 · 인증 · 보안 · 경제를 한 번에 다루는 봇입니다.',
          '명령어 이름을 눌러 입력하면 자세한 옵션을 볼 수 있습니다.',
          '',
          '-# 채팅 포인트는 명령어 없이 자동 적립됩니다. (`/안티어뷰징` 에서 조절)',
        ].join('\n'),
      );

    let total = 0;

    for (const category of ORDER) {
      const names = (grouped.get(category) ?? []).sort((a, b) => a.localeCompare(b, 'ko'));
      total += names.length;

      embed.addFields({
        name: `${CATEGORY_TITLES[category]} (${names.length})`,
        value: truncate(
          names.map((name) => `\`/${name}\``).join(' · ') || '없음',
          1024,
        ),
      });
    }

    embed.setFooter({ text: `슬래시 명령어 ${total}개 + 채팅 포인트 자동 적립` });

    await interaction.editReply({ embeds: [embed] });
  },
};

export default command;
