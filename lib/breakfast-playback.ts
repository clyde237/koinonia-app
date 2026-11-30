type Source = { id: string; uri: string };

type Player = {
  replaceAsync(uri: string): Promise<void>;
  play(): void;
  pause(): void;
};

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
      await player.replaceAsync(uri);
      current = source;
      if (requested?.task === task) player.play();
      else current = undefined;
    });
    requested = { source, task };
    queue = task.catch(() => {});
    return task;
  };
}
