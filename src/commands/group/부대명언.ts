import { randomInt } from 'node:crypto';

import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS, discordTime, truncate } from '../../lib/constants';
import { ensureGuild, respondError } from '../../lib/guards';
import * as store from '../../services/store';
import type { BotCommand } from '../../types/command';

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('부대명언')
    .setDescription('부대원 한 줄 명언을 등록하거나 하나를 뽑아 봅니다.')
    .addStringOption((option) =>
      option
        .setName('문구')
        .setDescription('등록할 한 줄 명언 (비우면 무작위로 하나를 보여줍니다)')
        .setRequired(false)
        .setMaxLength(200),
    ),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;
    const guildId = interaction.guildId;
    if (!guildId) return;

    await interaction.deferReply();

    const text = (interaction.options.getString('문구') ?? '').trim();

    try {
      if (text) {
        const { entry, created } = store.addQuote(guildId, { userId: interaction.user.id, text });

        await interaction.editReply({
          embeds: [
            new EmbedBuilder()
              .setColor(created ? COLORS.success : COLORS.warning)
              .setDescription(
                created
                  ? `📜 명언 **#${entry.id}** 을(를) 등록했습니다.\n> ${truncate(entry.text, 300)}`
                  : '이미 등록된 명언입니다. 같은 문구를 다시 넣지 않았습니다.',
              )
              .setFooter({ text: `등록자: ${interaction.user.displayName}` }),
          ],
        });
        return;
      }

      const quotes = store.listQuotes(guildId);
      if (!quotes.length) {
        await interaction.editReply({
          embeds: [
            new EmbedBuilder()
              .setColor(COLORS.warning)
              .setDescription('아직 등록된 명언이 없습니다. `/부대명언 문구:오늘도 최선을 다하자` 처럼 등록해 보세요.'),
          ],
        });
        return;
      }

      const quote = quotes[randomInt(0, quotes.length)]!;

      await interaction.editReply({
        embeds: [
          new EmbedBuilder()
            .setTitle(`📜 부대명언 #${quote.id}`)
            .setColor(COLORS.fun)
            .setDescription(`> ${truncate(quote.text, 300)}`)
            .setFooter({ text: `등록 ${discordTime(new Date(quote.at), 'd')} · 전체 ${quotes.length}개` }),
        ],
      });
    } catch (error) {
      await respondError(interaction, error instanceof Error ? error.message : '명언을 처리하지 못했습니다.');
    }
  },
};

export default command;
