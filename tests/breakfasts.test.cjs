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
const { downloadBreakfast, getDownloadedBreakfastUri, getNextBreakfastRefreshDelayMs, loadBreakfastCatalogue } = require('../lib/breakfast-api.ts');
const { createBreakfastPlayback } = require('../lib/breakfast-playback.ts');
const fixture = {
  id: 'peace', title: 'Une méditation publiée', format: 'both', tags: [],
  scriptureRef: 'Jean 15.4', scriptureText: '', author: 'Koinonia',
  summary: 'Introduction.', text: 'Le texte de la méditation.', prayer: '',
  videoDurationSeconds: 60, readTime: '1 min de lecture',
};

function serveCatalogue(t, items, daily = items[0]) {
  t.mock.method(globalThis, 'fetch', async url => Response.json(url.endsWith('/today') ? daily ?? null : items));
}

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
  return { files, metadata, requests, response };
}

test('video download stores a verified file once and exposes it to the catalogue offline', async t => {
  const { files, requests } = mockDownloads(t);
  const item = { ...fixture, videoUrl: 'https://example.test/api/breakfasts/peace/media/video' };
  serveCatalogue(t, [item]);
  await loadBreakfastCatalogue(new AbortController().signal);
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('offline'); });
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
  const item = { ...fixture, videoUrl: 'https://example.test/api/breakfasts/peace/media/video' };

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

test('the API supplies real Neon/R2 breakfasts without bundled demo items, and returns empty when Neon is empty', async t => {
  mockDownloads(t);
  t.mock.method(globalThis, 'fetch', async url => ({
    ok: !url.endsWith('/today'),
    status: url.endsWith('/today') ? 404 : 200,
    json: async () => [],
  }));
  const empty = await loadBreakfastCatalogue(new AbortController().signal);
  assert.equal(empty.daily, undefined);
  assert.deepEqual(empty.items, []);

  const daily = {
    ...fixture,
    id: 'neon-breakfast-1',
    title: 'Parole réelle',
    videoUrl: 'https://example.test/api/breakfasts/neon-breakfast-1/media/video',
  };
  t.mock.method(globalThis, 'fetch', async url => ({
    ok: true,
    json: async () => url.endsWith('/today') ? daily : [daily],
  }));
  const catalogue = await loadBreakfastCatalogue(new AbortController().signal);
  assert.equal(catalogue.daily.id, 'neon-breakfast-1');
  assert.equal(catalogue.daily.videoUrl, daily.videoUrl);
  assert.equal(catalogue.items.length, 1);
  assert.equal(catalogue.items.find(item => item.id === 'morning'), undefined);
});

test('a downloaded publication remains playable offline from the last synced catalogue', async t => {
  const { files } = mockDownloads(t);
  const item = {
    ...fixture,
    id: 'dieu-parle',
    title: 'Dieu parle',
    format: 'video',
    videoUrl: 'https://example.test/api/breakfasts/dieu-parle/media/video',
  };
  serveCatalogue(t, [item]);
  await loadBreakfastCatalogue(new AbortController().signal);
  const uri = await downloadBreakfast(item, 'video');
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('offline'); });
  const offline = await loadBreakfastCatalogue(new AbortController().signal);
  const saved = offline.items.find(entry => entry.id === item.id);
  assert.equal(saved.title, item.title);
  assert.equal(saved.localVideoUri, uri);
  assert.equal(saved.videoUrl, item.videoUrl);

  files.delete(uri);
  const missing = await loadBreakfastCatalogue(new AbortController().signal);
  assert.equal(missing.items.find(entry => entry.id === item.id).localVideoUri, undefined);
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

test('native media links use the reachable catalogue origin even if the server advertises localhost', async t => {
  mockDownloads(t);
  process.env.EXPO_PUBLIC_API_URL = 'http://192.168.1.40:3000';
  const remote = {
    ...fixture,
    videoUrl: 'http://localhost:3000/api/breakfasts/peace/media/video',
    thumbnailUrl: 'http://localhost:3000/api/breakfasts/peace/media/thumbnail',
  };
  t.mock.method(globalThis, 'fetch', async url => ({
    ok: true,
    json: async () => url.endsWith('/today') ? remote : [remote],
  }));
  const catalogue = await loadBreakfastCatalogue(new AbortController().signal);
  assert.equal(catalogue.daily.videoUrl, 'http://192.168.1.40:3000/api/breakfasts/peace/media/video');
  assert.equal(catalogue.daily.thumbnailUrl, 'http://192.168.1.40:3000/api/breakfasts/peace/media/thumbnail');
  assert.deepEqual(catalogue.daily.image, { uri: catalogue.daily.thumbnailUrl });
});

test('the daily video is featured once and the three earlier videos remain in the archive', () => {
  const { getBreakfastArchive } = require('../lib/breakfast-api.ts');
  const items = ['today', 'yesterday', 'two-days-ago', 'three-days-ago'].map(id => ({ ...fixture, id }));
  assert.deepEqual(getBreakfastArchive(items, 'today').map(item => item.id), ['yesterday', 'two-days-ago', 'three-days-ago']);
  assert.equal(items.length, 4);
});

test('a downloaded video uses the synced reading and its supplied cover', async t => {
  const { requests } = mockDownloads(t);
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('offline'); });
  const item = {
    ...fixture,
    id: 'adorez-dieu-selon-sa-parole',
    format: 'video',
    thumbnailUrl: 'https://example.test/api/breakfasts/adorez-dieu-selon-sa-parole/media/thumbnail',
    coverUrl: 'https://example.test/api/breakfasts/adorez-dieu-selon-sa-parole/media/cover',
    videoUrl: 'https://example.test/api/breakfasts/adorez-dieu-selon-sa-parole/media/video',
  };
  const uri = await downloadBreakfast(item, 'video');
  const reading = { ...item, format: 'both', text: 'Le texte écrit du même Breakfast.', summary: 'Son introduction.' };
  serveCatalogue(t, [reading]);
  await loadBreakfastCatalogue(new AbortController().signal);
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('offline'); });
  assert.equal(await downloadBreakfast(reading, 'video'), uri);
  assert.equal(requests.length, 1);

  const catalogue = await loadBreakfastCatalogue(new AbortController().signal);
  const saved = catalogue.items.find(entry => entry.id === item.id);
  assert.equal(saved.format, 'both');
  assert.equal(saved.text, reading.text);
  assert.equal(saved.localVideoUri, uri);
  assert.deepEqual(saved.readingImage, { uri: item.coverUrl });
  assert.deepEqual(saved.image, { uri: item.thumbnailUrl });
});

test('the synced catalogue provides the PDF reading and cover offline', async t => {
  const { response } = mockDownloads(t);
  response.headers['Content-Type'] = 'application/pdf';
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('offline'); });
  const item = {
    ...fixture,
    id: 'dieu-parle',
    format: 'both',
    text: 'Le contenu écrit de Dieu parle.',
    coverUrl: 'https://example.test/api/breakfasts/dieu-parle/media/cover',
    pdfUrl: 'https://example.test/api/breakfasts/dieu-parle/download/pdf',
  };
  serveCatalogue(t, [item]);
  await loadBreakfastCatalogue(new AbortController().signal);
  await downloadBreakfast(item, 'pdf');
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('offline'); });
  const catalogue = await loadBreakfastCatalogue(new AbortController().signal);
  const saved = catalogue.items.find(entry => entry.id === item.id);
  assert.equal(saved.text, item.text);
  assert.equal(saved.format, 'both');
  assert.equal(saved.localVideoUri, undefined);
  assert.deepEqual(saved.readingImage, { uri: item.coverUrl });
});

test('an old download, old cache and out-of-date daily response cannot reintroduce a removed Breakfast', async t => {
  const { files, metadata } = mockDownloads(t);
  const old = { ...fixture, id: 'adorez-dieu-selon-sa-parole', title: 'Adorez Dieu selon sa Parole' };
  const directory = 'file:///documents/';
  const oldVideo = directory + 'koinonia-' + old.id + '-video.mp4';
  files.set(oldVideo, 128);
  metadata.set(oldVideo + '.json', JSON.stringify(old));
  metadata.set(directory + 'koinonia-catalogue-cache.json', JSON.stringify({ daily: old, items: [old] }));
  const coverUrl = 'https://example.test/api/breakfasts/peace/media/cover';
  const published = { ...fixture, coverUrl };

  serveCatalogue(t, [published], old);
  const { items, daily } = await loadBreakfastCatalogue(new AbortController().signal);
  assert.deepEqual(items.map(item => item.id), [published.id]);
  assert.equal(daily.id, published.id);
  assert.equal(daily.image, undefined);
  assert.deepEqual(daily.readingImage, { uri: coverUrl });
  assert.equal(files.has(oldVideo), true);

  serveCatalogue(t, [], old);
  await loadBreakfastCatalogue(new AbortController().signal);
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('offline'); });
  assert.deepEqual(await loadBreakfastCatalogue(new AbortController().signal), { daily: undefined, items: [] });
});

function mockDeviceExport(t) {
  const { files, metadata, requests, response } = mockDownloads(t);
  const originalLoad = Module._load;
  const parentUri = 'content://documents/primary%3ADocuments';
  const folders = new Map([[parentUri, new Map()]]);
  const settings = new Map();
  const gallery = [];
  const copied = [];
  const picker = { opens: 0, cancelled: false };
  const photos = { denied: false };

  class Directory {
    constructor(uri) { this.uri = uri; }
    get name() { return this.uri.split('/').at(-1); }
    get exists() { return folders.has(this.uri); }
    list() { return [...folders.get(this.uri).values()]; }
    createDirectory(name) {
      const folder = new Directory(this.uri + '/' + name);
      folders.set(folder.uri, new Map());
      folders.get(this.uri).set(name, folder);
      return folder;
    }
    static async pickDirectoryAsync() {
      picker.opens++;
      if (picker.cancelled) throw Object.assign(new Error('The file picker was cancelled by the user'), { code: 'ERR_PICKER_CANCELLED' });
      return new Directory(parentUri);
    }
  }
  class File {
    constructor(uri) { this.uri = uri; }
    get name() { return this.uri.split('/').at(-1); }
    get size() { return files.get(this.uri); }
    async copy(folder) {
      const exported = new File(folder.uri + '/' + this.name);
      files.set(exported.uri, this.size);
      folders.get(folder.uri).set(this.name, exported);
      copied.push(exported.uri);
    }
  }

  t.mock.method(Module, '_load', function (specifier, ...args) {
    if (specifier === 'react-native') return { Platform: { OS: 'android', Version: 35 } };
    if (specifier === 'expo-file-system') return { Directory, File };
    if (specifier === 'expo-file-system/legacy') {
      return { ...originalLoad.call(this, specifier, ...args), StorageAccessFramework: {
        getUriForDirectoryInRoot: name => 'content://documents/' + name,
      } };
    }
    if (specifier === 'expo-secure-store') return {
      async getItemAsync(key) { return settings.get(key) ?? null; },
      async setItemAsync(key, value) { settings.set(key, value); },
      async deleteItemAsync(key) { settings.delete(key); },
    };
    if (specifier === 'expo-media-library') return {
      Asset: {
        async create(uri) {
          if (photos.denied) throw new Error('gallery unavailable');
          gallery.push(uri);
        },
      },
    };
    return originalLoad.call(this, specifier, ...args);
  });
  const modulePath = require.resolve('../lib/breakfast-device-downloads.ts');
  const loadExporter = () => {
    delete require.cache[modulePath];
    return require(modulePath).saveBreakfastToDevice;
  };
  const item = {
    ...fixture,
    videoUrl: 'https://example.test/video.mp4',
    audioUrl: 'https://example.test/audio.mp3',
    pdfUrl: 'https://example.test/document.pdf',
  };
  return { item, loadExporter, picker, photos, files, metadata, gallery, copied, requests, response };
}

test('public downloads reuse one Koinonia folder, with only MP4 videos exported to the gallery', async t => {
  const { item, loadExporter, picker, gallery, copied, requests, response, files } = mockDeviceExport(t);
  const save = loadExporter();
  const localVideo = 'file:///documents/koinonia-peace-video.mp4';
  files.set(localVideo, 64);

  const video = save(item, 'video');
  assert.equal(save(item, 'video'), video);
  assert.equal(await video, true);
  assert.equal(await save(item, 'video'), true);
  assert.deepEqual(gallery, [localVideo]);
  assert.equal(requests.length, 0);

  response.headers['Content-Type'] = 'audio/mpeg';
  assert.equal(await loadExporter()(item, 'audio'), true);
  response.headers['Content-Type'] = 'application/pdf';
  assert.equal(await loadExporter()(item, 'pdf'), true);
  assert.equal(picker.opens, 1);
  assert.equal(requests.length, 2);
  assert.deepEqual(copied.map(uri => uri.split('/').slice(-2).join('/')), [
    'Koinonia/koinonia-peace-video.mp4',
    'Koinonia/koinonia-peace-audio.mp3',
    'Koinonia/koinonia-peace-pdf.pdf',
  ]);
  assert.deepEqual(gallery, [localVideo]);
});

test('cancelling the folder picker skips the download and a gallery failure can be retried without another copy', async t => {
  const { item, loadExporter, picker, photos, gallery, copied, requests } = mockDeviceExport(t);
  const save = loadExporter();
  picker.cancelled = true;
  assert.equal(await save(item, 'video'), false);
  assert.deepEqual(requests, []);

  picker.cancelled = false;
  photos.denied = true;
  await assert.rejects(save(item, 'video'), /Vidéo enregistrée dans Koinonia/);
  assert.equal(copied.length, 1);
  assert.equal(requests.length, 1);

  photos.denied = false;
  assert.equal(await save(item, 'video'), true);
  assert.equal(copied.length, 1);
  assert.equal(requests.length, 1);
  assert.equal(gallery.length, 1);
});

test('scheduled Breakfast refresh timer reads X-Next-Breakfast-At and clamps 1-month delays safely', async t => {
  mockDownloads(t);
  const soon = new Date(Date.now() + 5000).toISOString();
  t.mock.method(globalThis, 'fetch', async url => new Response(
    JSON.stringify(url.endsWith('/today') ? null : []),
    {
      status: url.endsWith('/today') ? 404 : 200,
      headers: url.endsWith('/today') ? {} : { 'X-Next-Breakfast-At': soon },
    },
  ));
  await loadBreakfastCatalogue(new AbortController().signal);
  const nearDelay = getNextBreakfastRefreshDelayMs();
  assert.ok(nearDelay !== undefined && nearDelay >= 1000 && nearDelay <= 7000);

  const nextMonth = new Date(Date.now() + 32 * 24 * 60 * 60 * 1000).toISOString();
  t.mock.method(globalThis, 'fetch', async url => new Response(
    JSON.stringify(url.endsWith('/today') ? null : []),
    {
      status: url.endsWith('/today') ? 404 : 200,
      headers: url.endsWith('/today') ? {} : { 'X-Next-Breakfast-At': nextMonth },
    },
  ));
  await loadBreakfastCatalogue(new AbortController().signal);
  const monthDelay = getNextBreakfastRefreshDelayMs();
  assert.equal(monthDelay, 6 * 60 * 60 * 1000);
});

test('when two Breakfasts share the same day, mobile selects the most recent time (08:45 over 08:40)', async t => {
  mockDownloads(t);
  const earlier = {
    ...fixture,
    id: 'breakfast-0840',
    title: 'Méditation 08h40',
    publishedOn: '2026-11-30',
    publishTime: '08:40',
    updatedAt: '2026-11-30T07:40:00Z',
  };
  const later = {
    ...fixture,
    id: 'breakfast-0845',
    title: 'Méditation 08h45',
    format: 'text',
    videoUrl: undefined,
    publishedOn: '2026-11-30',
    publishTime: '08:45',
    updatedAt: '2026-11-30T07:45:00Z',
  };
  serveCatalogue(t, [earlier, later], earlier);
  const { daily, items } = await loadBreakfastCatalogue(new AbortController().signal);
  assert.equal(daily.id, 'breakfast-0845');
  assert.deepEqual(items.map(item => item.id), ['breakfast-0845', 'breakfast-0840']);

  t.mock.method(globalThis, 'fetch', async () => { throw new Error('offline'); });
  const offline = await loadBreakfastCatalogue(new AbortController().signal);
  assert.equal(offline.daily.id, 'breakfast-0845');
});

test('coverUrl published from admin populates readingImage and image across formats, with thumbnail fallback', async t => {
  mockDownloads(t);
  const textWithCover = {
    ...fixture,
    id: 'lecture-cover',
    format: 'text',
    coverUrl: 'http://localhost:3000/api/breakfasts/lecture-cover/media/cover?v=123',
    videoUrl: undefined,
  };
  const bothWithCover = {
    ...fixture,
    id: 'both-cover',
    format: 'both',
    coverUrl: 'http://localhost:3000/api/breakfasts/both-cover/media/cover?v=456',
    thumbnailUrl: 'http://localhost:3000/api/breakfasts/both-cover/media/thumbnail?v=456',
    videoUrl: 'http://localhost:3000/api/breakfasts/both-cover/media/video',
  };
  const bothWithoutCover = {
    ...fixture,
    id: 'both-thumb-only',
    format: 'both',
    thumbnailUrl: 'http://localhost:3000/api/breakfasts/both-thumb-only/media/thumbnail?v=789',
    videoUrl: 'http://localhost:3000/api/breakfasts/both-thumb-only/media/video',
  };

  process.env.EXPO_PUBLIC_API_URL = 'https://api.koinonia.test';
  serveCatalogue(t, [textWithCover, bothWithCover, bothWithoutCover]);
  const { items } = await loadBreakfastCatalogue(new AbortController().signal);

  assert.equal(items[0].coverUrl, 'https://api.koinonia.test/api/breakfasts/lecture-cover/media/cover?v=123');
  assert.deepEqual(items[0].readingImage, { uri: items[0].coverUrl });
  assert.deepEqual(items[0].image, { uri: items[0].coverUrl });

  assert.equal(items[1].coverUrl, 'https://api.koinonia.test/api/breakfasts/both-cover/media/cover?v=456');
  assert.deepEqual(items[1].readingImage, { uri: items[1].coverUrl });
  assert.deepEqual(items[1].image, { uri: items[1].thumbnailUrl });

  assert.deepEqual(items[2].readingImage, { uri: items[2].thumbnailUrl });
});

test('formatBreakfastShare uses the requested WhatsApp header and summary format', () => {
  const { formatBreakfastShare } = require('../lib/breakfast-api.ts');
  const message = formatBreakfastShare({
    ...fixture,
    scriptureRef: '2Samuel 16',
    summary: 'Tes difficultés sont très souvent l’opportunité pour plusieurs hypocrites de gagner ta confiance par la ruse et de te rendre redevable à leur endroit.',
  });
  assert.equal(
    message,
    '*Mon breakfast🥐 de ce matin⏰ 2Samuel 16*\n\nTes difficultés sont très souvent l’opportunité pour plusieurs hypocrites de gagner ta confiance par la ruse et de te rendre redevable à leur endroit.',
  );

  const withoutRef = formatBreakfastShare({
    ...fixture,
    scriptureRef: '',
    summary: '',
    text: 'Texte complet de la méditation.',
  });
  assert.equal(withoutRef, '*Mon breakfast🥐 de ce matin⏰*\n\nTexte complet de la méditation.');
});

test('breakfast seek bar helpers compute, clamp, and step playback positions accurately', () => {
  const {
    clampSeekTime,
    progressPercent,
    seekTimeFromLocation,
    stepSeekTime,
  } = require('../lib/breakfast-seek.ts');

  // Retour de 5:00 (300s) vers 4:20 (260s) sur un enseignement de 10:00 (600s)
  assert.equal(Math.round(seekTimeFromLocation(130, 300, 600)), 260);
  assert.equal(progressPercent(260, 600).toFixed(2), '43.33');
  assert.equal(stepSeekTime(300, -40, 600), 260);

  // Cas limites et valeurs invalides
  assert.equal(seekTimeFromLocation(-25, 300, 600), 0);
  assert.equal(seekTimeFromLocation(450, 300, 600), 600);
  assert.equal(seekTimeFromLocation(100, 0, 600), 0);
  assert.equal(seekTimeFromLocation(100, 300, 0), 0);
  assert.equal(clampSeekTime(Number.NaN, 600), 0);
  assert.equal(stepSeekTime(595, 10, 600), 600);
  assert.equal(stepSeekTime(4, -10, 600), 0);
});

test('app.json configures Koinonia splash screen and BreakfastDefaultBackdrop switches logo by theme', () => {
  const appJson = JSON.parse(fs.readFileSync(path.join(__dirname, '../app.json'), 'utf8'));
  assert.equal(appJson.expo.splash?.backgroundColor, '#F7F5F0');
  assert.equal(appJson.expo.splash?.image, './assets/splash-icon.png');
  assert.equal(appJson.expo.android?.adaptiveIcon?.backgroundColor, '#FFFFFF');
  assert.ok(fs.existsSync(path.join(__dirname, '../assets/splash-icon.png')));
  assert.ok(fs.existsSync(path.join(__dirname, '../assets/logo-koinonia1.png')));
  assert.ok(fs.existsSync(path.join(__dirname, '../assets/logo-koinonia_w1.png')));

  const backdropSrc = fs.readFileSync(path.join(__dirname, '../components/BreakfastDefaultBackdrop.tsx'), 'utf8');
  assert.match(backdropSrc, /logo-koinonia1\.png/);
  assert.match(backdropSrc, /logo-koinonia_w1\.png/);
  assert.match(backdropSrc, /#FFFFFF/);
  assert.match(backdropSrc, /#101D28/);
});

test('selecting an older Breakfast keeps it active across screens and keeps today in the Breakfasts list', async () => {
  const { getBreakfastArchive, resolveActiveVideoBreakfast } = require('../lib/breakfast-api.ts');
  const today = { ...fixture, id: 'today', videoUrl: 'https://example.test/today.mp4' };
  const dec12 = { ...fixture, id: 'dec-12', videoUrl: 'https://example.test/dec-12.mp4' };
  const dec11 = { ...fixture, id: 'dec-11', videoUrl: 'https://example.test/dec-11.mp4' };
  const items = [today, dec12, dec11];

  // État initial : le Breakfast du jour est affiché, les anciens sont dans la liste
  const initialHero = resolveActiveVideoBreakfast(items, today, undefined);
  assert.equal(initialHero.id, 'today');
  assert.deepEqual(getBreakfastArchive(items, initialHero.id).map(i => i.id), ['dec-12', 'dec-11']);

  // L'utilisateur sélectionne l'ancien Breakfast du 12 déc : le Breakfast du jour redevient sélectionnable dans la liste
  const selectedHero = resolveActiveVideoBreakfast(items, today, 'dec-12');
  assert.equal(selectedHero.id, 'dec-12');
  assert.deepEqual(getBreakfastArchive(items, selectedHero.id).map(i => i.id), ['today', 'dec-11']);

  // Au retour sur l'accueil, la lecture reste sur dec-12 sans relancer automatiquement today
  let replacements = 0;
  const player = {
    currentTime: 0,
    playing: false,
    async replaceAsync() { replacements++; this.currentTime = 0; },
    play() { this.playing = true; },
    pause() { this.playing = false; },
  };
  const load = createBreakfastPlayback(player);
  await load({ id: 'today', uri: today.videoUrl });
  await load({ id: 'dec-12', uri: dec12.videoUrl });
  player.currentTime = 42;
  const heroOnReturnHome = resolveActiveVideoBreakfast(items, today, 'dec-12');
  await load({ id: heroOnReturnHome.id, uri: heroOnReturnHome.videoUrl });
  assert.equal(replacements, 2);
  assert.equal(player.currentTime, 42);
  assert.equal(player.playing, true);

  // Repli si la vidéo sélectionnée disparaît du catalogue : retour propre sur today
  const fallbackHero = resolveActiveVideoBreakfast([today, dec11], today, 'dec-12');
  assert.equal(fallbackHero.id, 'today');

  // Vérification du câblage dans BreakfastsScreen et HomeScreen
  const breakfastsSrc = fs.readFileSync(path.join(__dirname, '../components/BreakfastsScreen.tsx'), 'utf8');
  const homeSrc = fs.readFileSync(path.join(__dirname, '../components/HomeScreen.tsx'), 'utf8');
  assert.match(breakfastsSrc, /getBreakfastArchive\(filteredBreakfasts,\s*heroBreakfast\?\.id\)/);
  assert.match(homeSrc, /watchingId=\{watchingBreakfastId\}/);
  assert.match(homeSrc, /onWatchingIdChange=\{selectWatchingBreakfast\}/);
});

test('home Verset du jour uses published Breakfast dailyVerseRef and opens Bible at scriptureRef start', () => {
  const {
    parseBibleReference,
    resolveHomeDailyVerseDisplay,
    resolveOfflineBibleVerse,
  } = require('../lib/bible-reference.ts');
  const { getOfflineDailyVerse } = require('../lib/daily-verse.ts');

  assert.deepEqual(parseBibleReference('2cor5: 10-21'), { bookId: '2corinthiens', chapter: 5, verse: 10 });
  const resolved = resolveOfflineBibleVerse('2cor5:17', '2026-12-14');
  assert.ok(resolved);
  assert.equal(resolved.bookId, '2corinthiens');
  assert.equal(resolved.chapter, 5);
  assert.equal(resolved.number, 17);
  assert.match(resolved.text, /nouvelle créature|nouvelles/i);

  const fallback = getOfflineDailyVerse('2026-12-14');
  const breakfastWithVerse = {
    ...fixture,
    id: 'nouvelle-creature',
    publishedOn: '2026-12-14',
    scriptureRef: '2cor5: 10-21',
    dailyVerseRef: '2cor5:17',
  };
  const display = resolveHomeDailyVerseDisplay(breakfastWithVerse, fallback);
  assert.equal(display.isFromBreakfast, true);
  assert.equal(display.verse.bookId, '2corinthiens');
  assert.equal(display.verse.chapter, 5);
  assert.equal(display.verse.number, 17);
  assert.match(display.verse.text, /nouvelles/i);
  assert.deepEqual(display.passage, { bookId: '2corinthiens', chapter: 5, verse: 10 });
  assert.equal(display.passageRefLabel, '2cor5: 10-21');

  const withoutDailyVerse = resolveHomeDailyVerseDisplay({ ...fixture, scriptureRef: 'Jean 15:1-8', dailyVerseRef: '' }, fallback);
  assert.equal(withoutDailyVerse.isFromBreakfast, false);
  assert.equal(withoutDailyVerse.verse.text, fallback.text);
  assert.deepEqual(withoutDailyVerse.passage, { bookId: fallback.bookId, chapter: fallback.chapter, verse: fallback.number });

  // Bascule FR -> EN -> FR sur le verset du jour d'un Breakfast
  const fallbackEn = getOfflineDailyVerse('2026-12-14', 'en');
  const legacyDisplayEn = resolveHomeDailyVerseDisplay(breakfastWithVerse, fallbackEn, 'en');
  assert.equal(legacyDisplayEn.isFromBreakfast, true);
  assert.equal(legacyDisplayEn.englishUnavailable, true);
  assert.equal(legacyDisplayEn.versionName, 'Louis Segond 1910');
  assert.match(legacyDisplayEn.verse.text, /nouvelles/i);

  const bilingualBreakfast = {
    ...breakfastWithVerse,
    dailyVerseRefEn: '2 Corinthians 5:17',
  };
  const bilingualEn = resolveHomeDailyVerseDisplay(bilingualBreakfast, fallbackEn, 'en');
  assert.equal(bilingualEn.isFromBreakfast, true);
  assert.equal(bilingualEn.englishUnavailable, false);
  assert.equal(bilingualEn.versionName, 'New King James Version');
  assert.equal(bilingualEn.verse.bookName, '2 Corinthians');
  assert.match(bilingualEn.verse.text, /new creation/i);

  const bilingualBackToFr = resolveHomeDailyVerseDisplay(bilingualBreakfast, fallback, 'fr');
  assert.equal(bilingualBackToFr.englishUnavailable, false);
  assert.equal(bilingualBackToFr.versionName, 'Louis Segond 1910');
  assert.match(bilingualBackToFr.verse.text, /nouvelles/i);
});

test('breakfast playback passes media notification metadata and Android plugin adds Play/Pause notification controls', async () => {
  const { buildBreakfastMediaMetadata } = require('../lib/breakfast-playback.ts');
  const {
    patchExpoVideoPlaybackServiceSource,
    applyPlaybackServiceManifestExport,
  } = require('../plugins/withExpoVideoNotificationControls.js');

  const meta = buildBreakfastMediaMetadata({
    title: 'Comprendre ce qu’est la prière',
    author: 'Pasteur Valery',
    coverUrl: 'https://cdn.example.test/cover.jpg',
  });
  assert.deepEqual(meta, {
    title: 'Comprendre ce qu’est la prière',
    artist: 'Pasteur Valery · Koinonia Breakfast',
    artwork: 'https://cdn.example.test/cover.jpg',
  });

  const received = [];
  const load = createBreakfastPlayback({
    async replaceAsync(source) { received.push(source); },
    pause() {},
    play() {},
  });
  await load({ id: 'b1', uri: 'https://cdn.example.test/b1.mp4', metadata: meta });
  assert.deepEqual(received[0], { uri: 'https://cdn.example.test/b1.mp4', metadata: meta });

  const servicePath = path.join(
    __dirname,
    '../node_modules/expo-video/android/src/main/java/expo/modules/video/playbackService/ExpoVideoPlaybackService.kt',
  );
  const originalKotlin = fs.readFileSync(servicePath, 'utf8');
  const patchedKotlin = patchExpoVideoPlaybackServiceSource(originalKotlin);
  assert.ok(patchedKotlin.includes('ACTION_TOGGLE_PLAY_PAUSE'));
  assert.ok(patchedKotlin.includes('if (isPlaying) "Pause" else "Lecture"'));
  assert.ok(patchedKotlin.includes('setShowActionsInCompactView(0, 1, 2)'));
  assert.ok(patchedKotlin.includes('onStartCommand'));
  assert.ok(patchedKotlin.includes('setSessionActivity'));
  assert.ok(patchedKotlin.includes('onIsPlayingChanged'));
  assert.ok(!patchedKotlin.includes('override fun onGetSession(controllerInfo: MediaSession.ControllerInfo): MediaSession? {\n    return null'));
  // Idempotent : une seconde exécution ne modifie plus le code
  assert.equal(patchExpoVideoPlaybackServiceSource(patchedKotlin), patchedKotlin);

  const manifestMock = applyPlaybackServiceManifestExport({
    manifest: {
      application: [{
        service: [{
          $: {
            'android:name': 'expo.modules.video.playbackService.ExpoVideoPlaybackService',
            'android:exported': 'false',
          },
        }],
      }],
    },
  });
  assert.equal(manifestMock.manifest.application[0].service[0].$['android:exported'], 'true');

  const pkgJson = JSON.parse(fs.readFileSync(path.join(__dirname, '../package.json'), 'utf8'));
  assert.ok(pkgJson.expo?.autolinking?.android?.buildFromSource?.includes('expo-video'));

  const appJson = JSON.parse(fs.readFileSync(path.join(__dirname, '../app.json'), 'utf8'));
  assert.ok(appJson.expo.plugins.includes('./plugins/withExpoVideoNotificationControls'));
});

test('breakfast queue and playlist folders support sequential playback from first to last without picking a start item', async t => {
  const { files } = mockDownloads(t);
  const {
    EMPTY_BREAKFAST_COLLECTIONS,
    addBreakfastToPlaylist,
    addToBreakfastQueue,
    clearBreakfastQueue,
    createBreakfastPlaylist,
    deleteBreakfastPlaylist,
    loadBreakfastCollections,
    moveBreakfastQueueItem,
    movePlaylistBreakfast,
    removeBreakfastFromPlaylist,
    removeFromBreakfastQueue,
    renameBreakfastPlaylist,
    saveBreakfastCollections,
    startSequenceFromIds,
    stepPlaybackSequence,
    syncSequenceWithCollections,
  } = require('../lib/breakfast-collections.ts');

  const items = [
    { ...fixture, id: 'b1', title: 'Premier', videoUrl: 'https://example.test/b1.mp4', videoDurationSeconds: 180 },
    { ...fixture, id: 'text-only', title: 'Lecture seule', format: 'text', videoUrl: undefined },
    { ...fixture, id: 'b2', title: 'Deuxième', videoUrl: 'https://example.test/b2.mp4', videoDurationSeconds: 240 },
    { ...fixture, id: 'b3', title: 'Troisième', videoUrl: 'https://example.test/b3.mp4', videoDurationSeconds: 120 },
  ];

  // 1. File d’attente : ajout, déduplication, réorganisation, enchaînement complet
  let state = EMPTY_BREAKFAST_COLLECTIONS;
  state = addToBreakfastQueue(state, 'b1');
  state = addToBreakfastQueue(state, 'b2');
  state = addToBreakfastQueue(state, 'b1');
  assert.deepEqual(state.queueIds, ['b2', 'b1']);
  state = moveBreakfastQueueItem(state, 'b1', 'up');
  assert.deepEqual(state.queueIds, ['b1', 'b2']);
  state = addToBreakfastQueue(state, 'b3', 'next', 'b1');
  assert.deepEqual(state.queueIds, ['b1', 'b3', 'b2']);

  const qStart = startSequenceFromIds({ kind: 'queue', itemIds: state.queueIds, catalogueItems: items });
  assert.equal(qStart.activeItem.id, 'b1');
  assert.equal(qStart.sequence.index, 0);
  const qStep1 = stepPlaybackSequence(qStart.sequence, items, 1);
  assert.equal(qStep1.activeItem.id, 'b3');
  const qStep2 = stepPlaybackSequence(qStep1.sequence, items, 1);
  assert.equal(qStep2.activeItem.id, 'b2');
  const qEnd = stepPlaybackSequence(qStep2.sequence, items, 1);
  assert.equal(qEnd.ended, true);
  assert.equal(qEnd.sequence, null);

  state = removeFromBreakfastQueue(state, 'b3');
  assert.deepEqual(state.queueIds, ['b1', 'b2']);
  state = clearBreakfastQueue(state);
  assert.deepEqual(state.queueIds, []);

  // 2. Playlists (dossiers) : création, ajout, réorganisation, lecture directe du 1er au dernier
  const created = createBreakfastPlaylist(state, { name: 'Prière du matin', description: 'Série spéciale', id: 'pl-1' });
  assert.ok(created);
  state = created.state;
  state = addBreakfastToPlaylist(state, 'pl-1', 'b1');
  state = addBreakfastToPlaylist(state, 'pl-1', 'text-only');
  state = addBreakfastToPlaylist(state, 'pl-1', 'b2');
  state = addBreakfastToPlaylist(state, 'pl-1', 'b3');
  state = movePlaylistBreakfast(state, 'pl-1', 'b3', 'up');
  assert.deepEqual(state.playlists[0].itemIds, ['b1', 'text-only', 'b3', 'b2']);
  state = renameBreakfastPlaylist(state, 'pl-1', 'Louange & Foi', 'Matins bénis');
  assert.equal(state.playlists[0].name, 'Louange & Foi');

  // Lancement sans choisir de Breakfast de départ -> commence automatiquement par le 1er (b1) jusqu’au dernier (b2)
  const plStart = startSequenceFromIds({
    kind: 'playlist',
    playlistId: 'pl-1',
    playlistName: state.playlists[0].name,
    itemIds: state.playlists[0].itemIds,
    catalogueItems: items,
  });
  assert.equal(plStart.activeItem.id, 'b1');
  assert.deepEqual(plStart.sequence.itemIds, ['b1', 'b3', 'b2']);

  // Synchronisation pendant la lecture lorsqu’on retire un élément à venir
  state = removeBreakfastFromPlaylist(state, 'pl-1', 'b3');
  const synced = syncSequenceWithCollections(plStart.sequence, state, items);
  assert.deepEqual(synced.itemIds, ['b1', 'b2']);
  assert.equal(synced.index, 0);

  const plNext = stepPlaybackSequence(synced, items, 1);
  assert.equal(plNext.activeItem.id, 'b2');
  const plPrev = stepPlaybackSequence(plNext.sequence, items, -1);
  assert.equal(plPrev.activeItem.id, 'b1');

  // 3. Persistance locale et suppression de dossier
  await saveBreakfastCollections('user-42', state);
  const reloaded = await loadBreakfastCollections('user-42');
  assert.equal(reloaded.playlists.length, 1);
  assert.equal(reloaded.playlists[0].name, 'Louange & Foi');
  assert.ok(files.size >= 0);

  const deleted = deleteBreakfastPlaylist(reloaded, 'pl-1');
  assert.equal(deleted.playlists.length, 0);

  // 4. Vérification du câblage UI dans HomeScreen et BreakfastsScreen
  const homeSrc = fs.readFileSync(path.join(__dirname, '../components/HomeScreen.tsx'), 'utf8');
  const breakfastsSrc = fs.readFileSync(path.join(__dirname, '../components/BreakfastsScreen.tsx'), 'utf8');
  const viewsSrc = fs.readFileSync(path.join(__dirname, '../components/BreakfastCollectionsViews.tsx'), 'utf8');
  assert.ok(homeSrc.includes("addListener('playToEnd'"), 'HomeScreen must auto-advance sequence on playToEnd');
  assert.ok(homeSrc.includes('BreakfastSequenceBar'), 'HomeScreen must render BreakfastSequenceBar');
  assert.ok(breakfastsSrc.includes('BreakfastQueueView'), 'BreakfastsScreen must integrate BreakfastQueueView');
  assert.ok(breakfastsSrc.includes('BreakfastPlaylistsView'), 'BreakfastsScreen must integrate BreakfastPlaylistsView');
  assert.ok(viewsSrc.includes('handleLaunchPlaylist(pl, 0)'), 'Playlist card must allow launching directly from index 0');
});

test('app.json bumps Android versionCode above 1 and strips x86/x86_64 emulator ABIs for smaller installs', () => {
  const {
    applyAndroidPhoneArchitectures,
    TARGET_ANDROID_ARCHITECTURES,
  } = require('../plugins/withAndroidPhoneArchitectures.js');

  const updated = applyAndroidPhoneArchitectures([
    { type: 'property', key: 'reactNativeArchitectures', value: 'armeabi-v7a,arm64-v8a,x86,x86_64' },
  ]);
  assert.equal(updated[0].value, TARGET_ANDROID_ARCHITECTURES);

  const appended = applyAndroidPhoneArchitectures([]);
  assert.deepEqual(appended, [
    { type: 'property', key: 'reactNativeArchitectures', value: 'armeabi-v7a,arm64-v8a' },
  ]);

  const appJson = JSON.parse(fs.readFileSync(path.join(__dirname, '../app.json'), 'utf8'));
  assert.ok(Number.isInteger(appJson.expo.android.versionCode) && appJson.expo.android.versionCode >= 2);
  assert.ok(appJson.expo.plugins.includes('./plugins/withAndroidPhoneArchitectures'));
});
