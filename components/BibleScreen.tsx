/** @jsxImportSource react */
import React, { useState, useMemo, useRef, useEffect, type ComponentRef } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Alert,
  BackHandler,
  Clipboard,
  Modal,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ArrowLeft,
  BookOpen,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Highlighter,
  Music,
  Search,
  Share2,
  X,
} from 'lucide-react-native';
import {
  BIBLE_BOOKS,
  BIBLE_VERSIONS,
  DEFAULT_BIBLE_VERSION,
  adjacentChapter,
  formatBibleReference,
  getBibleBook,
  getChapterVerses,
  getLocalizedBibleBook,
  normalizeBibleText,
  type BibleBook,
  type BiblePassage,
  type BibleVerse,
  type BibleVersionId,
  type Testament,
} from '../data/bible';
import { DEFAULT_BIBLE_PASSAGE, loadBibleHighlights, loadBiblePosition, saveBibleHighlights, saveBiblePosition } from '../lib/bible-library';
import { type Cantique } from '../data/cantiques';
import { controls, fonts, type ThemeColors } from '../lib/theme';
import { strongChapter } from '../lib/bible-strong';
import { StrongSheet, type StrongSelection } from './StrongSheet';
import { useTheme } from '../lib/ThemeContext';
import { useLanguage } from '../lib/LanguageContext';
import { AppHeader } from './AppHeader';
import { BibleSearch } from './BibleSearch';
import { CantiquesTab } from './CantiquesTab';
import { FiligraneWatermark } from './FiligraneWatermark';
import { KeyboardAvoidingContainer } from './KeyboardAvoidingContainer';

export type FontSizeMode = 'small' | 'medium' | 'large' | 'xlarge';

export const BIBLE_FONT_SIZES: Record<FontSizeMode, { text: number; line: number; label: string }> = {
  small: { text: 15, line: 24, label: '15px' },
  medium: { text: 17, line: 27, label: '17px' },
  large: { text: 19, line: 30, label: '19px' },
  xlarge: { text: 22, line: 34, label: '22px' },
};

type Props = {
  onBack?: () => void;
  onOpenProfile?: () => void;
  onOpenNotifications?: () => void;
  unreadNotifCount?: number;
  readerId?: string;
  initialPassage?: BiblePassage;
  navHeight?: number;
  fontSizeMode?: FontSizeMode;
  version?: BibleVersionId;
  onChangeVersion?: (version: BibleVersionId) => void;
  onDetailOpenChange?: (open: boolean) => void;
};

const DEFAULT_PASSAGE: BiblePassage = DEFAULT_BIBLE_PASSAGE;
const verseActionsGap = 6;

type LoadedChapter = {
  key: string;
  verses: BibleVerse[];
};

export function BibleScreen({
  onBack,
  onOpenProfile,
  onOpenNotifications,
  unreadNotifCount,
  readerId = 'default_reader',
  initialPassage,
  navHeight = 80,
  fontSizeMode = 'medium',
  version,
  onChangeVersion,
  onDetailOpenChange,
}: Props) {
  const { isDark, colors: c, toggleTheme } = useTheme();
  const { t, locale } = useLanguage();
  const s = useMemo(() => createBibleStyles(c, isDark), [c, isDark]);
  const [localVersion, setLocalVersion] = useState<BibleVersionId>(DEFAULT_BIBLE_VERSION);
  const activeVersion: BibleVersionId = version ?? localVersion ?? DEFAULT_BIBLE_VERSION;
  const handleVersionChange = (next: BibleVersionId) => {
    setLocalVersion(next);
    onChangeVersion?.(next);
  };
  const { width, fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const compact = width < 370;
  const gutter = compact ? 16 : 20;

  const [activeTab, setActiveTab] = useState<'bible' | 'cantiques'>('bible');
  const [selectedCantique, setSelectedCantique] = useState<Cantique | null>(null);
  const [passage, setPassage] = useState<BiblePassage | undefined>(initialPassage);
  const [loadedChapter, setLoadedChapter] = useState<LoadedChapter>();
  const [failedChapter, setFailedChapter] = useState<string>();
  const [retry, setRetry] = useState(0);

  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const [pickerTestament, setPickerTestament] = useState<Testament>('NT');
  const [pickerSearch, setPickerSearch] = useState('');
  const [stepInPicker, setStepInPicker] = useState<'book' | 'chapter'>('book');
  const [tempBookForChapter, setTempBookForChapter] = useState<BibleBook>();
  const [isSearchVisible, setIsSearchVisible] = useState(false);

  const [selectedVerses, setSelectedVerses] = useState<number[]>([]);
  const [highlights, setHighlights] = useState<ReadonlySet<number>>(new Set());
  const [savingHighlights, setSavingHighlights] = useState(false);
  const [notice, setNotice] = useState<string>();
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const targetVerseRef = useRef<ComponentRef<typeof View>>(null);
  const verseActionsRef = useRef<ComponentRef<typeof View>>(null);
  const readingViewport = useRef({ offset: 0, height: 0 });
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const mounted = useRef(true);
  const savingRef = useRef(false);
  const scrollTarget = useRef<number | undefined>(initialPassage?.verse);

  const rawCurrentBook = getBibleBook(passage?.bookId ?? DEFAULT_PASSAGE.bookId)!;
  const currentBook = useMemo(() => getLocalizedBibleBook(rawCurrentBook, activeVersion), [rawCurrentBook, activeVersion]);
  const selectedBookId = currentBook.id;
  const selectedChapter = Math.min(passage?.chapter ?? DEFAULT_PASSAGE.chapter, currentBook.chaptersCount);
  const chapterKey = `${activeVersion}:${selectedBookId}:${selectedChapter}`;
  const activeChapter = loadedChapter?.key === chapterKey ? loadedChapter : undefined;
  const [showStrong, setShowStrong] = useState(false);
  const [strongSelection, setStrongSelection] = useState<StrongSelection>();
  const strongVerses = useMemo(() => showStrong && activeChapter
    ? strongChapter(currentBook, selectedChapter, activeVersion, activeChapter.verses)
    : undefined, [showStrong, activeChapter, currentBook, selectedChapter, activeVersion]);
  const previousPassage = passage && adjacentChapter({ ...passage, chapter: selectedChapter }, -1, activeVersion);
  const nextPassage = passage && adjacentChapter({ ...passage, chapter: selectedChapter }, 1, activeVersion);
  const currentChapterRef = useRef(chapterKey);
  currentChapterRef.current = chapterKey;

  useEffect(() => {
    if (initialPassage) return;
    let active = true;
    loadBiblePosition(readerId).catch(() => undefined).then(saved => {
      if (active) setPassage(saved ?? DEFAULT_PASSAGE);
    });
    return () => { active = false; };
  }, [readerId, initialPassage]);

  const hasPassage = Boolean(passage);
  useEffect(() => {
    if (!hasPassage) return;
    let active = true;
    setFailedChapter(undefined);

    try {
      const verses = getChapterVerses(selectedBookId, selectedChapter, activeVersion);
      if (!verses || !verses.length) {
        if (active) setFailedChapter(chapterKey);
        return;
      }
      if (active) {
        setLoadedChapter({ key: chapterKey, verses });
      }

      loadBibleHighlights(readerId, selectedBookId, selectedChapter)
        .catch(() => new Set<number>())
        .then(savedHighlights => {
          if (!active) return;
          setHighlights(savedHighlights);
        });

      saveBiblePosition(readerId, { bookId: selectedBookId, chapter: selectedChapter }).catch(() => {});
    } catch {
      if (active) setFailedChapter(chapterKey);
    }

    return () => { active = false; };
  }, [activeVersion, chapterKey, currentBook, hasPassage, readerId, retry, selectedBookId, selectedChapter]);

  const detailOpen = isPickerOpen || isSearchVisible || selectedVerses.length > 0 || (activeTab === 'cantiques' && selectedCantique !== null);
  useEffect(() => {
    onDetailOpenChange?.(detailOpen);
    return () => onDetailOpenChange?.(false);
  }, [detailOpen, onDetailOpenChange]);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; clearTimeout(noticeTimer.current); };
  }, []);

  const goBack = () => {
    if (isSearchVisible) setIsSearchVisible(false);
    else if (selectedVerses.length) setSelectedVerses([]);
    else if (activeTab === 'cantiques' && selectedCantique) setSelectedCantique(null);
    else if (activeTab === 'cantiques') setActiveTab('bible');
    else if (onBack) onBack();
    else return false;
    return true;
  };

  useEffect(() => {
    const handler = BackHandler.addEventListener('hardwareBackPress', goBack);
    return () => handler.remove();
  }, [isSearchVisible, selectedVerses.length, activeTab, selectedCantique, onBack]);

  const openPassage = (target: BiblePassage) => {
    scrollTarget.current = target.verse;
    clearTimeout(noticeTimer.current);
    if (!target.verse) scrollRef.current?.scrollTo({ y: 0, animated: false });
    setPassage(target);
    setActiveTab('bible');
    setSelectedCantique(null);
    setSelectedVerses([]);
    setNotice(undefined);
    setIsSearchVisible(false);
    setIsPickerOpen(false);
  };

  const scrollToTargetVerse = () => {
    const content = scrollRef.current?.getInnerViewRef();
    const verse = scrollTarget.current;
    if (!content || verse === undefined) return;
    targetVerseRef.current?.measureLayout(content, (_x, y) => {
      if (scrollTarget.current !== verse) return;
      scrollTarget.current = undefined;
      scrollRef.current?.scrollTo({ y: Math.max(0, y - 12), animated: false });
    }, () => {});
  };

  const revealVerseActions = () => {
    const scroll = scrollRef.current;
    const content = scroll?.getInnerViewRef();
    const actions = verseActionsRef.current;
    if (!scroll || !content || !actions) return;

    actions.measureLayout(content, (_x, y, _width, height) => {
      if (verseActionsRef.current !== actions || scrollRef.current !== scroll) return;
      const viewport = readingViewport.current;
      const visibleHeight = viewport.height - insets.bottom;
      if (visibleHeight <= 0) return;

      const padding = 8;
      const latestOffset = Math.max(0, y - padding);
      const visibleVerseEnd = y + height + verseActionsGap + 24;
      const earliestOffset = visibleVerseEnd - visibleHeight + padding;
      const offset = Math.min(latestOffset, Math.max(viewport.offset, earliestOffset));
      if (offset !== viewport.offset) scroll.scrollTo({ y: offset, animated: false });
    }, () => {});
  };

  const openPicker = () => {
    setPickerTestament(currentBook.testament);
    setPickerSearch('');
    setStepInPicker('book');
    setTempBookForChapter(currentBook);
    setIsPickerOpen(true);
  };

  const toggleVerseSelection = (number: number) => {
    if (savingRef.current) return;
    setSelectedVerses(previous => previous.includes(number)
      ? previous.filter(verse => verse !== number)
      : [...previous, number]);
  };

  const getSelectedVersesText = () => {
    const verses = activeChapter?.verses.filter(verse => selectedVerses.includes(verse.number));
    if (!verses?.length) return '';
    const text = verses.map(verse => `${verse.number}. ${verse.text}`).join('\n');
    const reference = formatBibleReference(currentBook, selectedChapter, verses.map(verse => verse.number), activeVersion);
    return `« ${text} »\n${reference} (${BIBLE_VERSIONS[activeVersion].name})\nKoinonia`;
  };

  const showNotice = (text: string) => {
    clearTimeout(noticeTimer.current);
    setNotice(text);
    AccessibilityInfo.announceForAccessibility(text);
    noticeTimer.current = setTimeout(() => setNotice(undefined), 2500);
  };

  const handleShareSelected = async () => {
    const text = getSelectedVersesText();
    if (!text) return;
    try {
      await Share.share({ message: text });
    } catch {
      Alert.alert('Partage indisponible', 'Veuillez réessayer.');
    }
  };

  const handleCopySelected = () => {
    const text = getSelectedVersesText();
    if (!text) return;
    try {
      Clipboard.setString(text);
      showNotice('Passage copié.');
    } catch {
      Alert.alert('Copie indisponible', 'Veuillez réessayer.');
    }
  };

  const allHighlighted = selectedVerses.every(verse => highlights.has(verse));

  const handleHighlightSelected = async () => {
    if (!selectedVerses.length || savingRef.current) return;
    savingRef.current = true;
    setSavingHighlights(true);
    const next = new Set(highlights);
    for (const verse of selectedVerses) {
      if (allHighlighted) next.delete(verse);
      else next.add(verse);
    }

    try {
      await saveBibleHighlights(readerId, selectedBookId, selectedChapter, next);
      if (mounted.current && currentChapterRef.current === chapterKey) {
        setHighlights(next);
        setSelectedVerses([]);
        showNotice(allHighlighted ? 'Surlignage retiré.' : 'Passage surligné.');
      }
    } catch {
      if (mounted.current) Alert.alert('Surlignage indisponible', 'Veuillez réessayer.');
    } finally {
      savingRef.current = false;
      if (mounted.current) setSavingHighlights(false);
    }
  };

  const booksInPicker = useMemo(() => {
    const search = normalizeBibleText(pickerSearch).replace(/\s+/g, '');
    return BIBLE_BOOKS
      .map(book => ({
        raw: book,
        localized: getLocalizedBibleBook(book, activeVersion),
      }))
      .filter(({ raw, localized }) => search
        ? [raw.name, raw.abbr, raw.nameEn, raw.abbrEn, raw.code]
            .filter((label): label is string => Boolean(label))
            .some(label => normalizeBibleText(label).replace(/\s+/g, '').includes(search))
        : raw.testament === pickerTestament)
      .map(({ localized }) => localized);
  }, [pickerTestament, pickerSearch, activeVersion]);

  const activeFont = BIBLE_FONT_SIZES[fontSizeMode];

  const anchorVerse = selectedVerses.at(-1);
  const verseActions = (
    <View ref={verseActionsRef} collapsable={false} onLayout={revealVerseActions} style={s.selectionBarWrapper}>
      <View style={[s.compactSelectionBar, s.floatingBarShadow]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Copier les versets sélectionnés"
          onPress={handleCopySelected}
          style={({ pressed }) => [s.barIconBtn, pressed && s.pressed]}
        >
          <Copy
            size={21}
            color={isDark ? '#131F33' : '#FFFFFF'}
            strokeWidth={1.8}
          />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Partager les versets sélectionnés"
          onPress={handleShareSelected}
          style={({ pressed }) => [s.barIconBtn, pressed && s.pressed]}
        >
          <Share2
            size={21}
            color={isDark ? '#131F33' : '#FFFFFF'}
            strokeWidth={1.8}
          />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={allHighlighted ? 'Retirer le surlignage' : 'Surligner les versets sélectionnés'}
          accessibilityState={{ busy: savingHighlights, disabled: savingHighlights }}
          disabled={savingHighlights}
          onPress={handleHighlightSelected}
          style={({ pressed }) => [s.barIconBtn, pressed && s.pressed]}
        >
          <Highlighter
            size={21}
            color={
              allHighlighted
                ? (isDark ? '#008276' : '#4EEAD8')
                : (isDark ? '#131F33' : '#FFFFFF')
            }
            strokeWidth={1.8}
          />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Désélectionner tout"
          onPress={() => setSelectedVerses([])}
          style={({ pressed }) => [s.barIconBtn, pressed && s.pressed]}
        >
          <X
            size={21}
            color={isDark ? '#64748B' : '#94A3B8'}
            strokeWidth={1.8}
          />
        </Pressable>
      </View>
    </View>
  );

  return (
    <View style={s.root}>
      <FiligraneWatermark opacity={0.15} />
      {/* Top Header unifié */}
      <AppHeader
        title={t('bible.title')}
        badgeLabel={BIBLE_VERSIONS[activeVersion].shortName}
        onBack={onBack ? goBack : undefined}
        backAccessibilityLabel={isSearchVisible ? t('common.back') : t('common.back')}
        searchAction={activeTab === 'bible' ? {
          active: isSearchVisible,
          onPress: () => { setSelectedVerses([]); setIsSearchVisible(prev => !prev); },
          accessibilityLabel: t('common.search'),
          disabled: !activeChapter,
        } : undefined}
        onOpenNotifications={onOpenNotifications}
        unreadNotifCount={unreadNotifCount}
        style={{ paddingHorizontal: gutter }}
      />

      {/* Main Tabs: « Bible » & « Cantiques » */}
      <View style={[s.tabBarContainer, { paddingHorizontal: gutter }]}>
        <View style={s.tabBar}>
          <Pressable
            accessibilityRole="tab"
            accessibilityLabel={t('bible.tabBible')}
            accessibilityState={{ selected: activeTab === 'bible' }}
            onPress={() => setActiveTab('bible')}
            style={({ pressed }) => [
              s.tabButton,
              activeTab === 'bible' && s.tabButtonActive,
              pressed && s.pressed,
            ]}
          >
            <BookOpen size={17} color={activeTab === 'bible' ? c.action : c.muted} strokeWidth={1.5} />
            <Text style={[s.tabLabel, activeTab === 'bible' && s.tabLabelActive]}>
              {t('bible.tabBible')}
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="tab"
            accessibilityLabel={t('bible.tabHymns')}
            accessibilityState={{ selected: activeTab === 'cantiques' }}
            onPress={() => { setActiveTab('cantiques'); setIsSearchVisible(false); setSelectedVerses([]); }}
            style={({ pressed }) => [
              s.tabButton,
              activeTab === 'cantiques' && s.tabButtonActive,
              pressed && s.pressed,
            ]}
          >
            <Music size={17} color={activeTab === 'cantiques' ? c.action : c.muted} strokeWidth={1.5} />
            <Text style={[s.tabLabel, activeTab === 'cantiques' && s.tabLabelActive]}>
              {t('bible.tabHymns')}
            </Text>
          </Pressable>
        </View>
      </View>

      {activeTab === 'bible' && !isSearchVisible && notice && (
        <View style={[s.toastAlert, { marginHorizontal: gutter }]}>
          <Check size={16} color="white" strokeWidth={2} />
          <Text style={s.toastAlertText}>{notice}</Text>
        </View>
      )}

      {activeTab === 'bible' && isSearchVisible && activeChapter ? (
        <BibleSearch
          book={currentBook}
          chapter={selectedChapter}
          verses={activeChapter.verses}
          version={activeVersion}
          inset={Math.max(insets.bottom, 16)}
          onOpen={openPassage}
        />
      ) : activeTab === 'bible' ? (
        <ScrollView
          ref={scrollRef}
          onLayout={event => { readingViewport.current.height = event.nativeEvent.layout.height; }}
          onScroll={event => { readingViewport.current.offset = Math.max(0, event.nativeEvent.contentOffset.y); }}
          scrollEventThrottle={16}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[
            s.scrollContent,
            { paddingHorizontal: gutter, paddingBottom: navHeight + Math.max(insets.bottom, 16) + 72 },
          ]}
        >
          {/* Version Switcher: LSG / PDV / NKJV */}
          <View
            accessibilityRole="radiogroup"
            accessibilityLabel={t('settings.bibleVersionLabel')}
            style={{
              flexDirection: 'row',
              backgroundColor: isDark ? c.surfaceRaised : '#EAE6DC',
              borderRadius: 14,
              padding: 3,
              gap: 4,
              marginBottom: 12,
            }}
          >
            {(['lsg', 'pdv', 'nkjv'] as const).map(ver => {
              const selected = activeVersion === ver;
              const info = BIBLE_VERSIONS[ver];
              return (
                <Pressable
                  key={ver}
                  accessibilityRole="radio"
                  accessibilityLabel={info.name}
                  accessibilityState={{ checked: selected }}
                  onPress={() => handleVersionChange(ver)}
                  style={({ pressed }) => [
                    {
                      flex: 1,
                      minHeight: 36,
                      borderRadius: 11,
                      alignItems: 'center',
                      justifyContent: 'center',
                      paddingHorizontal: 8,
                    },
                    selected && { backgroundColor: c.action },
                    pressed && s.pressed,
                  ]}
                >
                  <Text
                    numberOfLines={1}
                    style={{
                      fontFamily: selected ? fonts.bold : fonts.medium,
                      fontSize: 12,
                      color: selected ? (isDark ? c.onHeroAction : '#FFFFFF') : c.muted,
                    }}
                  >
                    {info.shortName}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {/* Passage Selector Bar */}
          <View style={[s.selectorCard, s.cardShadow, fontScale > 1.4 && s.selectorCardStacked]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Sélectionner un livre et un chapitre. Actuellement : ${currentBook.name} chapitre ${selectedChapter}`}
              disabled={!passage}
              onPress={openPicker}
              style={({ pressed }) => [s.selectorTrigger, pressed && s.pressed]}
            >
              <View style={s.selectorInfo}>
                <View style={s.testamentBadge}>
                  <Text style={s.testamentBadgeText}>
                    {currentBook.testament === 'AT' ? t('bible.oldTestament') : t('bible.newTestament')}
                  </Text>
                </View>
                <View style={s.bookNameRow}>
                  <Text style={s.selectedBookTitle}>
                    {currentBook.name} <Text style={s.selectedChapterNumber}>{selectedChapter}</Text>
                  </Text>
                  <ChevronDown size={20} color={c.action} strokeWidth={1.5} style={s.dropdownIcon} />
                </View>
              </View>
            </Pressable>

            <View style={[s.quickNavControls, fontScale > 1.4 && s.quickNavControlsStacked]}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Chapitre précédent"
                accessibilityState={{ disabled: !previousPassage }}
                disabled={!previousPassage}
                onPress={() => { if (previousPassage) openPassage(previousPassage); }}
                style={({ pressed }) => [s.navArrowBtn, !previousPassage && s.disabled, pressed && s.pressed]}
              >
                <ChevronLeft size={20} color={c.text} strokeWidth={controls.iconStroke} />
              </Pressable>
              <View style={s.navDivider} />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Chapitre suivant"
                accessibilityState={{ disabled: !nextPassage }}
                disabled={!nextPassage}
                onPress={() => { if (nextPassage) openPassage(nextPassage); }}
                style={({ pressed }) => [s.navArrowBtn, !nextPassage && s.disabled, pressed && s.pressed]}
              >
                <ChevronRight size={20} color={c.text} strokeWidth={controls.iconStroke} />
              </Pressable>
            </View>
          </View>

          {/* Scripture Reading Paper Card */}
          <View style={[s.scriptureCard, s.cardShadow]}>
            {/* Chapter Header */}
            <View style={s.chapterHeadingBox}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <Text style={s.chapterSubheading}>
                    {(currentBook.testament === 'AT' ? t('bible.oldTestament') : t('bible.newTestament')).toUpperCase()}
                  </Text>
                  <Text accessibilityRole="header" textBreakStrategy="balanced" style={s.chapterTitle}>
                    {currentBook.name} {selectedChapter}
                  </Text>
                </View>
                <Pressable
                  accessibilityRole="switch"
                  accessibilityLabel={locale === 'fr' ? 'Numéros Strong' : 'Strong’s numbers'}
                  accessibilityState={{ checked: showStrong }}
                  onPress={() => setShowStrong(value => !value)}
                  style={[s.strongToggle, showStrong && { backgroundColor: c.action }]}
                >
                  <Text style={{ fontFamily: fonts.bold, fontSize: 17, color: showStrong ? c.surface : c.action }}>S#</Text>
                </Pressable>
              </View>
              {showStrong && (
                <Text style={[s.readingHintText, { marginTop: 8 }]}>
                  {locale === 'fr'
                    ? 'Touchez un numéro pour le sens du mot ou S# pour le verset. Les correspondances automatiques sont indicatives.'
                    : 'Tap a number for its meaning or S# for the verse. Automatic word matches are approximate.'}
                </Text>
              )}
            </View>

            {/* Verses Stream */}
            {failedChapter === chapterKey ? (
              <View style={s.emptySearchResult}>
                <Text accessibilityLiveRegion="polite" style={s.emptySearchText}>Ce chapitre est momentanément indisponible.</Text>
                <Pressable accessibilityRole="button" onPress={() => setRetry(value => value + 1)} style={s.resetSearchBtn}>
                  <Text style={s.resetSearchBtnText}>Réessayer</Text>
                </Pressable>
              </View>
            ) : !activeChapter ? (
              <ActivityIndicator color={c.action} accessibilityLabel="Chargement du chapitre" style={s.chapterLoading} />
            ) : (
              <View style={s.versesList}>
                {activeChapter.verses.map(verse => {
                  const strong = strongVerses?.get(verse.number);
                  const isSelected = selectedVerses.includes(verse.number);
                  const isHighlighted = highlights.has(verse.number);
                  const isTarget = passage?.verse === verse.number;
                  return (
                    <View key={`${chapterKey}:${verse.number}`}>
                      {verse.number === anchorVerse && verseActions}
                      <Pressable
                        ref={isTarget ? targetVerseRef : undefined}
                        onLayout={isTarget ? scrollToTargetVerse : undefined}
                        collapsable={!isTarget}
                        accessibilityRole="button"
                        accessibilityLabel={`Verset ${verse.number}${isHighlighted ? ', surligné' : ''}. ${verse.text}`}
                        accessibilityHint={isSelected ? 'Désélectionne le verset' : 'Sélectionne le verset'}
                        accessibilityState={{ selected: isSelected }}
                        onPress={() => toggleVerseSelection(verse.number)}
                        style={({ pressed }) => [
                          s.verseRow,
                          isHighlighted && s.verseRowHighlighted,
                          isTarget && s.verseRowTarget,
                          isSelected && s.verseRowSelected,
                          pressed && !isSelected && !isHighlighted && s.verseRowPressed,
                        ]}
                      >
                        <View style={[s.verseNumberPill, { width: 28 * fontScale }, isSelected && s.verseNumberPillSelected]}>
                          <Text style={[s.verseNumberText, isSelected && s.verseNumberTextSelected]}>
                            {verse.number}
                          </Text>
                        </View>
                        <Text
                          textBreakStrategy="highQuality"
                          lineBreakStrategyIOS="push-out"
                          style={[
                            s.verseText,
                            {
                              fontSize: activeFont.text,
                              lineHeight: activeFont.line,
                            },
                          ]}
                        >
                          {strong ? strong.parts.map((part, i) => part.code ? (
                            <Text key={i}>
                              {part.text}
                              <Text
                                accessibilityRole="link"
                                accessibilityLabel={`${part.text}, Strong ${part.code}`}
                                style={{ color: c.action, fontFamily: fonts.medium, fontSize: activeFont.text * 0.82 }}
                                onPress={event => {
                                  event.stopPropagation();
                                  setStrongSelection({
                                    reference: `${currentBook.name} ${selectedChapter}:${verse.number}`,
                                    codes: strong.codes, code: part.code, word: part.text,
                                  });
                                }}
                              >{` ‹${part.code}›`}</Text>
                            </Text>
                          ) : part.text) : verse.text}
                        </Text>
                      </Pressable>
                      {strong && (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Strong · ${currentBook.name} ${selectedChapter}:${verse.number}`}
                          onPress={() => setStrongSelection({
                            reference: `${currentBook.name} ${selectedChapter}:${verse.number}`, codes: strong.codes,
                          })}
                          style={s.strongVerse}
                        >
                          <Text style={{ color: c.action, fontFamily: fonts.medium }}>
                            S# · {strong.codes.length} {locale === 'fr' ? (strong.codes.length === 1 ? 'entrée' : 'entrées') : (strong.codes.length === 1 ? 'entry' : 'entries')}
                          </Text>
                          <ChevronRight color={c.action} size={16} />
                        </Pressable>
                      )}
                    </View>
                  );
                })}
              </View>
            )}

            {/* Hint footer */}
            <View style={s.readingHintBox}>
              <Text style={s.readingHintText}>
                Touchez un verset pour le copier, le partager ou le surligner.
              </Text>
            </View>
          </View>

          {/* Next / Prev Chapter Navigation Buttons */}
          <View style={s.chapterNavFooter}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Chapitre précédent"
              accessibilityState={{ disabled: !previousPassage }}
              disabled={!previousPassage}
              onPress={() => { if (previousPassage) openPassage(previousPassage); }}
              style={({ pressed }) => [s.chapterNavFooterBtn, !previousPassage && s.disabled, pressed && s.pressed]}
            >
              <ChevronLeft size={18} color={c.action} strokeWidth={1.8} />
              <Text numberOfLines={1} style={s.chapterNavFooterBtnText}>Précédent</Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Chapitre suivant"
              accessibilityState={{ disabled: !nextPassage }}
              disabled={!nextPassage}
              onPress={() => { if (nextPassage) openPassage(nextPassage); }}
              style={({ pressed }) => [
                s.chapterNavFooterBtn,
                s.chapterNavFooterBtnPrimary,
                !nextPassage && s.disabled,
                pressed && s.pressed,
              ]}
            >
              <Text numberOfLines={1} style={[s.chapterNavFooterBtnText, s.chapterNavFooterBtnTextPrimary]}>
                Suivant
              </Text>
              <ChevronRight size={18} color="white" strokeWidth={1.8} />
            </Pressable>
          </View>
        </ScrollView>
      ) : (
        /* TAB 2: CANTIQUES SAF */
        <CantiquesTab
          selectedCantique={selectedCantique}
          onSelectCantique={setSelectedCantique}
          onOpenBiblePassage={openPassage}
          gutter={gutter}
          compact={compact}
          navHeight={navHeight}
          bottomInset={insets.bottom}
          fontMetrics={BIBLE_FONT_SIZES[fontSizeMode]}
        />
      )}

      {/* MODAL: BOOK & CHAPTER PICKER */}
      <Modal
        visible={isPickerOpen}
        animationType="slide"
        transparent
        statusBarTranslucent
        navigationBarTranslucent
        onRequestClose={() => {
          if (stepInPicker === 'chapter') {
            setStepInPicker('book');
          } else {
            setIsPickerOpen(false);
          }
        }}
      >
        <KeyboardAvoidingContainer style={s.modalOverlay}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Fermer le sélecteur"
            onPress={() => setIsPickerOpen(false)}
            style={s.modalScrim}
          />

          <View
            accessibilityViewIsModal
            style={[
              s.modalSheet,
              { paddingBottom: Math.max(insets.bottom, 24), height: '85%' },
            ]}
          >
            {/* Sheet Handle */}
            <View style={s.sheetHandle} />

            {/* Modal Header */}
            <View style={s.modalHeader}>
              {stepInPicker === 'chapter' ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Retour au choix du livre"
                  onPress={() => setStepInPicker('book')}
                  style={({ pressed }) => [s.modalBackBtn, pressed && s.pressed]}
                >
                  <ArrowLeft size={20} color={c.text} strokeWidth={1.5} />
                  <Text style={s.modalBackBtnText}>Livres</Text>
                </Pressable>
              ) : (
                <View style={s.modalTitleBox}>
                  <Text style={s.modalTitle}>{t('bible.chooseBook')}</Text>
                  <Text style={s.modalSubtitle}>{BIBLE_VERSIONS[activeVersion].name}</Text>
                </View>
              )}

              {stepInPicker === 'chapter' && tempBookForChapter && (
                <View style={s.modalTitleBox}>
                  <Text style={s.modalTitle}>{getLocalizedBibleBook(tempBookForChapter, activeVersion).name}</Text>
                  <Text style={s.modalSubtitle}>{t('bible.chooseChapter')}</Text>
                </View>
              )}

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Fermer"
                onPress={() => setIsPickerOpen(false)}
                style={({ pressed }) => [s.modalCloseBtn, pressed && s.pressed]}
              >
                <X size={20} color={c.text} strokeWidth={1.5} />
              </Pressable>
            </View>

            {/* STEP 1: CHOOSE BOOK */}
            {stepInPicker === 'book' ? (
              <View style={s.pickerBody}>
                {/* Testament Switcher */}
                <View style={s.testamentSwitchRow}>
                  <Pressable
                    accessibilityRole="tab"
                    accessibilityLabel="Ancien Testament, 39 livres"
                    accessibilityState={{ selected: pickerTestament === 'AT' }}
                    onPress={() => { setPickerSearch(''); setPickerTestament('AT'); }}
                    style={[
                      s.testamentSwitchBtn,
                      pickerTestament === 'AT' && s.testamentSwitchBtnActive,
                    ]}
                  >
                    <Text
                      numberOfLines={1}
                      style={[
                        s.testamentSwitchBtnText,
                        pickerTestament === 'AT' && s.testamentSwitchBtnTextActive,
                      ]}
                    >
                      {t('bible.oldTestamentShort')}
                    </Text>
                  </Pressable>

                  <Pressable
                    accessibilityRole="tab"
                    accessibilityLabel={t('bible.newTestament')}
                    accessibilityState={{ selected: pickerTestament === 'NT' }}
                    onPress={() => { setPickerSearch(''); setPickerTestament('NT'); }}
                    style={[
                      s.testamentSwitchBtn,
                      pickerTestament === 'NT' && s.testamentSwitchBtnActive,
                    ]}
                  >
                    <Text
                      numberOfLines={1}
                      style={[
                        s.testamentSwitchBtnText,
                        pickerTestament === 'NT' && s.testamentSwitchBtnTextActive,
                      ]}
                    >
                      {t('bible.newTestamentShort')}
                    </Text>
                  </Pressable>
                </View>

                {/* Filter Input */}
                <View style={s.pickerSearchBox}>
                  <Search size={18} color={c.muted} strokeWidth={1.5} style={s.pickerSearchIcon} />
                  <TextInput
                    value={pickerSearch}
                    onChangeText={setPickerSearch}
                    accessibilityLabel={t('bible.searchBookPlaceholder')}
                    placeholder={t('bible.searchBookPlaceholder')}
                    placeholderTextColor={c.muted}
                    style={s.pickerSearchInput}
                    autoCapitalize="none"
                    autoCorrect={false}
                  />
                  {pickerSearch.length > 0 && (
                    <Pressable accessibilityRole="button" accessibilityLabel="Effacer la recherche de livre" onPress={() => setPickerSearch('')} style={s.pickerSearchClear}>
                      <X size={16} color={c.muted} />
                    </Pressable>
                  )}
                </View>

                {/* Books Scrollable List */}
                <ScrollView
                  showsVerticalScrollIndicator={true}
                  keyboardShouldPersistTaps="handled"
                  style={s.booksScrollView}
                  contentContainerStyle={s.booksListContainer}
                >
                  {booksInPicker.length === 0 && (
                    <Text accessibilityLiveRegion="polite" style={s.emptySearchText}>Aucun livre trouvé.</Text>
                  )}
                  {booksInPicker.map(book => {
                    const isCurrent = book.id === selectedBookId;
                    return (
                      <Pressable
                        key={book.id}
                        accessibilityRole="button"
                        accessibilityLabel={`${book.name}, ${book.chaptersCount} chapitres`}
                        onPress={() => { setTempBookForChapter(book); setStepInPicker('chapter'); }}
                        style={({ pressed }) => [
                          s.bookRowItem,
                          isCurrent && s.bookRowItemActive,
                          pressed && s.pressed,
                        ]}
                      >
                        <View style={s.bookRowLeft}>
                          <View style={[s.bookAbbrBadge, isCurrent && s.bookAbbrBadgeActive]}>
                            <Text style={[s.bookAbbrText, isCurrent && s.bookAbbrTextActive]}>
                              {book.abbr}
                            </Text>
                          </View>
                          <Text style={[s.bookRowName, isCurrent && s.bookRowNameActive]}>
                            {book.name}
                          </Text>
                        </View>
                        <View style={s.bookRowRight}>
                          <Text style={s.bookRowChaptersCount}>
                            {book.chaptersCount} chap.
                          </Text>
                          <ChevronRight size={18} color={isCurrent ? c.action : c.muted} strokeWidth={1.5} />
                        </View>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              </View>
            ) : (
              /* STEP 2: CHOOSE CHAPTER */
              <View style={s.pickerBody}>
                {tempBookForChapter && (
                  <ScrollView
                    showsVerticalScrollIndicator={true}
                    contentContainerStyle={s.chapterGridContainer}
                  >
                    {Array.from({ length: tempBookForChapter.chaptersCount }, (_, i) => i + 1).map(num => {
                      const isCurrentChapter = tempBookForChapter.id === selectedBookId && num === selectedChapter;
                      return (
                        <Pressable
                          key={num}
                          accessibilityRole="button"
                          accessibilityLabel={`Chapitre ${num}`}
                          onPress={() => openPassage({ bookId: tempBookForChapter.id, chapter: num })}
                          style={({ pressed }) => [
                            s.chapterGridItem,
                            isCurrentChapter && s.chapterGridItemActive,
                            pressed && s.pressed,
                          ]}
                        >
                          <Text
                            style={[
                              s.chapterGridItemText,
                              isCurrentChapter && s.chapterGridItemTextActive,
                            ]}
                          >
                            {num}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                )}
              </View>
            )}
          </View>
        </KeyboardAvoidingContainer>
      </Modal>
      {strongSelection && <StrongSheet selection={strongSelection} close={() => setStrongSelection(undefined)} />}
    </View>
  );
}

function createBibleStyles(c: ThemeColors, isDark: boolean) {
  return StyleSheet.create({
  root: { flex: 1, backgroundColor: c.canvas },
  pressed: { opacity: controls.pressedOpacity },

  /* Header */
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: isDark ? c.moonlightBorder : c.divider,
    backgroundColor: c.canvas,
  },
  /* Top tabs (Bible vs Cantiques) */
  tabBarContainer: {
    paddingTop: 10,
    paddingBottom: 6,
  },
  tabBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: c.surface,
    borderRadius: 14,
    padding: 4,
    borderWidth: 1,
    borderColor: c.divider,
    gap: 4,
  },
  tabButton: {
    flex: 1,
    minWidth: 0,
    minHeight: controls.touchSize,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: 10,
  },
  tabButtonActive: {
    backgroundColor: c.mint,
  },
  tabLabel: {
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 18,
    color: c.muted,
    textAlign: 'center',
    textAlignVertical: 'center',
    includeFontPadding: false,
  },
  tabLabelActive: {
    color: c.action,
    fontFamily: fonts.bold,
  },

  /* Content */
  scrollContent: {
    paddingTop: 12,
  },
  disabled: { opacity: 0.42 },
  chapterLoading: { marginVertical: 24 },

  /* Selector Card */
  selectorCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: c.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: c.divider,
    marginBottom: 14,
    overflow: 'hidden',
  },
  selectorCardStacked: {
    flexDirection: 'column',
    alignItems: 'stretch',
  },
  cardShadow: {
    shadowColor: '#17302B',
    shadowOpacity: 0.05,
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 10,
    elevation: 2,
  },
  selectorTrigger: {
    flexGrow: 1,
    flexShrink: 1,
    minWidth: 0,
    minHeight: controls.touchSize,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  selectorInfo: {
    marginRight: 8,
  },
  testamentBadge: {
    alignSelf: 'flex-start',
    backgroundColor: c.canvas,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
    marginBottom: 4,
  },
  testamentBadgeText: {
    fontFamily: fonts.medium,
    fontSize: 11,
    color: c.muted,
  },
  bookNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
  },
  selectedBookTitle: {
    fontFamily: fonts.bold,
    fontSize: 18,
    color: c.text,
    flexShrink: 1,
  },
  selectedChapterNumber: {
    color: c.action,
  },
  dropdownIcon: {
    marginTop: 2,
  },
  quickNavControls: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: c.canvas,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: c.divider,
    marginRight: 12,
  },
  quickNavControlsStacked: { alignSelf: 'flex-end', marginBottom: 12 },
  navArrowBtn: {
    width: controls.touchSize,
    height: controls.touchSize,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navDivider: {
    width: 1,
    height: 22,
    backgroundColor: c.divider,
  },

  /* Verse actions */
  selectionBarWrapper: {
    alignItems: 'center',
    marginBottom: verseActionsGap,
  },
  compactSelectionBar: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 25,
    paddingHorizontal: 4,
    backgroundColor: isDark ? '#FFFFFF' : '#131F33',
    borderWidth: 1,
    borderColor: isDark ? 'rgba(255, 255, 255, 0.9)' : 'rgba(78, 234, 216, 0.25)',
    gap: 2,
  },
  floatingBarShadow: {
    shadowColor: isDark ? '#000000' : '#0B1320',
    shadowOpacity: isDark ? 0.35 : 0.22,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
  barIconBtn: {
    width: controls.touchSize,
    height: controls.touchSize,
    alignItems: 'center',
    justifyContent: 'center',
  },

  /* Toast Notification */
  toastAlert: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#1E6247',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
    marginBottom: 12,
    alignSelf: 'center',
  },
  toastAlertText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: 'white',
  },

  /* Scripture Card */
  scriptureCard: {
    backgroundColor: c.surface,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: c.divider,
    paddingHorizontal: 20,
    paddingVertical: 24,
    marginBottom: 16,
  },
  strongToggle: {
    minHeight: 44, minWidth: 54, alignItems: 'center', justifyContent: 'center',
    borderColor: c.action, borderWidth: 1, borderRadius: 14,
  },
  strongVerse: {
    flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start',
    marginLeft: 38, paddingHorizontal: 10, minHeight: 44,
  },
  chapterHeadingBox: {
    marginBottom: 20,
    paddingBottom: 12,
    borderBottomColor: c.divider,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  chapterSubheading: {
    fontFamily: fonts.bold,
    fontSize: 11,
    letterSpacing: 1.5,
    color: c.muted,
    marginBottom: 4,
  },
  chapterTitle: {
    fontFamily: fonts.bold,
    fontSize: 26,
    color: c.text,
  },

  /* Verses List */
  versesList: {
    gap: 12,
  },
  verseRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingVertical: 6,
    paddingHorizontal: 8,
    borderRadius: 10,
    minHeight: controls.touchSize,
    borderLeftWidth: 3,
    borderLeftColor: 'transparent',
  },
  verseRowSelected: {
    backgroundColor: c.verseSelected,
    borderLeftColor: isDark ? '#4EEAD8' : c.action,
  },
  verseRowHighlighted: {
    backgroundColor: c.verseHighlighted,
    borderLeftColor: isDark ? '#F7CA73' : '#D97706',
    borderLeftWidth: 3,
  },
  verseRowTarget: { borderColor: c.action, borderWidth: 1 },
  verseRowPressed: {
    backgroundColor: isDark ? 'rgba(255, 255, 255, 0.05)' : 'rgba(0, 0, 0, 0.04)',
  },
  verseNumberPill: {
    paddingVertical: 2,
    marginRight: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  verseNumberPillSelected: {
    backgroundColor: isDark ? '#4EEAD8' : c.action,
    borderRadius: 6,
  },
  verseNumberText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: c.action,
  },
  verseNumberTextSelected: {
    color: isDark ? c.onHeroAction : 'white',
  },
  verseText: {
    flex: 1,
    fontFamily: fonts.body,
    color: c.text,
  },

  readingHintBox: {
    marginTop: 24,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: c.divider,
    alignItems: 'center',
  },
  readingHintText: {
    fontFamily: fonts.body,
    fontSize: 12,
    color: c.muted,
    textAlign: 'center',
  },

  /* Empty search */
  emptySearchResult: {
    alignItems: 'center',
    paddingVertical: 32,
  },
  emptySearchText: {
    fontFamily: fonts.body,
    fontSize: 14,
    color: c.muted,
    textAlign: 'center',
    marginBottom: 12,
  },
  resetSearchBtn: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: c.mint,
  },
  resetSearchBtnText: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: c.action,
  },

  /* Chapter Navigation Footer Buttons */
  chapterNavFooter: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 6,
  },
  chapterNavFooterBtn: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.divider,
    paddingVertical: 13,
    paddingHorizontal: 8,
    borderRadius: 14,
    minHeight: 48,
  },
  chapterNavFooterBtnPrimary: {
    backgroundColor: c.action,
    borderColor: c.action,
  },
  chapterNavFooterBtnText: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: c.action,
  },
  chapterNavFooterBtnTextPrimary: {
    color: 'white',
  },

  /* MODAL: Book & Chapter Picker */
  modalOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(17, 34, 30, 0.45)',
  },
  modalScrim: {
    ...StyleSheet.absoluteFill,
  },
  modalSheet: {
    backgroundColor: c.surface,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    maxHeight: '85%',
    minHeight: '60%',
    paddingTop: 12,
  },
  sheetHandle: {
    width: 44,
    height: 5,
    borderRadius: 3,
    backgroundColor: '#D1DDD9',
    alignSelf: 'center',
    marginBottom: 12,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: c.divider,
  },
  modalTitleBox: {
    flex: 1,
  },
  modalTitle: {
    fontFamily: fonts.bold,
    fontSize: 18,
    color: c.text,
  },
  modalSubtitle: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: c.muted,
  },
  modalCloseBtn: {
    width: controls.touchSize,
    height: controls.touchSize,
    borderRadius: 24,
    backgroundColor: c.canvas,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBackBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingRight: 10,
  },
  modalBackBtnText: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: c.action,
  },

  pickerBody: {
    flex: 1,
    paddingTop: 12,
  },
  testamentSwitchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 20,
    backgroundColor: c.canvas,
    borderRadius: 12,
    padding: 3,
    borderWidth: 1,
    borderColor: c.divider,
    marginBottom: 12,
    gap: 4,
  },
  testamentSwitchBtn: {
    flex: 1,
    minWidth: 0,
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderRadius: 10,
  },
  testamentSwitchBtnActive: {
    backgroundColor: c.action,
  },
  testamentSwitchBtnText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 18,
    color: c.muted,
    textAlign: 'center',
    textAlignVertical: 'center',
    includeFontPadding: false,
  },
  testamentSwitchBtnTextActive: {
    fontFamily: fonts.bold,
    color: isDark ? c.onHeroAction : 'white',
  },

  pickerSearchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 20,
    backgroundColor: c.canvas,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: c.divider,
    paddingHorizontal: 12,
    height: 44,
    marginBottom: 10,
  },
  pickerSearchIcon: {
    marginRight: 8,
  },
  pickerSearchInput: {
    flex: 1,
    fontFamily: fonts.body,
    fontSize: 14,
    color: c.text,
    paddingVertical: 0,
  },
  pickerSearchClear: {
    padding: 4,
  },

  booksScrollView: {
    flex: 1,
  },
  booksListContainer: {
    paddingHorizontal: 20,
    paddingBottom: 24,
  },
  bookRowItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F0F4F3',
  },
  bookRowItemActive: {
    backgroundColor: c.mint,
  },
  bookRowLeft: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  bookAbbrBadge: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: c.canvas,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: c.divider,
  },
  bookAbbrBadgeActive: {
    backgroundColor: c.action,
    borderColor: c.action,
  },
  bookAbbrText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: c.action,
  },
  bookAbbrTextActive: {
    color: 'white',
  },
  bookRowName: {
    flex: 1,
    fontFamily: fonts.bold,
    fontSize: 15,
    color: c.text,
  },
  bookRowNameActive: {
    color: c.action,
  },
  bookRowRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  bookRowChaptersCount: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: c.muted,
  },

  /* Chapters grid */
  chapterGridContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: 16,
    paddingVertical: 16,
    gap: 10,
    justifyContent: 'flex-start',
  },
  chapterGridItem: {
    width: 52,
    height: 52,
    borderRadius: 14,
    backgroundColor: c.canvas,
    borderWidth: 1,
    borderColor: c.divider,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chapterGridItemActive: {
    backgroundColor: c.action,
    borderColor: c.action,
  },
  chapterGridItemText: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: c.text,
  },
  chapterGridItemTextActive: {
    color: 'white',
  },
  });
}
