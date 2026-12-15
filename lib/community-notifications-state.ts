export const COMMUNITY_NOTIFICATION_CHANNEL_ID = 'community-messages-v1';
export const COMMUNITY_NOTIFICATION_SOUND = 'default';
export const COMMUNITY_NOTIFICATION_VIBRATION_PATTERN = [0, 220, 140, 220];

export type CommunityUnreadSnapshotItem = {
  id: string;
  name: string;
  myStatus: string;
  notificationsEnabled: boolean;
  unreadCount: number;
};

export type CommunityNotificationTarget = {
  communityId: string;
  communityName: string;
  newCount: number;
  totalUnread: number;
};

export function formatUnreadCountBadge(count: number): string {
  if (!Number.isFinite(count) || count <= 0) return '0';
  return count > 99 ? '99+' : String(Math.floor(count));
}

export function computeTotalCommunityUnread(
  communities: Pick<CommunityUnreadSnapshotItem, 'myStatus' | 'unreadCount'>[],
): number {
  return communities.reduce((sum, item) => {
    if (item.myStatus !== 'member') return sum;
    const count = Number.isFinite(item.unreadCount) ? Math.max(0, Math.floor(item.unreadCount)) : 0;
    return sum + count;
  }, 0);
}

/**
 * Computes which joined communities gained new unread messages since the last sync.
 * The very first snapshot seeds the baseline silently so opening the app never replays old alerts.
 */
export function computeCommunityNotificationTargets(params: {
  prevUnreadByGroup: Map<string, number> | null;
  communities: CommunityUnreadSnapshotItem[];
  openGroupId: string | null;
  globalEnabled: boolean;
}): {
  targets: CommunityNotificationTarget[];
  nextUnreadByGroup: Map<string, number>;
} {
  const { prevUnreadByGroup, communities, openGroupId, globalEnabled } = params;
  const nextUnreadByGroup = new Map<string, number>();
  const targets: CommunityNotificationTarget[] = [];

  for (const group of communities) {
    if (group.myStatus !== 'member') continue;
    const current = Number.isFinite(group.unreadCount) ? Math.max(0, Math.floor(group.unreadCount)) : 0;
    const effective = group.id === openGroupId ? 0 : current;
    nextUnreadByGroup.set(group.id, effective);

    if (prevUnreadByGroup === null || !globalEnabled || !group.notificationsEnabled) continue;
    if (group.id === openGroupId) continue;

    const previous = prevUnreadByGroup.get(group.id) ?? 0;
    if (effective > previous) {
      targets.push({
        communityId: group.id,
        communityName: group.name,
        newCount: effective - previous,
        totalUnread: effective,
      });
    }
  }

  return { targets, nextUnreadByGroup };
}
