package com.macthucac.LVC

import android.content.ContentResolver
import android.net.Uri
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import java.io.File
import java.io.FileNotFoundException
import java.util.concurrent.Executors

// A DocumentsUI result can refer to an item that has since been moved or deleted.
// Resolve the URI while its read grant is valid, before starting any HTTP request.
class EpubFileModule(private val context: ReactApplicationContext) :
  ReactContextBaseJavaModule(context) {
  override fun getName() = "EpubFile"

  private val worker = Executors.newSingleThreadExecutor()
  private val directory = File(context.cacheDir, "epub-uploads")
  private val uploads = mutableMapOf<String, File>()

  @ReactMethod
  fun prepare(value: String, promise: Promise) {
    worker.execute {
      var partial: File? = null
      try {
        val source = Uri.parse(value)
        if (source.scheme != ContentResolver.SCHEME_CONTENT) {
          promise.reject("EPUB_UNREADABLE", "Unsupported document URI")
          return@execute
        }
        val input = context.contentResolver.openInputStream(source) ?: throw FileNotFoundException()
        input.use { stream ->
          directory.mkdirs()
          // Remove only this module's abandoned copies after an interrupted upload.
          directory.listFiles()?.forEach {
            if (it.isFile && it !in uploads.values && it.lastModified() < System.currentTimeMillis() - 3600000L) {
              it.delete()
            }
          }
          val copy = File.createTempFile("upload-", ".epub", directory)
          partial = copy
          var total = 0
          val buffer = ByteArray(64 * 1024)
          copy.outputStream().use { output ->
            while (true) {
              val n = stream.read(buffer)
              if (n < 0) break
              total += n
              if (total > 50 * 1024 * 1024) {
                promise.reject("EPUB_TOO_LARGE", "EPUB exceeds upload limit")
                return@execute
              }
              output.write(buffer, 0, n)
            }
          }
          if (total == 0) {
            promise.reject("EPUB_EMPTY", "Empty document")
            return@execute
          }
        }
        val copy = checkNotNull(partial)
        val localUri = Uri.fromFile(copy).toString()
        uploads[localUri] = copy
        partial = null
        promise.resolve(localUri)
      } catch (_: FileNotFoundException) {
        promise.reject("EPUB_NOT_FOUND", "Selected document is unavailable")
      } catch (_: SecurityException) {
        promise.reject("EPUB_PERMISSION", "No permission to read the selected document")
      } catch (_: Exception) {
        promise.reject("EPUB_UNREADABLE", "Unable to read or cache the selected document")
      } finally {
        partial?.delete()
      }
    }
  }

  @ReactMethod
  fun release(localUri: String, promise: Promise) {
    worker.execute {
      // Never delete a path supplied by the caller or the user's original file.
      promise.resolve(uploads.remove(localUri)?.delete() == true)
    }
  }

  override fun invalidate() {
    worker.execute {
      uploads.values.forEach { it.delete() }
      uploads.clear()
    }
    worker.shutdown()
    super.invalidate()
  }
}
