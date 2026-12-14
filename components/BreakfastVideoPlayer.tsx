/** @jsxImportSource react */
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Image, PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import { useEvent } from 'expo';
import { VideoView, useVideoPlayer } from 'expo-video';
import { LinearGradient } from 'expo-linear-gradient';
import { BookOpen, Download, Pause, Play, RotateCcw, Share2, Volume2, VolumeX } from 'lucide-react-native';
import { fonts } from '../lib/theme';
import { breakfastLoadingLabel, getDownloadedBreakfastUri } from '../lib/breakfast-api';
import { buildBreakfastMediaMetadata, createBreakfastPlayback } from '../lib/breakfast-playback';
import { progressPercent, seekTimeFromLocation, stepSeekTime } from '../lib/breakfast-seek';
import type { BreakfastItem } from '../data/breakfasts';
import { BreakfastDefaultBackdrop } from './BreakfastDefaultBackdrop';
import { BreakfastIconAction } from './BreakfastCardActions';

export function useBreakfastPlayer() {
  const player = useVideoPlayer(null, instance => {
    instance.staysActiveInBackground = true;
    instance.showNowPlayingNotification = true;
    instance.timeUpdateEventInterval = 0.25;
  });
  const load = useMemo(() => createBreakfastPlayback(player, async ({ id, uri }) =>
    await getDownloadedBreakfastUri(id, 'video') ?? uri
  ), [player]);
  return { player, load };
}

export type BreakfastPlayback = ReturnType<typeof useBreakfastPlayer>;

type Props = {
  breakfast: BreakfastItem;
  playback: BreakfastPlayback;
  onRead?: () => void;
  onShare: () => void;
  onDownload: () => void;
};

export function BreakfastVideoPlayer({ breakfast, playback: { player, load }, onRead, onShare, onDownload }: Props) {
  const { id, localVideoUri, videoUrl } = breakfast;
  const uri = localVideoUri ?? videoUrl;
  const { isPlaying } = useEvent(player, 'playingChange', { isPlaying: player.playing });
  const { status } = useEvent(player, 'statusChange', { status: player.status });
  const { muted } = useEvent(player, 'mutedChange', { muted: player.muted });
  const time = useEvent(player, 'timeUpdate')?.currentTime ?? player.currentTime;
  const [failed, setFailed] = useState(false);
  const [loadingSource, setLoadingSource] = useState(true);
  const [seekingTime, setSeekingTime] = useState<number | null>(null);
  const duration = player.duration;
  const displayTime = seekingTime ?? time;
  const progress = progressPercent(displayTime, duration);
  const loading = loadingSource || status === 'loading' || status === 'idle';
  const hasError = failed || (!loadingSource && status === 'error');

  const durationRef = useRef(duration);
  durationRef.current = duration;
  const loadingRef = useRef(loading);
  loadingRef.current = loading;
  const trackWidthRef = useRef(0);
  const grantXRef = useRef(0);

  const seekResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => durationRef.current > 0 && !loadingRef.current,
        onMoveShouldSetPanResponder: () => durationRef.current > 0 && !loadingRef.current,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: event => {
          grantXRef.current = event.nativeEvent.locationX;
          setSeekingTime(seekTimeFromLocation(grantXRef.current, trackWidthRef.current, durationRef.current));
        },
        onPanResponderMove: (_event, gestureState) => {
          const x = grantXRef.current + gestureState.dx;
          setSeekingTime(seekTimeFromLocation(x, trackWidthRef.current, durationRef.current));
        },
        onPanResponderRelease: (_event, gestureState) => {
          const x = grantXRef.current + gestureState.dx;
          const target = seekTimeFromLocation(x, trackWidthRef.current, durationRef.current);
          if (durationRef.current > 0) {
            player.currentTime = target;
          }
          setSeekingTime(null);
        },
        onPanResponderTerminate: () => {
          setSeekingTime(null);
        },
      }),
    [player],
  );

  const metadata = useMemo(
    () => buildBreakfastMediaMetadata(breakfast),
    [breakfast.title, breakfast.author, breakfast.coverUrl, breakfast.readingImage, breakfast.image],
  );

  useEffect(() => {
    if (!uri) return;
    let active = true;
    setLoadingSource(true);
    setFailed(false);
    setSeekingTime(null);
    load({ id, uri, metadata })
      .catch(() => { if (active) setFailed(true); })
      .finally(() => { if (active) setLoadingSource(false); });
    return () => { active = false; };
  }, [id, load, metadata, uri]);

  const retry = () => {
    if (!uri) return;
    setLoadingSource(true);
    setFailed(false);
    load({ id, uri, metadata }, true).catch(() => setFailed(true)).finally(() => setLoadingSource(false));
  };

  const posterSource = breakfast.readingImage ?? breakfast.image;

  return (
    <View style={s.frame}>
      <BreakfastDefaultBackdrop />
      {posterSource && <Image source={posterSource} resizeMode="cover" style={[StyleSheet.absoluteFill, s.poster]} />}
      {uri && (
        <VideoView
          player={player}
          style={[StyleSheet.absoluteFill, hasError && s.hidden]}
          contentFit="cover"
          nativeControls={false}
          surfaceType="textureView"
          allowsPictureInPicture
          startsPictureInPictureAutomatically
        />
      )}
      <LinearGradient pointerEvents="none" colors={['rgba(0,0,0,0.22)', 'transparent', 'rgba(0,0,0,0.83)']} locations={[0, 0.50, 1]} style={StyleSheet.absoluteFill} />
      <View pointerEvents="box-none" style={s.topRow}>
        <View pointerEvents="none" style={s.titleWrap}>
          <Text accessibilityRole="header" numberOfLines={2} style={s.title}>{breakfast.title}</Text>
        </View>
        <View style={s.actions}>
          {onRead && <BreakfastIconAction icon={BookOpen} label="Lire la méditation" onPress={onRead} />}
          <BreakfastIconAction icon={Share2} label="Partager le Breakfast" onPress={onShare} />
          <BreakfastIconAction icon={Download} label="Télécharger le Breakfast" onPress={onDownload} />
        </View>
      </View>
      <View pointerEvents="box-none" style={s.center}>
        {!uri || hasError ? (
          <View style={s.messageBox}>
            <Text accessibilityLiveRegion="polite" style={s.message}>{uri ? 'Lecture interrompue' : 'Vidéo indisponible'}</Text>
            {uri && <Pressable accessibilityRole="button" onPress={retry} style={s.retry}><Text style={s.retryLabel}>Réessayer</Text></Pressable>}
          </View>
        ) : loading && !isPlaying ? (
          <View style={s.messageBox}>
            <ActivityIndicator color="white" />
            <Text accessibilityLiveRegion="polite" style={s.message}>{breakfastLoadingLabel}</Text>
          </View>
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={isPlaying ? 'Mettre en pause' : 'Lire la vidéo'}
            onPress={() => {
              if (player.playing) player.pause();
              else {
                if (duration > 0 && player.currentTime >= duration - 0.25) player.currentTime = 0;
                player.play();
              }
            }}
            style={({ pressed }) => [s.play, isPlaying && s.pause, pressed && s.pressed]}
          >
            {isPlaying ? <Pause size={23} color="white" fill="white" /> : <Play size={24} color="#0B2929" fill="#0B2929" style={s.playIcon} />}
          </Pressable>
        )}
      </View>
      {uri && !hasError && (
        <View style={s.controls}>
          <View style={s.controlsRow}>
            <Text style={s.time}>{formatTime(displayTime)}{duration > 0 ? ` / ${formatTime(duration)}` : ''}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel={muted ? 'Activer le son' : 'Couper le son'} onPress={() => { player.muted = !player.muted; }} style={s.control}>
              {muted ? <VolumeX size={20} color="white" /> : <Volume2 size={20} color="white" />}
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Recommencer la vidéo" disabled={loading} onPress={() => { player.currentTime = 0; player.play(); }} style={s.control}>
              <RotateCcw size={19} color="white" />
            </Pressable>
          </View>
          <View
            accessible
            accessibilityRole="adjustable"
            accessibilityLabel="Barre de progression de la lecture"
            accessibilityValue={{
              min: 0,
              max: Math.max(0, Math.round(duration)),
              now: Math.round(displayTime),
              text: formatTime(displayTime),
            }}
            accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
            onAccessibilityAction={event => {
              if (duration <= 0 || loading) return;
              const delta = event.nativeEvent.actionName === 'increment' ? 10 : -10;
              player.currentTime = stepSeekTime(player.currentTime, delta, duration);
            }}
            onLayout={event => {
              trackWidthRef.current = event.nativeEvent.layout.width;
            }}
            style={s.seekHitArea}
            {...seekResponder.panHandlers}
          >
            <View style={s.track}>
              <View style={[s.fill, { width: `${progress}%` }]} />
            </View>
            {duration > 0 && (
              <View
                pointerEvents="none"
                style={[
                  s.thumb,
                  seekingTime !== null && s.thumbActive,
                  { left: `${progress}%` },
                ]}
              />
            )}
          </View>
        </View>
      )}
    </View>
  );
}

function formatTime(seconds: number) {
  const total = Math.max(0, Math.floor(seconds || 0));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

const s = StyleSheet.create({
  frame: { width: '100%', aspectRatio: 16 / 9, backgroundColor: '#101D28', overflow: 'hidden' },
  poster: { width: '100%', height: '100%' },
  hidden: { opacity: 0 },
  topRow: { position: 'absolute', top: 10, left: 10, right: 10, flexDirection: 'row', alignItems: 'flex-start', gap: 8, zIndex: 2 },
  titleWrap: { flex: 1, alignSelf: 'center', alignItems: 'flex-start' },
  title: { color: 'white', fontFamily: fonts.heading, fontSize: 12, lineHeight: 17, borderRadius: 8, backgroundColor: 'rgba(9,21,30,0.8)', paddingHorizontal: 7, paddingVertical: 4 },
  actions: { flexDirection: 'row', flexShrink: 0, gap: 8 },
  center: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', zIndex: 1 },
  play: { width: 49, height: 49, borderRadius: 25, backgroundColor: '#54DDD0', alignItems: 'center', justifyContent: 'center' },
  pause: { backgroundColor: 'rgba(9,21,30,0.7)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.46)' },
  playIcon: { marginLeft: 2 },
  pressed: { opacity: 0.8 },
  messageBox: { alignItems: 'center', borderRadius: 14, backgroundColor: 'rgba(9,21,30,0.9)', paddingHorizontal: 14, paddingVertical: 8 },
  message: { color: 'white', fontFamily: fonts.heading, fontSize: 13 },
  retry: { minHeight: 44, justifyContent: 'center', alignItems: 'center' },
  retryLabel: { color: '#54DDD0', fontFamily: fonts.heading, fontSize: 13 },
  controls: { position: 'absolute', bottom: 4, left: 14, right: 14, zIndex: 2 },
  controlsRow: { flexDirection: 'row', alignItems: 'center' },
  control: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  time: { flex: 1, color: 'white', fontFamily: fonts.medium, fontSize: 12, fontVariant: ['tabular-nums'] },
  seekHitArea: { height: 28, justifyContent: 'center', position: 'relative' },
  track: { height: 4, borderRadius: 2, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.42)' },
  fill: { height: '100%', backgroundColor: '#54DDD0' },
  thumb: {
    position: 'absolute',
    width: 14,
    height: 14,
    borderRadius: 7,
    marginLeft: -7,
    backgroundColor: '#54DDD0',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  thumbActive: { transform: [{ scale: 1.25 }] },
});
