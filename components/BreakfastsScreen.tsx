/** @jsxImportSource react */
import React, { useState, useMemo, useRef, useEffect, type ComponentRef } from 'react';
import {
  AccessibilityInfo,
  Alert,
  BackHandler,
  Image,
  type ImageStyle,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  type StyleProp,
  Text,
  View,
  type ViewStyle,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import {
  ArrowLeft,
  Bell,
  BookOpen,
  Calendar,
  Check,
  ChevronRight,
  CirclePlay,
  Clock3,
  Download,
  FileText,
  Folder,
  FolderPlus,
  ListPlus,
  ListVideo,
  Moon,
  Share2,
  Sparkles,
  Sun,
  X,
} from 'lucide-react-native';
import Svg, { Path } from 'react-native-svg';
import { AppHeader } from './AppHeader';
import { SearchBar } from './SearchBar';
import { FiligraneWatermark } from './FiligraneWatermark';
import type { BreakfastItem } from '../data/breakfasts';
import { BreakfastVideoPlayer, type BreakfastPlayback } from './BreakfastVideoPlayer';
import { BreakfastCardActions } from './BreakfastCardActions';
import { BreakfastSequenceBar } from './BreakfastSequenceBar';
import {
  BreakfastPlaylistsView,
  BreakfastQueueView,
  PlaylistPickerModal,
} from './BreakfastCollectionsViews';
import type { DownloadRequest } from './DownloadModal';
import { breakfastLoadingLabel, formatBreakfastShare, getBreakfastArchive, hasBreakfastVideo, resolveActiveVideoBreakfast } from '../lib/breakfast-api';
import {
  EMPTY_BREAKFAST_COLLECTIONS,
  addToBreakfastQueue,
  removeFromBreakfastQueue,
  resolvePlayableSequenceBreakfasts,
  type BreakfastCollectionsState,
  type PlaybackSequence,
} from '../lib/breakfast-collections';
import { controls, fonts, type ThemeColors } from '../lib/theme';
import { useTheme } from '../lib/ThemeContext';
import { useLanguage } from '../lib/LanguageContext';

type Props = {
  dailyBreakfast?: BreakfastItem;
  breakfasts: BreakfastItem[];
  playback: BreakfastPlayback;
  onDownload: (request: DownloadRequest) => void;
  loading?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  onBack?: () => void;
  onOpenProfile?: () => void;
  onOpenNotifications?: () => void;
  unreadNotifCount?: number;
  initialTab?: 'watch' | 'read';
  modeRequest?: {
    revision: number;
    mode: 'watch' | 'read' | 'queue' | 'playlists';
    playlistId?: string;
  };
  initialBreakfastId?: string;
  watchingId?: string;
  onWatchingIdChange?: (id?: string) => void;
  collections?: BreakfastCollectionsState;
  onUpdateCollections?: (updater: (prev: BreakfastCollectionsState) => BreakfastCollectionsState) => void;
  playbackSequence?: PlaybackSequence | null;
  onStartSequence?: (params: {
    kind: 'queue' | 'playlist';
    itemIds: string[];
    startIndex?: number;
    playlistId?: string;
    playlistName?: string;
  }) => BreakfastItem | null;
  onStepSequence?: (delta: 1 | -1) => BreakfastItem | null;
  onStopSequence?: () => void;
  navHeight?: number;
  onDetailOpenChange?: (open: boolean) => void;
};

/** Flamme Koinonia en filigrane pour les cartes héro et lecteur. */
function FlameWatermark() {
  return (
    <View pointerEvents="none" accessible={false} style={{ position: 'absolute', top: 14, right: 14, opacity: 0.2 }}>
      <Svg width={42} height={60} viewBox="200 0 700 1000">
        <Path
          fill="white"
          d="M598 0C501 52 422 175 434 292C439 370 477 461 470 521C464 572 430 592 388 590C320 587 265 526 281 394C229 481 205 576 210 669C218 869 348 986 556 984C737 983 877 866 879 686C883 523 821 406 690 291C590 203 531 105 598 0Z"
        />
      </Svg>
    </View>
  );
}

function ReadingCover({ uri, style }: { uri: string; style?: StyleProp<ViewStyle> }) {
  const [aspectRatio, setAspectRatio] = useState(16 / 10);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    setFailed(false);
    Image.getSize(
      uri,
      (w, h) => {
        if (active && w > 0 && h > 0) {
          setAspectRatio(Math.min(2.2, Math.max(0.6, w / h)));
        }
      },
      () => { /* Conserve le ratio par défaut si le préchargement des dimensions échoue. */ },
    );
    return () => { active = false; };
  }, [uri]);

  if (failed) return null;
  return (
    <View style={[style, { aspectRatio }]}>
      <Image
        source={{ uri }}
        accessibilityLabel="Couverture du Breakfast"
        resizeMode="cover"
        style={{ width: '100%', height: '100%' }}
        onError={() => setFailed(true)}
        onLoad={(event) => {
          const native = event?.nativeEvent as { source?: { width?: number; height?: number }; width?: number; height?: number } | undefined;
          const w = native?.source?.width ?? native?.width ?? 0;
          const h = native?.source?.height ?? native?.height ?? 0;
          if (w > 0 && h > 0) {
            setAspectRatio(Math.min(2.2, Math.max(0.6, w / h)));
          }
        }}
      />
    </View>
  );
}

function HeroCoverBackground({ uri, style }: { uri?: string; style: StyleProp<ImageStyle> }) {
  const [failedUri, setFailedUri] = useState<string | null>(null);
  if (!uri || failedUri === uri) return null;
  return (
    <Image
      source={{ uri }}
      resizeMode="cover"
      style={style}
      onError={() => setFailedUri(uri)}
    />
  );
}

export function BreakfastsScreen({
  dailyBreakfast,
  breakfasts,
  playback,
  onDownload,
  loading = false,
  refreshing = false,
  onRefresh,
  onBack,
  onOpenProfile,
  onOpenNotifications,
  unreadNotifCount,
  initialTab = 'watch',
  modeRequest,
  initialBreakfastId,
  watchingId: controlledWatchingId,
  onWatchingIdChange,
  collections: parentCollections,
  onUpdateCollections,
  playbackSequence = null,
  onStartSequence,
  onStepSequence,
  onStopSequence,
  navHeight = 80,
  onDetailOpenChange,
}: Props) {
  const { isDark, colors: c, toggleTheme } = useTheme();
  const { t, locale } = useLanguage();
  const s = useMemo(() => createBreakfastStyles(c, isDark), [c, isDark]);
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const compact = width < 370;
  const gutter = compact ? 16 : 20;

  // Mode actif : 'watch' (« Regarder » par défaut selon le cadrage MVP) ou 'read' (« Lire »)
  const [activeMode, setActiveMode] = useState<'watch' | 'read'>(initialTab);
  const [feedMode, setFeedMode] = useState<'watch' | 'read' | 'queue' | 'playlists'>(initialTab);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTag, setSelectedTag] = useState('Tous');
  const [readingId, setReadingId] = useState(initialTab === 'read' ? initialBreakfastId : undefined);
  const [localWatchingId, setLocalWatchingId] = useState(initialTab === 'watch' ? initialBreakfastId : undefined);
  const [localCollections, setLocalCollections] = useState<BreakfastCollectionsState>(EMPTY_BREAKFAST_COLLECTIONS);
  const collections = parentCollections ?? localCollections;
  const updateCollections = onUpdateCollections ?? setLocalCollections;
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(null);
  const [playlistPickerItem, setPlaylistPickerItem] = useState<BreakfastItem | null>(null);

  useEffect(() => {
    if (!modeRequest?.revision) return;
    setFeedMode(modeRequest.mode);
    if (modeRequest.mode === 'watch' || modeRequest.mode === 'read') {
      setActiveMode(modeRequest.mode);
    } else if (modeRequest.mode === 'playlists' && modeRequest.playlistId) {
      setSelectedPlaylistId(modeRequest.playlistId);
    }
  }, [modeRequest?.revision, modeRequest?.mode, modeRequest?.playlistId]);
  const isControlledWatching = onWatchingIdChange !== undefined;
  const watchingId = isControlledWatching ? controlledWatchingId : localWatchingId;
  const setWatchingId = (nextId?: string) => {
    const normalized = nextId && nextId === dailyBreakfast?.id ? undefined : nextId;
    if (isControlledWatching) {
      onWatchingIdChange(normalized);
    } else {
      setLocalWatchingId(normalized);
    }
  };
  const playingBreakfast = resolveActiveVideoBreakfast(breakfasts, dailyBreakfast, watchingId);
  const readingBreakfast = watchingId && playingBreakfast && playingBreakfast.format !== 'video' ? playingBreakfast
    : dailyBreakfast && dailyBreakfast.format !== 'video' ? dailyBreakfast
    : breakfasts.find(item => item.format !== 'video') ?? dailyBreakfast;
  const selectedBreakfast = dailyBreakfast && readingId === dailyBreakfast.id
    ? dailyBreakfast
    : breakfasts.find(item => item.id === readingId);
  const heroBreakfast = activeMode === 'watch' || feedMode === 'queue' || feedMode === 'playlists'
    ? playingBreakfast
    : readingBreakfast;
  const showPlayer = Boolean((activeMode === 'watch' || playbackSequence) && heroBreakfast && hasBreakfastVideo(heroBreakfast));
  const queuedPlayableCount = useMemo(
    () => resolvePlayableSequenceBreakfasts(collections.queueIds, breakfasts).length,
    [collections.queueIds, breakfasts],
  );
  const queuedIdSet = useMemo(() => new Set(collections.queueIds), [collections.queueIds]);
  const launchSequence = (params: {
    kind: 'queue' | 'playlist';
    itemIds: string[];
    startIndex?: number;
    playlistId?: string;
    playlistName?: string;
  }) => {
    setActiveMode('watch');
    if (onStartSequence) {
      onStartSequence(params);
    } else if (params.itemIds.length > 0) {
      const idx = Math.max(0, Math.min(params.startIndex ?? 0, params.itemIds.length - 1));
      setWatchingId(params.itemIds[idx]);
    }
    feedRef.current?.scrollTo({ y: 0, animated: true });
  };
  const categories = useMemo(() => {
    const dynamicTags = Array.from(new Set(breakfasts.flatMap(item => item.tags)));
    return ['Tous', ...dynamicTags];
  }, [breakfasts]);

  const feedRef = useRef<ComponentRef<typeof ScrollView>>(null);

  useEffect(() => {
    if (onDetailOpenChange) {
      onDetailOpenChange(!!selectedBreakfast);
    }
  }, [selectedBreakfast, onDetailOpenChange]);

  useEffect(() => {
    if (playbackSequence && selectedBreakfast && activeMode === 'watch' && playingBreakfast && playingBreakfast.id !== selectedBreakfast.id) {
      setReadingId(playingBreakfast.id);
    }
  }, [playbackSequence, selectedBreakfast, activeMode, playingBreakfast]);

  // Gestion du retour physique Android
  useEffect(() => {
    const handler = BackHandler.addEventListener('hardwareBackPress', () => {
      if (selectedBreakfast) {
        setReadingId(undefined);
        return true;
      }
      if (searchQuery.trim().length > 0) {
        setSearchQuery('');
        return true;
      }
      if (onBack) {
        onBack();
        return true;
      }
      return false;
    });
    return () => handler.remove();
  }, [selectedBreakfast, searchQuery, onBack]);

  // Filtrage des Breakfasts selon la recherche et la catégorie
  // Selon le cadrage MVP : "La recherche couvre tout l’historique, y compris les contenus masqués par la période affichée."
  const filteredBreakfasts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return breakfasts.filter(item => {
      if (activeMode === 'watch' ? !hasBreakfastVideo(item) : item.format === 'video') return false;

      // Filtre tag
      if (selectedTag !== 'Tous' && !item.tags.includes(selectedTag)) {
        return false;
      }

      // Filtre texte libre
      if (!q) return true;
      const inTitle = item.title.toLowerCase().includes(q);
      const inScripture = item.scriptureRef.toLowerCase().includes(q) || item.scriptureText.toLowerCase().includes(q);
      const inAuthor = item.author.toLowerCase().includes(q);
      const inTags = item.tags.some(t => t.toLowerCase().includes(q));
      const inText = item.text.toLowerCase().includes(q);
      const inSummary = item.summary.toLowerCase().includes(q);
      return inTitle || inScripture || inAuthor || inTags || inText || inSummary;
    });
  }, [activeMode, breakfasts, searchQuery, selectedTag]);

  // Breakfast du jour à la une (affiché si pas de recherche spécifique ou s'il fait partie des résultats)
  const showHero = Boolean(heroBreakfast) && (
    (showPlayer && (!!watchingId || !!playbackSequence))
    || ((feedMode === 'watch' || feedMode === 'read') && (
      (!searchQuery.trim() && selectedTag === 'Tous')
      || filteredBreakfasts.some(item => item.id === heroBreakfast?.id)
    ))
  );

  const archiveBreakfasts = getBreakfastArchive(filteredBreakfasts, heroBreakfast?.id);

  const handleShare = async (item: BreakfastItem) => {
    try {
      await Share.share({
        title: item.title,
        message: formatBreakfastShare(item),
      });
    } catch {
      Alert.alert('Partage indisponible', 'Veuillez réessayer dans un instant.');
    }
  };

  const openReading = (item: BreakfastItem) => {
    setActiveMode('read');
    setReadingId(item.id);
  };

  return (
    <View style={s.root}>
      <FiligraneWatermark opacity={0.15} />
      {selectedBreakfast ? (
        <View style={s.grow}>
          {/* Header du détail */}
          <View style={s.detailHeader}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Retour à la liste des Breakfasts"
              onPress={() => setReadingId(undefined)}
              style={({ pressed }) => [s.iconButton, pressed && s.pressed]}
            >
              <ArrowLeft size={22} color={c.text} strokeWidth={2} />
            </Pressable>

            {/* Sélecteur de mode dans le détail */}
            <View style={s.detailSegment}>
              <Pressable
                accessibilityRole="tab"
                accessibilityLabel="Mode vidéo"
                accessibilityState={{ selected: activeMode === 'watch' }}
                onPress={() => {
                  setActiveMode('watch');
                  if (hasBreakfastVideo(selectedBreakfast)) {
                    setWatchingId(selectedBreakfast.id);
                  }
                }}
                style={[
                  s.detailSegmentTab,
                  activeMode === 'watch' && s.detailSegmentTabActive,
                ]}
              >
                <CirclePlay
                  size={15}
                  color={activeMode === 'watch' ? (isDark ? c.onHeroAction : '#FFFFFF') : c.muted}
                  strokeWidth={2}
                />
                <Text
                  style={[
                    s.detailSegmentText,
                    activeMode === 'watch' && s.detailSegmentTextActive,
                  ]}
                >
                  Vidéo
                </Text>
              </Pressable>

              <Pressable
                accessibilityRole="tab"
                accessibilityLabel="Mode lecture"
                accessibilityState={{ selected: activeMode === 'read' }}
                onPress={() => setActiveMode('read')}
                style={[
                  s.detailSegmentTab,
                  activeMode === 'read' && s.detailSegmentTabActive,
                ]}
              >
                <BookOpen
                  size={15}
                  color={activeMode === 'read' ? (isDark ? c.onHeroAction : '#FFFFFF') : c.muted}
                  strokeWidth={2}
                />
                <Text
                  style={[
                    s.detailSegmentText,
                    activeMode === 'read' && s.detailSegmentTextActive,
                  ]}
                >
                  Lecture
                </Text>
              </Pressable>
            </View>

            {activeMode === 'read' && (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Partager ce Breakfast"
                  onPress={() => handleShare(selectedBreakfast)}
                  style={({ pressed }) => [s.iconButton, pressed && s.pressed]}
                >
                  <Share2 size={21} color={c.text} strokeWidth={1.75} />
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Télécharger ce Breakfast"
                  onPress={() => onDownload({ item: selectedBreakfast, mode: 'read' })}
                  style={({ pressed }) => [s.iconButton, pressed && s.pressed]}
                >
                  <Download size={21} color={c.text} strokeWidth={1.75} />
                </Pressable>
              </View>
            )}
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={[
              s.detailScroll,
              { paddingBottom: navHeight + insets.bottom + 40 },
            ]}
          >
            {activeMode === 'watch' ? (
              // --- VUE VIDÉO ---
              <View>
                <View style={s.videoPlayerFrame}>
                  <BreakfastVideoPlayer
                    key={selectedBreakfast.id}
                    breakfast={selectedBreakfast}
                    playback={playback}
                    onShare={() => handleShare(selectedBreakfast)}
                    onDownload={() => onDownload({ item: selectedBreakfast, mode: 'watch' })}
                  />
                </View>

                {playbackSequence && onStepSequence && onStopSequence && (
                  <View style={{ paddingHorizontal: 20 }}>
                    <BreakfastSequenceBar
                      sequence={playbackSequence}
                      breakfasts={breakfasts}
                      onPrevious={() => { onStepSequence(-1); }}
                      onNext={() => { onStepSequence(1); }}
                      onStop={onStopSequence}
                    />
                  </View>
                )}

                {hasBreakfastVideo(selectedBreakfast) && (
                  <View style={s.detailCollectionRow}>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => {
                        const inQueue = queuedIdSet.has(selectedBreakfast.id);
                        updateCollections(prev =>
                          inQueue
                            ? removeFromBreakfastQueue(prev, selectedBreakfast.id)
                            : addToBreakfastQueue(prev, selectedBreakfast.id, 'end'),
                        );
                      }}
                      style={({ pressed }) => [s.collectionChip, queuedIdSet.has(selectedBreakfast.id) && s.collectionChipActive, pressed && s.pressed]}
                    >
                      {queuedIdSet.has(selectedBreakfast.id)
                        ? <Check size={14} color={c.action} strokeWidth={2.4} />
                        : <ListPlus size={14} color={c.text} strokeWidth={2} />}
                      <Text style={[s.collectionChipText, queuedIdSet.has(selectedBreakfast.id) && s.collectionChipTextActive]}>
                        {queuedIdSet.has(selectedBreakfast.id) ? 'Dans la file' : 'Ajouter à la file'}
                      </Text>
                    </Pressable>

                    <Pressable
                      accessibilityRole="button"
                      onPress={() => setPlaylistPickerItem(selectedBreakfast)}
                      style={({ pressed }) => [s.collectionChip, pressed && s.pressed]}
                    >
                      <FolderPlus size={14} color={c.text} strokeWidth={2} />
                      <Text style={s.collectionChipText}>Ajouter à une playlist</Text>
                    </Pressable>
                  </View>
                )}

                {/* Métadonnées et actions de la vidéo */}
                <View style={s.detailContent}>
                  <View style={s.tagRow}>
                    {selectedBreakfast.tags.map(tag => (
                      <View key={tag} style={s.tagBadge}>
                        <Text style={s.tagText}>{tag}</Text>
                      </View>
                    ))}
                    <Text style={s.metaDate}>{selectedBreakfast.formattedDate}</Text>
                  </View>

                  <Text style={s.detailTitle}>{selectedBreakfast.title}</Text>
                  {!!selectedBreakfast.author && <Text style={s.authorLine}>Par {selectedBreakfast.author}</Text>}

                  {/* Référence biblique */}
                  <View style={s.verseBanner}>
                    <Text style={s.verseRef}>{selectedBreakfast.scriptureRef}</Text>
                    {!!selectedBreakfast.scriptureText && <Text style={s.verseExcerpt}>{selectedBreakfast.scriptureText}</Text>}
                  </View>

                  {/* Description et points clés */}
                  <View style={s.sectionCard}>
                    <Text style={s.sectionCardTitle}>Points clés de la méditation</Text>
                    <Text style={s.bodyText}>{selectedBreakfast.summary}</Text>
                  </View>

                </View>
              </View>
            ) : (
              // --- VUE LECTURE (Livre / Éditoriale) ---
              <View>
                {/* En-tête éditorial : métadonnées et titre sur fond calme et 100% lisible */}
                <View style={s.readingEditorialHeader}>
                  <View style={s.readingMetaRow}>
                    <View style={s.readingPill}>
                      <Clock3 size={14} color={c.action} strokeWidth={2} />
                      <Text style={s.readingPillText}>{selectedBreakfast.readTime}</Text>
                    </View>
                    <Text style={s.readingDateText}>{selectedBreakfast.formattedDate}</Text>
                  </View>

                  <Text accessibilityRole="header" style={s.readingMainTitle}>
                    {selectedBreakfast.title}
                  </Text>
                  {!!selectedBreakfast.author && <Text style={s.readingAuthorText}>Par {selectedBreakfast.author}</Text>}
                </View>

                {/* Vignette d'illustration contenue et encadrée (sans aucun texte par-dessus) */}
                {(selectedBreakfast.coverUrl ?? selectedBreakfast.thumbnailUrl) && (
                  <ReadingCover
                    key={selectedBreakfast.coverUrl ?? selectedBreakfast.thumbnailUrl}
                    uri={(selectedBreakfast.coverUrl ?? selectedBreakfast.thumbnailUrl)!}
                    style={s.readingVignette}
                  />
                )}

                <View style={s.detailContent}>
                  {/* Encart du verset style livre */}
                  {!!selectedBreakfast.scriptureRef && (
                    <View style={s.scriptureBookBox}>
                      {!!selectedBreakfast.scriptureText && <Text style={s.scriptureBookText}>{selectedBreakfast.scriptureText}</Text>}
                      <Text style={s.scriptureBookRef}>{selectedBreakfast.scriptureRef}</Text>
                    </View>
                  )}

                  {/* Texte de la méditation */}
                  <View style={s.meditationBody}>
                    {!!selectedBreakfast.summary && <Text style={s.meditationParagraph}>{selectedBreakfast.summary}</Text>}
                    {selectedBreakfast.text.split('\n\n').map((paragraph, idx) => (
                      <Text key={idx} style={s.meditationParagraph}>
                        {paragraph}
                      </Text>
                    ))}
                  </View>

                  {/* Encadré : Prière du jour */}
                  {!!selectedBreakfast.prayer && <View style={s.prayerCard}>
                    <View style={s.prayerHeader}>
                      <Sparkles size={18} color={c.action} />
                      <Text style={s.prayerTitle}>Prière du jour</Text>
                    </View>
                    <Text style={s.prayerBody}>{selectedBreakfast.prayer}</Text>
                  </View>}

                  {/* Action Télécharger le PDF */}
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Télécharger la méditation en PDF"
                    onPress={() => onDownload({ item: selectedBreakfast, mode: 'read' })}
                    style={({ pressed }) => [s.downloadButton, pressed && s.pressed]}
                  >
                    <FileText size={19} color="#FFFFFF" strokeWidth={2} />
                    <Text style={s.downloadButtonLabel}>Télécharger le PDF</Text>
                  </Pressable>
                </View>
              </View>
            )}
          </ScrollView>
        </View>
      ) : (
      /* --- RENDU : PAGE PRINCIPALE BREAKFASTS --- */
      <View style={s.grow}>
        <ScrollView
          ref={feedRef}
          showsVerticalScrollIndicator={false}
          refreshControl={onRefresh ? (
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={c.action} colors={[c.action]} />
          ) : undefined}
          contentContainerStyle={[
            s.feedContainer,
            { paddingHorizontal: gutter, paddingBottom: navHeight + insets.bottom + 36 },
          ]}
        >
          {/* En-tête unifié de la page */}
          <AppHeader
            title={t('breakfasts.title')}
            subtitle={t('breakfasts.subtitle')}
            onBack={onBack}
            backAccessibilityLabel={t('common.back')}
            onOpenNotifications={onOpenNotifications}
            unreadNotifCount={unreadNotifCount}
          />

          {/* Composant de recherche dédié */}
          <View style={s.searchContainer}>
            <SearchBar
              value={searchQuery}
              onChangeText={setSearchQuery}
              onClear={() => setSearchQuery('')}
              placeholder={t('breakfasts.searchPlaceholder')}
            />
          </View>

          {/* Deux onglets principaux : « Regarder » et « Lire » */}
          <View accessibilityRole="tablist" style={s.tabsContainer}>
            <Pressable
              accessibilityRole="tab"
              accessibilityLabel="Onglet Regarder, vidéos"
              accessibilityState={{ selected: feedMode === 'watch' }}
              onPress={() => {
                setActiveMode('watch');
                setFeedMode('watch');
              }}
              style={({ pressed }) => [
                s.modeTab,
                feedMode === 'watch' && s.modeTabActive,
                pressed && s.pressed,
              ]}
            >
              <CirclePlay
                size={18}
                color={feedMode === 'watch' ? (isDark ? c.onHeroAction : '#FFFFFF') : c.muted}
                strokeWidth={2}
              />
              <Text
                style={[
                  s.modeTabLabel,
                  feedMode === 'watch' && s.modeTabLabelActive,
                ]}
              >
                {t('breakfasts.playVideo')}
              </Text>
            </Pressable>

            <Pressable
              accessibilityRole="tab"
              accessibilityLabel="Onglet Lire, méditations écrites"
              accessibilityState={{ selected: feedMode === 'read' }}
              onPress={() => {
                setActiveMode('read');
                setFeedMode('read');
              }}
              style={({ pressed }) => [
                s.modeTab,
                feedMode === 'read' && s.modeTabActive,
                pressed && s.pressed,
              ]}
            >
              <BookOpen
                size={18}
                color={feedMode === 'read' ? (isDark ? c.onHeroAction : '#FFFFFF') : c.muted}
                strokeWidth={2}
              />
              <Text
                style={[
                  s.modeTabLabel,
                  feedMode === 'read' && s.modeTabLabelActive,
                ]}
              >
                {t('breakfasts.readText')}
              </Text>
            </Pressable>
          </View>

          {/* Deux modes de lecture continue : File d’attente et Playlists (dossiers) */}
          <View accessibilityRole="tablist" style={s.sequenceTabsRow}>
            <Pressable
              accessibilityRole="tab"
              accessibilityLabel={`Mode File d’attente, ${queuedPlayableCount} Breakfasts`}
              accessibilityState={{ selected: feedMode === 'queue' }}
              onPress={() => setFeedMode('queue')}
              style={({ pressed }) => [
                s.sequenceTabBtn,
                feedMode === 'queue' && s.sequenceTabBtnActive,
                pressed && s.pressed,
              ]}
            >
              <ListVideo
                size={16}
                color={feedMode === 'queue' ? (isDark ? c.onHeroAction : '#FFFFFF') : c.action}
                strokeWidth={2}
              />
              <Text style={[s.sequenceTabLabel, feedMode === 'queue' && s.sequenceTabLabelActive]}>
                {t('breakfasts.queueTitle')}
              </Text>
              {queuedPlayableCount > 0 && (
                <View style={[s.sequenceCountPill, feedMode === 'queue' && s.sequenceCountPillActive]}>
                  <Text style={[s.sequenceCountText, feedMode === 'queue' && s.sequenceCountTextActive]}>
                    {queuedPlayableCount}
                  </Text>
                </View>
              )}
            </Pressable>

            <Pressable
              accessibilityRole="tab"
              accessibilityLabel={`Mode Playlists, ${collections.playlists.length} dossiers`}
              accessibilityState={{ selected: feedMode === 'playlists' }}
              onPress={() => setFeedMode('playlists')}
              style={({ pressed }) => [
                s.sequenceTabBtn,
                feedMode === 'playlists' && s.sequenceTabBtnActive,
                pressed && s.pressed,
              ]}
            >
              <Folder
                size={16}
                color={feedMode === 'playlists' ? (isDark ? c.onHeroAction : '#FFFFFF') : c.action}
                strokeWidth={2}
              />
              <Text style={[s.sequenceTabLabel, feedMode === 'playlists' && s.sequenceTabLabelActive]}>
                {locale === 'en' ? 'Playlists' : 'Playlists'}
              </Text>
              {collections.playlists.length > 0 && (
                <View style={[s.sequenceCountPill, feedMode === 'playlists' && s.sequenceCountPillActive]}>
                  <Text style={[s.sequenceCountText, feedMode === 'playlists' && s.sequenceCountTextActive]}>
                    {collections.playlists.length}
                  </Text>
                </View>
              )}
            </Pressable>
          </View>

          {/* Chips thématiques / Filtres */}
          {(feedMode === 'watch' || feedMode === 'read') && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={s.chipScroller}
            contentContainerStyle={s.chipScrollerContent}
          >
            {categories.map(category => {
              const selected = selectedTag === category;
              return (
                <Pressable
                  key={category}
                  accessibilityRole="button"
                  accessibilityLabel={`Thème ${category}`}
                  accessibilityState={{ selected }}
                  onPress={() => setSelectedTag(category)}
                  style={({ pressed }) => [
                    s.categoryChip,
                    selected && s.categoryChipActive,
                    pressed && s.pressed,
                  ]}
                >
                  <Text
                    style={[
                      s.categoryChipText,
                      selected && s.categoryChipTextActive,
                    ]}
                  >
                    {category}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
          )}

          {showHero && heroBreakfast && (
            <View style={s.heroSection}>
              <View style={[s.heroCard, !showPlayer && { minHeight: compact ? 260 : 280 }]}>
                {showPlayer ? (
                  <BreakfastVideoPlayer
                    key={heroBreakfast.id}
                    breakfast={heroBreakfast}
                    playback={playback}
                    onRead={heroBreakfast.format === 'video' ? undefined : () => openReading(heroBreakfast)}
                    onShare={() => handleShare(heroBreakfast)}
                    onDownload={() => onDownload({ item: heroBreakfast, mode: 'all' })}
                  />
                ) : (
                  <>
                    <HeroCoverBackground
                      uri={
                        activeMode === 'read'
                          ? (heroBreakfast.coverUrl ?? heroBreakfast.thumbnailUrl)
                          : (heroBreakfast.thumbnailUrl ?? heroBreakfast.coverUrl)
                      }
                      style={[StyleSheet.absoluteFill, s.coverImage]}
                    />
                    <LinearGradient
                      colors={['rgba(17,26,42,0.15)', 'rgba(13,27,29,0.5)', 'rgba(8,23,24,0.95)']}
                      locations={[0, 0.35, 1]}
                      style={[StyleSheet.absoluteFill, s.coverImage]}
                    />
                    <FlameWatermark />
                    <View style={s.heroContent}>
                      <View style={s.heroTopRow}>
                        <View style={s.dailyBadge}>
                          <Text style={s.dailyBadgeText}>
                            {heroBreakfast.id === dailyBreakfast?.id ? 'Breakfast du jour' : 'Publication sélectionnée'}
                          </Text>
                        </View>
                        <View style={s.heroDuration}>
                          <Clock3 size={15} color="#FFFFFF" strokeWidth={1.5} />
                          <Text style={s.heroDurationText}>{activeMode === 'watch' ? heroBreakfast.duration : heroBreakfast.readTime}</Text>
                        </View>
                      </View>
                      <View style={s.heroSpacer} />
                      <Text accessibilityRole="header" textBreakStrategy="balanced" lineBreakStrategyIOS="push-out" style={[s.heroTitle, compact && { fontSize: 24, lineHeight: 30 }]}>
                        {heroBreakfast.title}
                      </Text>
                      <Text style={s.heroVerse}>{[heroBreakfast.scriptureRef, heroBreakfast.author].filter(Boolean).join(' · ')}</Text>
                      <BreakfastCardActions
                        onRead={heroBreakfast.format === 'video' ? undefined : () => openReading(heroBreakfast)}
                        onShare={() => handleShare(heroBreakfast)}
                        onDownload={() => onDownload({ item: heroBreakfast, mode: activeMode === 'watch' ? 'all' : 'read' })}
                      />
                    </View>
                  </>
                )}
              </View>

              {playbackSequence && onStepSequence && onStopSequence && (
                <BreakfastSequenceBar
                  sequence={playbackSequence}
                  breakfasts={breakfasts}
                  onPrevious={() => { onStepSequence(-1); }}
                  onNext={() => { onStepSequence(1); }}
                  onStop={onStopSequence}
                  onOpenMode={(mode, playlistId) => {
                    if (mode === 'playlist') {
                      setFeedMode('playlists');
                      if (playlistId) setSelectedPlaylistId(playlistId);
                    } else {
                      setFeedMode('queue');
                    }
                  }}
                />
              )}

              {hasBreakfastVideo(heroBreakfast) && feedMode === 'watch' && (
                <View style={s.heroCollectionRow}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      const inQueue = queuedIdSet.has(heroBreakfast.id);
                      updateCollections(prev =>
                        inQueue
                          ? removeFromBreakfastQueue(prev, heroBreakfast.id)
                          : addToBreakfastQueue(prev, heroBreakfast.id, 'end'),
                      );
                    }}
                    style={({ pressed }) => [s.collectionChip, queuedIdSet.has(heroBreakfast.id) && s.collectionChipActive, pressed && s.pressed]}
                  >
                    {queuedIdSet.has(heroBreakfast.id)
                      ? <Check size={14} color={c.action} strokeWidth={2.4} />
                      : <ListPlus size={14} color={c.text} strokeWidth={2} />}
                    <Text style={[s.collectionChipText, queuedIdSet.has(heroBreakfast.id) && s.collectionChipTextActive]}>
                      {queuedIdSet.has(heroBreakfast.id) ? 'Dans la file' : 'Ajouter à la file'}
                    </Text>
                  </Pressable>

                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setPlaylistPickerItem(heroBreakfast)}
                    style={({ pressed }) => [s.collectionChip, pressed && s.pressed]}
                  >
                    <FolderPlus size={14} color={c.text} strokeWidth={2} />
                    <Text style={s.collectionChipText}>Ajouter à une playlist</Text>
                  </Pressable>
                </View>
              )}
            </View>
          )}

          {feedMode === 'queue' ? (
            <BreakfastQueueView
              breakfasts={breakfasts}
              collections={collections}
              onUpdateCollections={updateCollections}
              playbackSequence={playbackSequence}
              activeWatchingId={heroBreakfast?.id}
              onStartSequence={launchSequence}
            />
          ) : feedMode === 'playlists' ? (
            <BreakfastPlaylistsView
              breakfasts={breakfasts}
              collections={collections}
              onUpdateCollections={updateCollections}
              selectedPlaylistId={selectedPlaylistId}
              onSelectPlaylistId={setSelectedPlaylistId}
              playbackSequence={playbackSequence}
              activeWatchingId={heroBreakfast?.id}
              onStartSequence={launchSequence}
            />
          ) : (
          /* LISTE HISTORIQUE / RÉSULTATS */
          <View style={s.archiveSection}>
            <View style={s.archiveHeadingRow}>
              <Text accessibilityRole="header" style={s.archiveTitle}>
                {searchQuery.trim()
                  ? `Résultats (${archiveBreakfasts.length})`
                  : dailyBreakfast && archiveBreakfasts.some(item => item.id === dailyBreakfast.id)
                    ? 'Breakfast du jour et précédents'
                    : 'Breakfasts précédents'}
              </Text>
              {searchQuery.trim().length > 0 && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Effacer la recherche"
                  onPress={() => setSearchQuery('')}
                  style={({ pressed }) => [s.clearFilterBtn, pressed && s.pressed]}
                >
                  <Text style={s.clearFilterText}>Effacer</Text>
                </Pressable>
              )}
            </View>

            {archiveBreakfasts.length === 0 ? (
              <View style={s.emptyState}>
                <View style={s.emptyIconCircle}>
                  <BookOpen size={36} color={c.action} strokeWidth={1.5} />
                </View>
                <Text style={s.emptyTitle}>
                  {loading
                    ? breakfastLoadingLabel
                    : searchQuery.trim() || selectedTag !== 'Tous'
                      ? 'Aucun Breakfast trouvé'
                      : breakfasts.length === 0
                        ? 'Aucun Breakfast publié pour le moment'
                        : 'Aucun autre Breakfast'}
                </Text>
                {!loading && <Text style={s.emptySubtitle}>
                  {searchQuery.trim()
                    ? `Aucune méditation ne correspond à « ${searchQuery} ».`
                    : 'Dès que d’autres Breakfasts seront publiés, vous les retrouverez ici.'}
                </Text>}
                {(searchQuery.trim() || selectedTag !== 'Tous') ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Réinitialiser la recherche"
                    onPress={() => {
                      setSearchQuery('');
                      setSelectedTag('Tous');
                    }}
                    style={({ pressed }) => [s.emptyResetBtn, pressed && s.pressed]}
                  >
                    <Text style={s.emptyResetBtnText}>Voir tout l’historique</Text>
                  </Pressable>
                ) : onRefresh ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Actualiser les Breakfasts"
                    onPress={onRefresh}
                    style={({ pressed }) => [s.emptyResetBtn, pressed && s.pressed]}
                  >
                    <Text style={s.emptyResetBtnText}>Actualiser</Text>
                  </Pressable>
                ) : null}
              </View>
            ) : (
              // CARTES DES BREAKFASTS
              archiveBreakfasts.map(item => {
                const canQueue = activeMode === 'watch' && hasBreakfastVideo(item);
                const inQueue = canQueue && queuedIdSet.has(item.id);
                return (
                <View key={item.id} style={s.cardShell}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={[item.title, item.date, item.duration].filter(Boolean).join(', ')}
                    onPress={() => {
                      if (activeMode === 'watch') {
                        setWatchingId(item.id);
                        feedRef.current?.scrollTo({ y: 0, animated: true });
                      } else {
                        openReading(item);
                      }
                    }}
                    style={({ pressed }) => [s.cardItemInner, pressed && s.pressed]}
                  >
                    {/* Miniature avec badge vidéo ou lecture */}
                    <View style={s.thumbnailWrapper}>
                      <HeroCoverBackground
                        uri={
                          activeMode === 'read'
                            ? (item.coverUrl ?? item.thumbnailUrl)
                            : (item.thumbnailUrl ?? item.coverUrl)
                        }
                        style={s.thumbnailImage}
                      />
                      <LinearGradient
                        pointerEvents="none"
                        colors={['transparent', 'rgba(8,23,24,0.6)']}
                        style={StyleSheet.absoluteFill}
                      />
                      <View style={s.thumbBadge}>
                        {activeMode === 'watch' ? (
                          <CirclePlay size={16} color="#FFFFFF" strokeWidth={2} />
                        ) : (
                          <BookOpen size={14} color="#FFFFFF" strokeWidth={2} />
                        )}
                        <Text style={s.thumbBadgeText}>
                          {activeMode === 'watch' ? item.duration : item.readTime}
                        </Text>
                      </View>
                    </View>

                    {/* Informations texte */}
                    <View style={s.cardInfo}>
                      {(!!(item.date || item.scriptureRef) || (dailyBreakfast && item.id === dailyBreakfast.id)) && (
                        <View style={s.cardMetaRow}>
                          {dailyBreakfast && item.id === dailyBreakfast.id && (
                            <View style={s.dailyListBadge}>
                              <Text style={s.dailyListBadgeText}>Breakfast du jour</Text>
                            </View>
                          )}
                          {!!item.date && <Text style={s.cardDate}>{item.date}</Text>}
                          {!!item.scriptureRef && <Text style={s.cardScripture}>{item.scriptureRef}</Text>}
                        </View>
                      )}
                      <Text numberOfLines={2} style={s.cardTitle}>
                        {item.title}
                      </Text>
                      {!!item.summary && <Text numberOfLines={2} style={s.cardSummary}>{item.summary}</Text>}
                    </View>

                    <ChevronRight size={18} color={c.muted} strokeWidth={1.5} />
                  </Pressable>

                  {canQueue && (
                    <View style={s.cardCollectionActions}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={inQueue ? `Retirer ${item.title} de la file` : `Ajouter ${item.title} à la file d’attente`}
                        onPress={() => {
                          updateCollections(prev =>
                            inQueue
                              ? removeFromBreakfastQueue(prev, item.id)
                              : addToBreakfastQueue(prev, item.id, 'end'),
                          );
                        }}
                        style={({ pressed }) => [s.collectionChip, inQueue && s.collectionChipActive, pressed && s.pressed]}
                      >
                        {inQueue
                          ? <Check size={13} color={c.action} strokeWidth={2.4} />
                          : <ListPlus size={13} color={c.text} strokeWidth={2} />}
                        <Text style={[s.collectionChipText, inQueue && s.collectionChipTextActive]}>
                          {inQueue ? 'Dans la file' : 'Ajouter à la file'}
                        </Text>
                      </Pressable>

                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Ajouter ${item.title} à une playlist`}
                        onPress={() => setPlaylistPickerItem(item)}
                        style={({ pressed }) => [s.collectionChip, pressed && s.pressed]}
                      >
                        <FolderPlus size={13} color={c.text} strokeWidth={2} />
                        <Text style={s.collectionChipText}>Playlist</Text>
                      </Pressable>
                    </View>
                  )}
                </View>
                );
              })
            )}
          </View>
          )}
        </ScrollView>
      </View>
      )}

      <PlaylistPickerModal
        breakfast={playlistPickerItem}
        collections={collections}
        onUpdateCollections={updateCollections}
        onClose={() => setPlaylistPickerItem(null)}
      />

    </View>
  );
}

function createBreakfastStyles(c: ThemeColors, isDark: boolean) {
  return StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: c.canvas,
  },
  grow: {
    flex: 1,
  },
  feedContainer: {
    paddingTop: 12,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 16,
  },
  titleBlock: {
    flex: 1,
  },
  pageTitle: {
    fontFamily: fonts.bold,
    fontSize: 28,
    color: c.text,
    letterSpacing: -0.4,
  },
  pageSubtitle: {
    fontFamily: fonts.body,
    fontSize: 14,
    color: c.muted,
    marginTop: 2,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconButton: {
    width: controls.touchSize,
    height: controls.touchSize,
    borderRadius: 24,
    backgroundColor: c.surface,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: isDark ? c.moonlightBorder : c.divider,
  },
  searchContainer: {
    marginBottom: 16,
  },
  tabsContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: isDark ? c.surfaceRaised : '#EAE6DC',
    borderRadius: 28,
    padding: 4,
    marginBottom: 10,
  },
  sequenceTabsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 14,
  },
  sequenceTabBtn: {
    flex: 1,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 18,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.divider,
  },
  sequenceTabBtnActive: {
    backgroundColor: c.action,
    borderColor: c.action,
  },
  sequenceTabLabel: {
    fontFamily: fonts.heading,
    fontSize: 13,
    lineHeight: 18,
    color: c.text,
  },
  sequenceTabLabelActive: {
    color: isDark ? c.onHeroAction : '#FFFFFF',
  },
  sequenceCountPill: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 6,
    backgroundColor: c.mint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sequenceCountPillActive: {
    backgroundColor: 'rgba(255,255,255,0.22)',
  },
  sequenceCountText: {
    fontFamily: fonts.bold,
    fontSize: 11,
    color: c.action,
  },
  sequenceCountTextActive: {
    color: isDark ? c.onHeroAction : '#FFFFFF',
  },
  modeTab: {
    flex: 1,
    minHeight: controls.touchSize,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 24,
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  modeTabActive: {
    backgroundColor: c.action,
  },
  modeTabLabel: {
    fontFamily: fonts.medium,
    fontSize: 14,
    lineHeight: 19,
    color: c.muted,
    textAlign: 'center',
    textAlignVertical: 'center',
    includeFontPadding: false,
  },
  modeTabLabelActive: {
    color: isDark ? c.onHeroAction : '#FFFFFF',
    fontFamily: fonts.heading,
  },
  chipScroller: {
    marginBottom: 18,
    marginHorizontal: -4,
  },
  chipScrollerContent: {
    paddingHorizontal: 4,
    gap: 8,
  },
  categoryChip: {
    minHeight: controls.touchSize,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.divider,
  },
  categoryChipActive: {
    backgroundColor: c.mint,
    borderColor: c.action,
  },
  categoryChipText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 18,
    color: c.muted,
    textAlignVertical: 'center',
    includeFontPadding: false,
  },
  categoryChipTextActive: {
    color: c.action,
    fontFamily: fonts.heading,
  },
  heroSection: {
    marginBottom: 24,
  },
  heroCard: {
    borderRadius: 24,
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: '#1B293D',
  },
  coverImage: {
    width: '100%',
    height: '100%',
  },
  watermark: {
    position: 'absolute',
    top: 14,
    right: 14,
    opacity: 0.2,
  },
  heroContent: {
    flex: 1,
    padding: 20,
    justifyContent: 'flex-end',
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  dailyBadge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    backgroundColor: 'rgba(84,221,208,0.22)',
    borderWidth: 1,
    borderColor: 'rgba(84,221,208,0.5)',
  },
  dailyBadgeText: {
    fontFamily: fonts.heading,
    fontSize: 11,
    color: '#54DDD0',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  heroDuration: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  heroDurationText: {
    fontFamily: fonts.body,
    fontSize: 13,
    color: '#FFFFFF',
  },
  heroSpacer: {
    height: 18,
  },
  heroTitle: {
    fontFamily: fonts.bold,
    fontSize: 26,
    lineHeight: 32,
    color: '#FFFFFF',
  },
  heroVerse: {
    fontFamily: fonts.body,
    fontSize: 13,
    color: '#E0E8EE',
    marginTop: 6,
    marginBottom: 16,
  },
  archiveSection: {
    gap: 12,
  },
  archiveHeadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  archiveTitle: {
    fontFamily: fonts.heading,
    fontSize: 19,
    color: c.text,
  },
  clearFilterBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  clearFilterText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: c.action,
  },
  cardShell: {
    backgroundColor: c.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: c.divider,
    overflow: 'hidden',
  },
  cardItemInner: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    gap: 12,
  },
  cardCollectionActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingHorizontal: 12,
    paddingBottom: 10,
    paddingTop: 2,
  },
  heroCollectionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 10,
  },
  detailCollectionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingHorizontal: 20,
    marginTop: 12,
  },
  collectionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 12,
    backgroundColor: isDark ? c.surfaceRaised : '#F4F1EA',
    borderWidth: 1,
    borderColor: c.divider,
  },
  collectionChipActive: {
    backgroundColor: c.mint,
    borderColor: c.action,
  },
  collectionChipText: {
    fontFamily: fonts.heading,
    fontSize: 12,
    color: c.text,
  },
  collectionChipTextActive: {
    color: c.action,
  },
  cardItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    backgroundColor: c.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: c.divider,
    gap: 12,
  },
  thumbnailWrapper: {
    width: 90,
    height: 80,
    borderRadius: 12,
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: '#1B293D',
  },
  thumbnailImage: {
    width: '100%',
    height: '100%',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: controls.photoOutline,
    borderRadius: 12,
  },
  thumbBadge: {
    position: 'absolute',
    bottom: 4,
    left: 4,
    right: 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  thumbBadgeText: {
    fontFamily: fonts.medium,
    fontSize: 10,
    color: '#FFFFFF',
  },
  cardInfo: {
    flex: 1,
    gap: 3,
  },
  cardMetaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  dailyListBadge: {
    backgroundColor: isDark ? 'rgba(84, 221, 208, 0.16)' : c.mint,
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  dailyListBadgeText: {
    fontFamily: fonts.heading,
    fontSize: 10,
    color: c.action,
  },
  cardDate: {
    fontFamily: fonts.medium,
    fontSize: 11,
    color: c.muted,
  },
  cardScripture: {
    fontFamily: fonts.heading,
    fontSize: 11,
    color: c.action,
  },
  cardTitle: {
    fontFamily: fonts.heading,
    fontSize: 15,
    color: c.text,
    lineHeight: 20,
  },
  cardSummary: {
    fontFamily: fonts.body,
    fontSize: 12,
    color: c.muted,
    lineHeight: 16,
  },
  emptyState: {
    alignItems: 'center',
    paddingVertical: 40,
    paddingHorizontal: 20,
    backgroundColor: c.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: c.divider,
    marginTop: 8,
  },
  emptyIconCircle: {
    width: 70,
    height: 70,
    borderRadius: 35,
    backgroundColor: c.mint,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  emptyTitle: {
    fontFamily: fonts.heading,
    fontSize: 18,
    color: c.text,
    marginBottom: 8,
    textAlign: 'center',
  },
  emptySubtitle: {
    fontFamily: fonts.body,
    fontSize: 14,
    color: c.muted,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 20,
  },
  emptyResetBtn: {
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 22,
    backgroundColor: c.action,
  },
  emptyResetBtnText: {
    fontFamily: fonts.heading,
    fontSize: 14,
    color: '#FFFFFF',
  },
  // DETAIL STYLES
  detailHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.divider,
  },
  detailSegment: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: isDark ? c.surfaceRaised : '#EAE6DC',
    borderRadius: 20,
    padding: 3,
  },
  detailSegmentTab: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 18,
    gap: 6,
  },
  detailSegmentTabActive: {
    backgroundColor: c.action,
  },
  detailSegmentText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    lineHeight: 16,
    color: c.muted,
    textAlign: 'center',
    textAlignVertical: 'center',
    includeFontPadding: false,
  },
  detailSegmentTextActive: {
    color: isDark ? c.onHeroAction : '#FFFFFF',
    fontFamily: fonts.heading,
  },
  detailScroll: {
    paddingTop: 8,
  },
  videoPlayerFrame: { marginHorizontal: 20, marginTop: 10, borderRadius: 20, overflow: 'hidden' },
  readingEditorialHeader: {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 14,
    gap: 8,
  },
  readingMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  readingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: c.mint,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#C2E0DA',
  },
  readingPillText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: c.action,
  },
  readingDateText: {
    fontFamily: fonts.body,
    fontSize: 13,
    color: c.muted,
  },
  readingMainTitle: {
    fontFamily: fonts.bold,
    fontSize: 26,
    lineHeight: 33,
    color: c.text,
    letterSpacing: -0.3,
  },
  readingAuthorText: {
    fontFamily: fonts.medium,
    fontSize: 14,
    color: c.muted,
  },
  readingVignette: {
    alignSelf: 'stretch',
    maxHeight: 420,
    marginHorizontal: 20,
    borderRadius: 20,
    overflow: 'hidden',
    backgroundColor: isDark ? c.surfaceRaised : c.mint,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: c.divider,
    shadowColor: '#111A2A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 3,
  },
  detailContent: {
    paddingHorizontal: 20,
    paddingBottom: 24,
    gap: 16,
  },
  tagRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  tagBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    backgroundColor: c.mint,
  },
  tagText: {
    fontFamily: fonts.medium,
    fontSize: 11,
    color: c.action,
  },
  metaDate: {
    fontFamily: fonts.body,
    fontSize: 12,
    color: c.muted,
  },
  detailTitle: {
    fontFamily: fonts.bold,
    fontSize: 24,
    lineHeight: 30,
    color: c.text,
  },
  authorLine: {
    fontFamily: fonts.medium,
    fontSize: 14,
    color: c.muted,
    marginTop: -8,
  },
  verseBanner: {
    padding: 16,
    borderRadius: 16,
    backgroundColor: '#F7E9D3',
    borderLeftWidth: 4,
    borderLeftColor: c.amber,
    gap: 6,
  },
  verseRef: {
    fontFamily: fonts.heading,
    fontSize: 14,
    color: '#6B4823',
  },
  verseExcerpt: {
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 21,
    color: '#3F2C18',
    fontStyle: 'italic',
  },
  sectionCard: {
    padding: 16,
    borderRadius: 16,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.divider,
    gap: 8,
  },
  sectionCardTitle: {
    fontFamily: fonts.heading,
    fontSize: 15,
    color: c.text,
  },
  bodyText: {
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 22,
    color: c.text,
  },
  scriptureBookBox: {
    padding: 20,
    borderRadius: 18,
    backgroundColor: '#FBF8F2',
    borderWidth: 1,
    borderColor: '#E8E1D3',
    position: 'relative',
  },
  quoteSymbol: {
    fontSize: 48,
    fontFamily: fonts.bold,
    color: c.amber,
    lineHeight: 36,
    marginBottom: -8,
  },
  scriptureBookText: {
    fontFamily: fonts.body,
    fontSize: 15,
    lineHeight: 24,
    color: '#342B20',
    fontStyle: 'italic',
  },
  scriptureBookRef: {
    fontFamily: fonts.heading,
    fontSize: 13,
    color: c.action,
    marginTop: 10,
    textAlign: 'right',
  },
  meditationBody: {
    gap: 14,
  },
  meditationParagraph: {
    fontFamily: fonts.body,
    fontSize: 15,
    lineHeight: 25,
    color: c.text,
  },
  prayerCard: {
    padding: 18,
    borderRadius: 18,
    backgroundColor: c.mint,
    borderWidth: 1,
    borderColor: '#C2E0DA',
    gap: 10,
  },
  prayerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  prayerTitle: {
    fontFamily: fonts.heading,
    fontSize: 15,
    color: c.action,
  },
  prayerBody: {
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 22,
    color: '#153D38',
    fontStyle: 'italic',
  },
  downloadButton: {
    height: 50,
    borderRadius: 25,
    backgroundColor: c.action,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingHorizontal: 20,
    marginTop: 8,
    shadowColor: c.action,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 5,
    elevation: 3,
  },
  downloadButtonLabel: {
    fontFamily: fonts.heading,
    fontSize: 15,
    color: '#FFFFFF',
  },
  pressed: {
    opacity: controls.pressedOpacity,
  },
  });
}
