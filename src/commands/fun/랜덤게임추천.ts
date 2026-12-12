import { randomInt } from 'node:crypto';

import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS } from '../../lib/constants';
import { ensureGuild } from '../../lib/guards';
import { getGroupGames } from '../../services/roblox';
import type { BotCommand } from '../../types/command';

const POPULAR = [
  { name: 'Adopt Me!', placeId: 920587237 },
  { name: 'Blox Fruits', placeId: 2753915549 },
  { name: 'Brookhaven RP', placeId: 4924922222 },
  { name: 'Doors', placeId: 6516141723 },
  { name: 'Murder Mystery 2', placeId: 142823291 },
  { name: 'BedWars', placeId: 6872265039 },
  { name: 'Tower of Hell', placeId: 1962086868 },
  { name: 'Piggy', placeId: 4623386862 },
];

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('랜덤게임추천')
    .setDescription('오늘 같이 할 로블록스 게임을 하나 추천합니다.'),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;

    await interaction.deferReply();

    const groupGames = await getGroupGames(interaction.client.config.groupId);
    const pool = groupGames.length
      ? groupGames.map((game) => ({
          name: game.name,
          url: game.placeId ? `https://www.roblox.com/games/${game.placeId}` : undefined,
        }))
      : POPULAR.map((game) => ({ name: game.name, url: `https://www.roblox.com/games/${game.placeId}` }));

    const pick = pool[randomInt(0, pool.length)] ?? pool[0];
    if (!pick) {
      await interaction.editReply({ embeds: [new EmbedBuilder().setColor(COLORS.warning).setDescription('추천할 게임이 없습니다.')] });
      return;
    }

    const embed = new EmbedBuilder()
      .setTitle('오늘의 게임 추천')
      .setColor(COLORS.fun)
      .setDescription(pick.url ? `**[${pick.name}](${pick.url})**` : `**${pick.name}**`)
      .setFooter({ text: groupGames.length ? '그룹 게임에서 골랐습니다.' : '로블록스 인기 게임에서 골랐습니다.' });

    await interaction.editReply({ embeds: [embed] });
  },
};

export default command;
