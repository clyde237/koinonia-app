import { useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';
import { syncBreakfastPushDevice } from './account-api';
import {
  BREAKFAST_ALARM_SOUND,
  BREAKFAST_ALARM_VIBRATION_PATTERN,
  BREAKFAST_NOTIFICATION_CHANNEL_ID,
  formatPushRegistrationError,
  shouldAnnounceNewBreakfast,
  type PushRegistrationState,
  type PushRegistrationStatus,
} from './breakfast-push-state';
import {
  COMMUNITY_NOTIFICATION_CHANNEL_ID,
  COMMUNITY_NOTIFICATION_SOUND,
  COMMUNITY_NOTIFICATION_VIBRATION_PATTERN,
} from './community-notifications-state';

const key = 'koinonia-breakfast-push-token';
const seenBreakfastKey = 'koinonia-last-seen-breakfast-id';
type Notifications = typeof import('expo-notifications');

let foregroundEnabled = false;
let communityForegroundEnabled = true;
let activeCommunityChatId: string | null = null;
const recentRemoteCommunityPushes = new Map<string, number>();
let setup: Promise<Notifications> | undefined;
let registration: Promise<void> | undefined;
let seenQueue: Promise<unknown> = Promise.resolve();
let signingOut = false;
let lastHandledNotificationResponseId: string | null = null;

export function setActiveCommunityChat(communityId: string | null) {
  activeCommunityChatId = communityId;
}

export function recordRemoteCommunityPush(communityId: string) {
  recentRemoteCommunityPushes.set(communityId, Date.now());
}

export function wasRecentlyPushedForCommunity(communityId: string, windowMs = 10_000): boolean {
  const ts = recentRemoteCommunityPushes.get(communityId);
  if (!ts) return false;
  return Date.now() - ts < windowMs;
}

let pushState: PushRegistrationState = {
  status: 'idle',
  detail: 'Initialisation des alertes Breakfast…',
  updatedAt: Date.now(),
};
const pushListeners = new Set<(state: PushRegistrationState) => void>();

function setPushState(status: PushRegistrationStatus, detail: string) {
  pushState = { status, detail, updatedAt: Date.now() };
  for (const listener of pushListeners) {
    listener(pushState);
  }
}

export function getBreakfastPushState(): PushRegistrationState {
  return pushState;
}

export function useBreakfastPushStatus(): PushRegistrationState {
  const [state, setState] = useState<PushRegistrationState>(pushState);
  useEffect(() => {
    setState(pushState);
    pushListeners.add(setState);
    return () => {
      pushListeners.delete(setState);
    };
  }, []);
  return state;
}

function getNotifications() {
  setup ??= import('expo-notifications').then(async notifications => {
    notifications.setNotificationHandler({
      async handleNotification(notification) {
        const data = notification.request.content.data;
        const dataType = data?.type;
        if (dataType === 'community-message' || dataType === 'community-message-test') {
          const communityId = typeof data?.communityId === 'string' ? data.communityId : null;
          const isTest = dataType === 'community-message-test';
          const present = isTest || (communityForegroundEnabled && (!communityId || communityId !== activeCommunityChatId));
          return {
            shouldShowBanner: present,
            shouldShowList: present,
            shouldPlaySound: present,
            shouldSetBadge: present,
            priority: notifications.AndroidNotificationPriority.HIGH,
          };
        }
        const breakfast = dataType === 'breakfast-published';
        const alarmTest = dataType === 'breakfast-alarm-test';
        const present = alarmTest || !breakfast || foregroundEnabled;
        return {
          shouldShowBanner: present,
          shouldShowList: present,
          shouldPlaySound: present,
          shouldSetBadge: false,
          priority: notifications.AndroidNotificationPriority.MAX,
        };
      },
    });
    if (Platform.OS === 'android') {
      await notifications.setNotificationChannelAsync(BREAKFAST_NOTIFICATION_CHANNEL_ID, {
        name: 'Alertes Breakfast',
        description: 'Alarme sonore déclenchée dès la publication d’un nouveau Breakfast.',
        importance: notifications.AndroidImportance.MAX,
        sound: BREAKFAST_ALARM_SOUND,
        bypassDnd: true,
        enableLights: true,
        enableVibrate: true,
        vibrationPattern: BREAKFAST_ALARM_VIBRATION_PATTERN,
        lockscreenVisibility: notifications.AndroidNotificationVisibility.PUBLIC,
        showBadge: true,
        audioAttributes: {
          usage: notifications.AndroidAudioUsage.ALARM,
          contentType: notifications.AndroidAudioContentType.SONIFICATION,
          flags: {
            enforceAudibility: true,
            requestHardwareAudioVideoSynchronization: false,
          },
        },
      });
      await notifications.setNotificationChannelAsync(COMMUNITY_NOTIFICATION_CHANNEL_ID, {
        name: 'Messages des groupes',
        description: 'Notifications des nouveaux messages dans vos communautés et groupes.',
        importance: notifications.AndroidImportance.HIGH,
        sound: COMMUNITY_NOTIFICATION_SOUND,
        enableLights: true,
        enableVibrate: true,
        vibrationPattern: COMMUNITY_NOTIFICATION_VIBRATION_PATTERN,
        lockscreenVisibility: notifications.AndroidNotificationVisibility.PUBLIC,
        showBadge: true,
        audioAttributes: {
          usage: notifications.AndroidAudioUsage.NOTIFICATION,
          contentType: notifications.AndroidAudioContentType.SONIFICATION,
        },
      });
    }
    return notifications;
  }).catch(error => { setup = undefined; throw error; });
  return setup;
}

export function ensureNotificationChannelsRegistered() {
  return getNotifications().then(() => undefined).catch(() => {});
}

async function ensureAlarmPermissionAndChannel() {
  const notifications = await getNotifications();
  let permission = await notifications.getPermissionsAsync();
  if (!permission.granted && permission.canAskAgain) {
    permission = await notifications.requestPermissionsAsync();
  }
  return { notifications, granted: permission.granted };
}

async function triggerBreakfastAlarmNotification(options: {
  title: string;
  body: string;
  type: 'breakfast-published' | 'breakfast-alarm-test';
  breakfastId?: string;
}) {
  const { notifications, granted } = await ensureAlarmPermissionAndChannel();
  if (!granted) {
    return { ok: false as const, message: 'Autorisation de notification refusée dans Android.' };
  }
  await notifications.scheduleNotificationAsync({
    content: {
      title: options.title,
      body: options.body,
      sound: BREAKFAST_ALARM_SOUND,
      vibrate: BREAKFAST_ALARM_VIBRATION_PATTERN,
      priority: notifications.AndroidNotificationPriority.MAX,
      data: options.breakfastId
        ? { type: options.type, breakfastId: options.breakfastId }
        : { type: options.type },
    },
    trigger: Platform.OS === 'android' ? { channelId: BREAKFAST_NOTIFICATION_CHANNEL_ID } : null,
  });
  return { ok: true as const, message: 'Alarme Breakfast déclenchée avec breakfast_generique.wav.' };
}

/**
 * Triggers a manual local test alarm so the user can verify sound & Android channel behavior immediately.
 */
export async function testBreakfastAlarm(): Promise<{ ok: boolean; message: string }> {
  try {
    return await triggerBreakfastAlarmNotification({
      title: 'Test d’alarme Breakfast',
      body: 'Si vous entendez cette sonnerie, votre alarme Breakfast fonctionne.',
      type: 'breakfast-alarm-test',
    });
  } catch (error) {
    console.warn('[breakfast-push] testBreakfastAlarm failed:', error);
    return {
      ok: false,
      message: error instanceof Error && error.message
        ? `Impossible de tester l’alarme : ${error.message}`
        : 'Impossible de tester l’alarme Breakfast sur cet appareil.',
    };
  }
}

export async function triggerCommunityMessageNotification(options: {
  communityId: string;
  communityName: string;
  newCount: number;
  totalUnread: number;
  type?: 'community-message' | 'community-message-test';
}): Promise<{ ok: boolean; message: string }> {
  try {
    const { notifications, granted } = await ensureAlarmPermissionAndChannel();
    if (!granted) {
      return { ok: false, message: 'Autorisation de notification refusée dans Android.' };
    }
    const body = options.type === 'community-message-test'
      ? 'Notification système native prête avec le son par défaut Android.'
      : options.newCount === 1
        ? `1 nouveau message${options.totalUnread > 1 ? ` (${options.totalUnread} non lus)` : ''}`
        : `${options.newCount} nouveaux messages (${options.totalUnread} non lus)`;
    await notifications.scheduleNotificationAsync({
      content: {
        title: options.communityName,
        body,
        sound: COMMUNITY_NOTIFICATION_SOUND,
        vibrate: COMMUNITY_NOTIFICATION_VIBRATION_PATTERN,
        priority: notifications.AndroidNotificationPriority.HIGH,
        data: {
          type: options.type ?? 'community-message',
          communityId: options.communityId,
        },
      },
      trigger: Platform.OS === 'android' ? { channelId: COMMUNITY_NOTIFICATION_CHANNEL_ID } : null,
    });
    return { ok: true, message: 'Notification groupe envoyée avec le son système natif Android.' };
  } catch (error) {
    console.warn('[community-push] triggerCommunityMessageNotification failed:', error);
    return {
      ok: false,
      message: error instanceof Error && error.message
        ? `Impossible d’envoyer la notification groupe : ${error.message}`
        : 'Impossible de déclencher la notification groupe sur cet appareil.',
    };
  }
}

export async function testCommunityNotification(): Promise<{ ok: boolean; message: string }> {
  return triggerCommunityMessageNotification({
    communityId: '',
    communityName: 'Test · Communautés & Groupes',
    newCount: 1,
    totalUnread: 1,
    type: 'community-message-test',
  });
}

async function markBreakfastSeen(breakfastId: string): Promise<void> {
  if (!breakfastId) return;
  const run = seenQueue.catch(() => {}).then(async () => {
    await SecureStore.setItemAsync(seenBreakfastKey, breakfastId);
  });
  seenQueue = run;
  await run;
}

/**
 * Records the latest daily Breakfast ID and fires a local alarm when a newly published
 * Breakfast is discovered during foreground sync (without duplicating a received push).
 */
export async function syncSeenBreakfastAlarm(
  daily: { id: string; title: string } | undefined,
  enabled: boolean,
): Promise<boolean> {
  const run = seenQueue.catch(() => {}).then(async () => {
    const seenId = await SecureStore.getItemAsync(seenBreakfastKey);
    const decision = shouldAnnounceNewBreakfast({
      dailyId: daily?.id,
      seenId,
      enabled,
    });
    if (decision.nextSeenId !== seenId) {
      await SecureStore.setItemAsync(seenBreakfastKey, decision.nextSeenId);
    }
    if (!decision.announce || !daily) return false;
    const result = await triggerBreakfastAlarmNotification({
      title: 'Un nouveau Breakfast est disponible',
      body: daily.title || 'Découvre la méditation du jour.',
      type: 'breakfast-published',
      breakfastId: daily.id,
    });
    return result.ok;
  });
  seenQueue = run;
  return run.catch(error => {
    console.warn('[breakfast-push] syncSeenBreakfastAlarm failed:', error);
    return false;
  });
}

async function unregisterDevice() {
  const token = await SecureStore.getItemAsync(key);
  if (!token) return;
  await syncBreakfastPushDevice(token, 'DELETE');
  await SecureStore.deleteItemAsync(key);
}

export async function signOutWithBreakfastPushCleanup(signOut: () => Promise<void>) {
  signingOut = true;
  try {
    await registration;
    await unregisterDevice().catch(() => {});
    await signOut();
  } finally {
    signingOut = false;
  }
}

export function useBreakfastPush(
  enabled: boolean,
  refreshBreakfasts: () => void,
  communityOptions?: {
    enabled: boolean;
    onMessageReceived?: (communityId?: string) => void;
    onOpenCommunity?: (communityId: string) => void;
  },
) {
  const communityEnabled = communityOptions?.enabled ?? true;
  const refreshBreakfastsRef = useRef(refreshBreakfasts);
  refreshBreakfastsRef.current = refreshBreakfasts;
  const onCommunityMessageRef = useRef(communityOptions?.onMessageReceived);
  onCommunityMessageRef.current = communityOptions?.onMessageReceived;
  const onOpenCommunityRef = useRef(communityOptions?.onOpenCommunity);
  onOpenCommunityRef.current = communityOptions?.onOpenCommunity;

  useEffect(() => {
    foregroundEnabled = enabled;
    communityForegroundEnabled = communityEnabled;
    const anyPushEnabled = enabled || communityEnabled;
    if (!anyPushEnabled) {
      setPushState('idle', 'Alertes Breakfast et groupes désactivées.');
      return;
    }

    const projectId =
      process.env.EXPO_PUBLIC_EAS_PROJECT_ID ||
      Constants.easConfig?.projectId ||
      Constants.expoConfig?.extra?.eas?.projectId;
    if (Constants.executionEnvironment === 'storeClient') {
      setPushState('error', 'Push distant indisponible dans Expo Go ; utilisez l’APK ou un build EAS.');
      return;
    }
    if (!projectId) {
      setPushState('error', 'Push distant indisponible : identifiant de projet Expo manquant.');
      return;
    }

    let active = true;
    let registered = false;
    let removeListeners: (() => void) | undefined;

    setPushState('registering', 'Activation des canaux de notification…');

    const handleNotificationResponse = (
      response: import('expo-notifications').NotificationResponse | null | undefined,
    ) => {
      if (!response) return;
      const identifier = response.notification.request.identifier;
      if (identifier && identifier === lastHandledNotificationResponseId) return;
      if (identifier) lastHandledNotificationResponseId = identifier;
      const data = response.notification.request.content.data;
      if (data?.type === 'breakfast-published') {
        if (typeof data.breakfastId === 'string' && data.breakfastId) {
          void markBreakfastSeen(data.breakfastId);
        }
        refreshBreakfastsRef.current();
      } else if (data?.type === 'community-message' && typeof data.communityId === 'string' && data.communityId) {
        onOpenCommunityRef.current?.(data.communityId);
      }
    };

    void getNotifications().then(notifications => {
      if (!active) return;
      let requestedPermission = false;
      const register = (devicePushToken?: import('expo-notifications').DevicePushToken) => {
        if (!active || signingOut || registration) return;
        registration = (async () => {
          let permission = await notifications.getPermissionsAsync();
          if (!permission.granted && permission.canAskAgain && !requestedPermission) {
            requestedPermission = true;
            permission = await notifications.requestPermissionsAsync();
          }
          if (!active || signingOut) return;
          if (!permission.granted) {
            registered = false;
            setPushState('permission-denied', 'Autorisation de notification refusée dans les réglages Android.');
            await unregisterDevice().catch(() => {});
            return;
          }
          if (registered && !devicePushToken) return;
          setPushState('registering', 'Enregistrement de l’appareil pour les alertes Breakfast…');
          const previous = await SecureStore.getItemAsync(key);
          const token = (await notifications.getExpoPushTokenAsync({ projectId, devicePushToken })).data;
          if (!active || signingOut) return;
          await syncBreakfastPushDevice(token, 'PUT');
          await SecureStore.setItemAsync(key, token);
          if (previous && previous !== token) await syncBreakfastPushDevice(previous, 'DELETE');
          registered = true;
          setPushState('registered', 'Appareil enregistré : sonnerie breakfast_generique.wav prête.');
        })().catch(error => {
          registered = false;
          console.warn('[breakfast-push] registration error:', error);
          if (active) {
            setPushState('error', formatPushRegistrationError(error));
          }
        }).finally(() => { registration = undefined; });
      };

      const stateListener = AppState.addEventListener('change', state => { if (state === 'active') register(); });
      const tokenListener = notifications.addPushTokenListener(token => register(token));
      const notificationListener = notifications.addNotificationReceivedListener(notification => {
        const data = notification.request.content.data;
        if (data?.type === 'breakfast-published') {
          if (typeof data.breakfastId === 'string' && data.breakfastId) {
            void markBreakfastSeen(data.breakfastId);
          }
          refreshBreakfastsRef.current();
        } else if (data?.type === 'community-message') {
          const communityId = typeof data.communityId === 'string' ? data.communityId : undefined;
          if (communityId) recordRemoteCommunityPush(communityId);
          onCommunityMessageRef.current?.(communityId);
        }
      });
      const responseListener = notifications.addNotificationResponseReceivedListener(handleNotificationResponse);

      void notifications.getLastNotificationResponseAsync()
        .then(response => {
          if (active && response) handleNotificationResponse(response);
        })
        .catch(() => {});

      removeListeners = () => {
        stateListener.remove();
        tokenListener.remove();
        notificationListener.remove();
        responseListener.remove();
      };
      register();
    }).catch(error => {
      console.warn('[breakfast-push] initialization error:', error);
      if (active) {
        setPushState('error', formatPushRegistrationError(error));
      }
    });

    return () => {
      active = false;
      foregroundEnabled = false;
      removeListeners?.();
    };
  }, [enabled, communityEnabled]);
}
