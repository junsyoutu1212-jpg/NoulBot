import { randomInt } from 'node:crypto';

import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS, formatNumber } from '../../lib/constants';
import { ensureGuild } from '../../lib/guards';
import { consumeItem, itemCount } from '../../services/economy';
import { logEvent } from '../../services/logger';
import * as store from '../../services/store';
import type { BotCommand } from '../../types/command';

const BASE_REWARD = 30;

interface Quiz {
  question: string;
  options: [string, string, string, string];
  answer: number;
}

const QUIZZES: Quiz[] = [
  { question: '로블록스에서 게임을 만드는 데 쓰는 공식 개발 도구는?', options: ['Roblox Studio', 'Unity', 'Unreal Engine', 'Godot'], answer: 0 },
  { question: '로블록스의 화폐 단위는?', options: ['Robux', 'V-Bucks', 'Gems', 'Coins'], answer: 0 },
  { question: '그룹에서 직급을 관리하려면 필요한 권한은?', options: ['그룹 멤버 관리', '게임 플레이', '채팅', '친구 추가'], answer: 0 },
  { question: '다음 중 로블록스 게임이 아닌 것은?', options: ['Adopt Me!', 'Doors', 'Piggy', 'Minecraft'], answer: 3 },
  { question: '로블록스 계정 쿠키 이름(.ROBLOSECURITY)은 무엇과 같은가요?', options: ['비밀번호', '닉네임', '유저 ID', '그룹 ID'], answer: 0 },
  { question: '로블록스 그룹에서 가장 낮은 직급(비회원)의 이름은?', options: ['Guest', 'Member', 'Newbie', 'Visitor'], answer: 0 },
];

const command: BotCommand = {
  data: new SlashCommandBuilder().setName('퀴즈').setDescription('로블록스 퀴즈를 풀고 포인트를 받습니다.'),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;
    const guildId = interaction.guildId;
    if (!guildId) return;

    await interaction.deferReply();

    const quiz = QUIZZES[randomInt(0, QUIZZES.length)];
    if (!quiz) {
      await interaction.editReply({
        embeds: [new EmbedBuilder().setColor(COLORS.warning).setDescription('퀴즈를 불러오지 못했습니다.')],
      });
      return;
    }

    const hasTicket = itemCount(guildId, interaction.user.id, 'quiz_ticket') > 0;
    const reward = hasTicket ? BASE_REWARD * 2 : BASE_REWARD;

    const embed = new EmbedBuilder()
      .setTitle('로블록스 퀴즈')
      .setColor(COLORS.fun)
      .setDescription(`**${quiz.question}**\n\n20초 안에 정답을 골라 주세요!`)
      .setFooter({ text: hasTicket ? `정답 시 ${reward}P (퀴즈 응모권 2배 적용)` : `정답 시 ${reward}P 지급` });

    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
      quiz.options.map((option, index) =>
        new ButtonBuilder()
          .setCustomId(`quiz_${index}`)
          .setLabel(`${'ABCD'[index]}. ${option}`)
          .setStyle(ButtonStyle.Secondary),
      ),
    );

    const message = await interaction.editReply({ embeds: [embed], components: [row] });

    const collector = message.createMessageComponentCollector({ time: 20_000 });

    // 버튼을 연타하거나 두 사람이 동시에 눌러도 보상이 두 번 지급되지 않게 합니다.
    let answered = false;

    collector.on('collect', async (button) => {
      if (button.user.id !== interaction.user.id) {
        await button.reply({ content: '이 퀴즈는 명령을 실행한 사람만 풀 수 있습니다.', flags: MessageFlags.Ephemeral });
        return;
      }

      if (answered) return;
      answered = true;

      const picked = Number(button.customId.replace('quiz_', ''));
      const correct = picked === quiz.answer;
      let usedTicket = false;

      if (correct) {
        // 응모권은 정답일 때만 소모합니다. (모르는 문제에 써 버리지 않게)
        usedTicket = hasTicket && consumeItem(guildId, interaction.user.id, 'quiz_ticket');
        store.addPoints(guildId, interaction.user.id, usedTicket ? BASE_REWARD * 2 : BASE_REWARD);
      }

      await button.update({
        embeds: [
          new EmbedBuilder()
            .setTitle(correct ? '정답입니다! 🎉' : '아쉽네요 😢')
            .setColor(correct ? COLORS.success : COLORS.danger)
            .setDescription(
              `정답: **${quiz.options[quiz.answer]}**${correct ? `\n+${usedTicket ? BASE_REWARD * 2 : BASE_REWARD}P 를 받았습니다.${usedTicket ? ' (응모권 사용)' : ''}` : ''}`,
            )
            .setFooter({ text: `현재 포인트: ${formatNumber(store.getWallet(guildId, interaction.user.id).points)}P` }),
        ],
        components: [],
      });

      collector.stop('answered');

      await logEvent(interaction.client, guildId, 'economy', {
        title: '❓ 퀴즈',
        description: `${interaction.user.tag} 님이 ${correct ? '정답을 맞혔습니다' : '틀렸습니다'}.`,
        color: COLORS.fun,
      });
    });

    collector.on('end', async (_collected, reason) => {
      if (reason === 'answered') return;
      await interaction
        .editReply({
          embeds: [
            new EmbedBuilder()
              .setColor(COLORS.warning)
              .setDescription(`시간이 끝났습니다. 정답은 **${quiz.options[quiz.answer]}** 입니다.`),
          ],
          components: [],
        })
        .catch(() => {});
    });
  },
};

export default command;
