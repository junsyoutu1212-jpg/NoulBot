import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';
import type { ChatInputCommandInteraction, GuildMember } from 'discord.js';

import { COLORS } from '../../lib/constants';
import { ensureGuild, respondError } from '../../lib/guards';
import { logEvent } from '../../services/logger';
import { confirmCode, issueCode } from '../../services/verification';
import type { BotCommand } from '../../types/command';

async function handleStart(interaction: ChatInputCommandInteraction, guildId: string): Promise<void> {
  const username = interaction.options.getString('닉네임', true).trim();
  const outcome = await issueCode(interaction.user.id, username, guildId);

  if (!outcome.ok) {
    await respondError(interaction, outcome.message);
    return;
  }

  const expiresAt = Math.floor(outcome.expiresAt / 1000);

  const embed = new EmbedBuilder()
    .setTitle('로블록스 계정 인증')
    .setColor(COLORS.primary)
    .setDescription(
      [
        '**1.** 로블록스 프로필의 **소개(About)** 칸에 아래 코드를 그대로 붙여 넣어 주세요.',
        '```',
        outcome.code,
        '```',
        '**2.** 저장한 뒤 `/인증 확인` 을 실행하면 인증이 끝납니다.',
        '',
        `-# 코드는 <t:${expiresAt}:R>(<t:${expiresAt}:t>)에 만료됩니다.`,
      ].join('\n'),
    )
    .addFields({
      name: '대상 계정',
      value: `[${outcome.user.name}](https://www.roblox.com/users/${outcome.user.id}/profile)`,
      inline: true,
    })
    .setFooter({ text: '인증이 끝나면 프로필 소개에서 코드를 지워도 됩니다.' });

  await interaction.editReply({ embeds: [embed] });

  await logEvent(interaction.client, guildId, 'auth', {
    title: '📨 인증 코드 발급',
    description: `${interaction.user.tag} 님이 인증을 시작했습니다.`,
    fields: [
      { name: '로블록스', value: `${outcome.user.name} (${outcome.user.id})`, inline: true },
      { name: '코드', value: `\`${outcome.code}\``, inline: true },
    ],
    color: COLORS.primary,
  });
}

async function handleCheck(interaction: ChatInputCommandInteraction, guildId: string): Promise<void> {
  const outcome = await confirmCode(interaction.user.id, guildId);

  if (!outcome.ok) {
    await respondError(interaction, outcome.message);
    return;
  }

  const roleId = interaction.client.config.verifiedRoleId;
  const member = interaction.member as GuildMember | null;

  if (roleId && member && !member.roles.cache.has(roleId)) {
    try {
      await member.roles.add(roleId, '로블록스 계정 인증');
    } catch (error) {
      console.error('[인증] 역할 지급 실패:', error);
      await respondError(
        interaction,
        '인증은 확인되었지만 역할을 지급하지 못했습니다. 봇의 역할이 인증 역할보다 위에 있는지 확인해 주세요.',
      );
      return;
    }
  }

  const embed = new EmbedBuilder()
    .setTitle('인증 완료')
    .setColor(COLORS.success)
    .setDescription(
      `${interaction.user} 님의 디스코드 계정과 **[${outcome.user.name}](https://www.roblox.com/users/${outcome.user.id}/profile)** 이(가) 연결되었습니다.`,
    )
    .setFooter({ text: '프로필 소개에 남긴 인증 코드는 이제 지워도 됩니다.' });

  await interaction.editReply({ embeds: [embed] });

  await logEvent(interaction.client, guildId, 'auth', {
    title: '✅ 인증 완료',
    description: `${interaction.user.tag} (${interaction.user.id}) 님이 인증했습니다.`,
    fields: [
      { name: '로블록스', value: `${outcome.user.name} (${outcome.user.id})`, inline: true },
      { name: '코드', value: `\`${outcome.code}\``, inline: true },
    ],
    color: COLORS.success,
  });
}

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('인증')
    .setDescription('로블록스 계정을 인증합니다.')
    .addSubcommand((subcommand) =>
      subcommand
        .setName('시작')
        .setDescription('프로필 소개에 넣을 인증 코드를 발급합니다.')
        .addStringOption((option) =>
          option.setName('닉네임').setDescription('로블록스 닉네임').setRequired(true).setMaxLength(20),
        ),
    )
    .addSubcommand((subcommand) =>
      subcommand.setName('확인').setDescription('프로필 소개에 코드를 넣었는지 확인하고 인증을 마칩니다.'),
    ),

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;
    const guildId = interaction.guildId;
    if (!guildId) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const subcommand = interaction.options.getSubcommand();
    if (subcommand === '시작') return handleStart(interaction, guildId);
    return handleCheck(interaction, guildId);
  },
};

export default command;
