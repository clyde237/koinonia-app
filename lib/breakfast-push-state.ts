export const BREAKFAST_NOTIFICATION_CHANNEL_ID = 'breakfast-publications-v2';
export const BREAKFAST_ALARM_SOUND = 'breakfast_generique.wav';
export const BREAKFAST_ALARM_VIBRATION_PATTERN = [0, 350, 200, 350, 200, 500];
export const SEEN_BREAKFAST_EMPTY_MARKER = '__none__';

export type PushRegistrationStatus =
  | 'idle'
  | 'registering'
  | 'registered'
  | 'permission-denied'
  | 'error';

export type PushRegistrationState = {
  status: PushRegistrationStatus;
  detail: string;
  updatedAt: number;
};

/**
 * Formats low-level Expo / Firebase push registration errors into actionable French feedback.
 */
export function formatPushRegistrationError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error ?? '');
  const lower = message.toLowerCase();

  if (
    lower.includes('default firebaseapp') ||
    lower.includes('firebase') ||
    lower.includes('fcm') ||
    lower.includes('sender_id')
  ) {
    return 'Push distant indisponible : Firebase FCM non configuré dans ce build (google-services.json requis).';
  }
  if (lower.includes('projectid') || lower.includes('project id') || lower.includes('eas')) {
    return 'Push distant indisponible : identifiant de projet Expo manquant.';
  }
  if (
    lower.includes('network') ||
    lower.includes('fetch') ||
    lower.includes('timeout') ||
    lower.includes('http ') ||
    lower.includes('failed to')
  ) {
    return 'Impossible d’enregistrer l’appareil auprès du serveur. Vérifiez votre connexion.';
  }
  return message
    ? `Échec de l’activation des notifications push : ${message}`
    : 'Échec de l’activation des notifications push.';
}

/**
 * Determines whether a freshly fetched daily Breakfast should chime locally in-app.
 * Uses a persisted marker so an initial app open never falsely triggers an alarm,
 * while newly published Breakfasts chime once per ID when notifications are enabled.
 */
export function shouldAnnounceNewBreakfast(params: {
  dailyId?: string;
  seenId: string | null;
  enabled: boolean;
}): { announce: boolean; nextSeenId: string } {
  const { dailyId, seenId, enabled } = params;
  if (seenId === null) {
    return {
      announce: false,
      nextSeenId: dailyId ?? SEEN_BREAKFAST_EMPTY_MARKER,
    };
  }
  if (!dailyId) {
    return { announce: false, nextSeenId: seenId };
  }
  if (dailyId !== seenId) {
    return { announce: enabled, nextSeenId: dailyId };
  }
  return { announce: false, nextSeenId: seenId };
}
