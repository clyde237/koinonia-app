const assert = require('node:assert/strict');
const fs = require('node:fs');
const Module = require('node:module');
const path = require('node:path');
const { test } = require('node:test');
const ts = require('typescript');
const vm = require('node:vm');

for (const ext of ['.ts', '.tsx']) {
  if (!require.extensions[ext]) {
    require.extensions[ext] = (loadedModule, file) => {
      loadedModule._compile(
        ts.transpileModule(fs.readFileSync(file, 'utf8'), {
          compilerOptions: {
            module: ts.ModuleKind.CommonJS,
            target: ts.ScriptTarget.ES2022,
            esModuleInterop: true,
            jsx: ts.JsxEmit.ReactJSX,
            jsxImportSource: 'react',
          },
        }).outputText,
        file,
      );
    };
  }
}

function compileTs(file, jsxMode = ts.JsxEmit.ReactJSX) {
  return ts.transpileModule(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
      jsx: jsxMode,
      jsxImportSource: 'react',
    },
  }).outputText;
}

function evaluateModule(code, resolver) {
  const mod = { exports: {} };
  vm.runInNewContext(code, {
    exports: mod.exports,
    module: mod,
    require: resolver,
    __filename: path.join(__dirname, '..', 'components/AvatarMenuPopover.tsx'),
    __dirname: path.join(__dirname, '..', 'components'),
  });
  return mod.exports;
}

function jsx(type, props, key) {
  return { type, props: props ?? {}, key };
}

function findNodes(tree, predicate) {
  if (!tree || typeof tree !== 'object') return [];
  if (Array.isArray(tree)) return tree.flatMap(n => findNodes(n, predicate));
  const own = predicate(tree) ? [tree] : [];
  return [...own, ...findNodes(tree.props?.children, predicate)];
}

test('computeAvatarMenuPlacement anchors below avatar and stays strictly within screen bounds on narrow phones', () => {
  const { computeAvatarMenuPlacement } = evaluateModule(
    compileTs('lib/avatar-menu-layout.ts', ts.JsxEmit.None),
    require,
  );

  // Petit écran 320×568 : menu ancré sous l'avatar sans débordement à gauche ni à droite
  const small = computeAvatarMenuPlacement({
    anchor: { x: 256, y: 40, width: 48, height: 48 },
    windowWidth: 320,
    windowHeight: 568,
    insets: { top: 24, bottom: 16, left: 0, right: 0 },
  });
  assert.ok(small.left >= 12);
  assert.ok(small.left + small.width <= 320 - 12);
  assert.equal(small.top, 40 + 48 + 8);
  assert.equal(small.transformOriginY, 'top');

  // Tablette 768×1024 avec marges sûres
  const tablet = computeAvatarMenuPlacement({
    anchor: { x: 690, y: 36, width: 48, height: 48 },
    windowWidth: 768,
    windowHeight: 1024,
    insets: { top: 20, bottom: 20, left: 10, right: 10 },
  });
  assert.ok(tablet.left + tablet.width <= 768 - 10 - 12);
  assert.equal(tablet.width, 304);

  // Ancrage proche du bas : bascule au-dessus sans déborder
  const bottomAnchored = computeAvatarMenuPlacement({
    anchor: { x: 250, y: 500, width: 48, height: 48 },
    windowWidth: 360,
    windowHeight: 568,
    insets: { top: 24, bottom: 24, left: 0, right: 0 },
  });
  assert.equal(bottomAnchored.transformOriginY, 'bottom');
  assert.ok(bottomAnchored.top >= 24 + 12);
});

test('AvatarMenuPopover renders Notifications, FR|EN, and Theme in order, updates state without closing on prefs, and closes on Notifications / outside / back', () => {
  let currentLocale = 'fr';
  let currentMode = 'system';
  let notifOpened = 0;
  let closed = 0;

  const fr = require('../lib/locales/fr.json');
  const en = require('../lib/locales/en.json');
  const translate = (key, params = {}) => {
    const dict = currentLocale === 'en' ? en : fr;
    const raw = key.split('.').reduce((acc, part) => acc?.[part], dict);
    if (typeof raw !== 'string') return key;
    return raw.replace(/\{\{(\w+)\}\}/g, (_, k) => String(params[k] ?? ''));
  };

  const theme = require('../lib/theme.ts');
  const layout = require('../lib/avatar-menu-layout.ts');
  const code = compileTs('components/AvatarMenuPopover.tsx');

  const { AvatarMenuPopover } = evaluateModule(code, (id) => {
    if (id === 'react') {
      return {
        default: { createElement: jsx },
        useMemo: fn => fn(),
        useState: init => [typeof init === 'function' ? init() : init, () => {}],
        useRef: val => ({ current: val }),
        useEffect: () => {},
      };
    }
    if (id === 'react/jsx-runtime') return { jsx, jsxs: jsx };
    if (id === 'react-native') {
      return {
        View: 'View',
        Text: 'Text',
        Pressable: 'Pressable',
        Modal: 'Modal',
        Animated: {
          Value: function () {
            return { setValue() {}, interpolate: () => 0 };
          },
          timing: () => ({ start(cb) { cb?.({ finished: true }); } }),
          View: 'AnimatedView',
        },
        Easing: { out: fn => fn, in: fn => fn, cubic: v => v },
        AccessibilityInfo: { isReduceMotionEnabled: async () => true },
        StyleSheet: {
          create: s => s,
          absoluteFillObject: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
        },
        useWindowDimensions: () => ({ width: 320, height: 640 }),
      };
    }
    if (id === 'react-native-safe-area-context') return { useSafeAreaInsets: () => ({ top: 20, bottom: 16, left: 0, right: 0 }) };
    if (id === 'lucide-react-native') return new Proxy({}, { get: (_, icon) => icon });
    if (id === '../lib/avatar-menu-layout') return layout;
    if (id === '../lib/i18n') return { formatLocalizedNumber: (n, loc) => new Intl.NumberFormat(loc === 'en' ? 'en-US' : 'fr-FR').format(n) };
    if (id === '../lib/LanguageContext') return { useLanguage: () => ({ locale: currentLocale, setLocale: next => { currentLocale = next; }, t: translate }) };
    if (id === '../lib/theme') return theme;
    if (id === '../lib/ThemeContext') return { useTheme: () => ({ colors: theme.lightTheme, isDark: false, mode: currentMode, setMode: m => { currentMode = m; } }) };
    return require(id);
  });

  const tree = AvatarMenuPopover({
    visible: true,
    anchor: { x: 256, y: 36, width: 48, height: 48 },
    unreadNotifCount: 1200,
    onClose: () => { closed += 1; },
    onOpenNotifications: () => { notifOpened += 1; },
  });

  const modal = tree;
  assert.equal(modal.type, 'Modal');
  assert.equal(typeof modal.props.onRequestClose, 'function');

  // Ordre du contenu dans la carte : Notifications -> Séparateur -> Langue -> Séparateur -> Thème
  const card = findNodes(modal, n => n.type === 'AnimatedView')[0];
  assert.equal(card.props.accessibilityLabel, 'Menu du compte');
  assert.equal(card.props.accessibilityViewIsModal, true);

  const pressables = findNodes(card, n => n.type === 'Pressable');
  // [0]: Notifications, [1]: FR, [2]: EN, [3]: Clair, [4]: Sombre, [5]: Système
  assert.equal(pressables.length, 6);
  assert.match(pressables[0].props.accessibilityLabel, /Notifications, 1200 non lues/);

  // Le compteur suit le formatage localisé (1 200 en FR)
  const badgeTexts = findNodes(pressables[0], n => n.type === 'Text').map(t => t.props.children);
  assert.ok(badgeTexts.some(txt => /1[\s\u00a0\u202f]200/.test(String(txt))));

  // Langue FR active par défaut, EN inactif
  assert.equal(pressables[1].props.accessibilityState.selected, true);
  assert.equal(pressables[2].props.accessibilityState.selected, false);

  // Thème Système actif par défaut
  assert.equal(pressables[3].props.accessibilityState.selected, false);
  assert.equal(pressables[4].props.accessibilityState.selected, false);
  assert.equal(pressables[5].props.accessibilityState.selected, true);

  // Changer la langue ou le thème NE ferme PAS le menu
  pressables[2].props.onPress();
  assert.equal(currentLocale, 'en');
  assert.equal(closed, 0);

  pressables[4].props.onPress();
  assert.equal(currentMode, 'dark');
  assert.equal(closed, 0);

  // Ouvrir les notifications ferme le menu et déclenche le callback
  pressables[0].props.onPress();
  assert.equal(notifOpened, 1);
  assert.equal(closed, 1);

  // Bouton retour Android (onRequestClose) et appui extérieur (backdrop) ferment le menu
  modal.props.onRequestClose();
  assert.equal(closed, 2);

  const backdrop = findNodes(modal, n => n.type === 'Pressable' && n.props.accessibilityLabel === 'Fermer le menu')[0];
  backdrop.props.onPress();
  assert.equal(closed, 3);
});

test('First-launch defaults, localized date formatting, and persistent storage behave deterministically across restarts', async () => {
  const memory = new Map();
  const origLoad = Module._load;
  Module._load = function (request, parent, isMain) {
    if (request === 'expo-secure-store') {
      return {
        getItemAsync: async k => memory.get(k) ?? null,
        setItemAsync: async (k, v) => { memory.set(k, v); },
      };
    }
    if (request === 'expo-localization') {
      return { getLocales: () => [{ languageCode: 'es' }] };
    }
    if (request === 'react-native') {
      return {
        useColorScheme: () => 'light',
      };
    }
    return origLoad.call(this, request, parent, isMain);
  };

  try {
    const i18nMod = require('../lib/i18n.ts');
    assert.equal(i18nMod.normalizeLocale('en-US'), 'en');
    assert.equal(i18nMod.normalizeLocale('fr-CM'), 'fr');
    // Langue non prise en charge -> français par défaut
    assert.equal(i18nMod.detectSystemLocale(), 'fr');

    const { hydrateThemePreference, saveTheme, getSavedTheme } = require('../lib/ThemeContext.tsx');
    const { hydrateLocalePreference, saveLocale, getSavedLocale } = require('../lib/LanguageContext.tsx');
    const eventsApi = require('../lib/events-api.ts');

    // Premier lancement : thème Système par défaut et langue système (fr)
    assert.equal(await hydrateThemePreference(), 'system');
    assert.equal(await hydrateLocalePreference(), 'fr');

    // Sauvegarde locale puis restauration après "fermeture complète" (hydratation fraîche)
    await saveTheme('dark');
    await saveLocale('en');
    assert.equal(await getSavedTheme(), 'dark');
    assert.equal(await getSavedLocale(), 'en');
    assert.equal(await hydrateThemePreference(), 'dark');
    assert.equal(await hydrateLocalePreference(), 'en');

    // Les dates suivent la langue active (en-US après changement en 'en')
    const shortEn = eventsApi.formatEventShortDate('2026-12-25');
    assert.match(shortEn, /Dec|25/);
    assert.match(i18nMod.formatLocalizedNumber(1234, 'en'), /1,234/);
  } finally {
    Module._load = origLoad;
  }
});
