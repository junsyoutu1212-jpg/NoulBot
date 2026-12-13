import { Collection } from 'discord.js';

/**
 * 디스코드 객체를 흉내 내는 테스트 도구.
 *
 * 실제 디스코드에 연결하지 않고도 명령어의 응답·권한·버튼 처리를 확인할 수 있습니다.
 * 필요한 만큼만 구현하고, 기록된 호출(calls)로 결과를 검사합니다.
 */

export interface RecordedCall {
  method: 'reply' | 'editReply' | 'followUp' | 'deferReply' | 'respond';
  payload: any;
}

export interface MockCollector {
  stopped: boolean;
  stopReason?: string;
  stopPromise: Promise<void>;
  stop(reason?: string): Promise<void>;
  on(event: string, handler: (...args: any[]) => any): MockCollector;
  emit(event: string, ...args: any[]): Promise<void>;
  listenerCount(event: string): number;
}

export function createCollector(): MockCollector {
  const listeners = new Map<string, ((...args: any[]) => any)[]>();
  let stopPromise: Promise<void> = Promise.resolve();

  const collector: MockCollector = {
    stopped: false,
    stopPromise,
    stop(reason?: string) {
      if (collector.stopped) return collector.stopPromise;
      collector.stopped = true;
      collector.stopReason = reason;

      const endListeners = listeners.get('end') ?? [];
      stopPromise = (async () => {
        for (const listener of endListeners) await listener(new Map(), reason);
      })();
      collector.stopPromise = stopPromise;
      return stopPromise;
    },
    on(event, handler) {
      const list = listeners.get(event) ?? [];
      list.push(handler);
      listeners.set(event, list);
      return collector;
    },
    async emit(event, ...args) {
      for (const handler of listeners.get(event) ?? []) await handler(...args);
    },
    listenerCount(event) {
      return (listeners.get(event) ?? []).length;
    },
  };

  return collector;
}

export interface MockButton {
  customId: string;
  user: { id: string; tag: string; bot: boolean };
  updates: any[];
  replies: any[];
  update(payload: any): Promise<void>;
  reply(payload: any): Promise<void>;
}

export function createButton(customId: string, userId = 'user-1'): MockButton {
  const button: MockButton = {
    customId,
    user: { id: userId, tag: `${userId}#0001`, bot: false },
    updates: [],
    replies: [],
    async update(payload) {
      button.updates.push(payload);
    },
    async reply(payload) {
      button.replies.push(payload);
    },
  };
  return button;
}

export function createPermissionSet(flags: unknown[] = []) {
  return {
    has(flag: unknown): boolean {
      return flags.includes(flag);
    },
    toArray(): unknown[] {
      return [...flags];
    },
  };
}

export interface MockMember {
  id: string;
  user: {
    id: string;
    tag: string;
    username: string;
    bot: boolean;
    displayName: string;
    displayAvatarURL(): string;
  };
  guild?: MockGuild;
  roles: {
    cache: Map<string, { id: string; name: string }>;
    add(roleId: string, reason?: string): Promise<MockMember>;
    remove(roleId: string, reason?: string): Promise<MockMember>;
  };
  permissions: ReturnType<typeof createPermissionSet>;
  moderatable: boolean;
  nickname: string | null;
  setNickname(name: string | null, reason?: string): Promise<MockMember>;
  timeout(ms: number, reason?: string): Promise<void>;
  addedRoles: string[];
  removedRoles: string[];
  nicknames: (string | null)[];
  timeouts: { ms: number; reason?: string }[];
}

export function createMember(options: {
  id?: string;
  roleIds?: string[];
  permissions?: unknown[];
  bot?: boolean;
  moderatable?: boolean;
} = {}): MockMember {
  const id = options.id ?? 'member-1';
  const roleCache = new Collection<string, { id: string; name: string }>(
    (options.roleIds ?? []).map((roleId) => [roleId, { id: roleId, name: `역할-${roleId}` }]),
  );

  const member: MockMember = {
    id,
    user: {
      id,
      tag: `${id}#0001`,
      username: id,
      bot: options.bot ?? false,
      displayName: `표시-${id}`,
      displayAvatarURL: () => 'https://example.com/avatar.png',
    },
    roles: {
      cache: roleCache,
      async add(roleId: string) {
        roleCache.set(roleId, { id: roleId, name: `역할-${roleId}` });
        member.addedRoles.push(roleId);
        return member;
      },
      async remove(roleId: string) {
        roleCache.delete(roleId);
        member.removedRoles.push(roleId);
        return member;
      },
    },
    permissions: createPermissionSet(options.permissions ?? []),
    moderatable: options.moderatable ?? true,
    nickname: null,
    async setNickname(name: string | null) {
      member.nickname = name;
      member.nicknames.push(name);
      return member;
    },
    async timeout(ms: number, reason?: string) {
      member.timeouts.push({ ms, reason });
    },
    addedRoles: [],
    removedRoles: [],
    nicknames: [],
    timeouts: [],
  };

  return member;
}

export interface MockEmoji {
  id: string;
  name: string;
  animated: boolean;
  toString(): string;
}

/** 테스트용 길드 커스텀 이모지 */
export function createEmoji(name: string, id?: string, animated = false): MockEmoji {
  const emojiId = id ?? `emoji-id-${name}`;
  return {
    id: emojiId,
    name,
    animated,
    toString: () => `${animated ? '<a' : '<'}:${name}:${emojiId}>`,
  };
}

export interface MockGuild {
  id: string;
  name: string;
  ownerId: string;
  memberCount: number;
  premiumSubscriptionCount: number;
  premiumTier: number;
  createdAt: Date;
  verificationLevel: number;
  verificationCalls: { level: number; reason?: string }[];
  iconURL(): string | null;
  setVerificationLevel(level: number, reason?: string): Promise<void>;
  members: {
    fetch(id: string): Promise<MockMember | null>;
    me: MockMember | null;
    cache: Map<string, MockMember>;
  };
  channels: { cache: Collection<string, any> };
  roles: { cache: Collection<string, any> };
  emojis: {
    cache: Collection<string, MockEmoji>;
    fetch(id?: string): Promise<Collection<string, MockEmoji> | MockEmoji | null>;
  };
  added: string[];
}

export function createGuild(options: {
  id?: string;
  members?: MockMember[];
  me?: MockMember | null;
  ownerId?: string;
  memberCount?: number;
  verificationLevel?: number;
  emojis?: MockEmoji[];
} = {}): MockGuild {
  const id = options.id ?? 'guild-1';
  const members = options.members ?? [];
  const emojiCache = new Collection<string, MockEmoji>(
    (options.emojis ?? []).map((emoji) => [emoji.id, emoji]),
  );

  const guild: MockGuild = {
    id,
    name: '테스트 서버',
    ownerId: options.ownerId ?? 'owner-1',
    memberCount: options.memberCount ?? members.length,
    premiumSubscriptionCount: 0,
    premiumTier: 0,
    createdAt: new Date('2020-01-01T00:00:00Z'),
    verificationLevel: options.verificationLevel ?? 1,
    verificationCalls: [],
    iconURL: () => null,
    async setVerificationLevel(level: number, reason?: string) {
      guild.verificationLevel = level;
      guild.verificationCalls.push({ level, ...(reason ? { reason } : {}) });
    },
    members: {
      async fetch(memberId?: string) {
        if (!memberId) return new Collection(members.map((member) => [member.id, member]));
        return members.find((member) => member.id === memberId) ?? null;
      },
      me: options.me ?? null,
      cache: new Map(members.map((member) => [member.id, member])),
    },
    channels: { cache: new Collection() },
    roles: { cache: new Collection() },
    emojis: {
      cache: emojiCache,
      async fetch(emojiId?: string) {
        if (emojiId) return emojiCache.get(emojiId) ?? null;
        return emojiCache;
      },
    },
    added: [],
  };

  for (const member of members) member.guild = guild;
  if (guild.members.me) guild.members.me.guild = guild;

  return guild;
}

export interface MockClient {
  config: { groupId: number; verifiedRoleId: string; adminRoleId: string };
  commands: Collection<string, any>;
  channels: { fetch(id: string): Promise<any> };
  guilds: { cache: Collection<string, MockGuild> };
  ws: { ping: number };
  uptime: number;
  user: { id: string; tag: string };
  sentToChannels: { channelId: string; payload: any }[];
  channelMap: Map<string, any>;
}

export function createClient(options: {
  guild?: MockGuild;
  commands?: [string, any][];
  config?: Partial<MockClient['config']>;
} = {}): MockClient {
  const channelMap = new Map<string, any>();
  const sentToChannels: { channelId: string; payload: any }[] = [];

  const client: MockClient = {
    config: {
      groupId: 1234567,
      verifiedRoleId: 'role-verified',
      adminRoleId: 'role-admin',
      ...options.config,
    },
    commands: new Collection<string, any>(options.commands ?? []),
    channelMap,
    sentToChannels,
    channels: {
      async fetch(channelId: string) {
        return channelMap.get(channelId) ?? null;
      },
    },
    guilds: {
      cache: new Collection<string, MockGuild>(options.guild ? [[options.guild.id, options.guild]] : []),
    },
    ws: { ping: 42 },
    uptime: 90_000,
    user: { id: 'bot-user', tag: 'NoulBot#0001' },
  };

  return client;
}

export function createSendableChannel(channelId = 'channel-1', sent: any[] = []) {
  return {
    id: channelId,
    isSendable: () => true,
    async send(payload: any) {
      sent.push(payload);
      return { id: `message-${sent.length}`, payload };
    },
  };
}

export interface MockInteraction {
  guildId: string | null;
  channelId: string;
  channel: any;
  user: {
    id: string;
    tag: string;
    username: string;
    bot: boolean;
    displayName: string;
    displayAvatarURL(): string;
  };
  member: MockMember | null;
  guild: MockGuild | null;
  client: MockClient;
  options: any;
  deferred: boolean;
  replied: boolean;
  calls: RecordedCall[];
  collector: MockCollector;
  inGuild(): boolean;
  deferReply(payload?: any): Promise<void>;
  editReply(payload?: any): Promise<any>;
  reply(payload?: any): Promise<any>;
  followUp(payload?: any): Promise<any>;
}

export interface InteractionOptions {
  guildId?: string | null;
  channelId?: string;
  channel?: any;
  userId?: string;
  user?: Partial<MockInteraction['user']>;
  member?: MockMember | null;
  guild?: MockGuild | null;
  client?: MockClient;
  /** 옵션 이름 -> 값 */
  values?: Record<string, any>;
  subcommand?: string;
  focused?: { name: string; value: string };
  deferred?: boolean;
  replied?: boolean;
  /** 응답 실패를 흉내 낼 때 */
  failReply?: boolean;
}

function findValue(values: Record<string, any>, name: string, required?: boolean): any {
  const value = values[name];
  if (value === undefined) {
    if (required) throw new Error(`필수 옵션 '${name}' 이(가) 없습니다.`);
    // discord.js 는 없는 선택 옵션에 null 을 돌려줍니다.
    return null;
  }
  return value;
}

export function createInteraction(options: InteractionOptions = {}): MockInteraction {
  const guild = options.guild ?? null;
  const guildId = options.guildId === undefined ? guild?.id ?? 'guild-1' : options.guildId;
  const userId = options.userId ?? 'user-1';
  const member = options.member === undefined ? createMember({ id: userId }) : options.member;
  const client = options.client ?? createClient({ ...(guild ? { guild } : {}) });
  const values = options.values ?? {};
  const collector = createCollector();
  const calls: RecordedCall[] = [];

  const interaction: MockInteraction = {
    guildId,
    channelId: options.channelId ?? 'channel-1',
    channel: options.channel ?? createSendableChannel(options.channelId ?? 'channel-1'),
    user: {
      id: userId,
      tag: `${userId}#0001`,
      username: userId,
      bot: false,
      displayName: `표시-${userId}`,
      displayAvatarURL: () => 'https://example.com/avatar.png',
      ...options.user,
    },
    member,
    guild,
    client,
    deferred: options.deferred ?? false,
    replied: options.replied ?? false,
    calls,
    collector,
    inGuild: () => Boolean(guildId),
    options: {
      data: Object.entries(values).map(([name, value]) => ({ name, value })),
      getString(name: string, required?: boolean) {
        return findValue(values, name, required) as string;
      },
      getInteger(name: string, required?: boolean) {
        return findValue(values, name, required) as number;
      },
      getBoolean(name: string, required?: boolean) {
        return findValue(values, name, required) as boolean;
      },
      getUser(name: string, required?: boolean) {
        return findValue(values, name, required);
      },
      getRole(name: string, required?: boolean) {
        return findValue(values, name, required);
      },
      getChannel(name: string, required?: boolean) {
        return findValue(values, name, required);
      },
      getSubcommand(required?: boolean) {
        return findValue(values, '__subcommand', required) ?? options.subcommand;
      },
      getFocused() {
        return options.focused ?? { name: '', value: '' };
      },
    },
    async deferReply(payload?: any) {
      calls.push({ method: 'deferReply', payload });
      interaction.deferred = true;
    },
    async editReply(payload?: any) {
      calls.push({ method: 'editReply', payload });
      if (options.failReply) throw new Error('응답 실패(테스트)');
      return {
        id: 'reply-message',
        createMessageComponentCollector: () => collector,
      };
    },
    async reply(payload?: any) {
      calls.push({ method: 'reply', payload });
      if (options.failReply) throw new Error('응답 실패(테스트)');
      interaction.replied = true;
      return { id: 'reply-message', createMessageComponentCollector: () => collector };
    },
    async followUp(payload?: any) {
      calls.push({ method: 'followUp', payload });
      if (options.failReply) throw new Error('응답 실패(테스트)');
      return { id: 'followup-message' };
    },
  };

  if (member && !member.guild) member.guild = guild ?? undefined;
  return interaction;
}

export function createAutocompleteInteraction(options: {
  guildId?: string | null;
  focused: { name: string; value: string };
  commands?: [string, any][];
  client?: MockClient;
}): any {
  const client = options.client ?? createClient({ commands: options.commands ?? [] });
  const responded: any[] = [];

  return {
    guildId: options.guildId === undefined ? 'guild-1' : options.guildId,
    client,
    options: {
      getFocused: () => options.focused,
    },
    responded,
    async respond(items: any[]) {
      responded.push(items);
    },
  };
}

/** 마지막 응답(editReply/reply/followUp)에서 임베드 JSON 을 꺼냅니다. */
export function lastEmbed(interaction: MockInteraction): any {
  for (let i = interaction.calls.length - 1; i >= 0; i -= 1) {
    const call = interaction.calls[i];
    const embed = call?.payload?.embeds?.[0];
    if (embed) return typeof embed.toJSON === 'function' ? embed.toJSON() : embed;
  }
  return null;
}

/** 마지막 응답의 content(문자열) */
export function lastContent(interaction: MockInteraction): string | null {
  for (let i = interaction.calls.length - 1; i >= 0; i -= 1) {
    const content = interaction.calls[i]?.payload?.content;
    if (typeof content === 'string') return content;
  }
  return null;
}

/** 임베드 전체를 문자열로 (부분 문자열 검사용) */
export function embedText(embed: any): string {
  if (!embed) return '';
  return JSON.stringify(embed);
}

/** 테스트용 메시지 (messageCreate 핸들러 입력) */
export function createMessage(options: {
  guildId?: string;
  channelId?: string;
  authorId?: string;
  authorBot?: boolean;
  system?: boolean;
  content?: string;
  inGuild?: boolean;
  guild?: MockGuild;
} = {}): any {
  const authorId = options.authorId ?? 'user-1';
  const guildId = options.guildId ?? options.guild?.id ?? 'guild-1';
  const reacts: string[] = [];

  return {
    guildId,
    guild: options.guild,
    channelId: options.channelId ?? 'channel-1',
    content: options.content ?? '안녕하세요',
    system: options.system ?? false,
    reacts,
    async react(emoji: any) {
      reacts.push(typeof emoji?.toString === 'function' ? emoji.toString() : String(emoji));
      return { emoji };
    },
    author: {
      id: authorId,
      tag: `${authorId}#0001`,
      username: authorId,
      bot: options.authorBot ?? false,
      toString: () => `<@${authorId}>`,
    },
    inGuild: () => options.inGuild ?? true,
  };
}
