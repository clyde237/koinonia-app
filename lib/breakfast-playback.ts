export type BreakfastMediaMetadata = {
  title?: string;
  artist?: string;
  artwork?: string;
};

type Source = {
  id: string;
  uri: string;
  metadata?: BreakfastMediaMetadata;
};

type Player = {
  replaceAsync(source: string | { uri: string; metadata: BreakfastMediaMetadata }): Promise<void>;
  play(): void;
  pause(): void;
};

export function buildBreakfastMediaMetadata(breakfast: {
  title: string;
  author?: string;
  coverUrl?: string;
  readingImage?: unknown;
  image?: unknown;
}): BreakfastMediaMetadata {
  const artworkFromSource = (img: unknown): string | undefined => {
    if (img && typeof img === 'object' && 'uri' in img && typeof (img as { uri?: unknown }).uri === 'string') {
      return (img as { uri: string }).uri;
    }
    return undefined;
  };

  const artwork =
    breakfast.coverUrl ||
    artworkFromSource(breakfast.readingImage) ||
    artworkFromSource(breakfast.image);

  return {
    title: breakfast.title,
    artist: breakfast.author ? `${breakfast.author} · Koinonia Breakfast` : 'Koinonia Breakfast',
    ...(artwork ? { artwork } : {}),
  };
}

export function createBreakfastPlayback(player: Player, resolveUri?: (source: Source) => Promise<string>) {
  let current: Source | undefined;
  let requested: { source: Source; task: Promise<void> } | undefined;
  let queue = Promise.resolve();

  return function load(source: Source, retry = false): Promise<void> {
    const sameSource = (other?: Source) => other?.id === source.id && other.uri === source.uri;
    if (!retry && requested && sameSource(requested.source)) return requested.task;

    const task = queue.then(async () => {
      if (requested?.task !== task || (!retry && sameSource(current))) return;
      const uri = resolveUri ? await resolveUri(source) : source.uri;
      if (requested?.task !== task) return;
      player.pause();
      current = undefined;
      await player.replaceAsync(source.metadata ? { uri, metadata: source.metadata } : uri);
      current = source;
      if (requested?.task === task) player.play();
      else current = undefined;
    });
    requested = { source, task };
    queue = task.catch(() => {});
    return task;
  };
}
