import { randomInt } from 'node:crypto';

import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS } from '../../lib/constants';
import { ensureGuild } from '../../lib/guards';
import type { BotCommand } from '../../types/command';

const FORTUNES = [
  '오늘은 그룹에 좋은 소식이 들려올 거예요.',
  '새로운 멤버가 들어와 분위기가 좋아집니다.',
  '직급 변경은 신중하게! 작은 실수가 큰 일이 됩니다.',
  '그룹 자금이 조금씩 늘어나는 하루입니다.',
  '누군가 당신의 도움을 기다리고 있어요.',
  '말 한마디가 분위기를 바꿉니다. 칭찬을 아끼지 마세요.',
  '오늘은 새로운 안내 공지가 잘 먹히는 날입니다.',
  '잠깐 쉬어가세요. 무리하면 탈이 납니다.',
  '예상치 못한 곳에서 협력 제안이 옵니다.',
  '그룹의 오래된 문제가 풀릴 기미가 보입니다.',
];

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('그룹운세')
    .setDescription('오늘의 그룹 운세를 봅니다.'),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;

    await interaction.deferReply();

    const score = randomInt(1, 101);
    const fortune = FORTUNES[randomInt(0, FORTUNES.length)] ?? FORTUNES[0];

    const embed = new EmbedBuilder()
      .setTitle('오늘의 그룹 운세')
      .setColor(COLORS.fun)
      .setDescription(`**${interaction.user.displayName}** 님의 오늘 운세\n\n${fortune}`)
      .addFields({ name: '운세 지수', value: `${'⭐'.repeat(Math.max(1, Math.round(score / 20)))} (${score}/100)`, inline: true });

    await interaction.editReply({ embeds: [embed] });
  },
};

export default command;
