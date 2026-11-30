const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const { test } = require('node:test');
const ts = require('typescript');

require.extensions['.ts'] = (loadedModule, file) => {
  loadedModule._compile(
    ts.transpileModule(fs.readFileSync(file, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    }).outputText,
    file,
  );
};
require.extensions['.jpg'] = (loadedModule, file) => { loadedModule.exports = file; };

const {
  formatEventLongDate,
  formatEventShortDate,
  loadEvents,
} = require('../lib/events-api.ts');

function mockEnvironment(t) {
  const originalLoad = Module._load;
  const previousApi = process.env.EXPO_PUBLIC_API_URL;
  process.env.EXPO_PUBLIC_API_URL = 'https://example.test';
  t.after(() => {
    if (previousApi === undefined) delete process.env.EXPO_PUBLIC_API_URL;
    else process.env.EXPO_PUBLIC_API_URL = previousApi;
  });

  const store = new Map();
  const fsMock = {
    documentDirectory: 'file:///documents/',
    async readAsStringAsync(uri) {
      if (!store.has(uri)) throw new Error('ENOENT');
      return store.get(uri);
    },
    async writeAsStringAsync(uri, content) {
      store.set(uri, content);
    },
  };

  t.mock.method(Module, '_load', function (specifier, ...args) {
    if (specifier === 'expo-file-system/legacy') return fsMock;
    return originalLoad.call(this, specifier, ...args);
  });

  return { store };
}

test('HomeScreen removes demo event and events-api relies strictly on Neon API / synced cache', async t => {
  mockEnvironment(t);

  const homeSrc = fs.readFileSync(path.join(__dirname, '../components/HomeScreen.tsx'), 'utf8');
  assert.ok(!homeSrc.includes('Événement de démonstration'));
  assert.ok(!homeSrc.includes('homeImages.candle'));

  t.mock.method(globalThis, 'fetch', async () => Response.json([]));
  assert.deepEqual(await loadEvents(), []);

  const liveEvent = {
    id: 'nuit-de-louange',
    title: 'Nuit de Louange',
    description: 'Adoration et prière.',
    eventDate: '2026-12-18',
    eventTime: '21:00',
    location: 'Douala · Bonapriso',
    featured: true,
    imageUrl: '/api/events/nuit-de-louange/image?v=7',
  };
  t.mock.method(globalThis, 'fetch', async () => Response.json([liveEvent]));
  const online = await loadEvents();
  assert.equal(online.length, 1);
  assert.equal(online[0].featured, true);
  assert.equal(online[0].imageUrl, 'https://example.test/api/events/nuit-de-louange/image?v=7');

  t.mock.method(globalThis, 'fetch', async () => { throw new Error('offline'); });
  const offline = await loadEvents();
  assert.equal(offline.length, 1);
  assert.equal(offline[0].title, 'Nuit de Louange');
  assert.equal(offline[0].imageUrl, 'https://example.test/api/events/nuit-de-louange/image?v=7');

  assert.match(formatEventShortDate('2026-12-18'), /18/);
  assert.match(formatEventLongDate('2026-12-18'), /2026/);
});
