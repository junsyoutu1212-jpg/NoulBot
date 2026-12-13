import { EmbedBuilder, MessageFlags, PermissionFlagsBits, SlashCommandBuilder } from 'discord.js';

import { COLORS, formatNumber, truncate } from '../../lib/constants';
import { ensureGuild, ensureStaff, respondError } from '../../lib/guards';
import { logEvent } from '../../services/logger';
import * as store from '../../services/store';
import type { BotCommand } from '../../types/command';

const MAX_SYNC = 50;

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('닉네임동기화')
    .setDescription('로블록스 닉네임으로 디스코드 별명을 맞춥니다. (관리자)')
    .addUserOption((option) =>
      option.setName('대상').setDescription('한 명만 바꿀 때 지정 (비우면 인증된 멤버 전체)').setRequired(false),
    ),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;
    const guildId = interaction.guildId;
    if (!guildId) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    if (!(await ensureStaff(interaction))) return;

    const guild = interaction.guild;
    if (!guild) {
      await respondError(interaction, '서버 안에서만 사용할 수 있습니다.');
      return;
    }

    if (!guild.members.me?.permissions.has(PermissionFlagsBits.ManageNicknames)) {
      await respondError(interaction, '봇에게 "별명 관리" 권한이 없습니다. 서버 설정에서 권한을 먼저 주세요.');
      return;
    }

    const target = interaction.options.getUser('대상');
    const links = target ? [store.getVerified(target.id)].filter((link): link is store.VerifiedUser => Boolean(link)) : store.listVerified();

    if (target && !links.length) {
      await respondError(interaction, `${target} 님은 로블록스 계정이 연결되어 있지 않습니다.`);
      return;
    }

    const results: string[] = [];
    let changed = 0;
    let failed = 0;

    for (const link of links.slice(0, target ? 1 : MAX_SYNC)) {
      try {
        const member = await guild.members.fetch(link.discordId).catch(() => null);
        if (!member) {
          results.push(`⚠️ <@${link.discordId}> — 서버에 없음`);
          continue;
        }

        const name = link.robloxName.slice(0, 32);
        if (member.nickname === name) continue;

        await member.setNickname(name, `로블록스 닉네임 동기화 (${interaction.user.tag})`);
        changed += 1;
        results.push(`✅ ${name}`);
      } catch {
        failed += 1;
        results.push(`❌ <@${link.discordId}> — 변경 실패`);
      }
    }

    await interaction.editReply({
      embeds: [
        new EmbedBuilder()
          .setTitle('닉네임 동기화')
          .setColor(changed ? COLORS.success : COLORS.warning)
          .setDescription(truncate(results.join('\n') || '이미 모두 같습니다.', 4000))
          .setFooter({ text: `변경 ${formatNumber(changed)}명 · 실패 ${formatNumber(failed)}명 · 확인 ${links.length}명` }),
      ],
    });

    await logEvent(interaction.client, guildId, 'group', {
      title: '🏷️ 닉네임 동기화',
      description: `${interaction.user.tag} 님이 ${changed}명의 별명을 로블록스 닉네임으로 맞췄습니다.`,
      color: COLORS.primary,
    });
  },
};

export default command;
