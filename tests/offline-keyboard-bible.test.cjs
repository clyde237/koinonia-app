const assert = require('node:assert/strict');
const fs = require('node:fs');
const Module = require('node:module');
const path = require('node:path');
const { test } = require('node:test');
const ts = require('typescript');

require.extensions['.ts'] = (loadedModule, file) => {
  loadedModule._compile(
    ts.transpileModule(fs.readFileSync(file, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    }).outputText,
    file
  );
};

// Mock léger de react-native pour charger lib/keyboard.ts en Node sans bridge natif
const origLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'react-native') {
    return { Keyboard: { addListener: () => ({ remove() {} }) }, Platform: { OS: 'android' } };
  }
  return origLoad.call(this, request, parent, isMain);
};
const { computeKeyboardOverlap } = require('../lib/keyboard.ts');
Module._load = origLoad;

const {
  saveOfflineSession,
  loadOfflineSession,
  clearOfflineSession,
  isUnauthorizedSessionError,
} = require('../lib/offline-session.ts');

const {
  DEFAULT_BIBLE_PASSAGE,
  loadBiblePosition,
  saveBiblePosition,
} = require('../lib/bible-library.ts');

test('computeKeyboardOverlap pads only when container overlaps software keyboard', () => {
  // Edge-to-edge / Modal non redimensionné : bas écran 800, clavier à 480 => 320px
  assert.equal(computeKeyboardOverlap(800, 480), 320);
  assert.equal(computeKeyboardOverlap(800.2, 480), 321);

  // Fenêtre déjà redimensionnée par l'OS : bas écran 480 <= clavier à 480 => 0
  assert.equal(computeKeyboardOverlap(480, 480), 0);
  assert.equal(computeKeyboardOverlap(460, 480), 0);

  // Valeurs invalides / clavier fermé
  assert.equal(computeKeyboardOverlap(800, 0), 0);
  assert.equal(computeKeyboardOverlap(Number.NaN, 480), 0);
});

test('all text-input screens use KeyboardAvoidingContainer and HomeScreen hides BottomNav while typing', () => {
  for (const file of [
    '../components/GroupsScreen.tsx',
    '../components/CantiquesTab.tsx',
    '../components/BibleScreen.tsx',
    '../components/BibleSearch.tsx',
    '../components/CountryPickerModal.tsx',
    '../components/AuthFlow.tsx',
  ]) {
    const src = fs.readFileSync(path.join(__dirname, file), 'utf8');
    assert.ok(src.includes('<KeyboardAvoidingContainer'), `${file} must use KeyboardAvoidingContainer`);
  }

  const groupsSrc = fs.readFileSync(path.join(__dirname, '../components/GroupsScreen.tsx'), 'utf8');
  assert.ok(groupsSrc.includes('scrollToEnd'), 'GroupsScreen chat must scroll to latest message on keyboard show');

  const cantiquesSrc = fs.readFileSync(path.join(__dirname, '../components/CantiquesTab.tsx'), 'utf8');
  assert.ok(cantiquesSrc.includes('ListHeaderComponent={listHeader}'), 'CantiquesTab must keep header/search/filters inside scrollable FlatList');
  assert.ok(cantiquesSrc.includes('scrollToOffset'), 'CantiquesTab must scroll search box above keyboard on focus');

  const homeSrc = fs.readFileSync(path.join(__dirname, '../components/HomeScreen.tsx'), 'utf8');
  assert.ok(homeSrc.includes('keyboardVisible'), 'HomeScreen must hide BottomNav when keyboardVisible is true');
});

test('offline session snapshot restores profile offline and clears only on sign-out or 401', async () => {
  await clearOfflineSession();
  assert.equal(await loadOfflineSession(), null);

  const sampleSnapshot = {
    user: { id: 'user-42', name: 'Paul', email: 'paul@example.org', emailVerified: true },
    profile: {
      phone: '+237 600000000',
      country: 'Cameroun',
      city: 'Douala',
      church: 'Assemblée',
      noChurch: false,
      interests: ['Prière'],
      period: 'Aujourd’hui',
      requestedGroups: [],
      breakfastNotifications: true,
      communityNotifications: true,
      onboardingStep: 4,
      onboardingCompleted: true,
      photo: null,
    },
    savedAt: '2026-12-14T10:00:00.000Z',
  };

  await saveOfflineSession(sampleSnapshot);
  const restored = await loadOfflineSession();
  assert.deepEqual(restored, sampleSnapshot);

  // Erreurs réseau / 503 ne doivent PAS déconnecter
  assert.equal(isUnauthorizedSessionError(new Error('Impossible de joindre le service.')), false);
  assert.equal(isUnauthorizedSessionError({ status: 503, message: 'Temporairement inaccessible' }), false);

  // Seule une vraie erreur d'authentification 401 / INVALID_SESSION doit invalider
  assert.equal(isUnauthorizedSessionError({ status: 401 }), true);
  assert.equal(isUnauthorizedSessionError({ code: 'INVALID_SESSION' }), true);
  assert.equal(isUnauthorizedSessionError({ message: 'Votre session a expiré. Reconnectez-vous.' }), true);

  await clearOfflineSession();
  assert.equal(await loadOfflineSession(), null);

  const authClientSrc = fs.readFileSync(path.join(__dirname, '../lib/auth-client.ts'), 'utf8');
  assert.ok(!authClientSrc.includes('disableCache: true'), 'auth-client must keep Expo SecureStore session cache enabled');
});

test('Bible starts on Genese 1 for a new user and saves/reloads last opened book & chapter', async () => {
  assert.deepEqual(DEFAULT_BIBLE_PASSAGE, { bookId: 'genese', chapter: 1 });

  const bibleSrc = fs.readFileSync(path.join(__dirname, '../components/BibleScreen.tsx'), 'utf8');
  assert.ok(bibleSrc.includes('const DEFAULT_PASSAGE: BiblePassage = DEFAULT_BIBLE_PASSAGE'), 'BibleScreen must default to Genese 1');

  const newUserId = `fresh-user-${Date.now()}`;
  assert.equal(await loadBiblePosition(newUserId), undefined);

  await saveBiblePosition(newUserId, { bookId: 'psaumes', chapter: 23 });
  assert.deepEqual(await loadBiblePosition(newUserId), { bookId: 'psaumes', chapter: 23 });
});
