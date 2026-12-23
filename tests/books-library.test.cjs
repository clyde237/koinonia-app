const assert = require('node:assert/strict');
const fs = require('node:fs');
const { test } = require('node:test');
const ts = require('typescript');

if (!require.extensions['.ts']) {
  require.extensions['.ts'] = (loadedModule, file) => {
    loadedModule._compile(
      ts.transpileModule(fs.readFileSync(file, 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
      }).outputText,
      file,
    );
  };
}

const {
  canDownloadBook,
  canUseAudioMode,
  filterBooksCatalogue,
} = require('../lib/books-api.ts');

test('audio mode is reserved exclusively for unlocked paid books and downloads respect unlock rules', () => {
  const freeBook = {
    id: 'b-free',
    title: 'La foi simple',
    author: 'Pasteur Koinonia',
    description: 'Guide gratuit.',
    accessType: 'free',
    priceFcfa: 0,
    unlocked: true,
    canReadAudio: false,
    canDownload: true,
    hasPdf: true,
    hasCover: false,
    pageCount: 12,
    categories: [{ id: 'c1', name: 'Foi', slug: 'foi' }],
    createdAt: '2026-12-20T00:00:00Z',
    updatedAt: '2026-12-20T00:00:00Z',
  };

  const unpaidPaidBook = {
    ...freeBook,
    id: 'b-paid-locked',
    title: 'École de la prière',
    accessType: 'paid',
    priceFcfa: 4000,
    unlocked: false,
    canDownload: false,
    categories: [{ id: 'c2', name: 'Prière', slug: 'priere' }],
  };

  const unlockedPaidBook = {
    ...unpaidPaidBook,
    id: 'b-paid-open',
    title: 'École de la prière (Débloqué)',
    unlocked: true,
    canDownload: true,
    downloadedUri: 'file:///docs/book.pdf',
  };

  assert.equal(canUseAudioMode(freeBook), false);
  assert.equal(canUseAudioMode(unpaidPaidBook), false);
  assert.equal(canUseAudioMode(unlockedPaidBook), true);

  assert.equal(canDownloadBook(freeBook), true);
  assert.equal(canDownloadBook(unpaidPaidBook), false);
  assert.equal(canDownloadBook(unlockedPaidBook), true);

  const all = [freeBook, unpaidPaidBook, unlockedPaidBook];
  assert.equal(filterBooksCatalogue(all, { accessFilter: 'free' }).length, 1);
  assert.equal(filterBooksCatalogue(all, { accessFilter: 'paid' }).length, 2);
  assert.equal(filterBooksCatalogue(all, { accessFilter: 'downloaded' }).map(b => b.id).join(','), 'b-paid-open');
  assert.equal(filterBooksCatalogue(all, { categorySlug: 'priere' }).length, 2);
  assert.equal(filterBooksCatalogue(all, { search: 'débloqué' }).map(b => b.id).join(','), 'b-paid-open');
});
