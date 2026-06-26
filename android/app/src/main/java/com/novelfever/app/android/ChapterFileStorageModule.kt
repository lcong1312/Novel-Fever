package com.vcong.novelfever

import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import java.io.File
import java.net.URLEncoder

class ChapterFileStorageModule(
  private val reactContext: ReactApplicationContext,
) : ReactContextBaseJavaModule(reactContext) {
  override fun getName(): String = "ChapterFileStorage"

  @ReactMethod
  fun writeChapter(chapterId: String, content: String?, encryptedContent: String?, promise: Promise) {
    try {
      val dir = File(reactContext.filesDir, "offline-chapters")
      if (!dir.exists()) {
        dir.mkdirs()
      }
      val safeId = safeName(chapterId)
      val contentFile = File(dir, "$safeId.content.txt")
      val encryptedFile = File(dir, "$safeId.encrypted.txt")

      if (content != null) {
        contentFile.writeText(content)
      }
      if (encryptedContent != null) {
        encryptedFile.writeText(encryptedContent)
      }
      promise.resolve(true)
    } catch (err: Exception) {
      promise.reject("CHAPTER_FILE_WRITE_ERROR", err.message, err)
    }
  }

  @ReactMethod
  fun readChapter(chapterId: String, promise: Promise) {
    try {
      val dir = File(reactContext.filesDir, "offline-chapters")
      val safeId = safeName(chapterId)
      val contentFile = File(dir, "$safeId.content.txt")
      val encryptedFile = File(dir, "$safeId.encrypted.txt")
      val result = Arguments.createMap()

      if (contentFile.exists()) {
        result.putString("content", contentFile.readText())
      }
      if (encryptedFile.exists()) {
        result.putString("encryptedContent", encryptedFile.readText())
      }
      promise.resolve(result)
    } catch (err: Exception) {
      promise.reject("CHAPTER_FILE_READ_ERROR", err.message, err)
    }
  }

  @ReactMethod
  fun deleteChapter(chapterId: String, promise: Promise) {
    try {
      val dir = File(reactContext.filesDir, "offline-chapters")
      val safeId = safeName(chapterId)
      File(dir, "$safeId.content.txt").delete()
      File(dir, "$safeId.encrypted.txt").delete()
      promise.resolve(true)
    } catch (err: Exception) {
      promise.reject("CHAPTER_FILE_DELETE_ERROR", err.message, err)
    }
  }

  private fun safeName(value: String): String {
    return URLEncoder.encode(value, "UTF-8")
  }
}
