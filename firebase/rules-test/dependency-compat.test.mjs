// Exercise the scoped UUID override through its real CommonJS consumer, without HTTP requests.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const require = createRequire(import.meta.url);
const { Gaxios } = require('gaxios');
const requireFromGaxios = createRequire(require.resolve('gaxios'));
const uuid = requireFromGaxios('uuid');

test('Gaxios still builds multipart bodies with a CommonJS UUID v4 boundary', { timeout: 5000 }, async () => {
  let calls = 0;
  const client = new Gaxios({
    adapter: async (config) => {
      calls += 1;
      const contentType = config.headers['Content-Type'];
      assert.match(contentType, /^multipart\/related; boundary=[0-9a-f-]+$/);
      const boundary = contentType.slice(contentType.indexOf('boundary=') + 9);
      assert.equal(uuid.validate(boundary), true);
      assert.equal(uuid.version(boundary), 4);
      let body = '';
      for await (const chunk of config.body) body += chunk.toString();
      assert.equal(body,
        `--${boundary}\r\nContent-Type: application/json\r\n\r\n{"fixture":true}\r\n` +
        `--${boundary}\r\nContent-Type: text/plain\r\n\r\nlocal fixture\r\n--${boundary}--`);
      return { status: 200, statusText: 'OK', headers: {}, config, data: 'accepted' };
    },
  });
  const response = await client.request({
    url: 'https://example.invalid/rules-test-fixture',
    noProxy: ['example.invalid'],
    method: 'POST',
    multipart: [
      { headers: { 'Content-Type': 'application/json' }, content: '{"fixture":true}' },
      { headers: { 'Content-Type': 'text/plain' }, content: 'local fixture' },
    ],
  });
  assert.equal(response.data, 'accepted');
  assert.equal(calls, 1);
});

test('the resolved UUID rejects out-of-bounds namespace UUID output buffers', () => {
  // GHSA-w5hq-g745-h8pq: do not silently write partial v3/v5 identifiers.
  for (const generate of [uuid.v3, uuid.v5]) {
    for (const [size, offset] of [[8, 0], [16, 1], [16, -1]]) {
      assert.throws(() => generate('fixture', generate.DNS, new Uint8Array(size), offset), RangeError);
    }
  }
});

test('Firebase CLI still lists deployable files through its Glob consumer', async () => {
  const { mkdtemp, mkdir, writeFile, rm } = await import('node:fs/promises');
  const { join } = await import('node:path');
  const { tmpdir } = await import('node:os');
  const root = await mkdtemp(join(tmpdir(), 'firebase-glob-'));
  try {
    await mkdir(join(root, '.firebase'));
    for (const file of ['index.html', '.gitignore', '.firebase/cache', 'firebase-debug.log', 'skip.txt']) {
      await writeFile(join(root, file), 'fixture');
    }
    const { listFiles } = require('firebase-tools/lib/listFiles.js');
    assert.deepEqual(listFiles(root, ['skip.txt']).sort(), ['.gitignore', 'index.html']);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('Firebase CLI can construct its Pub/Sub emulator client and names locally', async () => {
  const requireFromCli = createRequire(require.resolve('firebase-tools'));
  const { PubSub } = requireFromCli('@google-cloud/pubsub');
  const client = new PubSub({ projectId: 'demo-familyhub', apiEndpoint: '127.0.0.1:9181' });
  try {
    const topic = client.topic('fixture-events');
    assert.equal(topic.name, 'projects/demo-familyhub/topics/fixture-events');
    assert.equal(topic.subscription('fixture-sub').name, 'projects/demo-familyhub/subscriptions/fixture-sub');
  } finally {
    await client.close();
  }
});
