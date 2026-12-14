package com.macthucac.LVC

import android.media.MediaMetadataRetriever
import android.net.Uri
import com.facebook.react.bridge.*
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicLong

class VoiceBuffer(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
    override fun getName() = "VoiceBuffer"
    private val worker = Executors.newSingleThreadExecutor()
    private val epoch = AtomicLong()
    private val folder = File(context.cacheDir, "cit-local-clips")
    @Volatile private var active: HttpURLConnection? = null
    init {
        worker.execute {
            File(context.noBackupFilesDir, "cit-v1").deleteRecursively()
            folder.listFiles()?.forEach { it.delete() }
        }
    }
    @ReactMethod fun clear() {
        epoch.incrementAndGet()
        val connection = active
        Thread { connection?.disconnect() }.start()
        worker.execute { folder.listFiles()?.forEach { it.delete() } }
    }
    @ReactMethod fun fetchClip(url: String, promise: Promise) {
        val ticket = epoch.get()
        worker.execute {
            var connection: HttpURLConnection? = null
            try {
                check(ticket == epoch.get())
                val source = URL(url)
                val key = source.path.substringAfterLast('/')
                require(key.matches(Regex("[0-9a-f]{64}(?:\\.m4a)?")))
                folder.mkdirs()
                val part = File(folder, key + ".part")
                val offset = part.length()
                val http = source.openConnection() as HttpURLConnection
                connection = http
                active = http
                http.connectTimeout = 15000
                http.readTimeout = 20000
                http.setRequestProperty("Accept-Encoding", "identity")
                if (offset > 0) http.setRequestProperty("Range", "bytes=$offset-")
                val code = http.responseCode
                if (code != 200 && code != 206) {
                    if (code == 416) part.delete()
                    promise.reject("HTTP_$code", "HTTP $code")
                    return@execute
                }
                val append = code == 206
                if (append && http.getHeaderField("Content-Range")?.startsWith("bytes $offset-") != true) {
                    part.delete()
                    throw IOException("Invalid range")
                }
                val expected = http.getHeaderField("Content-Length")?.toLongOrNull() ?: -1L
                val copied = http.inputStream.use { input ->
                    java.io.FileOutputStream(part, append).use { output ->
                        val bytes = ByteArray(32768)
                        var total = 0L
                        while (true) {
                            check(ticket == epoch.get())
                            val n = input.read(bytes)
                            if (n < 0) break
                            output.write(bytes, 0, n)
                            total += n
                        }
                        total
                    }
                }
                if (expected >= 0 && copied != expected) throw IOException("Incomplete download")
                val reader = MediaMetadataRetriever()
                val duration = try {
                    reader.setDataSource(part.path)
                    reader.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toDoubleOrNull() ?: 0.0
                } catch (e: Exception) { part.delete(); throw IOException("Invalid audio", e) }
                finally { reader.release() }
                if (duration <= 0) {
                    part.delete()
                    throw IOException("Invalid audio duration")
                }
                val clip = File.createTempFile("pc-", ".audio", folder)
                check(part.renameTo(clip))
                promise.resolve(Arguments.createMap().apply {
                    putString("url", Uri.fromFile(clip).toString())
                    putDouble("durationMs", duration)
                })
            } catch (e: Exception) { promise.reject("DOWNLOAD", "Network request failed: " + e.message, e) }
            finally { connection?.disconnect(); active = null }
        }
    }
}
