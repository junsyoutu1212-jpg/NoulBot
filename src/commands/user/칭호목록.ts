import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS, truncate } from '../../lib/constants';
import { ensureGuild, respondError } from '../../lib/guards';
import * as store from '../../services/store';
import type { BotCommand } from '../../types/command';

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('칭호목록')
    .setDescription('내가 가진 칭호를 보고 착용 칭호를 바꿉니다.')
    .addStringOption((option) =>
      option.setName('장착').setDescription('착용할 칭호 이름 (비우면 목록만 보여줍니다)').setRequired(false).setMaxLength(50),
    ),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;
    const guildId = interaction.guildId;
    if (!guildId) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const wallet = store.getWallet(guildId, interaction.user.id);
    const wanted = (interaction.options.getString('장착') ?? '').trim();

    if (wanted) {
      const found = wallet.titles.find((title) => title === wanted) ?? wallet.titles.find((title) => title.includes(wanted));

      if (!found) {
        await respondError(
          interaction,
          `「${wanted}」 칭호를 가지고 있지 않습니다. \`/칭호뽑기\` 또는 \`/상점\` 에서 칭호를 얻어 보세요.`,
        );
        return;
      }

      wallet.equippedTitle = found;
      store.saveWallet(wallet, guildId);

      await interaction.editReply({
        embeds: [
          new EmbedBuilder()
            .setColor(COLORS.success)
            .setDescription(`「**${found}**」 칭호를 착용했습니다.`),
        ],
      });
      return;
    }

    const lines = wallet.titles.map((title) =>
      title === wallet.equippedTitle ? `• 「${title}」 ← 착용 중` : `• 「${title}」`,
    );

    await interaction.editReply({
      embeds: [
        new EmbedBuilder()
          .setTitle(`${interaction.user.displayName} 님의 칭호`)
          .setColor(COLORS.fun)
          .setDescription(truncate(lines.join('\n') || '보유한 칭호가 없습니다. `/칭호뽑기` 로 뽑아 보세요.', 4000))
          .setFooter({ text: `보유 ${wallet.titles.length}개 · /칭호목록 장착:<이름> 으로 바꾸기` }),
      ],
    });
  },
};

export default command;
