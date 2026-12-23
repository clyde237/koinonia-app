/** @jsxImportSource react */
// Cet écran utilise StyleSheet : conserver les callbacks natifs de Pressable.
// NativeWind 4 les intercepte et perd leurs styles (flex, arrondis, dimensions).
import {
  setActiveCommunityChat,
  syncSeenBreakfastAlarm,
  testBreakfastAlarm,
  testCommunityNotification,
  triggerCommunityMessageNotification,
  useBreakfastPush,
  useBreakfastPushStatus,
  wasRecentlyPushedForCommunity,
} from '../lib/breakfast-push';
import {
  computeCommunityNotificationTargets,
  computeTotalCommunityUnread,
  formatUnreadCountBadge,
} from '../lib/community-notifications-state';
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import {
  AccessibilityInfo, ActivityIndicator, Alert, AppState, BackHandler, Image, Modal, Platform, Pressable,
  RefreshControl, ScrollView, Share, StyleSheet, Text, View, useWindowDimensions,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { BlurTargetView, BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import {
  ArrowLeft, Bell, BookMarked, BookOpen, CalendarDays, ChevronRight, CirclePlay,
  Clock3, HeartHandshake, Home, LayoutGrid, MapPin, Settings, Share2, Users, X,
} from 'lucide-react-native';
import Svg, { Path } from 'react-native-svg';
import type { Breakfast } from '../data/home';
import type { BreakfastItem } from '../data/breakfasts';
import {
  formatEventLongDate,
  formatEventShortDate,
  loadEvents,
  type MobileEventItem,
} from '../lib/events-api';
import {
  loadCommunities,
  resolveCommunityPalette,
  type CommunityItem,
} from '../lib/communities-api';
import { DAILY_BIBLE_PASSAGE, type BiblePassage } from '../data/bible';
import {
  loadBibleFontSize,
  loadBibleVersion,
  loadPreferredFrenchBibleVersion,
  saveBibleFontSize,
  saveBibleVersion,
} from '../lib/bible-library';
import { DEFAULT_BIBLE_VERSION, type BibleVersionId } from '../data/bible';
import {
  DailyVerse,
  fetchDailyVerse,
  formatShareDailyVerse,
  getOfflineDailyVerse,
} from '../lib/daily-verse';
import { resolveHomeDailyVerseDisplay } from '../lib/bible-reference';
import { useKeyboardVisible } from '../lib/keyboard';
import {
  emptyBreakfastCatalogue,
  breakfastLoadingLabel,
  formatBreakfastShare,
  getNextBreakfastRefreshDelayMs,
  hasBreakfastVideo,
  loadBreakfastCatalogue,
  resolveActiveVideoBreakfast,
} from '../lib/breakfast-api';
import {
  EMPTY_BREAKFAST_COLLECTIONS,
  loadBreakfastCollections,
  saveBreakfastCollections,
  startSequenceFromIds,
  stepPlaybackSequence,
  syncSequenceWithCollections,
  type BreakfastCollectionsState,
  type PlaybackSequence,
} from '../lib/breakfast-collections';
import { buildBreakfastMediaMetadata } from '../lib/breakfast-playback';
import { BreakfastVideoPlayer, useBreakfastPlayer } from './BreakfastVideoPlayer';
import { BreakfastSequenceBar } from './BreakfastSequenceBar';
import { BreakfastCardActions } from './BreakfastCardActions';
import { BreakfastDefaultBackdrop } from './BreakfastDefaultBackdrop';
import { DownloadModal, type DownloadRequest } from './DownloadModal';
import { controls, fonts, type ThemeColors } from '../lib/theme';
import { useTheme } from '../lib/ThemeContext';
import { useLanguage } from '../lib/LanguageContext';
import { HeaderProfileProvider } from '../lib/HeaderProfileContext';
import { BreakfastsScreen } from './BreakfastsScreen';
import { GroupsScreen } from './GroupsScreen';
import { BIBLE_FONT_SIZES, BibleScreen, type FontSizeMode } from './BibleScreen';
import { LibraryScreen } from './LibraryScreen';
import { SettingsScreen } from './SettingsScreen';
import { AppHeader } from './AppHeader';
import { BottomNav, bottomNavOffset } from './BottomNav';
import { NotificationsMenu } from './NotificationsMenu';
import { FiligraneWatermark } from './FiligraneWatermark';
import { INITIAL_NOTIFICATIONS, type AppNotification } from '../data/notifications';

function CommunityAvatar({
  group,
  isDark,
  style,
}: {
  group: CommunityItem;
  isDark: boolean;
  style: object;
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const palette = resolveCommunityPalette(group.color);
  const showPhoto = Boolean(group.photoUrl && failedUrl !== group.photoUrl);

  if (showPhoto) {
    return (
      <View style={[style, { backgroundColor: isDark ? palette.darkBg : palette.lightBg, overflow: 'hidden' }]}>
        <Image
          source={{ uri: group.photoUrl }}
          style={{ width: '100%', height: '100%' }}
          resizeMode="cover"
          onError={() => setFailedUrl(group.photoUrl ?? null)}
        />
      </View>
    );
  }

  return (
    <View style={[style, { backgroundColor: isDark ? palette.darkBg : palette.lightBg, alignItems: 'center', justifyContent: 'center' }]}>
      <HeartHandshake size={22} color={palette.accent} strokeWidth={1.75} />
    </View>
  );
}

function EventPoster({
  uri,
  style,
  isDark,
  iconColor,
  tintBg,
  iconSize = 24,
}: {
  uri?: string;
  style: object;
  isDark: boolean;
  iconColor: string;
  tintBg: string;
  iconSize?: number;
}) {
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const showImage = Boolean(uri && failedUri !== uri);

  if (showImage) {
    return (
      <View style={[style, { backgroundColor: tintBg, overflow: 'hidden' }]}>
        <Image
          source={{ uri }}
          style={{ width: '100%', height: '100%' }}
          resizeMode="cover"
          onError={() => setFailedUri(uri ?? null)}
        />
      </View>
    );
  }

  return (
    <View
      style={[
        style,
        {
          backgroundColor: isDark ? tintBg : tintBg,
          alignItems: 'center',
          justifyContent: 'center',
        },
      ]}
    >
      <CalendarDays size={iconSize} color={iconColor} strokeWidth={1.6} />
    </View>
  );
}

type Props = {
  readerId: string;
  name: string;
  email?: string;
  phone?: string;
  country: string;
  city?: string;
  church?: string;
  noChurch?: boolean;
  period: string;
  profilePhoto: string | null;
  requestedGroups: string[];
  breakfastNotifications: boolean;
  onBreakfastNotificationsChange: (enabled: boolean) => void;
  communityNotifications: boolean;
  onCommunityNotificationsChange?: (enabled: boolean) => void;
  photoHeaders: Record<string, string>;
  emailVerified: boolean;
  busy: boolean;
  accountError: string;
  onSignOut: () => void;
  onChangePassword: () => void;
  onEditProfile: () => void;
  onVerifyEmail: () => void;
};

type Sheet =
  | { kind: 'breakfast'; item: Breakfast; mode: 'read' | 'watch' }
  | { kind: 'community'; id: string }
  | { kind: 'event'; event: MobileEventItem }
  | { kind: 'events' }
  | { kind: 'more' }
  | { kind: 'notifications' | 'profile' | 'breakfasts' | 'groups' | 'settings' };

const tabs = [
  { id: 'home', label: 'Accueil', icon: Home },
  { id: 'breakfasts', label: 'Breakfasts', icon: CirclePlay },
  { id: 'more', label: 'Plus', icon: LayoutGrid },
  { id: 'bible', label: 'Bible', icon: BookOpen },
  { id: 'settings', label: 'Réglages', icon: Settings },
] as const;

function FlameWatermark() {
  return (
    <View pointerEvents="none" accessible={false} style={{ position: 'absolute', top: 16, right: 18, opacity: 0.14 }}>
      <Svg width={42} height={60} viewBox="200 0 700 1000">
        <Path fill="white" d="M598 0C501 52 422 175 434 292C439 370 477 461 470 521C464 572 430 592 388 590C320 587 265 526 281 394C229 481 205 576 210 669C218 869 348 986 556 984C737 983 877 866 879 686C883 523 821 406 690 291C590 203 531 105 598 0Z" />
      </Svg>
    </View>
  );
}



export function HomeScreen(props: Props) {
  const { isDark, colors: c, toggleTheme } = useTheme();
  const { t, locale } = useLanguage();
  const s = useMemo(() => createStyles(c, isDark), [c, isDark]);

  function SectionTitle({ children, action, actionLabel }: { children: ReactNode; action?: () => void; actionLabel?: string }) {
    return (
      <View style={s.sectionHeading}>
        <Text accessibilityRole="header" style={s.sectionTitle}>{children}</Text>
        {action && actionLabel && (
          <Pressable accessibilityRole="button" accessibilityLabel={actionLabel} onPress={action} style={({ pressed }) => [s.textAction, pressed && s.pressed]}>
            <Text style={s.link}>{t('common.seeAll')}</Text>
          </Pressable>
        )}
      </View>
    );
  }
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const compact = width < 370;
  const gutter = compact ? 16 : 20;
  const navWidth = Math.min(width - (compact ? 16 : 2 * gutter), 560);
  const [currentScreen, setCurrentScreen] = useState<'home' | 'breakfasts' | 'groups' | 'library' | 'bible' | 'settings'>('home');
  const [bibleFontSize, setBibleFontSize] = useState<FontSizeMode>('medium');
  const [bibleVersion, setBibleVersion] = useState<BibleVersionId>(() => (locale === 'en' ? 'nkjv' : DEFAULT_BIBLE_VERSION));
  const [bibleOpening, setBibleOpening] = useState<{ revision: number; passage?: BiblePassage }>({ revision: 0 });
  const bibleFontEdited = useRef(false);
  const bibleVersionEdited = useRef(false);
  const prevLocaleRef = useRef(locale);
  const [selectedBreakfastId, setSelectedBreakfastId] = useState<string | undefined>(undefined);
  const [watchingBreakfastId, setWatchingBreakfastId] = useState<string | undefined>(undefined);
  const [selectedGroupId, setSelectedGroupId] = useState<string | undefined>(undefined);
  const [breakfastInitialTab, setBreakfastInitialTab] = useState<'watch' | 'read'>('watch');
  const [breakfastModeRequest, setBreakfastModeRequest] = useState<{
    revision: number;
    mode: 'watch' | 'read' | 'queue' | 'playlists';
    playlistId?: string;
  }>({ revision: 0, mode: 'watch' });
  const [collections, setCollections] = useState<BreakfastCollectionsState>(EMPTY_BREAKFAST_COLLECTIONS);
  const [playbackSequence, setPlaybackSequence] = useState<PlaybackSequence | null>(null);
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [notifications, setNotifications] = useState<AppNotification[]>(INITIAL_NOTIFICATIONS);
  const [isNotifMenuOpen, setIsNotifMenuOpen] = useState(false);
  const [reduceTransparency, setReduceTransparency] = useState(false);
  const [navHeight, setNavHeight] = useState(80);
  const keyboardVisible = useKeyboardVisible();
  const [dailyVerse, setDailyVerse] = useState<DailyVerse>(() => getOfflineDailyVerse(undefined, locale));
  const [downloadRequest, setDownloadRequest] = useState<DownloadRequest | null>(null);
  const [{ daily: fullDailyBreakfast, items: breakfasts }, setBreakfastCatalogue] = useState(emptyBreakfastCatalogue);
  const [breakfastLoading, setBreakfastLoading] = useState(true);
  const [communities, setCommunities] = useState<CommunityItem[]>([]);
  const [communitiesLoading, setCommunitiesLoading] = useState(true);
  const [events, setEvents] = useState<MobileEventItem[]>([]);
  const [eventsLoading, setEventsLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const breakfastRequest = useRef<AbortController | null>(null);
  const communitiesRequest = useRef<AbortController | null>(null);
  const eventsRequest = useRef<AbortController | null>(null);
  const scheduleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const appActive = useRef(AppState.currentState === 'active');
  const mountedRef = useRef(true);
  const breakfastNotificationsRef = useRef(props.breakfastNotifications);
  breakfastNotificationsRef.current = props.breakfastNotifications;
  const communityNotificationsRef = useRef(props.communityNotifications);
  communityNotificationsRef.current = props.communityNotifications;
  const activeOpenGroupIdRef = useRef<string | null>(null);
  const prevUnreadByGroupRef = useRef<Map<string, number> | null>(null);
  const pushStatus = useBreakfastPushStatus();
  const totalCommunityUnread = useMemo(() => computeTotalCommunityUnread(communities), [communities]);
  const liveNotifications = useMemo<AppNotification[]>(() => {
    const communityUnreadItems: AppNotification[] = communities
      .filter(g => g.myStatus === 'member' && g.unreadCount > 0)
      .map(g => ({
        id: `community-unread-${g.id}`,
        category: 'community',
        title: g.name,
        message: g.unreadCount === 1
          ? '1 nouveau message non lu dans le groupe.'
          : `${g.unreadCount} messages non lus dans le groupe.`,
        time: 'Non lu',
        read: false,
        targetScreen: 'groups',
        targetId: g.id,
      }));
    const base = communityUnreadItems.length > 0
      ? notifications.filter(n => n.category !== 'community')
      : notifications;
    return [...communityUnreadItems, ...base];
  }, [communities, notifications]);
  const unreadNotifCount = useMemo(
    () => liveNotifications.filter(n => !n.read).length,
    [liveNotifications],
  );
  const playback = useBreakfastPlayer();
  const collectionsRef = useRef(collections);
  collectionsRef.current = collections;
  const sequenceRef = useRef(playbackSequence);
  sequenceRef.current = playbackSequence;
  const breakfastsRef = useRef(breakfasts);
  breakfastsRef.current = breakfasts;
  const dailyBreakfastRef = useRef(fullDailyBreakfast);
  dailyBreakfastRef.current = fullDailyBreakfast;

  const dailyVerseDisplay = useMemo(
    () => resolveHomeDailyVerseDisplay(fullDailyBreakfast, dailyVerse, locale),
    [fullDailyBreakfast, dailyVerse, locale],
  );
  const selectWatchingBreakfast = useCallback((nextId?: string, preserveSequence = false) => {
    const daily = dailyBreakfastRef.current;
    const normalized = nextId && nextId !== daily?.id ? nextId : undefined;
    if (!preserveSequence) {
      setPlaybackSequence(null);
    }
    if (!normalized && daily && !hasBreakfastVideo(daily)) {
      playback.player.pause();
    }
    setWatchingBreakfastId(normalized);
  }, [playback.player]);

  const updateCollections = useCallback((updater: (prev: BreakfastCollectionsState) => BreakfastCollectionsState) => {
    setCollections(prev => {
      const next = updater(prev);
      void saveBreakfastCollections(props.readerId, next);
      setPlaybackSequence(currentSeq => syncSequenceWithCollections(currentSeq, next, breakfastsRef.current));
      return next;
    });
  }, [props.readerId]);

  const playResolvedSequenceItem = useCallback((sequence: PlaybackSequence, activeItem: BreakfastItem, restartIfSame = false) => {
    setPlaybackSequence(sequence);
    const daily = dailyBreakfastRef.current;
    const normalized = activeItem.id !== daily?.id ? activeItem.id : undefined;
    setWatchingBreakfastId(normalized);
    const uri = activeItem.localVideoUri ?? activeItem.videoUrl;
    if (uri) {
      const currentActiveId = watchingBreakfastId ?? daily?.id;
      const isSameAsCurrent = currentActiveId === activeItem.id;
      if (restartIfSame && isSameAsCurrent) {
        try {
          playback.player.currentTime = 0;
          playback.player.play();
          return;
        } catch {}
      }
      void playback.load({
        id: activeItem.id,
        uri,
        metadata: buildBreakfastMediaMetadata(activeItem),
      }, restartIfSame).catch(() => {});
    }
  }, [playback, watchingBreakfastId]);

  const handleStartSequence = useCallback((params: {
    kind: 'queue' | 'playlist';
    itemIds: string[];
    startIndex?: number;
    playlistId?: string;
    playlistName?: string;
  }): BreakfastItem | null => {
    const started = startSequenceFromIds({
      ...params,
      catalogueItems: breakfastsRef.current,
    });
    if (!started) return null;
    playResolvedSequenceItem(started.sequence, started.activeItem, true);
    return started.activeItem;
  }, [playResolvedSequenceItem]);

  const handleStepSequence = useCallback((delta: 1 | -1): BreakfastItem | null => {
    const current = sequenceRef.current;
    if (!current) return null;
    const stepped = stepPlaybackSequence(current, breakfastsRef.current, delta);
    if (stepped.ended || !stepped.sequence || !stepped.activeItem) {
      setPlaybackSequence(null);
      return null;
    }
    playResolvedSequenceItem(stepped.sequence, stepped.activeItem, false);
    return stepped.activeItem;
  }, [playResolvedSequenceItem]);

  const handleStopSequence = useCallback(() => {
    setPlaybackSequence(null);
  }, []);

  useEffect(() => {
    let active = true;
    void loadBreakfastCollections(props.readerId).then(saved => {
      if (active) setCollections(saved);
    });
    return () => { active = false; };
  }, [props.readerId]);

  useEffect(() => {
    setPlaybackSequence(current => syncSequenceWithCollections(current, collectionsRef.current, breakfasts));
  }, [breakfasts]);

  useEffect(() => {
    const subscription = playback.player.addListener('playToEnd', () => {
      const current = sequenceRef.current;
      if (!current) return;
      const stepped = stepPlaybackSequence(current, breakfastsRef.current, 1);
      if (stepped.ended || !stepped.sequence || !stepped.activeItem) {
        setPlaybackSequence(null);
        return;
      }
      playResolvedSequenceItem(stepped.sequence, stepped.activeItem, false);
    });
    return () => {
      subscription.remove();
    };
  }, [playback.player, playResolvedSequenceItem]);
  const activeVideoBreakfast = watchingBreakfastId
    ? resolveActiveVideoBreakfast(breakfasts, fullDailyBreakfast, watchingBreakfastId)
    : undefined;
  const homeHeroBreakfast = activeVideoBreakfast ?? fullDailyBreakfast;
  const isPlayingArchiveOnHome = Boolean(
    homeHeroBreakfast && fullDailyBreakfast && homeHeroBreakfast.id !== fullDailyBreakfast.id,
  );
  const hasHeroVideo = hasBreakfastVideo(homeHeroBreakfast);
  const recentBreakfasts = homeHeroBreakfast
    ? breakfasts.filter(item => item.id !== homeHeroBreakfast.id).slice(0, 3)
    : breakfasts.slice(0, 3);

  const handleActiveGroupChange = useCallback((groupId: string | null) => {
    activeOpenGroupIdRef.current = groupId;
    setActiveCommunityChat(groupId);
    if (groupId && prevUnreadByGroupRef.current) {
      prevUnreadByGroupRef.current.set(groupId, 0);
    }
  }, []);

  const syncCommunities = useCallback((isPull = false) => {
    communitiesRequest.current?.abort();
    const controller = new AbortController();
    communitiesRequest.current = controller;
    const timeout = setTimeout(() => controller.abort(), 12000);
    if (isPull) setRefreshing(true);
    void loadCommunities(controller.signal)
      .then(rawItems => {
        if (communitiesRequest.current !== controller) return;
        const openId = activeOpenGroupIdRef.current;
        const items = openId
          ? rawItems.map(g => (g.id === openId ? { ...g, unreadCount: 0 } : g))
          : rawItems;
        setCommunities(items);

        const { targets, nextUnreadByGroup } = computeCommunityNotificationTargets({
          prevUnreadByGroup: prevUnreadByGroupRef.current,
          communities: items,
          openGroupId: openId,
          globalEnabled: communityNotificationsRef.current,
        });
        prevUnreadByGroupRef.current = nextUnreadByGroup;

        for (const target of targets) {
          if (!wasRecentlyPushedForCommunity(target.communityId)) {
            void triggerCommunityMessageNotification(target);
          }
        }
      })
      .catch(() => {})
      .finally(() => {
        clearTimeout(timeout);
        if (communitiesRequest.current === controller) {
          communitiesRequest.current = null;
          setCommunitiesLoading(false);
          if (!breakfastRequest.current && !eventsRequest.current) setRefreshing(false);
        }
      });
  }, []);

  const syncEvents = useCallback((isPull = false) => {
    eventsRequest.current?.abort();
    const controller = new AbortController();
    eventsRequest.current = controller;
    const timeout = setTimeout(() => controller.abort(), 12000);
    if (isPull) setRefreshing(true);
    void loadEvents(controller.signal)
      .then(items => {
        if (eventsRequest.current === controller) setEvents(items);
      })
      .catch(() => {})
      .finally(() => {
        clearTimeout(timeout);
        if (eventsRequest.current === controller) {
          eventsRequest.current = null;
          setEventsLoading(false);
          if (!breakfastRequest.current && !communitiesRequest.current) setRefreshing(false);
        }
      });
  }, []);

  const syncBreakfasts = useCallback((isPull = false) => {
    breakfastRequest.current?.abort();
    if (scheduleTimer.current) {
      clearTimeout(scheduleTimer.current);
      scheduleTimer.current = null;
    }
    const controller = new AbortController();
    breakfastRequest.current = controller;
    const timeout = setTimeout(() => controller.abort(), 12000);
    if (isPull) setRefreshing(true);
    void loadBreakfastCatalogue(controller.signal)
      .then(catalogue => {
        if (breakfastRequest.current === controller) {
          setBreakfastCatalogue(catalogue);
          void syncSeenBreakfastAlarm(catalogue.daily, breakfastNotificationsRef.current);
        }
      })
      .catch(() => {})
      .finally(() => {
        clearTimeout(timeout);
        if (breakfastRequest.current === controller) {
          breakfastRequest.current = null;
          setBreakfastLoading(false);
          if (!communitiesRequest.current && !eventsRequest.current) setRefreshing(false);
          if (mountedRef.current && appActive.current) {
            const nextDelay = getNextBreakfastRefreshDelayMs();
            const waitMs = nextDelay !== undefined ? Math.min(nextDelay, 60_000) : 60_000;
            scheduleTimer.current = setTimeout(() => {
              syncBreakfasts(false);
              syncCommunities(false);
              syncEvents(false);
            }, waitMs);
          }
        }
      });
  }, [syncCommunities, syncEvents]);

  const handleCommunityPushReceived = useCallback(() => {
    syncCommunities(false);
  }, [syncCommunities]);

  const handleOpenCommunityFromNotification = useCallback((communityId: string) => {
    setSheet(null);
    setIsNotifMenuOpen(false);
    setSelectedGroupId(communityId);
    setCurrentScreen('groups');
    syncCommunities(false);
  }, [syncCommunities]);

  const communityPushOptions = useMemo(() => ({
    enabled: props.communityNotifications,
    onMessageReceived: handleCommunityPushReceived,
    onOpenCommunity: handleOpenCommunityFromNotification,
  }), [props.communityNotifications, handleCommunityPushReceived, handleOpenCommunityFromNotification]);

  useBreakfastPush(props.breakfastNotifications, syncBreakfasts, communityPushOptions);

  useEffect(() => {
    mountedRef.current = true;
    appActive.current = AppState.currentState === 'active';
    syncBreakfasts();
    syncCommunities();
    syncEvents();
    const communityTimer = setInterval(() => {
      if (mountedRef.current && appActive.current) {
        syncCommunities(false);
      }
    }, 12_000);
    const sub = AppState.addEventListener('change', state => {
      appActive.current = state === 'active';
      if (state === 'active') {
        syncBreakfasts();
        syncCommunities();
        syncEvents();
      } else if (scheduleTimer.current) {
        clearTimeout(scheduleTimer.current);
        scheduleTimer.current = null;
      }
    });
    return () => {
      mountedRef.current = false;
      clearInterval(communityTimer);
      breakfastRequest.current?.abort();
      breakfastRequest.current = null;
      communitiesRequest.current?.abort();
      communitiesRequest.current = null;
      eventsRequest.current?.abort();
      eventsRequest.current = null;
      if (scheduleTimer.current) {
        clearTimeout(scheduleTimer.current);
        scheduleTimer.current = null;
      }
      sub.remove();
    };
  }, [syncBreakfasts, syncCommunities]);

  const feed = useRef<ComponentRef<typeof ScrollView>>(null);
  const blurTarget = useRef<ComponentRef<typeof View> | null>(null);
  const firstName = props.name.trim().split(/\s+/)[0] || 'à vous';
  const initials = props.name.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase() || 'K';
  const headerProfileValue = useMemo(
    () => ({
      profilePhoto: props.profilePhoto,
      photoHeaders: props.photoHeaders,
      profileInitials: initials,
      unreadNotifCount,
      onOpenNotifications: () => setIsNotifMenuOpen(true),
    }),
    [props.profilePhoto, props.photoHeaders, initials, unreadNotifCount],
  );
  const bottom = bottomNavOffset(insets.bottom);

  useEffect(() => {
    let active = true;
    bibleFontEdited.current = false;
    bibleVersionEdited.current = false;
    loadBibleFontSize(props.readerId).then(size => {
      if (active && !bibleFontEdited.current && size && Object.hasOwn(BIBLE_FONT_SIZES, size)) {
        setBibleFontSize(size as FontSizeMode);
      }
    }).catch(() => {});
    loadBibleVersion(props.readerId).then(version => {
      if (!active || bibleVersionEdited.current) return;
      if (locale === 'en') {
        setBibleVersion('nkjv');
      } else {
        setBibleVersion(version === 'nkjv' ? DEFAULT_BIBLE_VERSION : version);
      }
    }).catch(() => {});
    return () => { active = false; };
  }, [props.readerId]);

  useEffect(() => {
    let active = true;
    const prevLocale = prevLocaleRef.current;
    prevLocaleRef.current = locale;

    setDailyVerse(getOfflineDailyVerse(undefined, locale));
    fetchDailyVerse(undefined, locale).then(verse => {
      if (active && verse) {
        setDailyVerse(verse);
      }
    }).catch(() => {});

    if (prevLocale !== locale) {
      bibleVersionEdited.current = true;
      if (locale === 'en') {
        setBibleVersion('nkjv');
        void saveBibleVersion(props.readerId, 'nkjv');
      } else {
        void loadPreferredFrenchBibleVersion(props.readerId)
          .then(preferredFr => {
            if (!active) return;
            setBibleVersion(preferredFr);
            void saveBibleVersion(props.readerId, preferredFr);
          })
          .catch(() => {
            if (!active) return;
            setBibleVersion(DEFAULT_BIBLE_VERSION);
          });
      }
    }
    return () => { active = false; };
  }, [locale, props.readerId]);

  const changeBibleFontSize = (size: FontSizeMode) => {
    bibleFontEdited.current = true;
    setBibleFontSize(size);
    saveBibleFontSize(props.readerId, size).catch(() => {
      Alert.alert('Préférence indisponible', 'La taille de lecture n’a pas pu être enregistrée sur cet appareil.');
    });
  };

  const changeBibleVersion = (version: BibleVersionId) => {
    bibleVersionEdited.current = true;
    setBibleVersion(version);
    saveBibleVersion(props.readerId, version).catch(() => {});
  };

  const openBible = (passage?: BiblePassage) => {
    if (passage || currentScreen !== 'bible') {
      setBibleOpening(previous => ({ passage, revision: previous.revision + 1 }));
    }
    setCurrentScreen('bible');
  };

  const handleSelectNotification = (item: AppNotification) => {
    setNotifications(prev => prev.map(n => n.id === item.id ? { ...n, read: true } : n));
    setIsNotifMenuOpen(false);
    if (item.targetScreen === 'bible') {
      openBible(item.biblePassage);
      return;
    }
    if (item.targetScreen) {
      if (item.targetScreen === 'breakfasts') {
        setWatchingBreakfastId(undefined);
        setSelectedBreakfastId(undefined);
        setBreakfastInitialTab('watch');
      } else if (item.targetScreen === 'groups') {
        setSelectedGroupId(item.targetId || undefined);
      }
      setCurrentScreen(item.targetScreen);
    }
  };

  const handleMarkAllNotificationsAsRead = () => {
    setNotifications(prev => prev.map(n => ({ ...n, read: true })));
  };

  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    let active = true;
    AccessibilityInfo.isReduceTransparencyEnabled().then(value => { if (active) setReduceTransparency(value); }).catch(() => {});
    const listener = AccessibilityInfo.addEventListener('reduceTransparencyChanged', setReduceTransparency);
    return () => { active = false; listener.remove(); };
  }, []);

  useEffect(() => {
    const handler = BackHandler.addEventListener('hardwareBackPress', () => {
      if (isNotifMenuOpen) {
        setIsNotifMenuOpen(false);
        return true;
      }
      if (sheet) {
        setSheet(null);
        return true;
      }
      if (currentScreen === 'breakfasts' || currentScreen === 'groups' || currentScreen === 'library' || currentScreen === 'bible' || currentScreen === 'settings') {
        if (isDetailOpen) {
          // Géré par l'écran lui-même
          return false;
        }
        setCurrentScreen('home');
        return true;
      }
      return false;
    });
    return () => handler.remove();
  }, [sheet, currentScreen, isDetailOpen, isNotifMenuOpen]);

  const shareVerse = async () => {
    try {
      await Share.share({
        message: formatShareDailyVerse(dailyVerseDisplay.verse, locale),
        title: `${t('home.dailyVerseTitle')} : ${dailyVerseDisplay.verse.bookName} ${dailyVerseDisplay.verse.chapter}.${dailyVerseDisplay.verse.number}`,
      });
    } catch {
      Alert.alert(t('common.error'), t('errors.generic'));
    }
  };

  const shareHeroBreakfast = async () => {
    if (!homeHeroBreakfast) return;
    try {
      await Share.share({
        title: homeHeroBreakfast.title,
        message: formatBreakfastShare(homeHeroBreakfast),
      });
    } catch {
      Alert.alert('Partage indisponible', 'Veuillez réessayer dans un instant.');
    }
  };

  const openBreakfast = (item: Breakfast | BreakfastItem, mode: 'read' | 'watch') => {
    if (mode === 'watch') {
      selectWatchingBreakfast(item.id);
    }
    setSelectedBreakfastId(item.id);
    setBreakfastInitialTab(mode);
    setBreakfastModeRequest(prev => ({ revision: prev.revision + 1, mode }));
    setCurrentScreen('breakfasts');
  };
  const profile = sheet?.kind === 'profile' || sheet?.kind === 'settings';
  const community = sheet?.kind === 'community' ? communities.find(group => group.id === sheet.id) : undefined;
  const featuredEvent = events.find(event => event.featured) ?? events[0];
  const sheetTitle = !sheet ? '' : sheet.kind === 'breakfast' ? (sheet.mode === 'read' ? 'Votre méditation' : 'Regarder le Breakfast')
    : community ? community.name
    : sheet.kind === 'event' ? sheet.event.title
    : ({ notifications: t('home.notificationsTitle'), profile: t('settings.accountSection'), breakfasts: t('breakfasts.title'), groups: t('groups.title'), settings: t('settings.title'), events: t('home.upcomingEvents'), more: t('home.moreMenuTitle') } as Record<string, string>)[sheet.kind];

  const communityRow = (group: CommunityItem, index: number) => {
    const isPending = group.myStatus === 'pending';
    const isMember = group.myStatus === 'member';
    const unread = isMember ? group.unreadCount : 0;
    return (
      <Pressable
        key={group.id}
        accessibilityRole="button"
        accessibilityLabel={`${group.name}${isPending ? ', demande en attente' : isMember ? ', membre' : ''}${unread > 0 ? `, ${unread} message${unread > 1 ? 's' : ''} non lu${unread > 1 ? 's' : ''}` : ''}${group.readOnly ? ', lecture seule' : ''}`}
        onPress={() => {
          setSelectedGroupId(group.id);
          setCurrentScreen('groups');
        }}
        style={({ pressed }) => [s.communityRow, index > 0 && s.rowDivider, pressed && s.pressed]}
      >
        <CommunityAvatar group={group} isDark={isDark} style={s.communityAvatar} />
        <View style={s.grow}>
          <Text style={s.communityName}>{group.name}</Text>
          {isPending ? (
            <Text style={s.pending}>{t('groups.pending')}</Text>
          ) : isMember ? (
            <Text style={[s.pending, { color: c.action }]}>{t('groups.member')} · {t('groups.membersCount', { count: group.membersCount })}</Text>
          ) : (
            <Text style={s.badgeText}>{group.category} · {t('groups.membersCount', { count: group.membersCount })}</Text>
          )}
        </View>
        {unread > 0 && (
          <View style={s.unreadBadge}>
            <Text style={s.unreadBadgeText}>{formatUnreadCountBadge(unread)}</Text>
          </View>
        )}
        {group.readOnly ? <View style={s.neutralBadge}><Text style={s.badgeText}>{t('groups.readOnlyNotice')}</Text></View> : <ChevronRight size={18} color={c.muted} strokeWidth={1.5} />}
      </Pressable>
    );
  };

  return (
    <View style={s.root}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <SafeAreaView edges={['top', 'left', 'right']} style={[s.grow, { backgroundColor: c.canvas }]}>
        <HeaderProfileProvider value={headerProfileValue}>
        <BlurTargetView ref={blurTarget} style={[s.grow, { backgroundColor: c.canvas }]}>
          <FiligraneWatermark opacity={isDark ? 0.12 : 0.15} />
          {currentScreen === 'home' ? (
            <ScrollView
              ref={feed}
              showsVerticalScrollIndicator={false}
              refreshControl={
                <RefreshControl
                  refreshing={refreshing}
                  onRefresh={() => { syncBreakfasts(true); syncCommunities(true); syncEvents(true); }}
                  tintColor={c.action}
                  colors={[c.action]}
                />
              }
              style={{ backgroundColor: 'transparent' }}
              contentContainerStyle={[s.feed, { paddingHorizontal: gutter, paddingBottom: navHeight + bottom + 32 }]}
            >
            <AppHeader
              variant="logo"
              onOpenNotifications={() => setIsNotifMenuOpen(true)}
              unreadNotifCount={unreadNotifCount}
              onOpenProfile={() => setCurrentScreen('settings')}
              profilePhoto={props.profilePhoto ?? undefined}
              photoHeaders={props.photoHeaders}
              profileInitials={initials}
            />

            <View style={s.welcome}>
              <Text style={s.greeting}>{t('home.greetingMorning')}, {firstName}</Text>
              <Text accessibilityRole="header" textBreakStrategy="balanced" lineBreakStrategyIOS="push-out" style={[s.welcomeTitle, compact && s.welcomeTitleCompact]}>
                {t('home.welcomeHeadline')}
              </Text>
            </View>

            <View style={[s.hero, !hasHeroVideo && { minHeight: compact ? 240 : 256 }]}>
              {homeHeroBreakfast ? (
                hasHeroVideo ? (
                  <BreakfastVideoPlayer
                    key={homeHeroBreakfast.id}
                    breakfast={homeHeroBreakfast}
                    playback={playback}
                    onRead={homeHeroBreakfast.format === 'video' ? undefined : () => openBreakfast(homeHeroBreakfast, 'read')}
                    onShare={shareHeroBreakfast}
                    onDownload={() => setDownloadRequest({ item: homeHeroBreakfast, mode: 'all' })}
                  />
                ) : (
                  <>
                    {(homeHeroBreakfast.readingImage ?? homeHeroBreakfast.image) && (
                      <Image
                        source={homeHeroBreakfast.readingImage ?? homeHeroBreakfast.image}
                        resizeMode="cover"
                        style={[StyleSheet.absoluteFill, s.coverImage]}
                      />
                    )}
                    <LinearGradient colors={['rgba(17,26,42,0.12)', 'rgba(13,27,29,0.45)', 'rgba(8,23,24,0.96)']} locations={[0, 0.3, 1]} style={[StyleSheet.absoluteFill, s.coverImage]} />
                    <FlameWatermark />
                    <View style={s.heroContent}>
                      <View style={s.dailyBadge}>
                        <Text style={s.dailyBadgeText}>
                          {isPlayingArchiveOnHome ? t('breakfasts.loadingBreakfast') : t('home.dailyBreakfast')}
                        </Text>
                      </View>
                      <View style={s.heroSpacer} />
                      <Text accessibilityRole="header" textBreakStrategy="balanced" lineBreakStrategyIOS="push-out" style={[s.heroTitle, compact && s.heroTitleCompact]}>
                        {homeHeroBreakfast.title}
                      </Text>
                      <View style={s.duration}><Clock3 size={17} color="white" strokeWidth={1.5} /><Text style={s.heroMeta}>{homeHeroBreakfast.readTime}</Text></View>
                      <BreakfastCardActions
                        onRead={() => openBreakfast(homeHeroBreakfast, 'read')}
                        onShare={shareHeroBreakfast}
                        onDownload={() => setDownloadRequest({ item: homeHeroBreakfast, mode: 'all' })}
                      />
                    </View>
                  </>
                )
              ) : (
                <>
                  <BreakfastDefaultBackdrop />
                  <LinearGradient colors={['rgba(17,26,42,0.04)', 'rgba(13,27,29,0.34)', 'rgba(8,23,24,0.82)']} locations={[0, 0.48, 1]} style={[StyleSheet.absoluteFill, s.coverImage]} />
                  <FlameWatermark />
                  <View style={s.heroContent}>
                    <View style={s.dailyBadge}><Text style={s.dailyBadgeText}>{t('home.dailyBreakfast')}</Text></View>
                    <View style={s.heroSpacer} />
                    {breakfastLoading ? (
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                        <ActivityIndicator color="white" />
                        <Text accessibilityLiveRegion="polite" style={s.heroMeta}>{breakfastLoadingLabel}</Text>
                      </View>
                    ) : (
                      <>
                        <Text accessibilityRole="header" textBreakStrategy="balanced" lineBreakStrategyIOS="push-out" style={[s.heroTitle, compact && s.heroTitleCompact]}>
                          {t('breakfasts.emptyList')}
                        </Text>
                        <Text style={[s.heroMeta, { marginBottom: 14 }]}>
                          {t('breakfasts.offlineNotice')}
                        </Text>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={t('common.retry')}
                          onPress={() => { syncBreakfasts(true); }}
                          style={({ pressed }) => [
                            {
                              alignSelf: 'flex-start',
                              paddingHorizontal: 18,
                              minHeight: 46,
                              borderRadius: 12,
                              borderWidth: 1,
                              borderColor: 'rgba(255,255,255,0.5)',
                              backgroundColor: 'rgba(255,255,255,0.14)',
                              justifyContent: 'center',
                              alignItems: 'center',
                            },
                            pressed && s.pressed,
                          ]}
                        >
                          <Text style={{ fontFamily: fonts.heading, fontSize: 14, color: c.onHero }}>{t('common.retry')}</Text>
                        </Pressable>
                      </>
                    )}
                  </View>
                </>
              )}
            </View>

            {playbackSequence && (
              <BreakfastSequenceBar
                sequence={playbackSequence}
                breakfasts={breakfasts}
                onPrevious={() => { handleStepSequence(-1); }}
                onNext={() => { handleStepSequence(1); }}
                onStop={handleStopSequence}
                onOpenMode={(mode, playlistId) => {
                  setBreakfastModeRequest(prev => ({
                    revision: prev.revision + 1,
                    mode: mode === 'playlist' ? 'playlists' : 'queue',
                    playlistId,
                  }));
                  setCurrentScreen('breakfasts');
                }}
              />
            )}

            {isPlayingArchiveOnHome && fullDailyBreakfast && !playbackSequence && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${t('home.dailyBreakfast')} : ${fullDailyBreakfast.title}`}
                onPress={() => selectWatchingBreakfast(undefined)}
                style={({ pressed }) => [s.dailySwitchBar, s.softShadow, pressed && s.pressed]}
              >
                <View style={s.grow}>
                  <Text style={s.dailySwitchEyebrow}>{t('home.dailyBreakfast')}</Text>
                  <Text numberOfLines={1} style={s.dailySwitchTitle}>{fullDailyBreakfast.title}</Text>
                </View>
                <Text style={s.dailySwitchAction}>{t('common.open')}</Text>
              </Pressable>
            )}

            <View style={[s.verseCard, s.softShadow]}>
              <View style={s.verseHeader}>
                <Text accessibilityRole="header" style={s.sectionTitle}>{t('home.dailyVerseTitle')}</Text>
                <Pressable accessibilityRole="button" accessibilityLabel={t('breakfasts.share')} onPress={shareVerse} style={({ pressed }) => [s.iconButton, s.shareButton, pressed && s.pressed]}><Share2 size={21} color={c.text} strokeWidth={1.5} /></Pressable>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${dailyVerseDisplay.verse.text}. ${dailyVerseDisplay.verse.bookName} ${dailyVerseDisplay.verse.chapter}, ${dailyVerseDisplay.verse.number}.`}
                onPress={() => openBible(dailyVerseDisplay.passage)}
                style={({ pressed }) => [s.verseBody, pressed && s.pressed]}
              >
                <Text accessible={false} style={s.quote}>“</Text>
                <View style={s.grow}>
                  <Text textBreakStrategy="highQuality" lineBreakStrategyIOS="push-out" style={s.verse}>{dailyVerseDisplay.verse.text}</Text>
                  <Text style={s.reference}>
                    {dailyVerseDisplay.isFromBreakfast && dailyVerseDisplay.passageRefLabel
                      ? `${dailyVerseDisplay.verse.bookName} ${dailyVerseDisplay.verse.chapter}.${dailyVerseDisplay.verse.number} (${dailyVerseDisplay.versionName}) · ${t('home.readPassage')} (${dailyVerseDisplay.passageRefLabel}) →`
                      : `${dailyVerseDisplay.verse.bookName} ${dailyVerseDisplay.verse.chapter}.${dailyVerseDisplay.verse.number} (${dailyVerseDisplay.versionName}) · ${t('home.readPassage')} →`}
                  </Text>
                  {dailyVerseDisplay.englishUnavailable && (
                    <Text style={s.referenceUnavailable}>{t('home.dailyVerseEnglishUnavailable')}</Text>
                  )}
                </View>
              </Pressable>
            </View>

            {recentBreakfasts.length > 0 && (
              <View style={s.section}>
                <SectionTitle actionLabel={t('common.seeAll')} action={() => { setSelectedBreakfastId(undefined); setBreakfastInitialTab('watch'); syncBreakfasts(false); setCurrentScreen('breakfasts'); }}>{t('breakfasts.previousTitle')}</SectionTitle>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -gutter }} contentContainerStyle={{ paddingHorizontal: gutter, gap: 12 }}>
                  {recentBreakfasts.map(item => (
                    <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={`${hasBreakfastVideo(item) ? 'Regarder' : 'Lire'} ${item.title}, ${item.duration}`} onPress={() => openBreakfast(item, hasBreakfastVideo(item) ? 'watch' : 'read')} style={({ pressed }) => [s.recentCard, { width: compact ? 158 : 174 }, pressed && s.pressed]}>
                      {item.image && <Image source={item.image} style={[StyleSheet.absoluteFill, s.coverImage]} resizeMode="cover" />}
                      <LinearGradient pointerEvents="none" colors={['rgba(17,26,42,0.02)', 'rgba(8,23,24,0.92)']} style={StyleSheet.absoluteFill} />
                      <View style={s.recentContent}>
                        {fullDailyBreakfast && item.id === fullDailyBreakfast.id && (
                          <View style={s.recentDailyBadge}>
                            <Text style={s.recentDailyBadgeText}>Du jour</Text>
                          </View>
                        )}
                        <View style={s.formatIcon}>{hasBreakfastVideo(item) ? <CirclePlay size={30} color="white" strokeWidth={1.5} /> : <BookOpen size={22} color="white" strokeWidth={1.5} />}</View>
                        <Text style={s.recentTitle}>{item.title}</Text>
                      </View>
                    </Pressable>
                  ))}
                </ScrollView>
              </View>
            )}

            <View style={s.section}>
              <SectionTitle actionLabel={t('common.seeAll')} action={() => { setSelectedGroupId(undefined); syncCommunities(false); setCurrentScreen('groups'); }}>{t('groups.myGroups')}</SectionTitle>
              <View style={[s.communityCard, s.softShadow]}>
                {communitiesLoading && !communities.length ? (
                  <View style={s.communityRow}>
                    <ActivityIndicator color={c.action} />
                    <Text style={s.communityName}>{t('common.loading')}</Text>
                  </View>
                ) : communities.length ? (
                  communities.map(communityRow)
                ) : (
                  <View style={s.communityRow}>
                    <Users size={20} color={c.muted} strokeWidth={1.5} />
                    <View style={s.grow}>
                      <Text style={s.communityName}>{t('groups.emptyGroups')}</Text>
                    </View>
                  </View>
                )}
              </View>
            </View>

            {events.length > 0 && featuredEvent && (
              <View style={s.section}>
                <SectionTitle
                  actionLabel={events.length > 1 ? `${t('common.seeAll')} (${events.length})` : undefined}
                  action={() => setSheet({ kind: 'events' })}
                >
                  {t('home.upcomingEvents')}
                </SectionTitle>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${featuredEvent.title}, ${formatEventShortDate(featuredEvent.eventDate)}`}
                  onPress={() => setSheet({ kind: 'event', event: featuredEvent })}
                  style={({ pressed }) => [s.eventCard, s.softShadow, { marginTop: 0 }, pressed && s.pressed]}
                >
                  <EventPoster
                    uri={featuredEvent.imageUrl}
                    style={s.eventImage}
                    isDark={isDark}
                    iconColor={c.amberText}
                    tintBg={c.amberSurface}
                  />
                  <View style={s.grow}>
                    <View style={s.eventBadge}>
                      <Text style={s.eventBadgeText}>
                        {featuredEvent.featured ? t('home.featuredEvent') : t('home.upcomingEvents')}
                      </Text>
                    </View>
                    <Text style={s.eventTitle}>{featuredEvent.title}</Text>
                    <Text style={s.eventMeta}>
                      {formatEventShortDate(featuredEvent.eventDate)} · {featuredEvent.eventTime} · {featuredEvent.location}
                    </Text>
                  </View>
                  <ChevronRight size={18} color={c.muted} strokeWidth={1.5} />
                </Pressable>
              </View>
            )}

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('home.openLibrary')}
              onPress={() => setCurrentScreen('library')}
              style={({ pressed }) => [s.library, pressed && s.pressed]}
            >
              <BookMarked size={25} color={c.text} strokeWidth={1.5} />
              <Text style={[s.libraryTitle, s.grow]}>{t('home.openLibrary')}</Text>
              <View style={s.neutralBadge}><Text style={s.badgeText}>{t('library.catalogBadge')}</Text></View>
              <ChevronRight size={18} color={c.muted} strokeWidth={1.5} />
            </Pressable>
          </ScrollView>
        ) : currentScreen === 'breakfasts' ? (
          <BreakfastsScreen
            dailyBreakfast={fullDailyBreakfast}
            breakfasts={breakfasts}
            playback={playback}
            onDownload={setDownloadRequest}
            loading={breakfastLoading}
            refreshing={refreshing}
            onRefresh={() => { syncBreakfasts(true); }}
            onBack={() => setCurrentScreen('home')}
            onOpenProfile={() => setCurrentScreen('settings')}
            onOpenNotifications={() => setIsNotifMenuOpen(true)}
            unreadNotifCount={unreadNotifCount}
            initialTab={breakfastInitialTab}
            modeRequest={breakfastModeRequest}
            initialBreakfastId={selectedBreakfastId}
            watchingId={watchingBreakfastId}
            onWatchingIdChange={selectWatchingBreakfast}
            collections={collections}
            onUpdateCollections={updateCollections}
            playbackSequence={playbackSequence}
            onStartSequence={handleStartSequence}
            onStepSequence={handleStepSequence}
            onStopSequence={handleStopSequence}
            navHeight={navHeight}
            onDetailOpenChange={setIsDetailOpen}
          />
        ) : currentScreen === 'groups' ? (
          <GroupsScreen
            communities={communities}
            loading={communitiesLoading}
            refreshing={refreshing}
            onRefresh={() => { syncCommunities(true); }}
            onUpdateCommunities={setCommunities}
            onBack={() => setCurrentScreen('home')}
            onOpenProfile={() => setCurrentScreen('settings')}
            onOpenNotifications={() => setIsNotifMenuOpen(true)}
            unreadNotifCount={unreadNotifCount}
            initialGroupId={selectedGroupId}
            navHeight={navHeight}
            onDetailOpenChange={setIsDetailOpen}
            onActiveGroupChange={handleActiveGroupChange}
          />
        ) : currentScreen === 'library' ? (
          <LibraryScreen
            onBack={() => setCurrentScreen('home')}
            onOpenNotifications={() => setIsNotifMenuOpen(true)}
            unreadNotifCount={unreadNotifCount}
            navHeight={navHeight}
          />
        ) : currentScreen === 'bible' ? (
          <BibleScreen
            key={bibleOpening.revision}
            readerId={props.readerId}
            initialPassage={bibleOpening.passage}
            onBack={() => setCurrentScreen('home')}
            onOpenNotifications={() => setIsNotifMenuOpen(true)}
            unreadNotifCount={unreadNotifCount}
            navHeight={navHeight}
            fontSizeMode={bibleFontSize}
            version={bibleVersion}
            onChangeVersion={changeBibleVersion}
            onDetailOpenChange={setIsDetailOpen}
          />
        ) : (
          <SettingsScreen
            name={props.name}
            email={props.email}
            phone={props.phone}
            country={props.country}
            city={props.city}
            church={props.church}
            noChurch={props.noChurch}
            period={props.period}
            profilePhoto={props.profilePhoto}
            photoHeaders={props.photoHeaders}
            emailVerified={props.emailVerified}
            breakfastNotifications={props.breakfastNotifications}
            onBreakfastNotificationsChange={props.onBreakfastNotificationsChange}
            pushStatus={pushStatus}
            onTestBreakfastAlarm={testBreakfastAlarm}
            onTestCommunityNotification={testCommunityNotification}
            communityNotifications={props.communityNotifications}
            onCommunityNotificationsChange={props.onCommunityNotificationsChange}
            busy={props.busy}
            accountError={props.accountError}
            navHeight={navHeight}
            bibleFontSize={bibleFontSize}
            onChangeBibleFontSize={changeBibleFontSize}
            bibleVersion={bibleVersion}
            onChangeBibleVersion={changeBibleVersion}
            onBack={() => setCurrentScreen('home')}
            onSignOut={props.onSignOut}
            onChangePassword={props.onChangePassword}
            onEditProfile={props.onEditProfile}
            onVerifyEmail={props.onVerifyEmail}
            onOpenNotifications={() => setIsNotifMenuOpen(true)}
            unreadNotifCount={unreadNotifCount}
          />
        )}
        </BlurTargetView>
        </HeaderProfileProvider>
      </SafeAreaView>

      <BottomNav
        currentTab={currentScreen === 'groups' || currentScreen === 'library' ? 'more' : currentScreen}
        onSelectTab={tab => {
          if (tab === 'home') {
            syncBreakfasts(false);
            syncCommunities(false);
            syncEvents(false);
            if (currentScreen === 'home') {
              feed.current?.scrollTo({ y: 0, animated: false });
            } else {
              setCurrentScreen('home');
            }
          } else if (tab === 'breakfasts') {
            syncBreakfasts(false);
            setSelectedBreakfastId(undefined);
            const targetMode = homeHeroBreakfast && !hasHeroVideo ? 'read' : 'watch';
            setBreakfastInitialTab(targetMode);
            setBreakfastModeRequest(prev => ({ revision: prev.revision + 1, mode: targetMode }));
            setCurrentScreen('breakfasts');
          } else if (tab === 'more') {
            setSheet({ kind: 'more' });
          } else if (tab === 'bible') {
            openBible();
          } else if (tab === 'settings') {
            setCurrentScreen('settings');
          }
        }}
        blurTarget={blurTarget}
        reduceTransparency={reduceTransparency}
        isHidden={sheet !== null || isDetailOpen || keyboardVisible}
        moreBadgeCount={totalCommunityUnread}
        onLayoutHeight={h => {
          if (h > 0) setNavHeight(h);
        }}
      />

      <Modal
        visible={sheet !== null}
        animationType="none"
        transparent
        statusBarTranslucent
        navigationBarTranslucent
        onRequestClose={() => setSheet(null)}
      >
        <View style={s.modalRoot}>
          <Pressable accessibilityRole="button" accessibilityLabel="Fermer l’aperçu" onPress={() => setSheet(null)} style={s.scrim} />
          <View accessibilityViewIsModal style={[s.sheet, { maxHeight: '90%', paddingBottom: Math.max(insets.bottom, 16) }]}>
            <View style={s.sheetHandle} />
            <View style={s.sheetHeader}>
              {sheet?.kind === 'breakfast' && <Pressable accessibilityRole="button" accessibilityLabel="Retour aux Breakfasts" onPress={() => setSheet({ kind: 'breakfasts' })} style={s.iconButton}><ArrowLeft size={22} color={c.text} /></Pressable>}
              {sheet?.kind === 'event' && events.length > 1 && <Pressable accessibilityRole="button" accessibilityLabel="Retour aux événements" onPress={() => setSheet({ kind: 'events' })} style={s.iconButton}><ArrowLeft size={22} color={c.text} /></Pressable>}
              <Text accessibilityRole="header" style={[s.sectionTitle, s.grow]}>{sheetTitle}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel="Fermer" onPress={() => setSheet(null)} style={s.iconButton}><X size={22} color={c.text} strokeWidth={1.5} /></Pressable>
            </View>
            <ScrollView contentContainerStyle={s.sheetBody}>
              {sheet?.kind === 'breakfast' && <>
                <Image source={sheet.item.image} style={s.detailImage} />
                <Text style={s.detailTitle}>{sheet.item.title}</Text>
                <Text style={s.detailMeta}>{sheet.item.duration}</Text>
                {sheet.mode === 'watch' ? <>
                  <Text style={s.detailBody}>La vidéo de cette méditation sera accessible ici dès sa publication. Vous pouvez découvrir le texte d’exemple.</Text>
                  <Pressable accessibilityRole="button" onPress={() => openBreakfast(sheet.item, 'read')} style={s.sheetButton}><BookOpen size={20} color="white" /><Text style={s.sheetButtonLabel}>Lire la méditation</Text></Pressable>
                </> : <Text style={s.detailBody}>{sheet.item.text}</Text>}
                <Text style={s.detailMeta}>Méditation de démonstration</Text>
              </>}
              {sheet?.kind === 'breakfasts' && [...(fullDailyBreakfast ? [fullDailyBreakfast] : []), ...recentBreakfasts].map(item => <Pressable key={item.id} accessibilityRole="button" onPress={() => openBreakfast(item, hasBreakfastVideo(item) ? 'watch' : 'read')} style={({ pressed }) => [s.previewRow, pressed && s.pressed]}><Image source={item.image} style={s.communityImage} /><View style={s.grow}><Text style={s.communityName}>{item.title}</Text><Text style={s.detailMeta}>{item.duration} · {hasBreakfastVideo(item) ? 'Vidéo' : 'Lecture'}</Text></View><ChevronRight size={20} color={c.action} /></Pressable>)}
              {sheet?.kind === 'groups' && <><Text style={s.detailBody}>Retrouvez les communautés Koinonia.</Text>{communities.map(communityRow)}</>}
              {sheet?.kind === 'more' && (
                <View style={{ gap: 10 }}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Groupes, échanges fraternels et prière"
                    onPress={() => {
                      setSheet(null);
                      syncCommunities(false);
                      setSelectedGroupId(undefined);
                      setCurrentScreen('groups');
                    }}
                    style={({ pressed }) => [s.moreMenuRow, pressed && s.pressed]}
                  >
                    <View style={[s.moreMenuIcon, { backgroundColor: c.mint }]}>
                      <Users size={22} color={c.action} strokeWidth={1.7} />
                    </View>
                    <View style={s.grow}>
                      <Text style={s.moreMenuTitle}>{t('home.moreGroupsTitle')}</Text>
                      <Text style={s.detailMeta}>{t('home.moreGroupsDesc')}</Text>
                    </View>
                    {totalCommunityUnread > 0 && (
                      <View style={s.unreadBadge}>
                        <Text style={s.unreadBadgeText}>{formatUnreadCountBadge(totalCommunityUnread)}</Text>
                      </View>
                    )}
                    <ChevronRight size={20} color={c.muted} strokeWidth={1.6} />
                  </Pressable>

                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('home.moreLibraryTitle')}
                    onPress={() => {
                      setSheet(null);
                      setCurrentScreen('library');
                    }}
                    style={({ pressed }) => [s.moreMenuRow, pressed && s.pressed]}
                  >
                    <View style={[s.moreMenuIcon, { backgroundColor: c.amberSurface }]}>
                      <BookMarked size={22} color={c.amberText} strokeWidth={1.7} />
                    </View>
                    <View style={s.grow}>
                      <Text style={s.moreMenuTitle}>{t('home.moreLibraryTitle')}</Text>
                      <Text style={s.detailMeta}>{t('home.moreLibraryDesc')}</Text>
                    </View>
                    <View style={s.neutralBadge}>
                      <Text style={s.badgeText}>{t('library.catalogBadge')}</Text>
                    </View>
                    <ChevronRight size={20} color={c.muted} strokeWidth={1.6} />
                  </Pressable>
                </View>
              )}
              {community && <>
                <Text style={s.detailBody}>{community.description}</Text>
                <Text style={s.detailBody}>
                  {community.myStatus === 'member'
                    ? 'Vous êtes membre de cette communauté.'
                    : community.myStatus === 'pending'
                      ? 'Votre demande d’adhésion est en cours de validation par les responsables.'
                      : 'Demandez à rejoindre cette communauté depuis l’onglet Groupes.'}
                </Text>
                {community.readOnly && <View style={s.infoPanel}><Text style={s.detailBody}>Lecture seule : seuls les responsables ou animateurs peuvent publier.</Text></View>}
              </>}
              {sheet?.kind === 'events' && (
                events.length ? events.map(event => (
                  <Pressable
                    key={event.id}
                    accessibilityRole="button"
                    onPress={() => setSheet({ kind: 'event', event })}
                    style={({ pressed }) => [s.previewRow, pressed && s.pressed]}
                  >
                    <EventPoster
                      uri={event.imageUrl}
                      style={s.eventImage}
                      isDark={isDark}
                      iconColor={c.amberText}
                      tintBg={c.amberSurface}
                    />
                    <View style={s.grow}>
                      {event.featured && <View style={s.eventBadge}><Text style={s.eventBadgeText}>À la une</Text></View>}
                      <Text style={s.eventTitle}>{event.title}</Text>
                      <Text style={s.eventMeta}>{formatEventShortDate(event.eventDate)} · {event.eventTime} · {event.location}</Text>
                    </View>
                    <ChevronRight size={20} color={c.action} />
                  </Pressable>
                )) : (
                  <View style={s.empty}>
                    <CalendarDays size={32} color={c.action} strokeWidth={1.5} />
                    <Text style={s.detailTitle}>Aucun événement à venir</Text>
                    <Text style={s.detailBody}>Les prochains rendez-vous Koinonia apparaîtront ici dès leur publication.</Text>
                  </View>
                )
              )}
              {sheet?.kind === 'event' && <>
                {sheet.event.imageUrl && (
                  <EventPoster
                    uri={sheet.event.imageUrl}
                    style={s.detailImage}
                    isDark={isDark}
                    iconColor={c.amberText}
                    tintBg={c.amberSurface}
                    iconSize={36}
                  />
                )}
                {sheet.event.featured && <View style={s.eventBadge}><Text style={s.eventBadgeText}>À la une</Text></View>}
                <Text style={s.detailTitle}>{sheet.event.title}</Text>
                <View style={s.infoLine}><CalendarDays size={20} color={c.action} /><Text style={s.detailBody}>{formatEventLongDate(sheet.event.eventDate)}</Text></View>
                <View style={s.infoLine}><Clock3 size={20} color={c.action} /><Text style={s.detailBody}>{sheet.event.eventTime} · Douala</Text></View>
                <View style={s.infoLine}><MapPin size={20} color={c.action} /><Text style={s.detailBody}>{sheet.event.location}</Text></View>
                <Text style={s.detailBody}>{sheet.event.description}</Text>
              </>}
              {sheet?.kind === 'notifications' && <View style={s.empty}><Bell size={32} color={c.action} strokeWidth={1.5} /><Text style={s.detailTitle}>Un moment de calme</Text><Text style={s.detailBody}>Vous n’avez aucune notification pour le moment.</Text></View>}
              {profile && <>
                <Text style={s.detailTitle}>{props.name || 'Votre profil'}</Text>
                {props.country ? <Text style={s.detailBody}>{props.country}</Text> : null}
                <View style={s.infoPanel}><Text style={s.communityName}>Historique des Breakfasts</Text><Text style={s.detailBody}>{props.period}</Text></View>
                <View style={s.infoPanel}><Text style={s.communityName}>Notifications choisies</Text><Text style={s.detailBody}>Breakfasts : {props.breakfastNotifications ? 'activées' : 'désactivées'}{ '\n' }Communautés : {props.communityNotifications ? 'activées' : 'désactivées'}</Text></View>
                <Text style={s.detailMeta}>{props.emailVerified ? 'Adresse e-mail vérifiée' : 'Adresse e-mail non vérifiée'}</Text>
                {!props.emailVerified && <Pressable accessibilityRole="button" disabled={props.busy} onPress={props.onVerifyEmail} style={s.accountAction}><Text style={s.link}>Vérifier mon adresse e-mail</Text><ChevronRight size={18} color={c.action} /></Pressable>}
                <Pressable accessibilityRole="button" disabled={props.busy} onPress={props.onEditProfile} style={s.accountAction}><Text style={s.link}>Modifier mon profil et mes préférences</Text><ChevronRight size={18} color={c.action} /></Pressable>
                <Pressable accessibilityRole="button" disabled={props.busy} onPress={props.onChangePassword} style={s.accountAction}><Text style={s.link}>Changer le mot de passe</Text><ChevronRight size={18} color={c.action} /></Pressable>
                {props.accountError ? <Text accessibilityRole="alert" style={s.accountError}>{props.accountError}</Text> : null}
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ disabled: props.busy, busy: props.busy }}
                  disabled={props.busy}
                  onPress={props.onSignOut}
                  style={({ pressed }) => [s.sheetButton, s.sheetButtonDestructive, pressed && s.pressed]}
                >
                  <Text style={[s.sheetButtonLabel, s.sheetButtonDestructiveLabel]}>{props.busy ? 'Déconnexion…' : 'Se déconnecter'}</Text>
                </Pressable>
              </>}
            </ScrollView>
          </View>
        </View>
      </Modal>

      <NotificationsMenu
        visible={isNotifMenuOpen}
        notifications={liveNotifications}
        onClose={() => setIsNotifMenuOpen(false)}
        onSelectNotification={handleSelectNotification}
        onMarkAllAsRead={handleMarkAllNotificationsAsRead}
        onOpenSettings={() => {
          setIsNotifMenuOpen(false);
          setCurrentScreen('settings');
        }}
      />

      {downloadRequest && <DownloadModal request={downloadRequest} onClose={() => setDownloadRequest(null)} />}
    </View>
  );
}

function createStyles(c: ThemeColors, isDark: boolean) {
  return StyleSheet.create({
  root: { flex: 1, backgroundColor: c.canvas }, grow: { flex: 1 },
  coverImage: { width: '100%', height: '100%' },
  feed: { width: '100%', maxWidth: 600, alignSelf: 'center', paddingTop: 12 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 48 },
  logo: { width: 158, height: 30 }, headerActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', position: 'relative' },
  bellBadge: { position: 'absolute', top: 8, right: 8, width: 9, height: 9, borderRadius: 5, backgroundColor: c.action, borderWidth: 1.5, borderColor: isDark ? c.surface : 'white' },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: c.mint, borderWidth: 2, borderColor: isDark ? c.moonlightBorder : 'white', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  avatarImage: { width: '100%', height: '100%' }, initials: { fontFamily: fonts.heading, fontSize: 16, color: c.action },
  welcome: { marginTop: 16, marginBottom: 20 }, greeting: { fontFamily: fonts.heading, fontSize: 14, lineHeight: 21, color: c.text, marginBottom: 6 },
  welcomeTitle: { fontFamily: fonts.bold, fontSize: 24, lineHeight: 31, letterSpacing: -0.6, color: c.text },
  welcomeTitleCompact: { fontSize: 22, lineHeight: 29 },
  hero: { borderRadius: 32, overflow: 'hidden', backgroundColor: '#243D3A' },
  dailySwitchBar: { marginTop: 10, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12, borderRadius: 18, backgroundColor: c.surface, borderWidth: 1, borderColor: isDark ? c.moonlightBorder : '#F0ECE5' },
  dailySwitchEyebrow: { fontFamily: fonts.heading, fontSize: 10, lineHeight: 14, color: c.action, textTransform: 'uppercase', letterSpacing: 0.4 },
  dailySwitchTitle: { fontFamily: fonts.heading, fontSize: 13, lineHeight: 19, color: c.text },
  dailySwitchAction: { fontFamily: fonts.heading, fontSize: 12, lineHeight: 18, color: c.action },
  heroContent: { flex: 1, padding: 20 }, heroSpacer: { minHeight: 24, flex: 1 },
  dailyBadge: { alignSelf: 'flex-start', backgroundColor: c.action, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 20 },
  dailyBadgeText: { color: isDark ? c.onHeroAction : 'white', fontFamily: fonts.heading, fontSize: 12, lineHeight: 17 },
  watermark: { position: 'absolute', top: 16, right: 18, opacity: 0.14 },
  heroTitle: { fontFamily: fonts.bold, fontSize: 30, lineHeight: 36, letterSpacing: -0.6, color: c.onHero, marginBottom: 12 },
  heroTitleCompact: { fontSize: 27, lineHeight: 34 },
  duration: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 16 }, heroMeta: { fontFamily: fonts.medium, fontSize: 12, lineHeight: 18, color: c.onHero },
  softShadow: { shadowColor: isDark ? '#000000' : '#584A37', shadowOpacity: isDark ? 0.35 : 0.06, shadowRadius: 18, shadowOffset: { width: 0, height: 6 }, elevation: 2 },
  verseCard: { marginTop: 12, borderRadius: 24, padding: 20, backgroundColor: c.surface, borderWidth: 1, borderColor: isDark ? c.moonlightBorder : '#F0ECE5' },
  verseHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 8 }, shareButton: { marginTop: -10, marginBottom: -8, marginRight: -12 },
  verseBody: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' }, quote: { fontFamily: fonts.bold, fontSize: 54, lineHeight: 56, color: c.amber, marginTop: -1 },
  verse: { fontFamily: fonts.body, fontSize: 16, lineHeight: 24, color: c.text }, reference: { fontFamily: fonts.medium, fontSize: 12, lineHeight: 18, color: c.muted, marginTop: 6 }, referenceUnavailable: { fontFamily: fonts.medium, fontSize: 11, lineHeight: 16, color: c.amberText, marginTop: 4 },
  section: { marginTop: 24 }, sectionHeading: { minHeight: 32, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 12 },
  sectionTitle: { fontFamily: fonts.heading, fontSize: 18, lineHeight: 25, color: c.text, flexShrink: 1, letterSpacing: -0.35 },
  textAction: { minHeight: 48, justifyContent: 'center', paddingLeft: 4, flexShrink: 0, marginVertical: -8 }, link: { fontFamily: fonts.heading, color: c.action, fontSize: 12, lineHeight: 18 },
  recentCard: { borderRadius: 18, overflow: 'hidden', backgroundColor: isDark ? c.surfaceRaised : c.text },
  recentContent: { minHeight: 136, flexGrow: 1, justifyContent: 'flex-end', padding: 12 },
  recentDailyBadge: { alignSelf: 'flex-start', backgroundColor: c.action, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 2, marginBottom: 'auto' },
  recentDailyBadgeText: { fontFamily: fonts.heading, fontSize: 10, lineHeight: 14, color: isDark ? c.onHeroAction : 'white' },
  formatIcon: { alignSelf: 'center', minHeight: 44, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  recentTitle: { fontFamily: fonts.heading, fontSize: 13, lineHeight: 18, color: 'white' },
  communityCard: { borderRadius: 24, backgroundColor: c.surface, borderWidth: 1, borderColor: isDark ? c.moonlightBorder : '#F0ECE5', paddingHorizontal: 12 },
  communityRow: { minHeight: 76, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  rowDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.divider },
  communityImage: { width: 62, height: 48, borderRadius: 12, backgroundColor: c.mint, borderWidth: StyleSheet.hairlineWidth, borderColor: controls.photoOutline },
  communityAvatar: { width: 48, height: 48, borderRadius: 24, backgroundColor: c.mint, borderWidth: StyleSheet.hairlineWidth, borderColor: controls.photoOutline, overflow: 'hidden' },
  communityName: { fontFamily: fonts.heading, fontSize: 13, lineHeight: 19, color: c.text },
  pending: { fontFamily: fonts.medium, color: isDark ? '#F7CA73' : '#855C08', fontSize: 10, lineHeight: 16, marginTop: 3 },
  neutralBadge: { backgroundColor: isDark ? c.surfaceRaised : '#F0EFEB', borderRadius: 20, paddingHorizontal: 10, paddingVertical: 6, maxWidth: 90 },
  badgeText: { fontFamily: fonts.medium, fontSize: 10, lineHeight: 15, color: c.muted },
  unreadBadge: {
    minWidth: 24,
    height: 24,
    borderRadius: 12,
    paddingHorizontal: 7,
    backgroundColor: c.action,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unreadBadgeText: {
    fontFamily: fonts.bold,
    fontSize: 11,
    lineHeight: 14,
    color: isDark ? c.onHeroAction : '#FFFFFF',
  },
  eventCard: { marginTop: 16, flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: c.surface, padding: 12, borderRadius: 24, borderWidth: 1, borderColor: isDark ? c.moonlightBorder : '#F0ECE5' },
  eventImage: { width: 76, height: 76, borderRadius: 12, backgroundColor: c.amberSurface, borderWidth: StyleSheet.hairlineWidth, borderColor: controls.photoOutline },
  eventBadge: { alignSelf: 'flex-start', backgroundColor: c.amberSurface, borderRadius: 12, paddingHorizontal: 8, paddingVertical: 2, marginBottom: 4 },
  eventBadgeText: { fontFamily: fonts.medium, fontSize: 10, lineHeight: 16, color: c.amberText }, eventTitle: { fontFamily: fonts.heading, fontSize: 15, lineHeight: 22, color: c.text },
  eventMeta: { fontFamily: fonts.body, fontSize: 12, lineHeight: 18, color: c.muted },
  library: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, paddingVertical: 20 }, libraryTitle: { fontFamily: fonts.heading, fontSize: 15, lineHeight: 22, color: c.text },
  moreMenuRow: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: c.surface, borderRadius: 18, borderWidth: 1, borderColor: c.divider, padding: 14, minHeight: 68 },
  moreMenuIcon: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  moreMenuTitle: { fontFamily: fonts.bold, fontSize: 15, lineHeight: 20, color: c.text },
  demoNote: { fontFamily: fonts.body, fontSize: 10, lineHeight: 16, color: c.muted, textAlign: 'center', marginTop: 4 },
  pressed: { opacity: controls.pressedOpacity },
  modalRoot: { flex: 1, justifyContent: 'flex-end' }, scrim: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(5,9,16,0.65)' },
  sheet: { backgroundColor: isDark ? c.surfaceRaised : c.canvas, borderTopLeftRadius: 32, borderTopRightRadius: 32, width: '100%', maxWidth: 600, alignSelf: 'center', overflow: 'hidden' },
  sheetHandle: { width: 36, height: 4, backgroundColor: c.divider, borderRadius: 4, alignSelf: 'center', marginTop: 12 },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 24, paddingRight: 12, paddingVertical: 8 }, sheetBody: { paddingHorizontal: 24, paddingBottom: 24, gap: 12 },
  detailImage: { width: '100%', height: 200, borderRadius: 24, backgroundColor: c.mint },
  detailTitle: { fontFamily: fonts.bold, fontSize: 23, lineHeight: 30, color: c.text, marginTop: 8 },
  detailMeta: { fontFamily: fonts.body, fontSize: 12, lineHeight: 19, color: c.muted }, detailBody: { fontFamily: fonts.body, fontSize: 15, lineHeight: 25, color: c.text },
  previewRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomColor: c.divider, borderBottomWidth: StyleSheet.hairlineWidth },
  accountAction: { minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, borderBottomColor: c.divider, borderBottomWidth: StyleSheet.hairlineWidth },
  accountError: { fontFamily: fonts.body, fontSize: 13, lineHeight: 20, color: c.critical },
  sheetButton: { backgroundColor: c.action, flexDirection: 'row', gap: 10, minHeight: 52, padding: 14, alignItems: 'center', justifyContent: 'center', borderRadius: 12 }, sheetButtonLabel: { fontFamily: fonts.heading, fontSize: 14, color: isDark ? c.onHeroAction : 'white' },
  sheetButtonDestructive: { backgroundColor: c.critical }, sheetButtonDestructiveLabel: { color: c.onCritical },
  infoLine: { flexDirection: 'row', alignItems: 'center', gap: 12 }, infoPanel: { backgroundColor: c.surface, padding: 16, borderRadius: 18, gap: 8 }, empty: { alignItems: 'center', paddingVertical: 24, gap: 16 },
  });
}
