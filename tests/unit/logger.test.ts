import assert from 'node:assert/strict';
import fs from 'node:fs';
import { after, beforeEach, describe, test } from 'node:test';

import { logEvent } from '../../src/services/logger';
import * as store from '../../src/services/store';
import { createClient, createSendableChannel } from '../helpers/fakes';
import { dataFilePath, removeTempDataDir, useTempDataDir } from '../helpers/sandbox';

const dataDir = useTempDataDir('logger');
const GUILD = 'guild-logger';

function resetStore(): void {
  store.saveNow();
  fs.rmSync(dataFilePath(dataDir), { force: true });
  store.reloadFromDisk();
}

beforeEach(resetStore);
after(() => removeTempDataDir(dataDir));

describe('로그 기록', () => {
  test('채널이 없어도 저장소에 기록한다', async () => {
    const client = createClient();

    await logEvent(client, GUILD, 'auth', { title: '제목', description: '설명' });

    const logs = store.getLogs(GUILD, 'auth');
    assert.equal(logs.length, 1);
    assert.equal(logs[0]?.title, '제목');
    assert.equal(logs[0]?.description, '설명');
  });

  test('guildId 가 비면 아무 것도 하지 않는다', async () => {
    await logEvent(createClient(), '', 'auth', { title: '제목' });
    assert.equal(store.getLogs('').length, 0);
  });

  test('설정된 채널로 임베드를 보낸다', async () => {
    const sent: any[] = [];
    const client = createClient();
    client.channelMap.set('ch-auth', createSendableChannel('ch-auth', sent));
    store.setLogChannel(GUILD, 'auth', 'ch-auth');

    await logEvent(client, GUILD, 'auth', {
      title: '인증 완료',
      description: '설명',
      fields: [{ name: '대상', value: 'user#1', inline: true }],
      color: 0x123456,
    });

    assert.equal(sent.length, 1);
    const embed = sent[0]?.embeds?.[0]?.toJSON();
    assert.equal(embed.title, '인증 완료');
    assert.equal(embed.color, 0x123456);
    assert.equal(embed.fields?.[0]?.name, '대상');
  });

  test('채널이 없거나 전송할 수 없으면 보내지 않는다', async () => {
    const client = createClient();
    client.channelMap.set('ch-bad', { isSendable: () => false, send: async () => { throw new Error('x'); } });
    store.setLogChannel(GUILD, 'auth', 'ch-bad');

    await assert.doesNotReject(() => logEvent(client, GUILD, 'auth', { title: '제목' }));
  });

  test('채널 조회가 실패해도 예외를 던지지 않는다', async () => {
    const client = createClient();
    client.channels.fetch = null as never;
    store.setLogChannel(GUILD, 'auth', 'ch-x');

    await assert.doesNotReject(() => logEvent(client, GUILD, 'auth', { title: '제목' }));
    assert.equal(store.getLogs(GUILD, 'auth').length, 1);
  });

  test('빈 필드 이름은 걸러내고 값이 없으면 -', async () => {
    const sent: any[] = [];
    const client = createClient();
    client.channelMap.set('ch', createSendableChannel('ch', sent));
    store.setLogChannel(GUILD, 'system', 'ch');

    await logEvent(client, GUILD, 'system', {
      title: '제목',
      fields: [
        { name: '', value: '버려짐' },
        { name: '빈값', value: '' },
        { name: '정상', value: '값' },
      ],
    });

    const fields = sent[0]?.embeds?.[0]?.toJSON().fields;
    assert.equal(fields.length, 2);
    assert.equal(fields[1].value, '값');
    assert.equal(fields[0].value, '-');
  });

  test('필드는 25개까지만 보낸다', async () => {
    const sent: any[] = [];
    const client = createClient();
    client.channelMap.set('ch', createSendableChannel('ch', sent));
    store.setLogChannel(GUILD, 'system', 'ch');

    await logEvent(client, GUILD, 'system', {
      title: '제목',
      fields: Array.from({ length: 30 }, (_, index) => ({ name: `필드${index}`, value: '값' })),
    });

    assert.equal(sent[0]?.embeds?.[0]?.toJSON().fields.length, 25);
  });

  test('긴 설명은 임베드 한도로 자른다', async () => {
    const sent: any[] = [];
    const client = createClient();
    client.channelMap.set('ch', createSendableChannel('ch', sent));
    store.setLogChannel(GUILD, 'system', 'ch');

    await logEvent(client, GUILD, 'system', { title: '제목', description: '가'.repeat(5000) });

    const description = sent[0]?.embeds?.[0]?.toJSON().description as string;
    assert.ok(description.length <= 4096);
    assert.ok(description.endsWith('…'));
  });

  test('필터 없이 기본 채널을 쓸 수 있다', async () => {
    const client = createClient();
    store.updateGuild(GUILD, { defaultLogChannel: 'ch-default' });

    await assert.doesNotReject(() => logEvent(client, GUILD, 'fun', { title: '기본' }));
    assert.equal(store.getLogs(GUILD, 'fun').length, 1);
  });
});
