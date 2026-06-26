package com.vcong.novelfever

import android.content.Intent
import android.media.AudioAttributes
import android.media.MediaPlayer
import android.media.PlaybackParams
import android.net.Uri
import android.os.Build
import android.speech.tts.TextToSpeech
import android.speech.tts.Voice
import androidx.core.content.ContextCompat
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import java.io.File
import java.io.FileOutputStream
import java.net.URLEncoder
import java.util.Locale

class OnlineTtsModule(
  private val reactContext: ReactApplicationContext,
) : ReactContextBaseJavaModule(reactContext) {
  private var player: MediaPlayer? = null
  private var chunks: List<String> = emptyList()
  private var chunkIndex = 0

  override fun getName(): String = "OnlineTts"

  @ReactMethod
  fun prepareBuiltInTtsModel(promise: Promise) {
    try {
      val assetRoot = "sherpa-onnx/$BUILT_IN_MODEL_NAME"
      val targetRoot = File(reactContext.filesDir, "sherpa-onnx/$BUILT_IN_MODEL_NAME")
      val marker = File(targetRoot, ".novelfever-ready-$BUILT_IN_MODEL_VERSION")

      if (!marker.exists()) {
        if (targetRoot.exists()) {
          targetRoot.deleteRecursively()
        }
        copyAssetPath(assetRoot, targetRoot)
        marker.writeText("ok")
      }

      val result = Arguments.createMap()
      result.putString("modelDir", targetRoot.absolutePath)
      result.putString("modelFile", BUILT_IN_MODEL_FILE)
      result.putString("tokensFile", "tokens.txt")
      result.putString("dataDir", File(targetRoot, "espeak-ng-data").absolutePath)
      promise.resolve(result)
    } catch (err: Exception) {
      promise.reject("BUILT_IN_TTS_MODEL_ERROR", err.message, err)
    }
  }

  private fun copyAssetPath(assetPath: String, target: File) {
    val children = reactContext.assets.list(assetPath).orEmpty()
    if (children.isNotEmpty()) {
      if (!target.exists()) {
        target.mkdirs()
      }
      children.forEach { child ->
        copyAssetPath("$assetPath/$child", File(target, child))
      }
      return
    }

    target.parentFile?.mkdirs()
    reactContext.assets.open(assetPath).use { input ->
      FileOutputStream(target).use { output ->
        input.copyTo(output)
      }
    }
  }

  @ReactMethod
  fun startPlaybackService(promise: Promise) {
    try {
      val intent = Intent(reactContext, TtsPlaybackService::class.java)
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
  fun speak(text: String, language: String, speed: Double, pitch: Double, promise: Promise) {
    try {
      val cleanText = text.replace(Regex("\\s+"), " ").trim()
      if (cleanText.isEmpty()) {
        promise.reject("EMPTY_TEXT", "Không có nội dung để nghe.")
        return
      }
      startServiceQuietly()
      stopInternal()
      chunks = cleanText.chunked(170)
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

  @ReactMethod
  fun stop(promise: Promise) {
    stopInternal()
    stopServiceQuietly()
    promise.resolve(true)
  }

  private fun stopInternal() {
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

  private fun startServiceQuietly() {
    try {
      val intent = Intent(reactContext, TtsPlaybackService::class.java)
      ContextCompat.startForegroundService(reactContext, intent)
    } catch (_: Exception) {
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
    private const val BUILT_IN_MODEL_NAME = "vits-piper-vi_VN-vivos-x_low-int8"
    private const val BUILT_IN_MODEL_FILE = "vi_VN-vivos-x_low.onnx"
    private const val BUILT_IN_MODEL_VERSION = "1"
  }
}
