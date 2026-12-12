import type {
  AutocompleteInteraction,
  ChatInputCommandInteraction,
  Collection,
  SlashCommandBuilder,
  SlashCommandOptionsOnlyBuilder,
  SlashCommandSubcommandsOnlyBuilder,
} from 'discord.js';

/** 명령어 분류 (폴더 기준) */
export type CommandCategory = 'auth' | 'security' | 'group' | 'user' | 'fun';

/** 각 명령어 파일이 내보내는 슬래시 명령어 정의 */
export type CommandData =
  | SlashCommandBuilder
  | SlashCommandOptionsOnlyBuilder
  | SlashCommandSubcommandsOnlyBuilder;

/** src/commands 아래 명령어 파일의 기본 형태 */
export interface BotCommand {
  data: CommandData;
  /** 지정하지 않으면 폴더 이름으로 추론합니다. */
  category?: CommandCategory;
  execute: (interaction: ChatInputCommandInteraction) => Promise<unknown>;
  autocomplete?: (interaction: AutocompleteInteraction) => Promise<unknown>;
}

/** .env 에서 읽어 오는 봇 설정 */
export interface BotConfig {
  /** ROBLOX_GROUP_ID */
  groupId: number;
  /** VERIFIED_ROLE_ID — 인증을 마친 사용자에게 줄 역할 (없으면 빈 문자열) */
  verifiedRoleId: string;
  /** ADMIN_ROLE_ID — 관리자 역할 (없으면 빈 문자열) */
  adminRoleId: string;
}

declare module 'discord.js' {
  interface Client {
    commands: Collection<string, BotCommand>;
    config: BotConfig;
  }
}
