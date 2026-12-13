import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS, formatNumber } from '../../lib/constants';
import { ensureGuild } from '../../lib/guards';
import { FISH_TABLE, RARITY_LABELS, rollFish } from '../../lib/fishing';
import { payout } from '../../services/economy';
import * as store from '../../services/store';
import type { BotCommand } from '../../types/command';

/** 낚시 쿨타임 (10분) */
export const FISH_COOLDOWN_MS = 10 * 60 * 1000;

const RARITY_COLOR: Record<string, number> = {
  일반: COLORS.info,
  희귀: COLORS.primary,
  영웅: COLORS.fun,
  전설: COLORS.economy,
};

const command: BotCommand = {
  data: new SlashCommandBuilder().setName('낚시').setDescription('10분마다 낚시해서 포인트와 수집품을 얻습니다.'),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;
    const guildId = interaction.guildId;
    if (!guildId) return;

    await interaction.deferReply();

    const left = store.cooldownLeft(guildId, interaction.user.id, 'fish', FISH_COOLDOWN_MS);
    if (left > 0) {
      const minutes = Math.ceil(left / 60_000);
      await interaction.editReply({
        embeds: [
          new EmbedBuilder()
            .setColor(COLORS.warning)
            .setDescription(`낚싯대를 정비하는 중입니다. 약 **${formatNumber(minutes)}분** 뒤에 다시 던져 보세요.`),
        ],
      });
      return;
    }

    store.touchCooldown(guildId, interaction.user.id, 'fish');
    store.recordGame(guildId, interaction.user.id);

    const fish = rollFish();
    const collected = store.addCollectible(guildId, interaction.user.id, fish.id);
    payout(guildId, interaction.user.id, fish.points);

    const wallet = store.getWallet(guildId, interaction.user.id);
    const total = store.getWallet(guildId, interaction.user.id).collection;

    await interaction.editReply({
      embeds: [
        new EmbedBuilder()
          .setTitle(`${fish.emoji} ${fish.name} 을(를) 낚았습니다!`)
          .setColor(RARITY_COLOR[fish.rarity] ?? COLORS.info)
          .setDescription(
            [
              `${RARITY_LABELS[fish.rarity]} · **${formatNumber(fish.points)}P**`,
              collected.isNew ? '📖 새로운 도감 등록! (`/도감` 에서 확인)' : `📖 도감 ${collected.total}마리째`,
            ].join('\n'),
          )
          .setFooter({
            text: `도감 ${Object.keys(total).length}/${FISH_TABLE.length}종 · 보유 ${formatNumber(wallet.points)}P`,
          }),
      ],
    });
  },
};

export default command;
