const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const ts = require('typescript');

// Hook TypeScript compilation for CommonJS tests
require.extensions['.ts'] = (loadedModule, file) => {
  loadedModule._compile(
    ts.transpileModule(fs.readFileSync(file, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    }).outputText,
    file
  );
};
require.extensions['.jpg'] = (loadedModule, file) => { loadedModule.exports = file; };
require.extensions['.png'] = (loadedModule, file) => { loadedModule.exports = file; };

const Module = require('node:module');
const { downloadBreakfast, getDownloadedBreakfastUri, loadBreakfastCatalogue } = require('../lib/breakfast-api.ts');
const { createBreakfastPlayback } = require('../lib/breakfast-playback.ts');
const { allBreakfasts } = require('../data/breakfasts.ts');

test('app.json contains background audio and expo-video plugin configuration', () => {
  const appJsonPath = path.join(__dirname, '../app.json');
  const appJson = JSON.parse(fs.readFileSync(appJsonPath, 'utf8'));

  // iOS UIBackgroundModes: ["audio"]
  assert.ok(appJson.expo.ios?.infoPlist?.UIBackgroundModes?.includes('audio'), 'iOS Info.plist must declare UIBackgroundModes audio');

  // Android permissions for foreground service media playback
  const androidPerms = appJson.expo.android?.permissions || [];
  assert.ok(androidPerms.includes('android.permission.FOREGROUND_SERVICE'), 'Android must declare FOREGROUND_SERVICE');
  assert.ok(androidPerms.includes('android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK'), 'Android must declare FOREGROUND_SERVICE_MEDIA_PLAYBACK');

  // expo-video plugin with supportsBackgroundPlayback: true
  const plugins = appJson.expo.plugins || [];
  const videoPlugin = plugins.find(p => Array.isArray(p) && p[0] === 'expo-video');
  assert.ok(videoPlugin, 'expo-video plugin must be configured in plugins');
  assert.equal(videoPlugin[1]?.supportsBackgroundPlayback, true, 'supportsBackgroundPlayback must be true');
});

test('the daily source starts once and keeps the native playhead and pause state across screen changes', async () => {
  let replacements = 0;
  const player = {
    currentTime: 0,
    playing: false,
    async replaceAsync() { replacements++; this.currentTime = 0; },
    play() { this.playing = true; },
    pause() { this.playing = false; },
  };
  const load = createBreakfastPlayback(player);
  const daily = { id: 'peace', uri: 'https://example.test/peace.mp4' };
  const opening = load(daily);
  assert.equal(load({ ...daily }), opening);
  await opening;
  assert.equal(player.playing, true);

  player.currentTime = 83;
  await load({ ...daily });
  assert.equal(player.currentTime, 83);
  assert.equal(player.playing, true);
  player.pause();
  await load({ ...daily });
  assert.equal(player.currentTime, 83);
  assert.equal(player.playing, false);
  assert.equal(replacements, 1);

  await load({ id: 'rest', uri: 'https://example.test/rest.mp4' });
  assert.equal(replacements, 2);
  assert.equal(player.currentTime, 0);
  assert.equal(player.playing, true);
});

test('only the latest source starts after a pending replacement', async () => {
  let finishFirst;
  const replacements = [];
  const played = [];
  const player = {
    async replaceAsync(uri) {
      replacements.push(uri);
      if (uri === 'first.mp4') await new Promise(resolve => { finishFirst = resolve; });
    },
    pause() {},
    play() { played.push(replacements.at(-1)); },
  };
  const load = createBreakfastPlayback(player);
  const first = load({ id: 'first', uri: 'first.mp4' });
  await Promise.resolve();
  const second = load({ id: 'second', uri: 'second.mp4' });
  const third = load({ id: 'third', uri: 'third.mp4' });
  finishFirst();
  await Promise.all([first, second, third]);
  assert.deepEqual(replacements, ['first.mp4', 'third.mp4']);
  assert.deepEqual(played, ['third.mp4']);
});

test('a failed playback source can be retried', async () => {
  let attempts = 0;
  let starts = 0;
  const load = createBreakfastPlayback({
    async replaceAsync() {
      if (++attempts === 1) throw new Error('offline');
    },
    pause() {},
    play() { starts++; },
  });
  const source = { id: 'peace', uri: 'peace.mp4' };
  await assert.rejects(load(source), /offline/);
  await load(source, true);
  assert.equal(starts, 1);
});

function mockDownloads(t) {
  const originalLoad = Module._load;
  const previousApi = process.env.EXPO_PUBLIC_API_URL;
  process.env.EXPO_PUBLIC_API_URL = 'https://example.test';
  t.after(() => {
    if (previousApi === undefined) delete process.env.EXPO_PUBLIC_API_URL;
    else process.env.EXPO_PUBLIC_API_URL = previousApi;
  });

  const files = new Map();
  const metadata = new Map();
  const requests = [];
  const response = { status: 200, headers: { 'Content-Type': 'video/mp4', 'Content-Length': '64' } };
  const fsMock = {
    documentDirectory: 'file:///documents/',
    async readDirectoryAsync(directory) {
      return [...metadata.keys()].map(uri => uri.slice(directory.length));
    },
    async readAsStringAsync(uri) { return metadata.get(uri); },
    async writeAsStringAsync(uri, content) { metadata.set(uri, content); },
    async getInfoAsync(uri) {
      return files.has(uri) ? { exists: true, isDirectory: false, size: files.get(uri) } : { exists: false };
    },
    async downloadAsync(url, destination) {
      requests.push(url);
      files.set(destination, 64);
      return response;
    },
    async moveAsync({ from, to }) {
      files.set(to, files.get(from));
      files.delete(from);
    },
    async deleteAsync(uri) { files.delete(uri); },
  };
  t.mock.method(Module, '_load', function (specifier, ...args) {
    if (specifier === 'expo-file-system/legacy') return fsMock;
    return originalLoad.call(this, specifier, ...args);
  });
  return { files, requests, response };
}

test('video download stores a verified file once and exposes it to the catalogue offline', async t => {
  const { files, requests } = mockDownloads(t);
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('offline'); });
  const item = { ...allBreakfasts[0], videoUrl: 'https://example.test/api/breakfasts/peace/media/video' };
  const first = downloadBreakfast(item, 'video');
  assert.equal(downloadBreakfast(item, 'video'), first);
  const uri = await first;
  assert.equal(uri, 'file:///documents/koinonia-peace-video.mp4');
  assert.deepEqual(requests, ['https://example.test/api/breakfasts/peace/download/video']);
  assert.deepEqual([...files.keys()], [uri]);
  assert.equal(await getDownloadedBreakfastUri(item.id, 'video'), uri);
  assert.equal((await loadBreakfastCatalogue(new AbortController().signal)).daily.localVideoUri, uri);
});

test('HTTP failure, invalid type and partial downloads do not create an offline file', async t => {
  const { files, response } = mockDownloads(t);
  const item = { ...allBreakfasts[0], videoUrl: 'https://example.test/api/breakfasts/peace/media/video' };

  response.status = 404;
  await assert.rejects(downloadBreakfast(item, 'video'), /interrompu/);
  response.status = 200;
  response.headers['Content-Type'] = 'application/json';
  await assert.rejects(downloadBreakfast(item, 'video'), /interrompu/);
  response.headers['Content-Type'] = 'video/mp4';
  response.headers['Content-Length'] = '90';
  await assert.rejects(downloadBreakfast(item, 'video'), /interrompu/);
  await assert.rejects(downloadBreakfast(item, 'audio'), /indisponible/);

  assert.equal(files.size, 0);
  assert.equal(await getDownloadedBreakfastUri(item.id, 'video'), undefined);
});

test('the API supplies the same daily source to both screens and keeps the bundled archive', async t => {
  mockDownloads(t);
  const daily = { ...allBreakfasts[0], videoUrl: 'https://example.test/api/breakfasts/peace/media/video' };
  t.mock.method(globalThis, 'fetch', async url => ({
    ok: true,
    json: async () => url.endsWith('/today') ? daily : [{ ...daily, videoUrl: undefined }],
  }));
  const catalogue = await loadBreakfastCatalogue(new AbortController().signal);
  assert.equal(catalogue.daily.videoUrl, daily.videoUrl);
  assert.equal(catalogue.items.find(item => item.id === daily.id), catalogue.daily);
  assert.equal(catalogue.items.length, allBreakfasts.length);
  assert.ok(catalogue.items.find(item => item.id === 'morning'));
});

test('a downloaded catalogue video remains playable offline even when its title was never bundled', async t => {
  const { files } = mockDownloads(t);
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('offline'); });
  const item = {
    ...allBreakfasts[0],
    id: 'dieu-parle',
    title: 'Dieu parle',
    format: 'video',
    videoUrl: 'https://example.test/api/breakfasts/dieu-parle/media/video',
  };
  const uri = await downloadBreakfast(item, 'video');
  const offline = await loadBreakfastCatalogue(new AbortController().signal);
  const saved = offline.items.find(entry => entry.id === item.id);
  assert.equal(saved.title, item.title);
  assert.equal(saved.localVideoUri, uri);
  assert.equal(saved.videoUrl, undefined);

  files.delete(uri);
  const missing = await loadBreakfastCatalogue(new AbortController().signal);
  assert.ok(!missing.items.some(entry => entry.id === item.id));
});

test('loading a new video prefers its downloaded copy without interrupting the current source', async () => {
  const loaded = [];
  let localUri;
  const player = {
    async replaceAsync(uri) { loaded.push(uri); },
    pause() {},
    play() {},
  };
  const open = createBreakfastPlayback(player, async source => localUri ?? source.uri);
  const current = { id: 'adorez', uri: 'https://example.test/adorez.mp4' };
  await open(current);

  localUri = 'file:///documents/breakfast.mp4';
  await open(current);
  assert.deepEqual(loaded, [current.uri]);

  await open({ id: 'dieu-parle', uri: 'https://example.test/dieu-parle.mp4' });
  assert.deepEqual(loaded, [current.uri, localUri]);
});
