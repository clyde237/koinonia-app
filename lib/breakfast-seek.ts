export function clampSeekTime(seconds: number, duration: number): number {
  if (!Number.isFinite(seconds) || !Number.isFinite(duration) || duration <= 0) {
    return 0;
  }
  return Math.min(duration, Math.max(0, seconds));
}

export function seekTimeFromLocation(locationX: number, trackWidth: number, duration: number): number {
  if (!Number.isFinite(locationX) || !Number.isFinite(trackWidth) || trackWidth <= 0) {
    return 0;
  }
  if (!Number.isFinite(duration) || duration <= 0) {
    return 0;
  }
  const ratio = Math.min(1, Math.max(0, locationX / trackWidth));
  return clampSeekTime(ratio * duration, duration);
}

export function progressPercent(currentTime: number, duration: number): number {
  if (!Number.isFinite(currentTime) || !Number.isFinite(duration) || duration <= 0) {
    return 0;
  }
  return Math.min(100, Math.max(0, (currentTime / duration) * 100));
}

export function stepSeekTime(currentTime: number, deltaSeconds: number, duration: number): number {
  return clampSeekTime((Number.isFinite(currentTime) ? currentTime : 0) + deltaSeconds, duration);
}
