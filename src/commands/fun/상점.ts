import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS, formatNumber, truncate } from '../../lib/constants';
import { ensureGuild, respondError } from '../../lib/guards';
import { buyItem, refundPurchase } from '../../services/economy';
import { logEvent } from '../../services/logger';
import * as store from '../../services/store';
import type { BotCommand } from '../../types/command';

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('상점')
    .setDescription('포인트로 아이템을 사거나 상품 목록을 봅니다.')
    .addSubcommand((subcommand) => subcommand.setName('목록').setDescription('상점 상품을 봅니다.'))
    .addSubcommand((subcommand) =>
      subcommand
        .setName('구매')
        .setDescription('상품을 구매합니다.')
        .addStringOption((option) =>
          option.setName('아이템').setDescription('상품 ID').setRequired(true).setAutocomplete(true),
        ),
    ),

  async autocomplete(interaction) {
    const query = String(interaction.options.getFocused(true).value ?? '').toLowerCase();
    const guildId = interaction.guildId;
    if (!guildId) {
      await interaction.respond([]);
      return;
    }

    const items = store
      .getShopItems(guildId)
      .filter((item) => item.name.toLowerCase().includes(query) || item.id.includes(query))
      .slice(0, 25)
      .map((item) => ({ name: `${item.name} — ${item.price}P`, value: item.id }));

    await interaction.respond(items);
  },

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;
    const guildId = interaction.guildId;
    if (!guildId) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const subcommand = interaction.options.getSubcommand();

    if (subcommand === '목록') {
      const items = store.getShopItems(guildId);
      const wallet = store.getWallet(guildId, interaction.user.id);

      const embed = new EmbedBuilder()
        .setTitle('상점')
        .setColor(COLORS.economy)
        .setDescription(
          truncate(
            items
              .map((item) => `**${item.name}** — ${formatNumber(item.price)}P\n\`${item.id}\` · ${item.description}`)
              .join('\n\n'),
            4000,
          ),
        )
        .setFooter({ text: `내 포인트: ${formatNumber(wallet.points)}P · /상점 구매 아이템:<ID>` });

      await interaction.editReply({ embeds: [embed] });
      return;
    }

    const itemId = interaction.options.getString('아이템', true).trim();
    const result = buyItem(guildId, interaction.user.id, itemId);

    if (!result.ok) {
      await respondError(interaction, result.message);
      return;
    }

    const wallet = store.getWallet(guildId, interaction.user.id);

    if (result.roleId) {
      try {
        const member = await interaction.guild?.members.fetch(interaction.user.id);
        if (!member) throw new Error('멤버를 찾지 못했습니다.');
        await member.roles.add(result.roleId, '상점 구매');
      } catch (error) {
        console.error('[상점] 역할 지급 실패:', error);

        // 역할을 주지 못했으므로 결제와 가방 기록을 되돌립니다.
        refundPurchase(guildId, interaction.user.id, itemId, result.price ?? 0);
        const refunded = store.getWallet(guildId, interaction.user.id);

        await interaction.editReply({
          embeds: [
            new EmbedBuilder()
              .setTitle('구매 취소 (역할 지급 실패)')
              .setColor(COLORS.warning)
              .setDescription(
                [
                  `**${result.price ? formatNumber(result.price) : '0'}P** 를 돌려받았습니다.`,
                  '',
                  '역할을 지급하지 못했습니다. 봇의 역할이 대상 역할보다 위에 있는지 확인해 주세요.',
                ].join('\n'),
              )
              .setFooter({ text: `남은 포인트: ${formatNumber(refunded.points)}P` }),
          ],
        });
        return;
      }
    }

    await interaction.editReply({
      embeds: [
        new EmbedBuilder()
          .setTitle('구매 완료')
          .setColor(COLORS.success)
          .setDescription(result.message)
          .setFooter({ text: `남은 포인트: ${formatNumber(wallet.points)}P` }),
      ],
    });

    await logEvent(interaction.client, guildId, 'shop', {
      title: '🛒 상점 구매',
      description: `${interaction.user.tag} 님이 \`${itemId}\` 을(를) 구매했습니다.`,
      color: COLORS.economy,
    });
  },
};

export default command;
