package com.vcong.novelfever

import android.app.Notification
import android.app.Notification.Action
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import java.net.HttpURLConnection
import java.net.URL

class TtsPlaybackService : Service() {
  private var wakeLock: PowerManager.WakeLock? = null
  private var currentTitle = "Novel Fever đang đọc truyện"
  private var currentSubtitle = "Chạm để quay lại trình đọc"
  private var currentCoverUrl = ""
  private var cachedCoverUrl = ""
  private var cachedCover: Bitmap? = null
  private var isPlaying = true

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    when (intent?.action) {
      ACTION_PREVIOUS -> {
        OnlineTtsModule.previousFromNotification()
        isPlaying = true
        updateNotification()
        return START_STICKY
      }
      ACTION_PLAY -> {
        OnlineTtsModule.resumeFromNotification()
        isPlaying = true
        updateNotification()
        return START_STICKY
      }
      ACTION_PAUSE -> {
        OnlineTtsModule.pauseFromNotification()
        isPlaying = false
        updateNotification()
        return START_STICKY
      }
      ACTION_STOP -> {
        OnlineTtsModule.stopPlaybackFromNotification()
        stopPlaybackService()
        return START_NOT_STICKY
      }
    }

    currentTitle = intent?.getStringExtra(EXTRA_TITLE)?.takeIf { it.isNotBlank() }
      ?: currentTitle
    currentSubtitle = intent?.getStringExtra(EXTRA_SUBTITLE)?.takeIf { it.isNotBlank() }
      ?: currentSubtitle
    currentCoverUrl = intent?.getStringExtra(EXTRA_COVER_URL).orEmpty()
    isPlaying = true
    ensureChannel()
    acquireWakeLock()
    val notification = buildNotification()
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      startForeground(
        NOTIFICATION_ID,
        notification,
        ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK,
      )
    } else {
      startForeground(NOTIFICATION_ID, notification)
    }
    loadCoverAsync()
    return START_STICKY
  }

  override fun onTaskRemoved(rootIntent: Intent?) {
    super.onTaskRemoved(rootIntent)
    if (wakeLock?.isHeld == true) {
      return
    }
    stopSelf()
  }

  override fun onDestroy() {
    releaseWakeLock()
    super.onDestroy()
  }

  private fun ensureChannel() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
      return
    }
    val manager = getSystemService(NotificationManager::class.java)
    if (manager.getNotificationChannel(CHANNEL_ID) != null) {
      return
    }
    val channel = NotificationChannel(
      CHANNEL_ID,
      "Đọc truyện",
      NotificationManager.IMPORTANCE_LOW,
    )
    channel.description = "Giữ giọng đọc chạy trong nền"
    manager.createNotificationChannel(channel)
  }

  private fun buildNotification(): Notification {
    val launchIntent = packageManager.getLaunchIntentForPackage(packageName)
      ?: Intent(this, MainActivity::class.java)
    val pendingIntent = PendingIntent.getActivity(
      this,
      0,
      launchIntent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
    val previousPendingIntent = servicePendingIntent(ACTION_PREVIOUS, 1)
    val playPendingIntent = servicePendingIntent(ACTION_PLAY, 2)
    val pausePendingIntent = servicePendingIntent(ACTION_PAUSE, 3)
    val stopPendingIntent = servicePendingIntent(ACTION_STOP, 4)
    val largeIcon = cachedCover
      ?: BitmapFactory.decodeResource(resources, applicationInfo.icon)
    val previousAction = Action.Builder(
      android.R.drawable.ic_media_previous,
      "Trước",
      previousPendingIntent,
    ).build()
    val playAction = Action.Builder(
      android.R.drawable.ic_media_play,
      "Phát",
      playPendingIntent,
    ).build()
    val pauseAction = Action.Builder(
      android.R.drawable.ic_media_pause,
      "Tạm dừng",
      pausePendingIntent,
    ).build()
    val stopAction = Action.Builder(
      R.drawable.ic_media_stop,
      "Dừng",
      stopPendingIntent,
    ).build()

    return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      Notification.Builder(this, CHANNEL_ID)
        .setSmallIcon(applicationInfo.icon)
        .setSubText("Novel Fever")
        .setContentTitle(currentTitle)
        .setContentText(currentSubtitle)
        .setContentIntent(pendingIntent)
        .setLargeIcon(largeIcon)
        .addAction(previousAction)
        .addAction(playAction)
        .addAction(pauseAction)
        .addAction(stopAction)
        .setStyle(Notification.MediaStyle().setShowActionsInCompactView(0, 1, 2))
        .setOngoing(true)
        .setOnlyAlertOnce(true)
        .setCategory(Notification.CATEGORY_TRANSPORT)
        .setVisibility(Notification.VISIBILITY_PUBLIC)
        .build()
    } else {
      @Suppress("DEPRECATION")
      Notification.Builder(this)
        .setSmallIcon(applicationInfo.icon)
        .setSubText("Novel Fever")
        .setContentTitle(currentTitle)
        .setContentText(currentSubtitle)
        .setContentIntent(pendingIntent)
        .setLargeIcon(largeIcon)
        .addAction(previousAction)
        .addAction(playAction)
        .addAction(pauseAction)
        .addAction(stopAction)
        .setStyle(Notification.MediaStyle().setShowActionsInCompactView(0, 1, 2))
        .setOngoing(true)
        .setOnlyAlertOnce(true)
        .setVisibility(Notification.VISIBILITY_PUBLIC)
        .build()
    }
  }

  private fun servicePendingIntent(actionValue: String, requestCode: Int): PendingIntent {
    val intent = Intent(this, TtsPlaybackService::class.java).apply {
      action = actionValue
    }
    return PendingIntent.getService(
      this,
      requestCode,
      intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
  }

  private fun updateNotification() {
    ensureChannel()
    val manager = getSystemService(NotificationManager::class.java)
    manager.notify(NOTIFICATION_ID, buildNotification())
  }

  private fun loadCoverAsync() {
    val imageUrl = currentCoverUrl
    if (imageUrl.isBlank() || imageUrl == cachedCoverUrl) {
      return
    }
    Thread {
      val bitmap = loadBitmap(imageUrl) ?: return@Thread
      cachedCoverUrl = imageUrl
      cachedCover = bitmap
      updateNotification()
    }.start()
  }

  private fun loadBitmap(imageUrl: String): Bitmap? {
    return try {
      val connection = URL(imageUrl).openConnection() as HttpURLConnection
      connection.connectTimeout = 5000
      connection.readTimeout = 7000
      connection.instanceFollowRedirects = true
      connection.inputStream.use { input ->
        BitmapFactory.decodeStream(input)
      }
    } catch (_: Exception) {
      null
    }
  }

  private fun acquireWakeLock() {
    if (wakeLock?.isHeld == true) {
      return
    }
    val powerManager = getSystemService(PowerManager::class.java)
    wakeLock = powerManager.newWakeLock(
      PowerManager.PARTIAL_WAKE_LOCK,
      "$packageName:TtsPlayback",
    ).apply {
      setReferenceCounted(false)
      acquire(WAKE_LOCK_TIMEOUT_MS)
    }
  }

  private fun releaseWakeLock() {
    try {
      wakeLock?.takeIf { it.isHeld }?.release()
    } catch (_: Exception) {
    } finally {
      wakeLock = null
    }
  }

  private fun stopPlaybackService() {
    releaseWakeLock()
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
      stopForeground(STOP_FOREGROUND_REMOVE)
    } else {
      @Suppress("DEPRECATION")
      stopForeground(true)
    }
    stopSelf()
  }

  companion object {
    const val ACTION_PREVIOUS = "com.vcong.novelfever.TTS_PREVIOUS"
    const val ACTION_PLAY = "com.vcong.novelfever.TTS_PLAY"
    const val ACTION_PAUSE = "com.vcong.novelfever.TTS_PAUSE"
    const val ACTION_STOP = "com.vcong.novelfever.TTS_STOP"
    const val EXTRA_TITLE = "extra_title"
    const val EXTRA_SUBTITLE = "extra_subtitle"
    const val EXTRA_COVER_URL = "extra_cover_url"
    private const val CHANNEL_ID = "novelfever_tts_playback"
    private const val NOTIFICATION_ID = 2001
    private const val WAKE_LOCK_TIMEOUT_MS = 6L * 60L * 60L * 1000L
  }
}
