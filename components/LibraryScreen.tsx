/** @jsxImportSource react */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Headphones,
  Lock,
  Pause,
  Play,
  Search,
  Square,
  X,
} from 'lucide-react-native';
import {
  canDownloadBook,
  canUseAudioMode,
  filterBooksCatalogue,
  loadBookContent,
  loadBooksCatalogue,
  type BookCategory,
  type MobileBookContent,
  type MobileBookItem,
} from '../lib/books-api';
import { saveBookToDevice } from '../lib/book-device-downloads';
import { fonts, type ThemeColors } from '../lib/theme';
import { useTheme } from '../lib/ThemeContext';
import { useLanguage } from '../lib/LanguageContext';
import { AppHeader } from './AppHeader';
import { FiligraneWatermark } from './FiligraneWatermark';

type AccessFilter = 'all' | 'free' | 'paid' | 'downloaded';

export function LibraryScreen({
  onBack,
  onOpenNotifications,
  unreadNotifCount = 0,
  navHeight = 0,
}: {
  onBack: () => void;
  onOpenNotifications?: () => void;
  unreadNotifCount?: number;
  navHeight?: number;
}) {
  const insets = useSafeAreaInsets();
  const { colors: c } = useTheme();
  const { t, locale } = useLanguage();
  const s = useMemo(() => stylesFor(c), [c]);

  const [books, setBooks] = useState<MobileBookItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [accessFilter, setAccessFilter] = useState<AccessFilter>('all');
  const [selectedCategory, setSelectedCategory] = useState<string>('');
  const [selectedBook, setSelectedBook] = useState<MobileBookItem | null>(null);
  const [readerOpen, setReaderOpen] = useState(false);
  const [readerContent, setReaderContent] = useState<MobileBookContent | null>(null);
  const [loadingContent, setLoadingContent] = useState(false);
  const [currentPage, setCurrentPage] = useState(0);
  const [fontScale, setFontScale] = useState<'sm' | 'md' | 'lg'>('md');
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [speaking, setSpeaking] = useState(false);
  const speakingSessionRef = useRef(0);

  const syncCatalogue = useCallback(async () => {
    setLoading(true);
    try {
      const items = await loadBooksCatalogue();
      setBooks(items);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void syncCatalogue();
  }, [syncCatalogue]);

  const stopSpeech = useCallback(async () => {
    speakingSessionRef.current += 1;
    setSpeaking(false);
    try {
      const Speech = await import('expo-speech');
      await Speech.stop();
    } catch {
      // Silencieux si expo-speech indisponible
    }
  }, []);

  useEffect(() => {
    return () => {
      void stopSpeech();
    };
  }, [stopSpeech]);

  const categories = useMemo<BookCategory[]>(() => {
    const map = new Map<string, BookCategory>();
    for (const book of books) {
      for (const cat of book.categories) map.set(cat.slug, cat);
    }
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [books]);

  const filteredBooks = useMemo(
    () =>
      filterBooksCatalogue(books, {
        search,
        accessFilter,
        categorySlug: selectedCategory || undefined,
      }),
    [books, search, accessFilter, selectedCategory],
  );

  async function openReader(book: MobileBookItem) {
    await stopSpeech();
    setSelectedBook(book);
    setCurrentPage(0);
    setReaderOpen(true);
    setLoadingContent(true);
    setReaderContent(null);
    try {
      const content = await loadBookContent(book.id);
      setReaderContent(content);
    } finally {
      setLoadingContent(false);
    }
  }

  async function startPageSpeech(book: MobileBookItem, pages: string[], pageIndex: number) {
    if (!canUseAudioMode(book)) {
      Alert.alert(
        t('library.audioLockedTitle'),
        book.accessType === 'paid' ? t('library.audioUnlockHint') : t('library.audioPaidOnlyHint'),
      );
      return;
    }
    const text = pages[pageIndex]?.trim();
    if (!text) return;

    const Speech = await import('expo-speech');
    await Speech.stop();
    const session = ++speakingSessionRef.current;
    setSpeaking(true);

    Speech.speak(text, {
      language: locale === 'en' ? 'en-US' : 'fr-FR',
      rate: 0.96,
      onDone: () => {
        if (speakingSessionRef.current !== session) return;
        const nextPage = pageIndex + 1;
        if (nextPage < pages.length) {
          setCurrentPage(nextPage);
          void startPageSpeech(book, pages, nextPage);
        } else {
          setSpeaking(false);
        }
      },
      onStopped: () => {
        if (speakingSessionRef.current === session) setSpeaking(false);
      },
      onError: () => {
        if (speakingSessionRef.current === session) setSpeaking(false);
      },
    });
  }

  async function handleToggleDownload(book: MobileBookItem) {
    if (!canDownloadBook(book)) {
      Alert.alert(t('library.downloadLockedTitle'), t('library.downloadUnlockHint'));
      return;
    }
    setDownloadingId(book.id);
    try {
      const { localUri, exportedToFolder } = await saveBookToDevice(book);
      setBooks(prev => prev.map(item => (item.id === book.id ? { ...item, downloadedUri: localUri } : item)));
      setSelectedBook(prev => (prev && prev.id === book.id ? { ...prev, downloadedUri: localUri } : prev));
      Alert.alert(
        t('library.downloadDoneTitle'),
        exportedToFolder ? t('library.downloadDoneFolderBody') : t('library.downloadDoneBody'),
      );
    } catch (error) {
      Alert.alert(
        t('library.downloadErrorTitle'),
        error instanceof Error ? error.message : t('errors.generic'),
      );
    } finally {
      setDownloadingId(null);
    }
  }

  const readerFontStyle =
    fontScale === 'sm'
      ? { fontSize: 15, lineHeight: 24 }
      : fontScale === 'lg'
        ? { fontSize: 20, lineHeight: 31 }
        : { fontSize: 17, lineHeight: 27 };

  const activePages = readerContent?.pages ?? [];

  return (
    <View style={[s.root, { paddingTop: insets.top }]}>
      <FiligraneWatermark />
      <AppHeader
        title={t('library.title')}
        onBack={onBack}
        onOpenNotifications={onOpenNotifications}
        unreadNotifCount={unreadNotifCount}
        showThemeToggle
      />

      <ScrollView
        contentContainerStyle={[s.scrollContent, { paddingBottom: navHeight + 32 }]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={s.searchBox}>
          <Search size={18} color={c.muted} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder={t('library.searchPlaceholder')}
            placeholderTextColor={c.muted}
            style={s.searchInput}
          />
          {!!search && (
            <Pressable onPress={() => setSearch('')} hitSlop={8}>
              <X size={16} color={c.muted} />
            </Pressable>
          )}
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.filterRow}>
          {(
            [
              ['all', t('library.filterAll')],
              ['free', t('library.filterFree')],
              ['paid', t('library.filterPaid')],
              ['downloaded', t('library.filterDownloaded')],
            ] as Array<[AccessFilter, string]>
          ).map(([key, label]) => (
            <Pressable
              key={key}
              onPress={() => setAccessFilter(key)}
              style={[s.filterChip, accessFilter === key && s.filterChipActive]}
            >
              <Text style={[s.filterChipText, accessFilter === key && s.filterChipTextActive]}>
                {label}
              </Text>
            </Pressable>
          ))}
        </ScrollView>

        {categories.length > 0 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.filterRow}>
            <Pressable
              onPress={() => setSelectedCategory('')}
              style={[s.catChip, !selectedCategory && s.catChipActive]}
            >
              <Text style={[s.catChipText, !selectedCategory && s.catChipTextActive]}>
                {t('library.allCategories')}
              </Text>
            </Pressable>
            {categories.map(cat => (
              <Pressable
                key={cat.id}
                onPress={() => setSelectedCategory(selectedCategory === cat.slug ? '' : cat.slug)}
                style={[s.catChip, selectedCategory === cat.slug && s.catChipActive]}
              >
                <Text style={[s.catChipText, selectedCategory === cat.slug && s.catChipTextActive]}>
                  {cat.name}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        )}

        {loading ? (
          <View style={s.centerState}>
            <ActivityIndicator size="large" color={c.action} />
            <Text style={s.mutedText}>{t('library.loading')}</Text>
          </View>
        ) : filteredBooks.length === 0 ? (
          <View style={s.emptyCard}>
            <BookOpen size={36} color={c.action} strokeWidth={1.6} />
            <Text style={s.emptyTitle}>{t('library.emptyTitle')}</Text>
            <Text style={s.emptyBody}>{t('library.emptyBody')}</Text>
          </View>
        ) : (
          <View style={s.list}>
            {filteredBooks.map(book => {
              const audioAvailable = canUseAudioMode(book);
              const downloadAvailable = canDownloadBook(book);
              const isDownloading = downloadingId === book.id;
              return (
                <Pressable
                  key={book.id}
                  onPress={() => setSelectedBook(book)}
                  style={({ pressed }) => [s.bookCard, pressed && s.pressed]}
                >
                  <View style={s.bookRow}>
                    {book.coverUrl ? (
                      <Image source={{ uri: book.coverUrl }} style={s.bookCover} />
                    ) : (
                      <View style={[s.bookCover, s.bookCoverPlaceholder]}>
                        <BookOpen size={24} color={c.action} strokeWidth={1.6} />
                      </View>
                    )}

                    <View style={s.bookMeta}>
                      <View style={s.bookTopLine}>
                        <View style={[s.accessBadge, book.accessType === 'paid' ? s.paidBadge : s.freeBadge]}>
                          {book.accessType === 'paid' && !book.unlocked && (
                            <Lock size={11} color={c.amberText} />
                          )}
                          <Text style={book.accessType === 'paid' ? s.paidBadgeText : s.freeBadgeText}>
                            {book.accessType === 'paid'
                              ? book.unlocked
                                ? t('library.paidUnlockedBadge')
                                : `${book.priceFcfa} FCFA`
                              : t('library.freeBadge')}
                          </Text>
                        </View>
                        {book.accessType === 'paid' && (
                          <View style={[s.audioPill, !audioAvailable && s.audioPillMuted]}>
                            <Headphones size={12} color={audioAvailable ? c.action : c.muted} />
                            <Text style={[s.audioPillText, !audioAvailable && s.mutedSmall]}>
                              {t('library.audioLabel')}
                            </Text>
                          </View>
                        )}
                      </View>

                      <Text style={s.bookTitle} numberOfLines={2}>
                        {book.title}
                      </Text>
                      {!!book.author && (
                        <Text style={s.bookAuthor} numberOfLines={1}>
                          {book.author}
                        </Text>
                      )}

                      <View style={s.bookCatsRow}>
                        {book.categories.slice(0, 3).map(cat => (
                          <View key={cat.id} style={s.bookCatPill}>
                            <Text style={s.bookCatPillText}>{cat.name}</Text>
                          </View>
                        ))}
                      </View>
                    </View>
                  </View>

                  <View style={s.cardFooter}>
                    <Pressable
                      onPress={() => void openReader(book)}
                      style={({ pressed }) => [s.primaryBtn, pressed && s.pressed]}
                    >
                      <BookOpen size={16} color={c.onHero} />
                      <Text style={s.primaryBtnText}>
                        {book.unlocked ? t('library.readAction') : t('library.previewAction')}
                      </Text>
                    </Pressable>

                    <Pressable
                      disabled={!downloadAvailable || isDownloading}
                      onPress={() => void handleToggleDownload(book)}
                      style={({ pressed }) => [
                        s.secondaryBtn,
                        !downloadAvailable && s.disabledBtn,
                        pressed && s.pressed,
                      ]}
                    >
                      {isDownloading ? (
                        <ActivityIndicator size="small" color={c.action} />
                      ) : book.downloadedUri ? (
                        <CheckCircle2 size={16} color={c.action} />
                      ) : !downloadAvailable ? (
                        <Lock size={15} color={c.muted} />
                      ) : (
                        <Download size={16} color={c.action} />
                      )}
                      <Text style={[s.secondaryBtnText, !downloadAvailable && s.mutedText]}>
                        {book.downloadedUri
                          ? t('library.downloadedBadge')
                          : downloadAvailable
                            ? t('library.downloadAction')
                            : t('library.lockedDownloadAction')}
                      </Text>
                    </Pressable>
                  </View>
                </Pressable>
              );
            })}
          </View>
        )}
      </ScrollView>

      {/* Fiche détaillée d'un livre */}
      <Modal
        visible={Boolean(selectedBook) && !readerOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setSelectedBook(null)}
      >
        <View style={s.modalOverlay}>
          <View style={[s.sheet, { paddingBottom: insets.bottom + 20 }]}>
            {selectedBook && (
              <>
                <View style={s.sheetHeader}>
                  <Text style={s.sheetTitle} numberOfLines={2}>
                    {selectedBook.title}
                  </Text>
                  <Pressable onPress={() => setSelectedBook(null)} hitSlop={10}>
                    <X size={22} color={c.text} />
                  </Pressable>
                </View>

                <ScrollView showsVerticalScrollIndicator={false}>
                  {!!selectedBook.author && (
                    <Text style={s.sheetAuthor}>{selectedBook.author}</Text>
                  )}
                  <View style={s.bookCatsRow}>
                    {selectedBook.categories.map(cat => (
                      <View key={cat.id} style={s.bookCatPill}>
                        <Text style={s.bookCatPillText}>{cat.name}</Text>
                      </View>
                    ))}
                  </View>
                  <Text style={s.sheetDesc}>
                    {selectedBook.description || t('library.noDescription')}
                  </Text>

                  <View style={s.capabilityCard}>
                    <View style={s.capabilityRow}>
                      <Headphones
                        size={18}
                        color={canUseAudioMode(selectedBook) ? c.action : c.muted}
                      />
                      <Text style={s.capabilityText}>
                        {canUseAudioMode(selectedBook)
                          ? t('library.audioAvailableInfo')
                          : selectedBook.accessType === 'paid'
                            ? t('library.audioUnlockHint')
                            : t('library.audioPaidOnlyHint')}
                      </Text>
                    </View>
                    <View style={s.capabilityRow}>
                      <Download
                        size={18}
                        color={canDownloadBook(selectedBook) ? c.action : c.muted}
                      />
                      <Text style={s.capabilityText}>
                        {canDownloadBook(selectedBook)
                          ? t('library.downloadAvailableInfo')
                          : t('library.downloadUnlockHint')}
                      </Text>
                    </View>
                  </View>
                </ScrollView>

                <View style={s.sheetActions}>
                  <Pressable
                    onPress={() => void openReader(selectedBook)}
                    style={({ pressed }) => [s.primaryBtn, { flex: 1 }, pressed && s.pressed]}
                  >
                    <BookOpen size={17} color={c.onHero} />
                    <Text style={s.primaryBtnText}>
                      {selectedBook.unlocked ? t('library.readAction') : t('library.previewAction')}
                    </Text>
                  </Pressable>
                  <Pressable
                    disabled={!canDownloadBook(selectedBook) || downloadingId === selectedBook.id}
                    onPress={() => void handleToggleDownload(selectedBook)}
                    style={({ pressed }) => [
                      s.secondaryBtn,
                      !canDownloadBook(selectedBook) && s.disabledBtn,
                      pressed && s.pressed,
                    ]}
                  >
                    <Download
                      size={17}
                      color={canDownloadBook(selectedBook) ? c.action : c.muted}
                    />
                    <Text
                      style={[
                        s.secondaryBtnText,
                        !canDownloadBook(selectedBook) && s.mutedText,
                      ]}
                    >
                      {selectedBook.downloadedUri
                        ? t('library.downloadedBadge')
                        : t('library.downloadAction')}
                    </Text>
                  </Pressable>
                </View>
              </>
            )}
          </View>
        </View>
      </Modal>

      {/* Lecteur intégré (texte + mode audio exclusif aux livres payants débloqués) */}
      <Modal
        visible={readerOpen && Boolean(selectedBook)}
        animationType="slide"
        onRequestClose={() => {
          void stopSpeech();
          setReaderOpen(false);
        }}
      >
        <View style={[s.readerRoot, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
          <View style={s.readerTopbar}>
            <Pressable
              onPress={() => {
                void stopSpeech();
                setReaderOpen(false);
              }}
              style={s.readerIconBtn}
            >
              <X size={20} color={c.text} />
            </Pressable>
            <View style={{ flex: 1 }}>
              <Text style={s.readerTitle} numberOfLines={1}>
                {selectedBook?.title}
              </Text>
              <Text style={s.readerSubtitle}>
                {activePages.length > 0
                  ? `${t('library.pageLabel')} ${currentPage + 1} / ${activePages.length}`
                  : t('library.readerTitle')}
              </Text>
            </View>
            <Pressable
              onPress={() =>
                setFontScale(prev => (prev === 'sm' ? 'md' : prev === 'md' ? 'lg' : 'sm'))
              }
              style={s.readerIconBtn}
            >
              <Text style={s.fontToggleText}>Aa</Text>
            </Pressable>
          </View>

          {selectedBook && (
            <View style={s.audioBar}>
              {canUseAudioMode(selectedBook) ? (
                <>
                  <Headphones size={18} color={c.action} />
                  <Text style={s.audioBarText}>{t('library.audioModeReady')}</Text>
                  {speaking ? (
                    <>
                      <Pressable
                        onPress={() => void stopSpeech()}
                        style={s.audioCtrlBtn}
                      >
                        <Pause size={15} color={c.onHero} />
                        <Text style={s.audioCtrlText}>{t('library.audioPause')}</Text>
                      </Pressable>
                      <Pressable
                        onPress={() => void stopSpeech()}
                        style={s.audioStopBtn}
                      >
                        <Square size={14} color={c.text} />
                      </Pressable>
                    </>
                  ) : (
                    <Pressable
                      disabled={activePages.length === 0}
                      onPress={() => void startPageSpeech(selectedBook, activePages, currentPage)}
                      style={s.audioCtrlBtn}
                    >
                      <Play size={15} color={c.onHero} />
                      <Text style={s.audioCtrlText}>{t('library.audioPlay')}</Text>
                    </Pressable>
                  )}
                </>
              ) : (
                <>
                  <Lock size={16} color={c.muted} />
                  <Text style={s.audioBarLockedText}>
                    {selectedBook.accessType === 'paid'
                      ? t('library.audioUnlockHint')
                      : t('library.audioPaidOnlyHint')}
                  </Text>
                </>
              )}
            </View>
          )}

          {loadingContent ? (
            <View style={s.centerState}>
              <ActivityIndicator size="large" color={c.action} />
              <Text style={s.mutedText}>{t('library.loadingContent')}</Text>
            </View>
          ) : activePages.length === 0 ? (
            <View style={s.centerState}>
              <BookOpen size={36} color={c.muted} />
              <Text style={s.emptyTitle}>{t('library.noTextPagesTitle')}</Text>
              <Text style={s.emptyBody}>{t('library.noTextPagesBody')}</Text>
            </View>
          ) : (
            <ScrollView contentContainerStyle={s.readerBody}>
              {readerContent?.previewOnly && (
                <View style={s.previewBanner}>
                  <Lock size={16} color={c.amberText} />
                  <Text style={s.previewBannerText}>{t('library.previewOnlyBanner')}</Text>
                </View>
              )}
              <Text style={[s.pageText, readerFontStyle]}>{activePages[currentPage]}</Text>
            </ScrollView>
          )}

          {activePages.length > 1 && (
            <View style={s.readerFooter}>
              <Pressable
                disabled={currentPage <= 0}
                onPress={() => {
                  const next = Math.max(0, currentPage - 1);
                  setCurrentPage(next);
                  if (speaking && selectedBook) {
                    void startPageSpeech(selectedBook, activePages, next);
                  }
                }}
                style={[s.pageNavBtn, currentPage <= 0 && s.disabledBtn]}
              >
                <ChevronLeft size={18} color={c.text} />
                <Text style={s.pageNavText}>{t('library.prevPage')}</Text>
              </Pressable>
              <Text style={s.pageCounter}>
                {currentPage + 1} / {activePages.length}
              </Text>
              <Pressable
                disabled={currentPage >= activePages.length - 1}
                onPress={() => {
                  const next = Math.min(activePages.length - 1, currentPage + 1);
                  setCurrentPage(next);
                  if (speaking && selectedBook) {
                    void startPageSpeech(selectedBook, activePages, next);
                  }
                }}
                style={[s.pageNavBtn, currentPage >= activePages.length - 1 && s.disabledBtn]}
              >
                <Text style={s.pageNavText}>{t('library.nextPage')}</Text>
                <ChevronRight size={18} color={c.text} />
              </Pressable>
            </View>
          )}
        </View>
      </Modal>
    </View>
  );
}

const stylesFor = (c: ThemeColors) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: c.canvas },
    scrollContent: { paddingHorizontal: 18, paddingTop: 12, gap: 14 },
    searchBox: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      backgroundColor: c.surface,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: c.divider,
      paddingHorizontal: 14,
      height: 46,
    },
    searchInput: {
      flex: 1,
      fontFamily: fonts.body,
      fontSize: 14,
      color: c.text,
    },
    filterRow: { flexDirection: 'row', gap: 8, paddingVertical: 2 },
    filterChip: {
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderRadius: 999,
      backgroundColor: c.surface,
      borderWidth: 1,
      borderColor: c.divider,
    },
    filterChipActive: { backgroundColor: c.action, borderColor: c.action },
    filterChipText: { fontFamily: fonts.heading, fontSize: 12, color: c.text },
    filterChipTextActive: { color: c.onHero },
    catChip: {
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 999,
      backgroundColor: c.surfaceRaised,
    },
    catChipActive: { backgroundColor: c.amberSurface, borderWidth: 1, borderColor: c.amberText },
    catChipText: { fontFamily: fonts.body, fontSize: 12, color: c.muted },
    catChipTextActive: { fontFamily: fonts.heading, color: c.amberText },
    centerState: { alignItems: 'center', justifyContent: 'center', paddingVertical: 48, gap: 12 },
    mutedText: { fontFamily: fonts.body, fontSize: 13, color: c.muted },
    mutedSmall: { color: c.muted },
    emptyCard: {
      backgroundColor: c.surface,
      borderRadius: 20,
      borderWidth: 1,
      borderColor: c.divider,
      padding: 28,
      alignItems: 'center',
      gap: 10,
    },
    emptyTitle: { fontFamily: fonts.bold, fontSize: 17, color: c.text, textAlign: 'center' },
    emptyBody: {
      fontFamily: fonts.body,
      fontSize: 13,
      lineHeight: 20,
      color: c.muted,
      textAlign: 'center',
    },
    list: { gap: 14 },
    bookCard: {
      backgroundColor: c.surface,
      borderRadius: 18,
      borderWidth: 1,
      borderColor: c.divider,
      padding: 14,
      gap: 12,
    },
    bookRow: { flexDirection: 'row', gap: 12 },
    bookCover: { width: 72, height: 102, borderRadius: 10, backgroundColor: c.surfaceRaised },
    bookCoverPlaceholder: {
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: c.divider,
    },
    bookMeta: { flex: 1, gap: 5 },
    bookTopLine: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
    accessBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 999,
    },
    freeBadge: { backgroundColor: c.badgeBg },
    freeBadgeText: { fontFamily: fonts.heading, fontSize: 11, color: c.badgeText },
    paidBadge: { backgroundColor: c.amberSurface },
    paidBadgeText: { fontFamily: fonts.heading, fontSize: 11, color: c.amberText },
    audioPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 999,
      backgroundColor: c.badgeBg,
    },
    audioPillMuted: { opacity: 0.7 },
    audioPillText: { fontFamily: fonts.heading, fontSize: 11, color: c.badgeText },
    bookTitle: { fontFamily: fonts.bold, fontSize: 15, lineHeight: 21, color: c.text },
    bookAuthor: { fontFamily: fonts.body, fontSize: 12, color: c.muted },
    bookCatsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 2 },
    bookCatPill: {
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 8,
      backgroundColor: c.surfaceRaised,
    },
    bookCatPillText: { fontFamily: fonts.body, fontSize: 11, color: c.muted },
    cardFooter: { flexDirection: 'row', gap: 10 },
    primaryBtn: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 7,
      backgroundColor: c.action,
      borderRadius: 12,
      minHeight: 42,
      paddingHorizontal: 14,
    },
    primaryBtnText: { fontFamily: fonts.heading, fontSize: 13, color: c.onHero },
    secondaryBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      backgroundColor: c.surfaceRaised,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: c.divider,
      minHeight: 42,
      paddingHorizontal: 12,
    },
    secondaryBtnText: { fontFamily: fonts.heading, fontSize: 12, color: c.action },
    disabledBtn: { opacity: 0.5 },
    pressed: { opacity: 0.85 },
    modalOverlay: {
      flex: 1,
      backgroundColor: 'rgba(15, 23, 42, 0.45)',
      justifyContent: 'flex-end',
    },
    sheet: {
      backgroundColor: c.surface,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      padding: 20,
      maxHeight: '82%',
      gap: 14,
    },
    sheetHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 12,
    },
    sheetTitle: { flex: 1, fontFamily: fonts.bold, fontSize: 18, color: c.text },
    sheetAuthor: { fontFamily: fonts.heading, fontSize: 13, color: c.action, marginBottom: 8 },
    sheetDesc: { fontFamily: fonts.body, fontSize: 14, lineHeight: 22, color: c.text, marginTop: 12 },
    capabilityCard: {
      marginTop: 16,
      backgroundColor: c.surfaceRaised,
      borderRadius: 14,
      padding: 14,
      gap: 10,
    },
    capabilityRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    capabilityText: { flex: 1, fontFamily: fonts.body, fontSize: 13, lineHeight: 19, color: c.text },
    sheetActions: { flexDirection: 'row', gap: 10, marginTop: 4 },
    readerRoot: { flex: 1, backgroundColor: c.canvas },
    readerTopbar: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingHorizontal: 16,
      paddingVertical: 12,
      borderBottomWidth: 1,
      borderBottomColor: c.divider,
      backgroundColor: c.surface,
    },
    readerIconBtn: {
      width: 38,
      height: 38,
      borderRadius: 10,
      backgroundColor: c.surfaceRaised,
      alignItems: 'center',
      justifyContent: 'center',
    },
    readerTitle: { fontFamily: fonts.bold, fontSize: 15, color: c.text },
    readerSubtitle: { fontFamily: fonts.body, fontSize: 12, color: c.muted },
    fontToggleText: { fontFamily: fonts.heading, fontSize: 14, color: c.text },
    audioBar: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingHorizontal: 16,
      paddingVertical: 10,
      backgroundColor: c.surfaceRaised,
      borderBottomWidth: 1,
      borderBottomColor: c.divider,
    },
    audioBarText: { flex: 1, fontFamily: fonts.heading, fontSize: 12, color: c.text },
    audioBarLockedText: { flex: 1, fontFamily: fonts.body, fontSize: 12, color: c.muted },
    audioCtrlBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: c.action,
      borderRadius: 999,
      paddingHorizontal: 12,
      paddingVertical: 7,
    },
    audioCtrlText: { fontFamily: fonts.heading, fontSize: 12, color: c.onHero },
    audioStopBtn: {
      width: 32,
      height: 32,
      borderRadius: 999,
      backgroundColor: c.surface,
      alignItems: 'center',
      justifyContent: 'center',
    },
    readerBody: { padding: 20, gap: 14 },
    previewBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      padding: 12,
      borderRadius: 12,
      backgroundColor: c.amberSurface,
    },
    previewBannerText: { flex: 1, fontFamily: fonts.body, fontSize: 12, color: c.amberText },
    pageText: { fontFamily: fonts.body, color: c.text },
    readerFooter: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 16,
      paddingVertical: 12,
      borderTopWidth: 1,
      borderTopColor: c.divider,
      backgroundColor: c.surface,
    },
    pageNavBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: 10,
      backgroundColor: c.surfaceRaised,
    },
    pageNavText: { fontFamily: fonts.heading, fontSize: 12, color: c.text },
    pageCounter: { fontFamily: fonts.heading, fontSize: 13, color: c.muted },
  });
