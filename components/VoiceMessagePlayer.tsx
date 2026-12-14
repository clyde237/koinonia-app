/** @jsxImportSource react */
import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useAudioPlayer, useAudioPlayerStatus, setAudioModeAsync } from 'expo-audio';
import { Pause, Play } from 'lucide-react-native';
import { getCommunityAuthHeaders } from '../lib/communities-api';
import { fonts, type ThemeColors } from '../lib/theme';

type Props = {
  uri: string;
  durationMs?: number;
  isMe?: boolean;
  colors: ThemeColors;
  isDark: boolean;
};

export function formatVoiceDuration(ms: number): string {
  const totalSeconds = Math.max(0, Math.round(ms / 1000));
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function VoiceMessagePlayer({ uri, durationMs, isMe, colors: c, isDark }: Props) {
  const [headers, setHeaders] = useState<Record<string, string> | undefined>();
  const isLocal = uri.startsWith('file://');

  useEffect(() => {
    if (isLocal) return;
    let active = true;
    void getCommunityAuthHeaders()
      .then(h => {
        if (active) setHeaders(h);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isLocal, uri]);

  const source = isLocal ? uri : headers ? { uri, headers } : null;
  const player = useAudioPlayer(source);
  const status = useAudioPlayerStatus(player);

  const playing = Boolean(status?.playing);
  const totalSec = status?.duration && status.duration > 0 ? status.duration : (durationMs ?? 0) / 1000;
  const currentSec = status?.currentTime ?? 0;
  const progress = totalSec > 0 ? Math.min(1, Math.max(0, currentSec / totalSec)) : 0;

  const togglePlay = async () => {
    if (!source) return;
    if (playing) {
      player.pause();
      return;
    }
    await setAudioModeAsync({
      allowsRecording: false,
      playsInSilentMode: true,
    }).catch(() => {});
    if (totalSec > 0 && currentSec >= totalSec - 0.25) {
      await player.seekTo(0).catch(() => {});
    }
    player.play();
  };

  const fg = isMe ? (isDark ? c.onHeroAction : '#FFFFFF') : c.text;
  const mutedFg = isMe ? (isDark ? 'rgba(7,31,34,0.75)' : 'rgba(255,255,255,0.82)') : c.muted;
  const trackBg = isMe ? 'rgba(255,255,255,0.28)' : c.divider;
  const fillBg = isMe ? (isDark ? c.onHeroAction : '#FFFFFF') : c.action;
  const btnBg = isMe ? 'rgba(255,255,255,0.22)' : c.mint;

  return (
    <View style={styles.row}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={playing ? 'Mettre en pause le message vocal' : 'Écouter le message vocal'}
        onPress={() => { void togglePlay(); }}
        style={({ pressed }) => [styles.playBtn, { backgroundColor: btnBg }, pressed && { opacity: 0.72 }]}
      >
        {playing ? (
          <Pause size={16} color={isMe ? fg : c.action} strokeWidth={2.2} />
        ) : (
          <Play size={16} color={isMe ? fg : c.action} strokeWidth={2.2} />
        )}
      </Pressable>

      <View style={styles.trackCol}>
        <View style={[styles.track, { backgroundColor: trackBg }]}>
          <View style={[styles.fill, { width: `${Math.round(progress * 100)}%`, backgroundColor: fillBg }]} />
        </View>
        <Text style={[styles.timeText, { color: mutedFg }]}>
          {playing || currentSec > 0
            ? formatVoiceDuration(currentSec * 1000)
            : formatVoiceDuration((totalSec || 0) * 1000)}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minWidth: 180,
    paddingVertical: 2,
  },
  playBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  trackCol: {
    flex: 1,
    gap: 4,
  },
  track: {
    height: 5,
    borderRadius: 3,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: 3,
  },
  timeText: {
    fontFamily: fonts.medium,
    fontSize: 11,
  },
});
