const fs = require('node:fs');
const path = require('node:path');
const { withDangerousMod } = require('expo/config-plugins');

const MARKER = '// KOINONIA_MEDIA_NOTIFICATION_CONTROLS';

/**
 * Ajoute les boutons natifs (Reculer 10s, Lecture/Pause, Avancer 10s) et
 * l'ouverture de l'application sur la notification de lecture d'expo-video.
 */
function patchExpoVideoPlaybackServiceSource(source) {
  if (source.includes(MARKER)) return source;

  let patched = source;

  // 1. Importer PendingIntent pour les PendingIntent de notification
  if (!patched.includes('import android.app.PendingIntent')) {
    patched = patched.replace(
      'import android.app.NotificationManager\n',
      `import android.app.NotificationManager\nimport android.app.PendingIntent\n`,
    );
  }

  // 2. Gérer les actions Intent dans onStartCommand
  const onBindAnchor = '  override fun onBind(intent: Intent?): IBinder {\n';
  if (!patched.includes(onBindAnchor)) {
    throw new Error('withExpoVideoNotificationControls: onBind anchor not found in ExpoVideoPlaybackService.kt');
  }

  const onStartCommandSnippet = `${MARKER}
  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val action = intent?.action
    if (action == ACTION_TOGGLE_PLAY_PAUSE || action == ACTION_SEEK_BACKWARD || action == ACTION_SEEK_FORWARD) {
      val targetSession = mostRecentInteractionSession ?: findMostRecentInteractionSession()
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

`;
  patched = patched.replace(onBindAnchor, `${onStartCommandSnippet}${onBindAnchor}`);

  // 3. Ajouter les actions Lecture/Pause et Avancer/Reculer dans createNotification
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
    val openAppIntent = packageManager.getLaunchIntentForPackage(packageName)?.let { launchIntent ->
      launchIntent.flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
      PendingIntent.getActivity(
        this,
        100,
        launchIntent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
      )
    }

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

  // 4. Ajouter les constantes d'actions dans companion object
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

function withExpoVideoNotificationControls(config) {
  return withDangerousMod(config, [
    'android',
    async modConfig => {
      const target = path.join(
        modConfig.modRequest.projectRoot,
        'node_modules/expo-video/android/src/main/java/expo/modules/video/playbackService/ExpoVideoPlaybackService.kt',
      );
      if (fs.existsSync(target)) {
        const current = fs.readFileSync(target, 'utf8');
        const next = patchExpoVideoPlaybackServiceSource(current);
        if (next !== current) {
          fs.writeFileSync(target, next, 'utf8');
        }
      }
      return modConfig;
    },
  ]);
}

module.exports = withExpoVideoNotificationControls;
module.exports.patchExpoVideoPlaybackServiceSource = patchExpoVideoPlaybackServiceSource;
