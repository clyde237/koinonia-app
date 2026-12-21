const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const i18next = require('i18next');

const rootDir = path.resolve(__dirname, '..');
const fr = JSON.parse(fs.readFileSync(path.join(rootDir, 'lib/locales/fr.json'), 'utf8'));
const en = JSON.parse(fs.readFileSync(path.join(rootDir, 'lib/locales/en.json'), 'utf8'));

function flattenKeys(obj, prefix = '') {
  const keys = [];
  for (const [k, v] of Object.entries(obj)) {
    const next = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      keys.push(...flattenKeys(v, next));
    } else {
      keys.push([next, v]);
    }
  }
  return keys;
}

test('fr.json and en.json have identical non-empty key sets', () => {
  const frEntries = flattenKeys(fr);
  const enEntries = flattenKeys(en);
  const frMap = new Map(frEntries);
  const enMap = new Map(enEntries);

  for (const [key, val] of frEntries) {
    assert.equal(typeof val, 'string', `fr key ${key} must be string`);
    assert.ok(val.trim().length > 0, `fr key ${key} must not be empty`);
    assert.ok(enMap.has(key), `Missing English translation for key: ${key}`);
  }

  for (const [key, val] of enEntries) {
    assert.equal(typeof val, 'string', `en key ${key} must be string`);
    assert.ok(val.trim().length > 0, `en key ${key} must not be empty`);
    assert.ok(frMap.has(key), `Extra English key not in French: ${key}`);
  }
});

test('i18next switches cleanly between fr and en with pluralization and interpolation', async () => {
  const instance = i18next.createInstance();
  await instance.init({
    resources: {
      fr: { translation: fr },
      en: { translation: en },
    },
    lng: 'fr',
    fallbackLng: 'fr',
    interpolation: { escapeValue: false },
  });

  assert.equal(instance.t('nav.home'), 'Accueil');
  assert.equal(instance.t('nav.settings'), 'Réglages');
  assert.equal(instance.t('nav.unread', { count: 1 }), '1 message non lu');
  assert.equal(instance.t('nav.unread', { count: 3 }), '3 messages non lus');

  await instance.changeLanguage('en');
  assert.equal(instance.t('nav.home'), 'Home');
  assert.equal(instance.t('nav.settings'), 'Settings');
  assert.equal(instance.t('nav.unread', { count: 1 }), '1 unread message');
  assert.equal(instance.t('nav.unread', { count: 3 }), '3 unread messages');
  assert.equal(instance.t('auth.onboarding.stepOf', { step: 2 }), 'STEP 2 OF 5');
});

test('App, AuthFlow, and SettingsScreen integrate LanguageProvider and LanguageToggle', () => {
  const appSrc = fs.readFileSync(path.join(rootDir, 'App.tsx'), 'utf8');
  const authSrc = fs.readFileSync(path.join(rootDir, 'components/AuthFlow.tsx'), 'utf8');
  const settingsSrc = fs.readFileSync(path.join(rootDir, 'components/SettingsScreen.tsx'), 'utf8');

  assert.match(appSrc, /<LanguageProvider>/);
  assert.match(authSrc, /<LanguageToggle/);
  assert.match(authSrc, /auth\.preferredLanguage/);
  assert.match(settingsSrc, /<LanguageToggle/);
  assert.match(settingsSrc, /settings\.languageLabel/);
});
