import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

import { COLORS, truncate } from '../../lib/constants';
import { ensureGuild, ensureStaff, respondError } from '../../lib/guards';
import { logEvent } from '../../services/logger';
import * as store from '../../services/store';
import type { BotCommand } from '../../types/command';

const command: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('명령어권한설정')
    .setDescription('특정 명령어를 쓸 수 있는 역할을 지정합니다. (관리자)')
    .addSubcommand((subcommand) =>
      subcommand
        .setName('설정')
        .setDescription('명령어에 역할을 추가합니다.')
        .addStringOption((option) =>
          option.setName('명령어').setDescription('명령어 이름').setRequired(true).setAutocomplete(true),
        )
        .addRoleOption((option) => option.setName('역할').setDescription('허용할 역할').setRequired(true)),
    )
    .addSubcommand((subcommand) =>
      subcommand
        .setName('해제')
        .setDescription('명령어의 역할 제한을 없앱니다.')
        .addStringOption((option) =>
          option.setName('명령어').setDescription('명령어 이름').setRequired(true).setAutocomplete(true),
        ),
    )
    .addSubcommand((subcommand) => subcommand.setName('목록').setDescription('설정된 제한을 봅니다.')),

  async autocomplete(interaction) {
    const focused = interaction.options.getFocused(true);
    const query = String(focused.value ?? '').toLowerCase();

    const matches = [...interaction.client.commands.keys()]
      .filter((name) => name.toLowerCase().includes(query))
      .slice(0, 25)
      .map((name) => ({ name: `/${name}`, value: name }));

    await interaction.respond(matches);
  },

  async execute(interaction) {
    if (!(await ensureGuild(interaction))) return;
    const guildId = interaction.guildId;
    if (!guildId) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    if (!(await ensureStaff(interaction))) return;

    const settings = store.getGuild(guildId);
    const subcommand = interaction.options.getSubcommand();

    if (subcommand === '목록') {
      const entries = Object.entries(settings.commandPermissions);

      await interaction.editReply({
        embeds: [
          new EmbedBuilder()
            .setTitle('명령어 역할 제한')
            .setColor(COLORS.info)
            .setDescription(
              entries.length
                ? entries
                    .map(([name, roles]) => `• \`/${name}\` — ${roles.map((id) => `<@&${id}>`).join(', ')}`)
                    .join('\n')
                    .slice(0, 4000)
                : '설정된 제한이 없습니다. (모든 명령어를 누구나 사용)',
            ),
        ],
      });
      return;
    }

    const name = interaction.options.getString('명령어', true).replace(/^\//, '').trim();

    if (!interaction.client.commands.has(name)) {
      await respondError(interaction, `\`/${truncate(name, 40)}\` 명령어를 찾을 수 없습니다.`);
      return;
    }

    if (subcommand === '해제') {
      store.setCommandRoles(guildId, name, []);
      await interaction.editReply({
        embeds: [
          new EmbedBuilder()
            .setTitle('명령어 역할 제한 해제')
            .setColor(COLORS.warning)
            .setDescription(`\`/${name}\` 의 역할 제한을 없앴습니다.`),
        ],
      });
    } else {
      const role = interaction.options.getRole('역할', true);
      const roles = store.getCommandRoles(guildId, name);

      if (roles.includes(role.id)) {
        await respondError(interaction, `${role} 은(는) 이미 \`/${name}\` 에 허용되어 있습니다.`);
        return;
      }

      store.setCommandRoles(guildId, name, [...roles, role.id]);

      await interaction.editReply({
        embeds: [
          new EmbedBuilder()
            .setTitle('명령어 역할 제한 추가')
            .setColor(COLORS.success)
            .setDescription(`\`/${name}\` 을(를) ${role} 역할만 사용할 수 있습니다.`)
            .setFooter({ text: '관리자 역할이나 "역할 관리" 권한이 있는 멤버는 항상 사용할 수 있습니다.' }),
        ],
      });
    }

    await logEvent(interaction.client, guildId, 'security', {
      title: '⚙️ 명령어 권한 변경',
      description: `${interaction.user.tag} 님이 \`/${name}\` 의 권한 설정을 바꿨습니다.`,
      color: COLORS.info,
    });
  },
};

export default command;
