import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS, formatNumber, truncate } from '../../lib/constants';
import { ensureGuild, respondError } from '../../lib/guards';
import { describeError, getGroupMembership } from '../../services/roblox';
import * as store from '../../services/store';
import type { BotCommand } from '../../types/command';

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('부대원목록')
    .setDescription('인증된 부대원과 그룹 직급을 함께 보여줍니다.')
    .addIntegerOption((option) =>
      option.setName('개수').setDescription('표시할 인원 (기본 10, 최대 25)').setMinValue(1).setMaxValue(25).setRequired(false),
    ),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;
    const guildId = interaction.guildId;
    if (!guildId) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const limit = interaction.options.getInteger('개수') ?? 10;
    const groupId = interaction.client.config.groupId;

    // 인증은 봇 전체 공용이므로, 이 서버에 실제로 있는 멤버만 골라 보여 줍니다.
    const links = store.listVerified();
    const inGuild = links.filter((link) => interaction.guild?.members.cache.has(link.discordId));
    const targets = (inGuild.length ? inGuild : links).slice(0, limit);

    if (!targets.length) {
      await interaction.editReply({
        embeds: [new EmbedBuilder().setColor(COLORS.warning).setDescription('아직 인증한 부대원이 없습니다. `/인증` 으로 시작해 보세요.')],
      });
      return;
    }

    try {
      const rows = await Promise.all(
        targets.map(async (link) => {
          try {
            const membership = await getGroupMembership(groupId, link.robloxId);
            return { link, membership };
          } catch {
            return { link, membership: null };
          }
        }),
      );

      const lines = rows.map(({ link, membership }, index) => {
        const rank = membership ? `\`${membership.rank}\` ${membership.role}` : '미가입';
        return `${index + 1}. <@${link.discordId}> — **${link.robloxName}** (${rank})`;
      });

      const joined = rows.filter((row) => row.membership).length;

      await interaction.editReply({
        embeds: [
          new EmbedBuilder()
            .setTitle('부대원 목록')
            .setColor(COLORS.primary)
            .setDescription(truncate(lines.join('\n'), 4000))
            .setFooter({ text: `표시 ${rows.length}명 · 그룹 가입 ${joined}명 · 전체 인증 ${formatNumber(links.length)}명` }),
        ],
      });
    } catch (error) {
      await respondError(interaction, describeError(error));
    }
  },
};

export default command;
