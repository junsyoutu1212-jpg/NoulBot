import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS, formatNumber, truncate } from '../../lib/constants';
import { ensureGuild, respondError } from '../../lib/guards';
import { DAILY_MISSIONS, findMission, isMissionComplete, missionProgress } from '../../lib/missions';
import { logEvent } from '../../services/logger';
import * as store from '../../services/store';
import type { BotCommand } from '../../types/command';

const CHOICES = [
  { name: '전부 받기', value: 'all' },
  { name: '출석 체크', value: 'attendance' },
  { name: '대화 5회', value: 'chat' },
  { name: '미니게임 3회', value: 'game' },
];

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('일일미션')
    .setDescription('오늘의 미션을 확인하고 보상을 받습니다.')
    .addStringOption((option) =>
      option.setName('보상').setDescription('받을 미션 보상 (비우면 진행 상황만 확인)').setRequired(false).addChoices(...CHOICES),
    ),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;
    const guildId = interaction.guildId;
    if (!guildId) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const choice = interaction.options.getString('보상');
    const wallet = store.getWallet(guildId, interaction.user.id);
    const counters = { checkIn: wallet.daily.checkIn, messages: wallet.daily.messages, games: wallet.daily.games };

    if (!choice) {
      const lines = DAILY_MISSIONS.map((mission) => {
        const progress = missionProgress(mission, counters);
        const done = progress >= mission.target;
        const claimed = wallet.daily.claimed.includes(mission.id);
        const mark = claimed ? '✅ 수령 완료' : done ? '🎁 받을 수 있음' : `진행 ${progress}/${mission.target}`;
        return `• **${mission.label}** — ${mark} (+${formatNumber(mission.reward)}P)\n  -# ${mission.description}`;
      });

      await interaction.editReply({
        embeds: [
          new EmbedBuilder()
            .setTitle('오늘의 미션')
            .setColor(COLORS.economy)
            .setDescription(truncate(lines.join('\n'), 4000))
            .setFooter({ text: `/일일미션 보상:전부 받기 · 매일 자정(한국 시간)에 초기화` }),
        ],
      });
      return;
    }

    const targets = choice === 'all' ? DAILY_MISSIONS : [findMission(choice)].filter((m): m is (typeof DAILY_MISSIONS)[number] => Boolean(m));

    if (!targets.length) {
      await respondError(interaction, '알 수 없는 미션입니다.');
      return;
    }

    const received: string[] = [];
    const skipped: string[] = [];

    for (const mission of targets) {
      if (wallet.daily.claimed.includes(mission.id)) {
        skipped.push(`${mission.label} — 이미 받음`);
        continue;
      }
      if (!isMissionComplete(mission, counters)) {
        skipped.push(`${mission.label} — 아직 ${missionProgress(mission, counters)}/${mission.target}`);
        continue;
      }

      const claim = store.claimMissionReward(guildId, interaction.user.id, mission.id, mission.reward);
      if (!claim.ok) {
        skipped.push(`${mission.label} — 이미 받음`);
        continue;
      }
      received.push(`${mission.label} +${formatNumber(mission.reward)}P`);
    }

    const updated = store.getWallet(guildId, interaction.user.id);

    await interaction.editReply({
      embeds: [
        new EmbedBuilder()
          .setTitle(received.length ? '미션 보상 수령' : '받을 보상이 없습니다')
          .setColor(received.length ? COLORS.success : COLORS.warning)
          .setDescription(
            truncate(
              [...received.map((line) => `✅ ${line}`), ...skipped.map((line) => `➖ ${line}`)].join('\n'),
              4000,
            ),
          )
          .setFooter({ text: `현재 잔액 ${formatNumber(updated.points)}P` }),
      ],
    });

    if (received.length) {
      await logEvent(interaction.client, guildId, 'economy', {
        title: '🎯 일일 미션 보상',
        description: `${interaction.user.tag} 님이 ${received.length}개 미션 보상을 받았습니다.`,
        color: COLORS.success,
      });
    }
  },
};

export default command;
