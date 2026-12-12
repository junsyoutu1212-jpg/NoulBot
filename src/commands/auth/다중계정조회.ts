import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS, truncate } from '../../lib/constants';
import { ensureGuild, ensureStaff, respondError } from '../../lib/guards';
import { describeError, resolveUser } from '../../services/roblox';
import * as store from '../../services/store';
import type { BotCommand } from '../../types/command';

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('다중계정조회')
    .setDescription('같은 로블록스 계정에 연결된 디스코드 계정을 조회합니다. (관리자)')
    .addSubcommand((subcommand) =>
      subcommand
        .setName('로블록스')
        .setDescription('로블록스 닉네임으로 연결된 디스코드 계정을 찾습니다.')
        .addStringOption((option) =>
          option.setName('닉네임').setDescription('로블록스 닉네임').setRequired(true).setMaxLength(20),
        ),
    )
    .addSubcommand((subcommand) =>
      subcommand
        .setName('디스코드')
        .setDescription('한 멤버의 인증·이전 계정 기록을 봅니다.')
        .addUserOption((option) => option.setName('대상').setDescription('디스코드 멤버').setRequired(true)),
    )
    .addSubcommand((subcommand) => subcommand.setName('요약').setDescription('중복 연결 현황을 요약합니다.')),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;
    const guildId = interaction.guildId;
    if (!guildId) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    if (!(await ensureStaff(interaction))) return;

    const subcommand = interaction.options.getSubcommand();

    if (subcommand === '로블록스') {
      const username = interaction.options.getString('닉네임', true).trim();

      let user;
      try {
        user = await resolveUser(username);
      } catch (error) {
        await respondError(interaction, describeError(error));
        return;
      }

      const owners = store.listVerified().filter((entry) => entry.robloxId === user.id);

      const embed = new EmbedBuilder()
        .setTitle(`다중 계정 조회: ${user.name}`)
        .setColor(owners.length > 1 ? COLORS.warning : COLORS.info)
        .setDescription(
          owners.length
            ? owners.map((owner) => `<@${owner.discordId}> — ${owner.robloxName} (${owner.robloxId})`).join('\n')
            : '이 로블록스 계정에 연결된 디스코드 계정이 없습니다.',
        )
        .setFooter({ text: `연결된 디스코드 계정: ${owners.length}개` });

      await interaction.editReply({ embeds: [embed] });
      return;
    }

    if (subcommand === '디스코드') {
      const target = interaction.options.getUser('대상', true);
      const entry = store.getVerified(target.id);

      if (!entry) {
        await respondError(interaction, `${target} 님은 인증 기록이 없습니다.`);
        return;
      }

      const previous = entry.previous.length
        ? entry.previous.map((item) => `${item.robloxName} (${item.robloxId})`).join('\n')
        : '없음';

      const embed = new EmbedBuilder()
        .setTitle(`인증 기록: ${target.tag}`)
        .setColor(COLORS.info)
        .addFields(
          { name: '현재 계정', value: `${entry.robloxName} (${entry.robloxId})`, inline: true },
          { name: '인증 시각', value: entry.verifiedAt.slice(0, 10), inline: true },
          { name: '이전 계정', value: truncate(previous) },
        );

      await interaction.editReply({ embeds: [embed] });
      return;
    }

    // 요약
    const all = store.listVerified();
    const byRoblox = new Map<number, string[]>();
    for (const entry of all) {
      const list = byRoblox.get(entry.robloxId) ?? [];
      list.push(entry.discordId);
      byRoblox.set(entry.robloxId, list);
    }

    const duplicates = [...byRoblox.entries()].filter(([, ids]) => ids.length > 1);

    const embed = new EmbedBuilder()
      .setTitle('인증 중복 요약')
      .setColor(duplicates.length ? COLORS.warning : COLORS.success)
      .addFields(
        { name: '인증 인원', value: `${all.length}명`, inline: true },
        { name: '중복 계정', value: `${duplicates.length}건`, inline: true },
        {
          name: '중복 목록',
          value: duplicates.length
            ? duplicates
                .slice(0, 10)
                .map(([robloxId, ids]) => `• ${robloxId}: ${ids.map((id) => `<@${id}>`).join(', ')}`)
                .join('\n')
            : '없음',
        },
      );

    await interaction.editReply({ embeds: [embed] });
  },
};

export default command;
