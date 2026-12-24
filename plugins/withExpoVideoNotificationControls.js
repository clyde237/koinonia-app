const fs = require('node:fs');
const path = require('node:path');
const { withAndroidManifest, withDangerousMod } = require('expo/config-plugins');

const MARKER = '// KOINONIA_MEDIA_NOTIFICATION_CONTROLS';
const PLAYBACK_SERVICE_NAME = 'expo.modules.video.playbackService.ExpoVideoPlaybackService';

function applyPlaybackServiceManifestExport(manifest) {
  const application = manifest?.manifest?.application?.[0];
  if (!application || !Array.isArray(application.service)) return manifest;
  const service = application.service.find(item => item?.$?.['android:name'] === PLAYBACK_SERVICE_NAME);
  if (service?.$) {
    service.$['android:exported'] = 'true';
  }
  return manifest;
}

/**
 * Ajoute les boutons natifs (Reculer 10s, Lecture/Pause, Avancer 10s),
 * l'intégration Media3 Android 13+ (onGetSession + setSessionActivity + listener d'état)
 * et l'ouverture de l'application au clic sur la notification d'expo-video.
 */
function patchExpoVideoPlaybackServiceSource(source) {
  if (source.includes(MARKER)) return source;

  let patched = source;

  // 1. Importer PendingIntent et Player pour les contrôles Media3 / notification
  if (!patched.includes('import android.app.PendingIntent')) {
    patched = patched.replace(
      'import android.app.NotificationManager\n',
      'import android.app.NotificationManager\nimport android.app.PendingIntent\n',
    );
  }
  if (!patched.includes('import androidx.media3.common.Player')) {
    patched = patched.replace(
      'import androidx.media3.common.util.UnstableApi\n',
      'import androidx.media3.common.Player\nimport androidx.media3.common.util.UnstableApi\n',
    );
  }

  // 2. Suivre les Player.Listener pour rafraîchir Play/Pause en direct
  const mediaSessionsAnchor = '  private val mediaSessions = mutableMapOf<ExoPlayer, MediaSession>()\n';
  if (!patched.includes(mediaSessionsAnchor)) {
    throw new Error('withExpoVideoNotificationControls: mediaSessions anchor not found in ExpoVideoPlaybackService.kt');
  }
  patched = patched.replace(
    mediaSessionsAnchor,
    `${mediaSessionsAnchor}  private val playerListeners = mutableMapOf<ExoPlayer, Player.Listener>()\n`,
  );

  // 3. Associer setSessionActivity au MediaSession (requis Android 13+ au clic) + listener d'état
  const builderSessionAnchor = `      val mediaSession = MediaSession.Builder(this@ExpoVideoPlaybackService, player)
        .setId("ExpoVideoPlaybackService_\${player.hashCode()}")
        .setCallback(VideoMediaSessionCallback())
        .setCustomLayout(ImmutableList.of(seekBackwardButton, seekForwardButton))
        .build()`;
  if (!patched.includes(builderSessionAnchor)) {
    throw new Error('withExpoVideoNotificationControls: MediaSession.Builder anchor not found in ExpoVideoPlaybackService.kt');
  }
  patched = patched.replace(
    builderSessionAnchor,
    `      val mediaSessionBuilder = MediaSession.Builder(this@ExpoVideoPlaybackService, player)
        .setId("ExpoVideoPlaybackService_\${player.hashCode()}")
        .setCallback(VideoMediaSessionCallback())
        .setCustomLayout(ImmutableList.of(seekBackwardButton, seekForwardButton))
      createOpenAppPendingIntent()?.let { mediaSessionBuilder.setSessionActivity(it) }
      val mediaSession = mediaSessionBuilder.build()`,
  );

  const registerMapAnchor = '      mediaSessions[player] = mediaSession\n';
  if (!patched.includes(registerMapAnchor)) {
    throw new Error('withExpoVideoNotificationControls: registerMap anchor not found in ExpoVideoPlaybackService.kt');
  }
  patched = patched.replace(
    registerMapAnchor,
    `${registerMapAnchor}      val playbackListener = object : Player.Listener {
        override fun onIsPlayingChanged(isPlaying: Boolean) {
          if (mostRecentInteractionSession == mediaSession && mediaSession.wantsToShowNotification()) {
            createNotification(mediaSession, player.playWhenReady)
          }
        }
      }
      player.addListener(playbackListener)
      playerListeners[player] = playbackListener\n`,
  );

  const unregisterAnchor = '      val session = mediaSessions.remove(player)\n';
  if (!patched.includes(unregisterAnchor)) {
    throw new Error('withExpoVideoNotificationControls: unregister anchor not found in ExpoVideoPlaybackService.kt');
  }
  patched = patched.replace(
    unregisterAnchor,
    '      playerListeners.remove(player)?.let { player.removeListener(it) }\n      val session = mediaSessions.remove(player)\n',
  );

  // 4. Exposer la session active dans onGetSession pour Android 13+ SystemUI Media Controls
  const onGetSessionAnchor = `  override fun onGetSession(controllerInfo: MediaSession.ControllerInfo): MediaSession? {
    return null
  }`;
  if (!patched.includes(onGetSessionAnchor)) {
    throw new Error('withExpoVideoNotificationControls: onGetSession anchor not found in ExpoVideoPlaybackService.kt');
  }
  patched = patched.replace(
    onGetSessionAnchor,
    `  override fun onGetSession(controllerInfo: MediaSession.ControllerInfo): MediaSession? {
    return mostRecentInteractionSession ?: findMostRecentInteractionSession() ?: mediaSessions.values.firstOrNull()
  }`,
  );

  // 5. Gérer les actions Intent dans onStartCommand
  const onBindAnchor = '  override fun onBind(intent: Intent?): IBinder {\n';
  if (!patched.includes(onBindAnchor)) {
    throw new Error('withExpoVideoNotificationControls: onBind anchor not found in ExpoVideoPlaybackService.kt');
  }

  const onStartCommandSnippet = `${MARKER}
  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val action = intent?.action
    if (action == ACTION_TOGGLE_PLAY_PAUSE || action == ACTION_SEEK_BACKWARD || action == ACTION_SEEK_FORWARD) {
      val targetSession = mostRecentInteractionSession ?: findMostRecentInteractionSession() ?: mediaSessions.values.firstOrNull()
      targetSession?.let { session ->
        when (action) {
          ACTION_TOGGLE_PLAY_PAUSE -> {
            if (session.player.isPlaying || session.player.playWhenReady) {
              session.player.pause()
            } else {
              session.player.play()
            }
          }
          ACTION_SEEK_BACKWARD -> {
            session.player.seekTo((session.player.currentPosition - SEEK_INTERVAL_MS).coerceAtLeast(0L))
          }
          ACTION_SEEK_FORWARD -> {
            session.player.seekTo(session.player.currentPosition + SEEK_INTERVAL_MS)
          }
        }
        createNotification(session, session.wantsToShowNotification() && session.player.playWhenReady)
      }
      return START_STICKY
    }
    return super.onStartCommand(intent, flags, startId)
  }

  private fun createOpenAppPendingIntent(): PendingIntent? {
    val launchIntent = packageManager.getLaunchIntentForPackage(packageName) ?: return null
    launchIntent.flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
    return PendingIntent.getActivity(
      this,
      100,
      launchIntent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
  }

`;
  patched = patched.replace(onBindAnchor, `${onStartCommandSnippet}${onBindAnchor}`);

  // 6. Ajouter les actions Lecture/Pause et Avancer/Reculer dans createNotification (Android <= 12 + fallback)
  const builderAnchor = `    val contentTitle = session.player.currentMediaItem?.mediaMetadata?.title ?: "\\u200E"
    val notificationCompat = NotificationCompat.Builder(this, CHANNEL_ID)
      .setSmallIcon(androidx.media3.session.R.drawable.media3_icon_circular_play)
      .setContentTitle(contentTitle)
      .setStyle(MediaStyleNotificationHelper.MediaStyle(session))
      .build()`;

  if (!patched.includes(builderAnchor)) {
    throw new Error('withExpoVideoNotificationControls: notificationCompat builder anchor not found');
  }

  const builderReplacement = `    val metadata = session.player.currentMediaItem?.mediaMetadata
    val contentTitle = metadata?.title ?: "\\u200E"
    val contentArtist = metadata?.artist ?: metadata?.subtitle
    val isPlaying = session.player.isPlaying || session.player.playWhenReady

    val toggleIntent = PendingIntent.getService(
      this,
      101,
      Intent(this, ExpoVideoPlaybackService::class.java).setAction(ACTION_TOGGLE_PLAY_PAUSE),
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
    val rewindIntent = PendingIntent.getService(
      this,
      102,
      Intent(this, ExpoVideoPlaybackService::class.java).setAction(ACTION_SEEK_BACKWARD),
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
    val forwardIntent = PendingIntent.getService(
      this,
      103,
      Intent(this, ExpoVideoPlaybackService::class.java).setAction(ACTION_SEEK_FORWARD),
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
    val openAppIntent = createOpenAppPendingIntent()

    val notificationCompat = NotificationCompat.Builder(this, CHANNEL_ID)
      .setSmallIcon(androidx.media3.session.R.drawable.media3_icon_circular_play)
      .setContentTitle(contentTitle)
      .setContentText(contentArtist)
      .setContentIntent(openAppIntent)
      .setOngoing(isPlaying)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
      .addAction(R.drawable.seek_backwards_10s, "Reculer 10s", rewindIntent)
      .addAction(
        if (isPlaying) android.R.drawable.ic_media_pause else android.R.drawable.ic_media_play,
        if (isPlaying) "Pause" else "Lecture",
        toggleIntent,
      )
      .addAction(R.drawable.seek_forwards_10s, "Avancer 10s", forwardIntent)
      .setStyle(MediaStyleNotificationHelper.MediaStyle(session).setShowActionsInCompactView(0, 1, 2))
      .build()`;

  patched = patched.replace(builderAnchor, builderReplacement);

  // 7. Nettoyer les listeners lors de cleanup()
  const cleanupAnchor = '      val sessionsToRelease = mediaSessions.values.toList()\n';
  if (!patched.includes(cleanupAnchor)) {
    throw new Error('withExpoVideoNotificationControls: cleanup anchor not found');
  }
  patched = patched.replace(
    cleanupAnchor,
    `      for ((player, listener) in playerListeners) {
        player.removeListener(listener)
      }
      playerListeners.clear()
${cleanupAnchor}`,
  );

  // 8. Ajouter les constantes d'actions dans companion object
  const companionAnchor = '    const val SEEK_FORWARD_COMMAND = "SEEK_FORWARD"\n';
  if (!patched.includes(companionAnchor)) {
    throw new Error('withExpoVideoNotificationControls: companion object anchor not found');
  }
  const companionReplacement = `    const val ACTION_TOGGLE_PLAY_PAUSE = "expo.modules.video.ACTION_TOGGLE_PLAY_PAUSE"
    const val ACTION_SEEK_BACKWARD = "expo.modules.video.ACTION_SEEK_BACKWARD"
    const val ACTION_SEEK_FORWARD = "expo.modules.video.ACTION_SEEK_FORWARD"
    const val SEEK_FORWARD_COMMAND = "SEEK_FORWARD"\n`;
  patched = patched.replace(companionAnchor, companionReplacement);

  return patched;
}

function resolveExpoVideoPlaybackServicePath(projectRoot) {
  try {
    const pkgPath = require.resolve('expo-video/package.json', { paths: [projectRoot] });
    return path.join(
      path.dirname(pkgPath),
      'android/src/main/java/expo/modules/video/playbackService/ExpoVideoPlaybackService.kt',
    );
  } catch {
    return path.join(
      projectRoot,
      'node_modules/expo-video/android/src/main/java/expo/modules/video/playbackService/ExpoVideoPlaybackService.kt',
    );
  }
}

function withExpoVideoNotificationControls(config) {
  const withManifest = withAndroidManifest(config, modConfig => {
    modConfig.modResults = applyPlaybackServiceManifestExport(modConfig.modResults);
    return modConfig;
  });

  return withDangerousMod(withManifest, [
    'android',
    async modConfig => {
      const target = resolveExpoVideoPlaybackServicePath(modConfig.modRequest.projectRoot);
      if (!fs.existsSync(target)) {
        throw new Error(`withExpoVideoNotificationControls: missing target file at ${target}`);
      }
      const current = fs.readFileSync(target, 'utf8');
      const next = patchExpoVideoPlaybackServiceSource(current);
      if (next !== current) {
        fs.writeFileSync(target, next, 'utf8');
      }
      return modConfig;
    },
  ]);
}

module.exports = withExpoVideoNotificationControls;
module.exports.patchExpoVideoPlaybackServiceSource = patchExpoVideoPlaybackServiceSource;
module.exports.applyPlaybackServiceManifestExport = applyPlaybackServiceManifestExport;
