const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const ts = require('typescript');

if (!require.extensions['.ts']) {
  require.extensions['.ts'] = (loadedModule, file) => {
    loadedModule._compile(
      ts.transpileModule(fs.readFileSync(file, 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
      }).outputText,
      file
    );
  };
}

const {
  BREAKFAST_ALARM_SOUND,
  BREAKFAST_ALARM_VIBRATION_PATTERN,
  BREAKFAST_NOTIFICATION_CHANNEL_ID,
  SEEN_BREAKFAST_EMPTY_MARKER,
  formatPushRegistrationError,
  shouldAnnounceNewBreakfast,
} = require('../lib/breakfast-push-state.ts');

test('app.json and push state share breakfast-publications-v2 channel and bundled alarm WAV', () => {
  const appJson = JSON.parse(fs.readFileSync(path.join(__dirname, '../app.json'), 'utf8'));
  const plugin = (appJson.expo.plugins || []).find(entry => Array.isArray(entry) && entry[0] === 'expo-notifications');

  assert.ok(plugin, 'expo-notifications plugin must be declared in app.json');
  assert.equal(plugin[1].defaultChannel, BREAKFAST_NOTIFICATION_CHANNEL_ID);
  assert.equal(BREAKFAST_NOTIFICATION_CHANNEL_ID, 'breakfast-publications-v2');
  assert.ok(plugin[1].sounds.includes(`./assets/${BREAKFAST_ALARM_SOUND}`));
  assert.ok(fs.existsSync(path.join(__dirname, '../assets', BREAKFAST_ALARM_SOUND)));
  assert.ok(Array.isArray(BREAKFAST_ALARM_VIBRATION_PATTERN) && BREAKFAST_ALARM_VIBRATION_PATTERN.length > 0);
});

test('formatPushRegistrationError surfaces Firebase FCM, Expo projectId, network, and generic errors in French', () => {
  const fcmMsg = formatPushRegistrationError(
    new Error('Default FirebaseApp is not initialized in this process com.clyde237.koinonia. Make sure to initialize Firebase first.')
  );
  assert.match(fcmMsg, /Firebase FCM/i);
  assert.match(fcmMsg, /google-services\.json/i);

  const easMsg = formatPushRegistrationError(new Error('No projectId found in app config'));
  assert.match(easMsg, /identifiant de projet Expo/i);

  const networkMsg = formatPushRegistrationError(new Error('Network request failed'));
  assert.match(networkMsg, /connexion/i);

  const unknownMsg = formatPushRegistrationError(new Error('Quota temporaire atteint'));
  assert.match(unknownMsg, /Quota temporaire atteint/);
});

test('shouldAnnounceNewBreakfast deduplicates initial open, empty catalogues, disabled prefs, and newly published IDs', () => {
  assert.deepEqual(
    shouldAnnounceNewBreakfast({ dailyId: 'bf-1', seenId: null, enabled: true }),
    { announce: false, nextSeenId: 'bf-1' }
  );

  assert.deepEqual(
    shouldAnnounceNewBreakfast({ dailyId: undefined, seenId: null, enabled: true }),
    { announce: false, nextSeenId: SEEN_BREAKFAST_EMPTY_MARKER }
  );

  assert.deepEqual(
    shouldAnnounceNewBreakfast({ dailyId: 'bf-1', seenId: 'bf-1', enabled: true }),
    { announce: false, nextSeenId: 'bf-1' }
  );

  assert.deepEqual(
    shouldAnnounceNewBreakfast({ dailyId: 'bf-2', seenId: 'bf-1', enabled: true }),
    { announce: true, nextSeenId: 'bf-2' }
  );

  assert.deepEqual(
    shouldAnnounceNewBreakfast({ dailyId: 'bf-2', seenId: SEEN_BREAKFAST_EMPTY_MARKER, enabled: true }),
    { announce: true, nextSeenId: 'bf-2' }
  );

  assert.deepEqual(
    shouldAnnounceNewBreakfast({ dailyId: 'bf-2', seenId: 'bf-1', enabled: false }),
    { announce: false, nextSeenId: 'bf-2' }
  );
});
