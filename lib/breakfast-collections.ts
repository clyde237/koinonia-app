import type { BreakfastItem } from '../data/breakfasts';

export type BreakfastPlaylist = {
  id: string;
  name: string;
  description: string;
  itemIds: string[];
  createdAt: string;
  updatedAt: string;
};

export type BreakfastCollectionsState = {
  queueIds: string[];
  playlists: BreakfastPlaylist[];
};

export type PlaybackSequence =
  | {
      kind: 'queue';
      itemIds: string[];
      index: number;
    }
  | {
      kind: 'playlist';
      playlistId: string;
      playlistName: string;
      itemIds: string[];
      index: number;
    };

export const EMPTY_BREAKFAST_COLLECTIONS: BreakfastCollectionsState = {
  queueIds: [],
  playlists: [],
};

const memoryCollections = new Map<string, BreakfastCollectionsState>();
let collectionWriteQueue = Promise.resolve();

function sanitizeReaderId(readerId: string): string {
  const safe = readerId.replace(/[^a-zA-Z0-9._-]/g, '_');
  return safe || 'device';
}

function collectionFileName(readerId: string): string {
  return `koinonia-breakfast-collections-${sanitizeReaderId(readerId)}-v1.json`;
}

function uniqueStringIds(ids: unknown): string[] {
  if (!Array.isArray(ids)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const entry of ids) {
    if (typeof entry !== 'string') continue;
    const trimmed = entry.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}

export function normalizeCollectionsState(raw: unknown): BreakfastCollectionsState {
  if (!raw || typeof raw !== 'object') return EMPTY_BREAKFAST_COLLECTIONS;
  const obj = raw as Partial<BreakfastCollectionsState>;
  const queueIds = uniqueStringIds(obj.queueIds);
  const playlists: BreakfastPlaylist[] = [];
  const seenPlaylistIds = new Set<string>();

  if (Array.isArray(obj.playlists)) {
    for (const pl of obj.playlists) {
      if (!pl || typeof pl !== 'object') continue;
      const candidate = pl as Partial<BreakfastPlaylist>;
      const id = typeof candidate.id === 'string' ? candidate.id.trim() : '';
      const name = typeof candidate.name === 'string' ? candidate.name.trim() : '';
      if (!id || !name || seenPlaylistIds.has(id)) continue;
      seenPlaylistIds.add(id);
      playlists.push({
        id,
        name: name.slice(0, 60),
        description: typeof candidate.description === 'string' ? candidate.description.trim().slice(0, 140) : '',
        itemIds: uniqueStringIds(candidate.itemIds),
        createdAt: typeof candidate.createdAt === 'string' ? candidate.createdAt : new Date(0).toISOString(),
        updatedAt: typeof candidate.updatedAt === 'string' ? candidate.updatedAt : new Date(0).toISOString(),
      });
    }
  }

  return { queueIds, playlists };
}

export async function loadBreakfastCollections(readerId: string): Promise<BreakfastCollectionsState> {
  const key = collectionFileName(readerId);
  try {
    const fs = await import('expo-file-system/legacy');
    if (fs.documentDirectory) {
      const raw = await fs.readAsStringAsync(fs.documentDirectory + key);
      const normalized = normalizeCollectionsState(JSON.parse(raw));
      memoryCollections.set(key, normalized);
      return normalized;
    }
  } catch {
    // Aucun dossier sauvegardé pour cet utilisateur pour le moment.
  }
  return memoryCollections.get(key) ?? EMPTY_BREAKFAST_COLLECTIONS;
}

export function saveBreakfastCollections(readerId: string, state: BreakfastCollectionsState): Promise<void> {
  const normalized = normalizeCollectionsState(state);
  const key = collectionFileName(readerId);
  memoryCollections.set(key, normalized);
  collectionWriteQueue = collectionWriteQueue.then(async () => {
    try {
      const fs = await import('expo-file-system/legacy');
      if (!fs.documentDirectory) return;
      await fs.writeAsStringAsync(fs.documentDirectory + key, JSON.stringify(normalized));
    } catch {
      // Sauvegarde en mémoire conservée si le stockage local est indisponible.
    }
  });
  return collectionWriteQueue;
}

function hasPlayableMedia(item: BreakfastItem | undefined): boolean {
  return Boolean(item && (item.videoUrl || item.localVideoUri));
}

export function resolvePlayableSequenceBreakfasts(
  itemIds: string[],
  catalogueItems: BreakfastItem[],
): BreakfastItem[] {
  const byId = new Map<string, BreakfastItem>();
  for (const item of catalogueItems) {
    if (hasPlayableMedia(item)) byId.set(item.id, item);
  }
  const out: BreakfastItem[] = [];
  for (const id of uniqueStringIds(itemIds)) {
    const match = byId.get(id);
    if (match) out.push(match);
  }
  return out;
}

export function estimateSequenceMinutes(items: BreakfastItem[]): number {
  const totalSeconds = items.reduce((sum, item) => sum + (item.videoDurationSeconds || 0), 0);
  if (totalSeconds <= 0) return 0;
  return Math.max(1, Math.round(totalSeconds / 60));
}

export function addToBreakfastQueue(
  state: BreakfastCollectionsState,
  breakfastId: string,
  position: 'end' | 'next' = 'end',
  activeBreakfastId?: string,
): BreakfastCollectionsState {
  const id = breakfastId.trim();
  if (!id) return state;
  const filtered = state.queueIds.filter(item => item !== id);
  if (position === 'next') {
    const anchorIndex = activeBreakfastId ? filtered.indexOf(activeBreakfastId) : -1;
    const insertAt = anchorIndex >= 0 ? anchorIndex + 1 : 0;
    filtered.splice(insertAt, 0, id);
    return { ...state, queueIds: filtered };
  }
  return { ...state, queueIds: [...filtered, id] };
}

export function removeFromBreakfastQueue(
  state: BreakfastCollectionsState,
  breakfastId: string,
): BreakfastCollectionsState {
  return {
    ...state,
    queueIds: state.queueIds.filter(id => id !== breakfastId),
  };
}

export function reorderIds(ids: string[], id: string, direction: 'up' | 'down'): string[] {
  const index = ids.indexOf(id);
  if (index < 0) return ids;
  const targetIndex = direction === 'up' ? index - 1 : index + 1;
  if (targetIndex < 0 || targetIndex >= ids.length) return ids;
  const next = [...ids];
  const [moved] = next.splice(index, 1);
  next.splice(targetIndex, 0, moved);
  return next;
}

export function moveBreakfastQueueItem(
  state: BreakfastCollectionsState,
  breakfastId: string,
  direction: 'up' | 'down',
): BreakfastCollectionsState {
  return {
    ...state,
    queueIds: reorderIds(state.queueIds, breakfastId, direction),
  };
}

export function clearBreakfastQueue(state: BreakfastCollectionsState): BreakfastCollectionsState {
  return { ...state, queueIds: [] };
}

export function createBreakfastPlaylist(
  state: BreakfastCollectionsState,
  input: {
    name: string;
    description?: string;
    initialIds?: string[];
    id?: string;
    now?: string;
  },
): { state: BreakfastCollectionsState; playlist: BreakfastPlaylist } | null {
  const cleanName = input.name.trim().slice(0, 60);
  if (!cleanName) return null;
  const now = input.now ?? new Date().toISOString();
  const id = input.id?.trim() || `pl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const playlist: BreakfastPlaylist = {
    id,
    name: cleanName,
    description: input.description?.trim().slice(0, 140) ?? '',
    itemIds: uniqueStringIds(input.initialIds ?? []),
    createdAt: now,
    updatedAt: now,
  };
  return {
    playlist,
    state: {
      ...state,
      playlists: [playlist, ...state.playlists],
    },
  };
}

export function renameBreakfastPlaylist(
  state: BreakfastCollectionsState,
  playlistId: string,
  name: string,
  description?: string,
  now = new Date().toISOString(),
): BreakfastCollectionsState {
  const cleanName = name.trim().slice(0, 60);
  if (!cleanName) return state;
  return {
    ...state,
    playlists: state.playlists.map(pl =>
      pl.id === playlistId
        ? {
            ...pl,
            name: cleanName,
            description: description !== undefined ? description.trim().slice(0, 140) : pl.description,
            updatedAt: now,
          }
        : pl,
    ),
  };
}

export function deleteBreakfastPlaylist(
  state: BreakfastCollectionsState,
  playlistId: string,
): BreakfastCollectionsState {
  return {
    ...state,
    playlists: state.playlists.filter(pl => pl.id !== playlistId),
  };
}

export function addBreakfastToPlaylist(
  state: BreakfastCollectionsState,
  playlistId: string,
  breakfastId: string,
  now = new Date().toISOString(),
): BreakfastCollectionsState {
  const id = breakfastId.trim();
  if (!id) return state;
  return {
    ...state,
    playlists: state.playlists.map(pl => {
      if (pl.id !== playlistId || pl.itemIds.includes(id)) return pl;
      return { ...pl, itemIds: [...pl.itemIds, id], updatedAt: now };
    }),
  };
}

export function removeBreakfastFromPlaylist(
  state: BreakfastCollectionsState,
  playlistId: string,
  breakfastId: string,
  now = new Date().toISOString(),
): BreakfastCollectionsState {
  return {
    ...state,
    playlists: state.playlists.map(pl =>
      pl.id === playlistId
        ? { ...pl, itemIds: pl.itemIds.filter(itemId => itemId !== breakfastId), updatedAt: now }
        : pl,
    ),
  };
}

export function movePlaylistBreakfast(
  state: BreakfastCollectionsState,
  playlistId: string,
  breakfastId: string,
  direction: 'up' | 'down',
  now = new Date().toISOString(),
): BreakfastCollectionsState {
  return {
    ...state,
    playlists: state.playlists.map(pl =>
      pl.id === playlistId
        ? { ...pl, itemIds: reorderIds(pl.itemIds, breakfastId, direction), updatedAt: now }
        : pl,
    ),
  };
}

/**
 * Starts continuous sequential playback for either the queue or a playlist folder.
 * When startIndex is omitted (e.g. launching playback directly on a playlist folder),
 * playback starts from index 0 (the very first Breakfast) through the last.
 */
export function startSequenceFromIds(params: {
  kind: 'queue' | 'playlist';
  itemIds: string[];
  catalogueItems: BreakfastItem[];
  startIndex?: number;
  playlistId?: string;
  playlistName?: string;
}): { sequence: PlaybackSequence; activeItem: BreakfastItem } | null {
  const playable = resolvePlayableSequenceBreakfasts(params.itemIds, params.catalogueItems);
  if (!playable.length) return null;
  const rawIndex = params.startIndex ?? 0;
  const index = Math.max(0, Math.min(rawIndex, playable.length - 1));
  const ids = playable.map(item => item.id);
  const sequence: PlaybackSequence = params.kind === 'playlist'
    ? {
        kind: 'playlist',
        playlistId: params.playlistId ?? '',
        playlistName: params.playlistName ?? 'Playlist',
        itemIds: ids,
        index,
      }
    : {
        kind: 'queue',
        itemIds: ids,
        index,
      };
  return { sequence, activeItem: playable[index] };
}

export function stepPlaybackSequence(
  sequence: PlaybackSequence,
  catalogueItems: BreakfastItem[],
  delta: 1 | -1,
): { sequence: PlaybackSequence | null; activeItem: BreakfastItem | null; ended: boolean } {
  const playable = resolvePlayableSequenceBreakfasts(sequence.itemIds, catalogueItems);
  if (!playable.length) return { sequence: null, activeItem: null, ended: true };

  const currentId = sequence.itemIds[sequence.index];
  const resolvedIndex = currentId ? playable.findIndex(item => item.id === currentId) : -1;
  const baseIndex = resolvedIndex >= 0 ? resolvedIndex : Math.min(sequence.index, playable.length - 1);
  const nextIndex = baseIndex + delta;

  if (nextIndex < 0 || nextIndex >= playable.length) {
    return { sequence: null, activeItem: null, ended: true };
  }

  return {
    sequence: {
      ...sequence,
      itemIds: playable.map(item => item.id),
      index: nextIndex,
    },
    activeItem: playable[nextIndex],
    ended: false,
  };
}

export function syncSequenceWithCollections(
  sequence: PlaybackSequence | null,
  state: BreakfastCollectionsState,
  catalogueItems: BreakfastItem[],
): PlaybackSequence | null {
  if (!sequence) return null;
  const sourceIds = sequence.kind === 'queue'
    ? state.queueIds
    : state.playlists.find(pl => pl.id === sequence.playlistId)?.itemIds;
  if (!sourceIds) return null;

  const playable = resolvePlayableSequenceBreakfasts(sourceIds, catalogueItems);
  if (!playable.length) return null;

  const currentId = sequence.itemIds[sequence.index];
  const currentIndex = currentId ? playable.findIndex(item => item.id === currentId) : -1;
  const ids = playable.map(item => item.id);
  const playlistName = sequence.kind === 'playlist'
    ? (state.playlists.find(pl => pl.id === sequence.playlistId)?.name ?? sequence.playlistName)
    : undefined;

  if (currentIndex >= 0) {
    return sequence.kind === 'playlist'
      ? { kind: 'playlist', playlistId: sequence.playlistId, playlistName: playlistName!, itemIds: ids, index: currentIndex }
      : { kind: 'queue', itemIds: ids, index: currentIndex };
  }

  const clamped = Math.max(0, Math.min(sequence.index, ids.length - 1));
  return sequence.kind === 'playlist'
    ? { kind: 'playlist', playlistId: sequence.playlistId, playlistName: playlistName!, itemIds: ids, index: clamped }
    : { kind: 'queue', itemIds: ids, index: clamped };
}
