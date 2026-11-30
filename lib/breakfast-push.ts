import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';
import { syncBreakfastPushDevice } from './account-api';

const key = 'koinonia-breakfast-push-token';
const channelId = 'breakfast-publications-v1';
const sound = 'breakfast_generique.wav';
type Notifications = typeof import('expo-notifications');

let foregroundEnabled = false;
let setup: Promise<Notifications> | undefined;
let registration: Promise<void> | undefined;
let signingOut = false;

function getNotifications() {
  setup ??= import('expo-notifications').then(async notifications => {
    notifications.setNotificationHandler({
      async handleNotification(notification) {
        const breakfast = notification.request.content.data?.type === 'breakfast-published';
        const present = !breakfast || foregroundEnabled;
        return { shouldShowBanner: present, shouldShowList: present, shouldPlaySound: present, shouldSetBadge: false };
      },
    });
    if (Platform.OS === 'android') {
      await notifications.setNotificationChannelAsync(channelId, {
        name: 'Nouveaux Breakfasts',
        importance: notifications.AndroidImportance.HIGH,
        sound,
      });
    }
    return notifications;
  }).catch(error => { setup = undefined; throw error; });
  return setup;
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

export function useBreakfastPush(enabled: boolean, refreshBreakfasts: () => void) {
  useEffect(() => {
    const projectId = process.env.EXPO_PUBLIC_EAS_PROJECT_ID || Constants.easConfig?.projectId || Constants.expoConfig?.extra?.eas?.projectId;
    if (!projectId || Constants.executionEnvironment === 'storeClient') return;

    let active = true;
    foregroundEnabled = enabled;
    if (!enabled) return;

    let registered = false;
    let removeListeners: (() => void) | undefined;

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
            await unregisterDevice();
            return;
          }
          if (registered && !devicePushToken) return;
          const previous = await SecureStore.getItemAsync(key);
          const token = (await notifications.getExpoPushTokenAsync({ projectId, devicePushToken })).data;
          if (!active || signingOut) return;
          await syncBreakfastPushDevice(token, 'PUT');
          await SecureStore.setItemAsync(key, token);
          if (previous && previous !== token) await syncBreakfastPushDevice(previous, 'DELETE');
          registered = true;
        })().catch(() => {
          // Un retour de l’app au premier plan permet une nouvelle tentative.
        }).finally(() => { registration = undefined; });
      };

      const stateListener = AppState.addEventListener('change', state => { if (state === 'active') register(); });
      const tokenListener = notifications.addPushTokenListener(token => register(token));
      const notificationListener = notifications.addNotificationReceivedListener(notification => {
        if (notification.request.content.data?.type === 'breakfast-published') refreshBreakfasts();
      });
      const responseListener = notifications.addNotificationResponseReceivedListener(response => {
        if (response.notification.request.content.data?.type === 'breakfast-published') refreshBreakfasts();
      });
      removeListeners = () => {
        stateListener.remove();
        tokenListener.remove();
        notificationListener.remove();
        responseListener.remove();
      };
      register();
    }).catch(() => {});

    return () => {
      active = false;
      foregroundEnabled = false;
      removeListeners?.();
    };
  }, [enabled, refreshBreakfasts]);
}
