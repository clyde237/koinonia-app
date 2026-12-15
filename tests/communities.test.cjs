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
  fetchCommunityMessages,
  loadCommunities,
  requestJoinCommunity,
  resolveCommunityPalette,
  sendCommunityMessage,
} = require('../lib/communities-api.ts');

function mockEnvironment(t) {
  const originalLoad = Module._load;
  const previousApi = process.env.EXPO_PUBLIC_API_URL;
  process.env.EXPO_PUBLIC_API_URL = 'https://example.test';
  t.after(() => {
    if (previousApi === undefined) delete process.env.EXPO_PUBLIC_API_URL;
    else process.env.EXPO_PUBLIC_API_URL = previousApi;
  });

  const store = new Map();
  const uploads = [];
  const fsMock = {
    documentDirectory: 'file:///documents/',
    FileSystemUploadType: { BINARY_CONTENT: 0, MULTIPART: 1 },
    async readAsStringAsync(uri) {
      if (!store.has(uri)) throw new Error('ENOENT');
      return store.get(uri);
    },
    async writeAsStringAsync(uri, content) {
      store.set(uri, content);
    },
    async uploadAsync(url, fileUri, options) {
      uploads.push({ url, fileUri, options });
      return {
        status: 201,
        headers: {},
        mimeType: 'application/json',
        body: JSON.stringify({
          item: {
            id: 'v1',
            communityId: 'intercession',
            senderName: 'Élise',
            senderRole: 'moderator',
            avatarInitials: 'É',
            body: 'Message vocal',
            audioUrl: '/api/communities/intercession/messages/v1/audio',
            audioDurationMs: Number(options?.parameters?.durationMs ?? 4200),
            createdAt: new Date().toISOString(),
            timeLabel: '12:00',
            isMe: true,
          },
        }),
      };
    },
  };

  t.mock.method(Module, '_load', function (specifier, ...args) {
    if (specifier === 'expo-file-system/legacy') return fsMock;
    if (specifier.endsWith('/auth-client') || specifier === './auth-client') {
      return { getAccessToken: async () => 'mobile-jwt' };
    }
    return originalLoad.call(this, specifier, ...args);
  });

  return { store, uploads, fsMock };
}

test('koinonia-app contains zero demo communities and relies strictly on Neon API / synced cache', async t => {
  mockEnvironment(t);

  // Vérifie qu'aucune donnée de démo codée en dur ne subsiste
  const homeDataSrc = fs.readFileSync(path.join(__dirname, '../data/home.ts'), 'utf8');
  const communitiesDataSrc = fs.readFileSync(path.join(__dirname, '../data/communities.ts'), 'utf8');
  const authFlowSrc = fs.readFileSync(path.join(__dirname, '../components/AuthFlow.tsx'), 'utf8');
  assert.ok(!homeDataSrc.includes('homeCommunities'));
  assert.ok(!communitiesDataSrc.includes('initialCommunities'));
  assert.ok(!authFlowSrc.includes("id: 'matin'"));

  // Base vide -> retourne [] sans aucune communauté fictive
  t.mock.method(globalThis, 'fetch', async () => Response.json([]));
  assert.deepEqual(await loadCommunities(), []);

  // Une communauté réelle créée en BDD -> récupérée et mise en cache hors-ligne
  const liveCommunity = {
    id: 'intercession',
    name: 'Intercession Matinale',
    description: 'Prière à 5h30.',
    category: 'Prière',
    color: 'mint',
    readOnly: false,
    membersCount: 12,
    adminName: 'Pasteur Test',
    myStatus: 'none',
    myRole: null,
    notificationsEnabled: true,
    unreadCount: 0,
  };
  t.mock.method(globalThis, 'fetch', async () => Response.json([liveCommunity]));
  const loaded = await loadCommunities();
  assert.equal(loaded.length, 1);
  assert.equal(loaded[0].id, 'intercession');

  // Hors ligne -> retrouve uniquement la donnée réelle synchronisée
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('offline'); });
  const offline = await loadCommunities();
  assert.equal(offline.length, 1);
  assert.equal(offline[0].name, 'Intercession Matinale');
});

test('mobile community join requests approval, and chat sends/loads messages via API', async t => {
  mockEnvironment(t);
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    calls.push({ url, method: init?.method ?? 'GET', headers: init?.headers });
    if (url.endsWith('/join')) return Response.json({ communityId: 'intercession', status: 'pending' }, { status: 201 });
    if (url.endsWith('/messages') && init?.method === 'POST') {
      return Response.json({
        item: {
          id: 'msg-1',
          communityId: 'intercession',
          senderName: 'Élise',
          senderRole: 'member',
          avatarInitials: 'É',
          body: 'Amen !',
          createdAt: new Date().toISOString(),
          timeLabel: '11:20',
          isMe: true,
        },
      }, { status: 201 });
    }
    if (url.endsWith('/messages')) {
      return Response.json([]);
    }
    return Response.json([]);
  });

  const joinStatus = await requestJoinCommunity('intercession');
  assert.equal(joinStatus, 'pending');
  assert.equal(calls[0].headers['X-Koinonia-Client'], 'mobile');

  const sent = await sendCommunityMessage('intercession', 'Amen !');
  assert.equal(sent.body, 'Amen !');
  assert.deepEqual(await fetchCommunityMessages('intercession'), []);
});

test('community photoUrl resolves against API base URL and palette supports presets and hex colors', async t => {
  mockEnvironment(t);

  const photoCommunity = {
    id: 'jeunes',
    name: 'Jeunes Adultes',
    description: 'Partage hebdomadaire.',
    category: 'Jeunesse',
    color: '#4F46E5',
    photoUrl: '/api/communities/jeunes/photo?v=3',
    readOnly: false,
    membersCount: 8,
    adminName: 'Pasteur Marc',
    myStatus: 'member',
    myRole: 'member',
    notificationsEnabled: true,
    unreadCount: 0,
  };

  t.mock.method(globalThis, 'fetch', async () => Response.json([photoCommunity]));
  const online = await loadCommunities();
  assert.equal(online[0].photoUrl, 'https://example.test/api/communities/jeunes/photo?v=3');

  t.mock.method(globalThis, 'fetch', async () => { throw new Error('offline'); });
  const offline = await loadCommunities();
  assert.equal(offline[0].photoUrl, 'https://example.test/api/communities/jeunes/photo?v=3');

  const rose = resolveCommunityPalette('rose');
  assert.equal(rose.accent, '#BE185D');

  const custom = resolveCommunityPalette('#4F46E5');
  assert.equal(custom.accent, '#4F46E5');
  assert.equal(custom.lightBg, 'rgba(79, 70, 229, 0.16)');
  assert.equal(custom.darkBg, 'rgba(79, 70, 229, 0.28)');

  const fallback = resolveCommunityPalette('unknown');
  assert.equal(fallback.accent, '#1F6E5D');
});

test('mobile moderator actions, voice upload URL decoration, and optimistic message merging work cleanly', async t => {
  const { uploads, fsMock } = mockEnvironment(t);
  const {
    CommunityApiError,
    mergeCommunityMessages,
    sendCommunityVoiceMessage,
    deleteCommunityMessage,
    pinCommunityMessage,
    fetchCommunityMembersForModerator,
    moderateCommunityMember,
    setCommunityReadOnly,
  } = require('../lib/communities-api.ts');

  const pendingItem = {
    id: 'temp-1',
    communityId: 'intercession',
    senderName: 'Moi',
    senderRole: 'moderator',
    avatarInitials: 'M',
    body: 'En cours',
    createdAt: new Date().toISOString(),
    timeLabel: 'Envoi…',
    isMe: true,
    pending: true,
  };
  const serverItem = { ...pendingItem, id: 'srv-1', body: 'Ancien', pending: false };
  const merged = mergeCommunityMessages([serverItem, pendingItem], [serverItem]);
  assert.equal(merged.length, 2);
  assert.equal(merged[1].id, 'temp-1');

  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    calls.push({ url, method: init?.method ?? 'GET' });
    if (url.endsWith('/voice')) {
      return Response.json({
        item: {
          id: 'v1',
          communityId: 'intercession',
          senderName: 'Élise',
          senderRole: 'moderator',
          avatarInitials: 'É',
          body: 'Message vocal',
          audioUrl: '/api/communities/intercession/messages/v1/audio',
          audioDurationMs: 4200,
          createdAt: new Date().toISOString(),
          timeLabel: '12:00',
          isMe: true,
        },
      }, { status: 201 });
    }
    if (url.endsWith('/pin')) {
      return Response.json({
        item: {
          id: 'v1',
          communityId: 'intercession',
          senderName: 'Élise',
          senderRole: 'moderator',
          avatarInitials: 'É',
          body: 'Message vocal',
          pinnedAt: '2026-12-14T12:00:00.000Z',
          createdAt: new Date().toISOString(),
          timeLabel: '12:00',
        },
      });
    }
    if (url.endsWith('/members') && (init?.method ?? 'GET') === 'GET') {
      return Response.json({
        readOnly: false,
        members: [{ userId: 'u2', displayName: 'Samuel', status: 'pending', role: 'member', createdAt: new Date().toISOString() }],
      });
    }
    if (url.includes('/members/u2')) {
      return Response.json({
        item: { userId: 'u2', displayName: 'Samuel', status: 'member', role: 'member', createdAt: new Date().toISOString() },
      });
    }
    if (url.endsWith('/settings')) {
      return Response.json({ readOnly: true });
    }
    if (init?.method === 'DELETE') {
      return Response.json({ deleted: true });
    }
    return Response.json({});
  });

  const voice = await sendCommunityVoiceMessage('intercession', '/data/user/0/host.exp.exponent/cache/Audio/vocal.m4a', 4200);
  assert.equal(voice.audioUrl, 'https://example.test/api/communities/intercession/messages/v1/audio');
  assert.equal(voice.audioDurationMs, 4200);
  assert.equal(uploads.length, 1);
  assert.equal(uploads[0].url, 'https://example.test/api/communities/intercession/voice');
  assert.equal(uploads[0].fileUri, 'file:///data/user/0/host.exp.exponent/cache/Audio/vocal.m4a');
  assert.equal(uploads[0].options.fieldName, 'audio');
  assert.equal(uploads[0].options.mimeType, 'audio/mp4');
  assert.equal(uploads[0].options.uploadType, 1);
  assert.equal(uploads[0].options.parameters.durationMs, '4200');
  assert.equal(uploads[0].options.headers['X-Koinonia-Client'], 'mobile');

  // Erreur HTTP serveur propagée proprement au lieu d'être masquée
  const origUpload = fsMock.uploadAsync;
  fsMock.uploadAsync = async () => ({
    status: 413,
    headers: {},
    mimeType: 'application/json',
    body: JSON.stringify({ error: 'Le message vocal dépasse la limite autorisée (10 Mo max).' }),
  });
  await assert.rejects(
    () => sendCommunityVoiceMessage('intercession', 'file:///tmp/vocal.m4a', 4200),
    err => err instanceof CommunityApiError && err.status === 413 && err.message.includes('10 Mo'),
  );
  fsMock.uploadAsync = origUpload;

  const pinned = await pinCommunityMessage('intercession', 'v1', true);
  assert.ok(pinned.pinnedAt);

  const modData = await fetchCommunityMembersForModerator('intercession');
  assert.equal(modData.members[0].status, 'pending');

  const approved = await moderateCommunityMember('intercession', 'u2', 'member');
  assert.equal(approved.status, 'member');

  assert.equal(await setCommunityReadOnly('intercession', true), true);
  await deleteCommunityMessage('intercession', 'v1');
  assert.equal(calls.length, 5);

  const groupsSrc = fs.readFileSync(path.join(__dirname, '../components/GroupsScreen.tsx'), 'utf8');
  assert.ok(groupsSrc.includes('Espace Animateur'), 'GroupsScreen must expose Espace Animateur modal');
  assert.ok(groupsSrc.includes('VoiceMessagePlayer'), 'GroupsScreen must render VoiceMessagePlayer');
});

test('community unread counters, native Android notification sound channel, and tap/preference wiring work cleanly', () => {
  const {
    COMMUNITY_NOTIFICATION_CHANNEL_ID,
    COMMUNITY_NOTIFICATION_SOUND,
    computeCommunityNotificationTargets,
    computeTotalCommunityUnread,
    formatUnreadCountBadge,
  } = require('../lib/community-notifications-state.ts');

  assert.equal(COMMUNITY_NOTIFICATION_CHANNEL_ID, 'community-messages-v1');
  assert.equal(COMMUNITY_NOTIFICATION_SOUND, 'default');
  assert.equal(formatUnreadCountBadge(4), '4');
  assert.equal(formatUnreadCountBadge(128), '99+');

  const initialList = [
    { id: 'priere', name: 'Intercession', myStatus: 'member', notificationsEnabled: true, unreadCount: 3 },
    { id: 'jeunes', name: 'Jeunes', myStatus: 'member', notificationsEnabled: false, unreadCount: 2 },
    { id: 'douala', name: 'Douala', myStatus: 'pending', notificationsEnabled: true, unreadCount: 5 },
  ];
  assert.equal(computeTotalCommunityUnread(initialList), 5);

  const first = computeCommunityNotificationTargets({
    prevUnreadByGroup: null,
    communities: initialList,
    openGroupId: null,
    globalEnabled: true,
  });
  assert.equal(first.targets.length, 0);
  assert.equal(first.nextUnreadByGroup.get('priere'), 3);

  const second = computeCommunityNotificationTargets({
    prevUnreadByGroup: first.nextUnreadByGroup,
    communities: [
      { id: 'priere', name: 'Intercession', myStatus: 'member', notificationsEnabled: true, unreadCount: 5 },
      { id: 'jeunes', name: 'Jeunes', myStatus: 'member', notificationsEnabled: false, unreadCount: 4 },
      { id: 'louange', name: 'Louange', myStatus: 'member', notificationsEnabled: true, unreadCount: 2 },
    ],
    openGroupId: 'louange',
    globalEnabled: true,
  });
  assert.deepEqual(second.targets, [
    { communityId: 'priere', communityName: 'Intercession', newCount: 2, totalUnread: 5 },
  ]);
  assert.equal(second.nextUnreadByGroup.get('louange'), 0);

  const disabled = computeCommunityNotificationTargets({
    prevUnreadByGroup: first.nextUnreadByGroup,
    communities: [
      { id: 'priere', name: 'Intercession', myStatus: 'member', notificationsEnabled: true, unreadCount: 7 },
    ],
    openGroupId: null,
    globalEnabled: false,
  });
  assert.equal(disabled.targets.length, 0);

  const pushSrc = fs.readFileSync(path.join(__dirname, '../lib/breakfast-push.ts'), 'utf8');
  const homeSrc = fs.readFileSync(path.join(__dirname, '../components/HomeScreen.tsx'), 'utf8');
  const bottomNavSrc = fs.readFileSync(path.join(__dirname, '../components/BottomNav.tsx'), 'utf8');
  const settingsSrc = fs.readFileSync(path.join(__dirname, '../components/SettingsScreen.tsx'), 'utf8');
  assert.ok(pushSrc.includes('COMMUNITY_NOTIFICATION_CHANNEL_ID'), 'breakfast-push must configure Android community channel');
  assert.ok(pushSrc.includes('COMMUNITY_NOTIFICATION_SOUND'), 'breakfast-push must use native default notification sound');
  assert.ok(homeSrc.includes('triggerCommunityMessageNotification'), 'HomeScreen must trigger local group notification');
  assert.ok(homeSrc.includes('moreBadgeCount={totalCommunityUnread}'), 'HomeScreen must pass unread count to BottomNav Plus tab');
  assert.ok(bottomNavSrc.includes('tabBadgeText'), 'BottomNav must render unread badge on Plus tab');
  assert.ok(settingsSrc.includes('onCommunityNotificationsChange'), 'SettingsScreen must persist community notification toggle');
});
