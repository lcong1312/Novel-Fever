package com.vcong.novelfever

import android.content.Intent
import android.media.AudioAttributes
import android.media.MediaPlayer
import android.media.PlaybackParams
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import android.speech.tts.TextToSpeech
import android.speech.tts.Voice
import androidx.core.content.ContextCompat
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import java.net.URLEncoder
import java.util.Locale

class OnlineTtsModule(
  private val reactContext: ReactApplicationContext,
) : ReactContextBaseJavaModule(reactContext) {
  private var player: MediaPlayer? = null
  private var chunks: List<String> = emptyList()
  private var chunkIndex = 0
  private var currentLanguage = "vi"
  private var currentSpeed = 1.0f
  private var currentPitch = 1.0f
  private var currentTitle = ""
  private var currentSubtitle = ""
  private var currentCoverUrl = ""
  private var paused = false

  init {
    activeModule = this
  }

  override fun getName(): String = "OnlineTts"

  @ReactMethod
  fun startPlaybackService(title: String, subtitle: String, coverUrl: String, promise: Promise) {
    try {
      val intent = playbackServiceIntent(title, subtitle, coverUrl)
      ContextCompat.startForegroundService(reactContext, intent)
      promise.resolve(true)
    } catch (err: Exception) {
      promise.reject("TTS_SERVICE_ERROR", err.message, err)
    }
  }

  @ReactMethod
  fun stopPlaybackService(promise: Promise) {
    try {
      val intent = Intent(reactContext, TtsPlaybackService::class.java)
      intent.action = TtsPlaybackService.ACTION_STOP
      reactContext.startService(intent)
      promise.resolve(true)
    } catch (err: Exception) {
      promise.reject("TTS_SERVICE_ERROR", err.message, err)
    }
  }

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
  fun getOfflineStatus(language: String, promise: Promise) {
    val locale = Locale.forLanguageTag(language.replace('_', '-'))
    var tts: TextToSpeech? = null
    tts = TextToSpeech(reactContext) { status ->
      val result = Arguments.createMap()
      try {
        if (status != TextToSpeech.SUCCESS || tts == null) {
          result.putBoolean("usable", false)
          result.putString("reason", "NO_ENGINE")
          promise.resolve(result)
          return@TextToSpeech
        }

        val engine = tts?.defaultEngine
        val availability = tts?.isLanguageAvailable(locale) ?: TextToSpeech.LANG_NOT_SUPPORTED
        val voice = bestOfflineVoice(tts?.voices, locale)
        val usable = availability >= TextToSpeech.LANG_AVAILABLE && voice != null

        result.putBoolean("usable", usable)
        result.putString("engine", engine)
        result.putString("voice", voice?.name)
        result.putString("language", voice?.locale?.toLanguageTag() ?: locale.toLanguageTag())
        if (!usable) {
          result.putString(
            "reason",
            if (availability < TextToSpeech.LANG_AVAILABLE) "LANG_NOT_SUPPORTED" else "NO_OFFLINE_VOICE",
          )
        }
        promise.resolve(result)
      } catch (err: Exception) {
        result.putBoolean("usable", false)
        result.putString("reason", err.message ?: "UNKNOWN")
        promise.resolve(result)
      } finally {
        tts?.shutdown()
      }
    }
  }

  private fun bestOfflineVoice(voices: Set<Voice>?, locale: Locale): Voice? {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.LOLLIPOP) {
      return null
    }
    return voices
      ?.filter { voice ->
        !voice.isNetworkConnectionRequired &&
          voice.locale.language.equals(locale.language, ignoreCase = true) &&
          voice.features?.contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED) != true
      }
      ?.maxWithOrNull(compareBy<Voice> { it.locale.toLanguageTag() == locale.toLanguageTag() }.thenBy { it.quality })
  }

  @ReactMethod
  fun speak(
    text: String,
    language: String,
    speed: Double,
    pitch: Double,
    title: String,
    subtitle: String,
    coverUrl: String,
    promise: Promise,
  ) {
    try {
      val cleanText = text.replace(Regex("\\s+"), " ").trim()
      if (cleanText.isEmpty()) {
        promise.reject("EMPTY_TEXT", "Không có nội dung để nghe.")
        return
      }
      currentLanguage = language
      currentSpeed = speed.toFloat()
      currentPitch = pitch.toFloat()
      currentTitle = title
      currentSubtitle = subtitle
      currentCoverUrl = coverUrl
      paused = false
      startServiceQuietly(title, subtitle, coverUrl)
      stopInternal()
      chunks = chunkForSpeech(cleanText)
      chunkIndex = 0
      playCurrentChunk(language, speed.toFloat(), pitch.toFloat(), promise, false)
    } catch (err: Exception) {
      stopInternal()
      promise.reject("ONLINE_TTS_ERROR", err.message, err)
    }
  }

  private fun playCurrentChunk(
    language: String,
    speed: Float,
    pitch: Float,
    promise: Promise?,
    alreadyStarted: Boolean,
  ) {
    val current = chunks.getOrNull(chunkIndex)
    if (current == null) {
      stopInternal()
      stopServiceQuietly()
      return
    }

    try {
      val encoded = URLEncoder.encode(current, "UTF-8")
      val url = "https://translate.google.com/translate_tts?ie=UTF-8&tl=$language&client=tw-ob&q=$encoded"
      val mediaPlayer = MediaPlayer()
      mediaPlayer.setAudioAttributes(
        AudioAttributes.Builder()
          .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
          .setUsage(AudioAttributes.USAGE_MEDIA)
          .build(),
      )
      mediaPlayer.setDataSource(reactContext, Uri.parse(url))
      mediaPlayer.setOnPreparedListener {
        try {
          it.playbackParams =
            PlaybackParams()
              .setSpeed(speed.coerceIn(0.5f, 3.0f))
              .setPitch(pitch.coerceIn(0.5f, 2.0f))
        } catch (_: Exception) {
        }
        it.start()
        paused = false
        promise?.resolve(true)
      }
      mediaPlayer.setOnCompletionListener {
        it.release()
        if (player === it) {
          player = null
        }
        chunkIndex += 1
        playCurrentChunk(language, speed, pitch, null, true)
      }
      mediaPlayer.setOnErrorListener { _, what, extra ->
        stopInternal()
        if (!alreadyStarted) {
          promise?.reject("ONLINE_TTS_ERROR", "Không phát được giọng đọc online: $what/$extra")
        }
        true
      }
      player = mediaPlayer
      mediaPlayer.prepareAsync()
    } catch (err: Exception) {
      stopInternal()
      if (!alreadyStarted) {
        promise?.reject("ONLINE_TTS_ERROR", err.message, err)
      }
    }
  }

  private fun chunkForSpeech(text: String, maxLength: Int = 170): List<String> {
    val result = mutableListOf<String>()
    var cursor = 0
    while (cursor < text.length) {
      val remaining = text.length - cursor
      if (remaining <= maxLength) {
        result.add(text.substring(cursor).trim())
        break
      }

      val window = text.substring(cursor, cursor + maxLength)
      val sentenceBreak = listOf(". ", "! ", "? ", "。", "！", "？")
        .map { window.lastIndexOf(it) }
        .maxOrNull()
        ?.takeIf { it > maxLength * 0.55 }
      val whitespaceBreak = window.lastIndexOf(' ').takeIf { it > maxLength * 0.55 }
      val length = when {
        sentenceBreak != null -> sentenceBreak + 1
        whitespaceBreak != null -> whitespaceBreak
        else -> maxLength
      }
      val next = (cursor + length).coerceAtMost(text.length)
      result.add(text.substring(cursor, next).trim())
      cursor = next
      while (cursor < text.length && text[cursor].isWhitespace()) {
        cursor += 1
      }
    }
    return result.filter { it.isNotBlank() }
  }

  @ReactMethod
  fun stop(promise: Promise) {
    stopInternal()
    stopServiceQuietly()
    promise.resolve(true)
  }

  private fun stopInternal() {
    paused = false
    chunks = emptyList()
    chunkIndex = 0
    player?.run {
      try {
        stop()
      } catch (_: Exception) {
      }
      release()
    }
    player = null
  }

  private fun pauseInternal() {
    player?.takeIf { it.isPlaying }?.pause()
    paused = true
  }

  private fun resumeInternal() {
    player?.let {
      if (paused) {
        it.start()
        paused = false
        return
      }
    }
    if (chunks.isNotEmpty()) {
      playCurrentChunk(currentLanguage, currentSpeed, currentPitch, null, true)
    }
  }

  private fun previousInternal() {
    if (chunks.isEmpty()) {
      return
    }
    player?.run {
      try {
        stop()
      } catch (_: Exception) {
      }
      release()
    }
    player = null
    paused = false
    chunkIndex = (chunkIndex - 1).coerceAtLeast(0)
    playCurrentChunk(currentLanguage, currentSpeed, currentPitch, null, true)
  }

  private fun startServiceQuietly(
    title: String = "",
    subtitle: String = "",
    coverUrl: String = "",
  ) {
    try {
      val intent = playbackServiceIntent(title, subtitle, coverUrl)
      ContextCompat.startForegroundService(reactContext, intent)
    } catch (_: Exception) {
    }
  }

  private fun playbackServiceIntent(title: String, subtitle: String, coverUrl: String): Intent {
    return Intent(reactContext, TtsPlaybackService::class.java).apply {
      putExtra(TtsPlaybackService.EXTRA_TITLE, title)
      putExtra(TtsPlaybackService.EXTRA_SUBTITLE, subtitle)
      putExtra(TtsPlaybackService.EXTRA_COVER_URL, coverUrl)
    }
  }

  private fun stopServiceQuietly() {
    try {
      val intent = Intent(reactContext, TtsPlaybackService::class.java)
      intent.action = TtsPlaybackService.ACTION_STOP
      reactContext.startService(intent)
    } catch (_: Exception) {
    }
  }

  companion object {
    private var activeModule: OnlineTtsModule? = null

    fun stopPlaybackFromNotification() {
      activeModule?.stopInternal()
    }

    fun pauseFromNotification() {
      activeModule?.pauseInternal()
    }

    fun resumeFromNotification() {
      activeModule?.resumeInternal()
    }

    fun previousFromNotification() {
      activeModule?.previousInternal()
    }
  }
}
