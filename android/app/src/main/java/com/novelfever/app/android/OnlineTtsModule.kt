package com.vcong.novelfever

import android.media.AudioAttributes
import android.media.MediaPlayer
import android.media.PlaybackParams
import android.net.Uri
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import java.net.URLEncoder

class OnlineTtsModule(
  private val reactContext: ReactApplicationContext,
) : ReactContextBaseJavaModule(reactContext) {
  private var player: MediaPlayer? = null
  private var chunks: List<String> = emptyList()
  private var chunkIndex = 0

  override fun getName(): String = "OnlineTts"

  @ReactMethod
  fun speak(text: String, language: String, speed: Double, pitch: Double, promise: Promise) {
    try {
      val cleanText = text.replace(Regex("\\s+"), " ").trim()
      if (cleanText.isEmpty()) {
        promise.reject("EMPTY_TEXT", "Không có nội dung để nghe.")
        return
      }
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
}
