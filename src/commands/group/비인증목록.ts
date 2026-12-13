import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS, formatNumber, truncate } from '../../lib/constants';
import { ensureGuild, ensureStaff, respondError } from '../../lib/guards';
import * as store from '../../services/store';
import type { BotCommand } from '../../types/command';

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('비인증목록')
    .setDescription('서버 멤버 중 인증하지 않은 유저를 보여줍니다. (관리자)')
    .addIntegerOption((option) =>
      option.setName('개수').setDescription('표시할 인원 (기본 20, 최대 50)').setMinValue(1).setMaxValue(50).setRequired(false),
    ),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;
    const guildId = interaction.guildId;
    if (!guildId) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    if (!(await ensureStaff(interaction))) return;

    const limit = interaction.options.getInteger('개수') ?? 20;
    const guild = interaction.guild;

    try {
      // 캐시에 없는 멤버도 포함하기 위해 한 번 불러옵니다. (멤버 인텐트 필요)
      const members = guild ? await guild.members.fetch().catch(() => guild.members.cache) : null;
      if (!members) {
        await respondError(interaction, '서버 멤버 목록을 읽지 못했습니다.');
        return;
      }

      const humans = [...members.values()].filter((member) => !member.user.bot);
      const unverified = humans.filter((member) => !store.getVerified(member.id));

      const lines = unverified
        .slice(0, limit)
        .map((member, index) => `${index + 1}. ${member} (${member.user.tag})`);

      await interaction.editReply({
        embeds: [
          new EmbedBuilder()
            .setTitle('미인증 멤버')
            .setColor(unverified.length ? COLORS.warning : COLORS.success)
            .setDescription(
              truncate(
                lines.join('\n') || '모든 멤버가 인증을 마쳤습니다. 🎉',
                4000,
              ),
            )
            .setFooter({
              text: `미인증 ${formatNumber(unverified.length)}명 / 전체 ${formatNumber(humans.length)}명${
                unverified.length > limit ? ` · 상위 ${limit}명만 표시` : ''
              }`,
            }),
        ],
      });
    } catch (error) {
      await respondError(interaction, error instanceof Error ? error.message : '미인증 목록을 만들지 못했습니다.');
    }
  },
};

export default command;
