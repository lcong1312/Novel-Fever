package com.macthucac.LVC

import android.content.Intent
import android.media.AudioAttributes
import android.media.MediaPlayer
import android.media.PlaybackParams
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.provider.Settings
import androidx.core.content.ContextCompat
import com.facebook.react.bridge.*
import com.facebook.react.modules.core.DeviceEventManagerModule

class CitVoiceModule(private val reactContext: ReactApplicationContext) : ReactContextBaseJavaModule(reactContext) {
  private val handler = Handler(Looper.getMainLooper())
  private var player: MediaPlayer? = null
  private var pending: Promise? = null
  private var playbackState = "idle"
  private var speed = 1f
  private var pitch = 1f
  private data class QueueItem(val url: String, val chapterId: String, val start: Int, val end: Int, val title: String, val subtitle: String, val cover: String, val retries: Int = 0, val resumeMs: Int = 0, val failure: String? = null)
  private val audioQueue = java.util.ArrayDeque<QueueItem>()
  private var currentItem: QueueItem? = null
  private var nextItem: QueueItem? = null
  private var nextPlayer: MediaPlayer? = null
  private var nextReady = false
  private var queueMode = false
  private var queueFinished = false
  private var queuePaused = false
  private var retryTask: Runnable? = null
  private var queueFailed = false
  private var lastPosition = 0
  private var lastDuration = 0
  private var errorMessage: String? = null
  private val progressTask = object : Runnable {
    override fun run() {
      if (player != null && playbackState in listOf("playing", "paused")) {
        try { lastPosition = player!!.currentPosition; lastDuration = player!!.duration } catch (_: Exception) { }
        handler.postDelayed(this, 500)
      }
    }
  }

  @ReactMethod
  fun enqueueAudio(url: String, chapterId: String, start: Int, end: Int, title: String, subtitle: String, cover: String, promise: Promise) {
    handler.post {
      try {
        if (queueFailed) { promise.resolve(false); return@post }
        val uri = Uri.parse(url)
        val localClip = uri.scheme == "file" && uri.path?.let {
          java.io.File(it).canonicalFile.parentFile == java.io.File(reactContext.cacheDir, "cit-local-clips").canonicalFile
        } == true
        require(localClip || uri.scheme in listOf("https", "http")) { "Invalid audio URL" }
        queueMode = true
        queueFinished = false
        audioQueue.add(QueueItem(url, chapterId, start, end, title, subtitle, cover))
        prepareFollowing()
        promise.resolve(true)
      } catch (err: Exception) { promise.reject("CIT_QUEUE_ERROR", err.message, err) }
    }
  }

  @ReactMethod fun finishQueue(promise: Promise) { handler.post {
    queueFinished = true
    if (!queueFailed && player == null && nextPlayer == null && audioQueue.isEmpty()) {
      playbackState = "completed"
      emitStatus()
    }
    promise.resolve(true)
  } }

  private fun prepareFollowing() {
    if (!queueMode || queueFailed || retryTask != null || nextPlayer != null || audioQueue.isEmpty()) return
    if (audioQueue.peekFirst().failure != null) {
      if (player == null) { currentItem = audioQueue.removeFirst(); lastPosition = currentItem?.resumeMs ?: 0; lastDuration = 0; queueError(currentItem?.failure) }
      return
    }
    val item = audioQueue.removeFirst()
    val media = MediaPlayer()
    nextItem = item
    nextPlayer = media
    nextReady = false
    if (player == null && !queuePaused) playbackState = "loading"
    try {
      media.setAudioAttributes(AudioAttributes.Builder().setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).setUsage(AudioAttributes.USAGE_MEDIA).build())
      media.setWakeMode(reactContext, PowerManager.PARTIAL_WAKE_LOCK)
      media.setDataSource(reactContext, Uri.parse(item.url))
      media.setOnPreparedListener {
        if (nextPlayer !== it) return@setOnPreparedListener
        try {
          if (item.resumeMs > 0) {
            it.setOnSeekCompleteListener { sought ->
              if (nextPlayer === sought) { sought.setOnSeekCompleteListener(null); followingReady(sought) }
            }
            it.seekTo(item.resumeMs.coerceAtMost((it.duration - 1).coerceAtLeast(0)))
          } else followingReady(it)
        } catch (error: Exception) { recoverAudio(it, error.message, error is java.io.IOException) }
      }
      media.setOnCompletionListener { completed ->
        if (player === completed && queueMode) {
          player = null
          completed.release()
          val completedUri = Uri.parse(item.url)
          if (completedUri.scheme == "file") completedUri.path?.let { java.io.File(it).delete() }
          if (nextReady) promoteFollowing()
          else {
            playbackState = if (queuePaused) "paused" else if (queueFinished && nextPlayer == null && audioQueue.isEmpty()) "completed" else "loading"
            emitStatus()
            prepareFollowing()
          }
        }
      }
      media.setOnErrorListener { failed, what, extra ->
        if (player === failed || nextPlayer === failed) recoverAudio(failed, "Không phát được âm thanh: $what/$extra", what == MediaPlayer.MEDIA_ERROR_SERVER_DIED || extra in listOf(MediaPlayer.MEDIA_ERROR_IO, MediaPlayer.MEDIA_ERROR_TIMED_OUT, Int.MIN_VALUE))
        true
      }
      media.prepareAsync()
    } catch (error: Exception) { recoverAudio(media, error.message, error is java.io.IOException) }
  }

  private fun followingReady(media: MediaPlayer) {
    if (nextPlayer !== media) return
    nextReady = true
    recovery(0)
    if (player == null) promoteFollowing() else player?.setNextMediaPlayer(media)
  }

  private fun recovery(attempt: Int) {
    val map = Arguments.createMap()
    map.putString("stage", "playback"); map.putInt("attempt", attempt); map.putInt("maxRetries", 5)
    if (reactContext.hasActiveReactInstance()) reactContext.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java).emit("cit-voice-recovery", map)
  }

  private fun recoverAudio(failed: MediaPlayer, message: String?, retryable: Boolean) {
    val active = player === failed
    val item = (if (active) currentItem else if (nextPlayer === failed) nextItem else null) ?: return
    var position = item.resumeMs
    if (active) {
      try { lastPosition = maxOf(lastPosition, failed.currentPosition) } catch (_: Exception) { }
      position = lastPosition
      handler.removeCallbacks(progressTask)
      try { failed.setNextMediaPlayer(null) } catch (_: Exception) { }
      nextItem?.let { audioQueue.addFirst(it) }
      nextPlayer?.release(); nextPlayer = null; nextItem = null; nextReady = false
      player = null
    } else { nextPlayer = null; nextItem = null; nextReady = false }
    failed.release()
    retryTask?.let { handler.removeCallbacks(it) }; retryTask = null
    if (retryable && item.retries < 5) {
      val attempt = item.retries + 1
      audioQueue.addFirst(item.copy(retries = attempt, resumeMs = position))
      if (player == null) playbackState = if (queuePaused) "paused" else "loading"
      recovery(attempt); emitStatus()
      val task = Runnable { retryTask = null; prepareFollowing() }
      retryTask = task
      handler.postDelayed(task, longArrayOf(1000, 2000, 4000, 8000, 10000)[attempt - 1])
    } else {
      val reason = if (retryable) "Không tải được âm thanh sau 5 lần thử lại. Vui lòng kiểm tra mạng rồi nghe tiếp." else message
      if (player == null) { currentItem = item; queueError(reason) }
      else audioQueue.addFirst(item.copy(failure = reason ?: "Không phát được âm thanh."))
    }
  }

  private fun promoteFollowing() {
    val media = nextPlayer ?: return
    if (!nextReady) return
    player = media
    currentItem = nextItem
    nextPlayer = null
    nextItem = null
    nextReady = false
    lastPosition = currentItem?.resumeMs ?: 0
    lastDuration = media.duration
    try {
      media.playbackParams = PlaybackParams().setSpeed(speed).setPitch(pitch)
      if (queuePaused) {
        if (media.isPlaying) media.pause()
        playbackState = "paused"
      } else {
        if (!media.isPlaying) media.start()
        playbackState = "playing"
      }
      currentItem?.let { service(null, it.title, it.subtitle, it.cover) }
      android.util.Log.d("CitVoiceQueue", "segment ${currentItem?.chapterId}:${currentItem?.start} started; ready=${audioQueue.size}")
      emitStatus()
      recovery(0)
      handler.removeCallbacks(progressTask); handler.post(progressTask)
      prepareFollowing()
    } catch (error: Exception) { queueError(error.message) }
  }

  private fun queueError(message: String?) {
    android.util.Log.e("CitVoiceQueue", message ?: "Audio queue error")
    val item = currentItem
    val position = lastPosition
    val duration = lastDuration
    stopInternal()
    queueFailed = true
    currentItem = item; lastPosition = position; lastDuration = duration
    errorMessage = message
    playbackState = "error"
    service(TtsPlaybackService.ACTION_STOP)
    emitStatus()
  }

  private fun addQueueStatus(map: WritableMap) {
    if (!queueMode && !queueFailed) return
    errorMessage?.let { map.putString("errorMessage", it) }
    currentItem?.let {
      map.putString("chapterId", it.chapterId)
      map.putInt("segmentStart", it.start)
      map.putInt("segmentEnd", it.end)
    }
    map.putInt("queuedSegments", audioQueue.size + if (nextPlayer != null) 1 else 0)
  }
  init { activeModule = this }
  override fun getName() = "CitVoice"
  @ReactMethod
  fun isIgnoringBatteryOptimizations(promise: Promise) {
    try {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) {
        promise.resolve(true)
        return
      }
      val powerManager = reactContext.getSystemService(PowerManager::class.java)
      promise.resolve(powerManager.isIgnoringBatteryOptimizations(reactContext.packageName))
    } catch (err: Exception) {
      promise.reject("BATTERY_OPTIMIZATION_ERROR", err.message, err)
    }
  }

  @ReactMethod
  fun openBatteryOptimizationSettings(promise: Promise) {
    try {
      val intent =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
          Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS).apply {
            data = Uri.parse("package:${reactContext.packageName}")
          }
        } else {
          Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
            data = Uri.parse("package:${reactContext.packageName}")
          }
        }
      intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      reactContext.startActivity(intent)
      promise.resolve(true)
    } catch (_: Exception) {
      try {
        val fallback = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
          data = Uri.parse("package:${reactContext.packageName}")
          addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        reactContext.startActivity(fallback)
        promise.resolve(true)
      } catch (err: Exception) {
        promise.reject("BATTERY_OPTIMIZATION_ERROR", err.message, err)
      }
    }
  }


  @ReactMethod
  fun playAudio(url: String, rate: Double, tone: Double, title: String, subtitle: String, cover: String, promise: Promise) {
    handler.post {
      stopInternal()
      try {
        val uri = Uri.parse(url)
        require(uri.scheme == "https" || uri.scheme == "http") { "Invalid audio URL" }
        speed = rate.toFloat().coerceIn(0.5f, 3f)
        pitch = tone.toFloat().coerceIn(0.5f, 2f)
        pending = promise
        playbackState = "loading"
        val media = MediaPlayer()
        player = media
        media.setAudioAttributes(AudioAttributes.Builder().setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).setUsage(AudioAttributes.USAGE_MEDIA).build())
        media.setWakeMode(reactContext, PowerManager.PARTIAL_WAKE_LOCK)
        media.setDataSource(reactContext, uri)
        media.setOnPreparedListener {
          if (player !== it) return@setOnPreparedListener
          try {
            it.playbackParams = PlaybackParams().setSpeed(speed).setPitch(pitch)
            it.start()
            playbackState = "playing"
            service(null, title, subtitle, cover)
            pending?.resolve(true); pending = null
            emitStatus()
          } catch (error: Exception) {
            pending?.reject("CIT_AUDIO_ERROR", error.message, error); pending = null
            stopInternal(); service(TtsPlaybackService.ACTION_STOP)
          }
        }
        media.setOnCompletionListener { if (player === it) { playbackState = "completed"; emitStatus() } }
        media.setOnErrorListener { _, what, extra ->
          if (player === media) {
            pending?.reject("CIT_AUDIO_ERROR", "Không phát được âm thanh CIT: $what/$extra"); pending = null
            stopInternal(); playbackState = "error"; service(TtsPlaybackService.ACTION_STOP)
            emitStatus()
          }
          true
        }
        media.prepareAsync()
      } catch (error: Exception) {
        pending = null; stopInternal()
        promise.reject("CIT_AUDIO_ERROR", error.message, error)
      }
    }
  }
  @ReactMethod fun getStatus(promise: Promise) { handler.post {
    val map = Arguments.createMap()
    map.putString("state", playbackState)
    val ready = playbackState in listOf("playing", "paused", "completed")
    map.putInt("positionMs", if (ready && player != null) player!!.currentPosition else lastPosition)
    map.putInt("durationMs", if (ready && player != null) player!!.duration else lastDuration)
    addQueueStatus(map)
    promise.resolve(map)
  } }
  @ReactMethod fun pause(promise: Promise) { handler.post { pauseInternal(); service(TtsPlaybackService.ACTION_PAUSE); promise.resolve(true) } }
  @ReactMethod fun resume(promise: Promise) { handler.post { resumeInternal(); service(TtsPlaybackService.ACTION_PLAY); promise.resolve(playbackState == "playing" || (queueMode && playbackState == "loading")) } }
  @ReactMethod fun stop(promise: Promise) { handler.post { stopInternal(); service(TtsPlaybackService.ACTION_STOP); promise.resolve(true) } }
  @ReactMethod fun setPlayback(rate: Double, tone: Double) { handler.post {
    speed = rate.toFloat().coerceIn(0.5f, 3f); pitch = tone.toFloat().coerceIn(0.5f, 2f)
    if (playbackState == "playing" || playbackState == "paused") {
      val wasPaused = playbackState == "paused"
      try {
        player?.playbackParams = PlaybackParams().setSpeed(speed).setPitch(pitch)
        if (wasPaused) player?.pause()
      } catch (_: Exception) { }
    }
  } }
  @ReactMethod fun waitForAudio(milliseconds: Double, promise: Promise) {
    handler.postDelayed({ promise.resolve(true) }, milliseconds.toLong().coerceIn(0, 2000))
  }
  private fun emitStatus() {
    val ready = playbackState in listOf("playing", "paused", "completed")
    val map = Arguments.createMap()
    map.putString("state", playbackState)
    map.putInt("positionMs", if (ready && player != null) player!!.currentPosition else lastPosition)
    map.putInt("durationMs", if (ready && player != null) player!!.duration else lastDuration)
    addQueueStatus(map)
    if (reactContext.hasActiveReactInstance()) reactContext.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java).emit("cit-voice-playback", map)
  }
  private fun pauseInternal() { if (playbackState in listOf("playing", "loading")) { queuePaused = true; if (player?.isPlaying == true) player?.pause(); playbackState = "paused"; emitStatus() } }
  private fun resumeInternal() { if (playbackState == "paused") { queuePaused = false; player?.start(); playbackState = if (player != null) "playing" else "loading"; emitStatus() } }
  private fun stopInternal() {
    retryTask?.let { handler.removeCallbacks(it) }; retryTask = null
    handler.removeCallbacks(progressTask)
    queueFailed = false; errorMessage = null; lastPosition = 0; lastDuration = 0
    pending?.resolve(false); pending = null
    try { player?.setNextMediaPlayer(null) } catch (_: Exception) { }
    nextPlayer?.release(); nextPlayer = null; nextItem = null; nextReady = false
    audioQueue.clear(); currentItem = null; queueMode = false; queueFinished = false; queuePaused = false
    player?.release(); player = null; playbackState = "idle"
    emitStatus()
  }
  private fun service(action: String?, title: String = "", subtitle: String = "", cover: String = "") {
    try {
      val intent = Intent(reactContext, TtsPlaybackService::class.java).apply {
        this.action = action
        putExtra(TtsPlaybackService.EXTRA_TITLE, title)
        putExtra(TtsPlaybackService.EXTRA_SUBTITLE, subtitle)
        putExtra(TtsPlaybackService.EXTRA_COVER_URL, cover)
      }
      if (action == null) ContextCompat.startForegroundService(reactContext, intent) else reactContext.startService(intent)
    } catch (_: Exception) { }
  }
  override fun invalidate() { handler.post { stopInternal(); service(TtsPlaybackService.ACTION_STOP) }; super.invalidate() }
  companion object {
    private var activeModule: CitVoiceModule? = null
    fun stopPlaybackFromNotification() { activeModule?.stopInternal() }
    fun pauseFromNotification() { activeModule?.pauseInternal() }
    fun resumeFromNotification() { activeModule?.resumeInternal() }
    fun previousFromNotification() { activeModule?.let { if (it.playbackState in listOf("playing", "paused", "completed")) {it.player?.seekTo(0); it.player?.start(); it.playbackState = "playing"} } }
  }
}
