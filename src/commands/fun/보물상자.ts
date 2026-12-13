import { randomInt } from 'node:crypto';

import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS, formatNumber } from '../../lib/constants';
import { ensureGuild } from '../../lib/guards';
import { payout } from '../../services/economy';
import * as store from '../../services/store';
import type { BotCommand } from '../../types/command';

/** 상자 쿨타임 (3시간) */
export const CHEST_COOLDOWN_MS = 3 * 60 * 60 * 1000;

/** 아이템이 나올 확률 (%) */
const ITEM_CHANCE = 15;

const command: BotCommand = {
  data: new SlashCommandBuilder().setName('보물상자').setDescription('3시간마다 보물상자를 열어 포인트·아이템을 얻습니다.'),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;
    const guildId = interaction.guildId;
    if (!guildId) return;

    await interaction.deferReply();

    const left = store.cooldownLeft(guildId, interaction.user.id, 'chest', CHEST_COOLDOWN_MS);
    if (left > 0) {
      const minutes = Math.ceil(left / 60_000);
      await interaction.editReply({
        embeds: [
          new EmbedBuilder()
            .setColor(COLORS.warning)
            .setDescription(`상자를 너무 자주 열었습니다. 약 **${formatNumber(minutes)}분** 뒤에 다시 열 수 있습니다.`),
        ],
      });
      return;
    }

    store.touchCooldown(guildId, interaction.user.id, 'chest');
    store.recordGame(guildId, interaction.user.id);

    const points = randomInt(50, 401);
    const gotItem = randomInt(0, 100) < ITEM_CHANCE;

    payout(guildId, interaction.user.id, points);

    if (gotItem) {
      const wallet = store.getWallet(guildId, interaction.user.id);
      wallet.inventory.lucky_charm = (wallet.inventory.lucky_charm ?? 0) + 1;
      store.saveWallet(wallet, guildId);
    }

    const wallet = store.getWallet(guildId, interaction.user.id);

    await interaction.editReply({
      embeds: [
        new EmbedBuilder()
          .setTitle(gotItem ? '🎁 보물상자 — 대박!' : '📦 보물상자')
          .setColor(gotItem ? COLORS.fun : COLORS.economy)
          .setDescription(
            [
              `**${formatNumber(points)}P** 를 얻었습니다.`,
              gotItem ? '✨ 행운의 부적 ×1 도 함께 나왔습니다!' : '이번에는 포인트만 나왔습니다.',
            ].join('\n'),
          )
          .setFooter({ text: `보유 ${formatNumber(wallet.points)}P · 3시간마다 다시 열기` }),
      ],
    });
  },
};

export default command;
