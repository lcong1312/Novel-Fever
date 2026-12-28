package com.macthucac.LVC

import android.media.MediaMetadataRetriever
import android.net.Uri
import com.facebook.react.bridge.*
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicLong

class VoiceBuffer(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
    override fun getName() = "VoiceBuffer"
    private val worker = Executors.newFixedThreadPool(3)
    private val epoch = AtomicLong()
    private val folder = File(context.cacheDir, "cit-local-clips")
    private val session = java.util.UUID.randomUUID().toString()
    private val active = ConcurrentHashMap<HttpURLConnection, Long>()
    private val locks = Array(32) { Any() }
    private fun directory(ticket: Long) = File(folder, "$session-$ticket")
    init {
        val previous = folder.listFiles().orEmpty()
        worker.execute {
            File(context.noBackupFilesDir, "cit-v1").deleteRecursively()
            previous.forEach { it.deleteRecursively() }
        }
    }
    @ReactMethod fun clear() {
        val previous = epoch.getAndIncrement()
        Thread {
            active.forEach { (connection, ticket) -> if (ticket <= previous) connection.disconnect() }
            directory(previous).deleteRecursively()
        }.start()
    }
    @ReactMethod fun fetchClip(url: String, token: String, promise: Promise) {
        val ticket = epoch.get()
        worker.execute {
            var connection: HttpURLConnection? = null
            try {
                check(ticket == epoch.get())
                val source = URL(url)
                require(source.protocol == "https" && token.isNotBlank())
                val key = source.path.substringAfterLast('/')
                require(key.matches(Regex("[0-9a-f]{64}(?:\\.m4a)?")))
                // Equal hashes share a resumable .part, but each playback owns its final file.
                synchronized(locks[(key.hashCode() and Int.MAX_VALUE) % locks.size]) {
                    val dir = directory(ticket)
                    check(ticket == epoch.get())
                    dir.mkdirs()
                    val part = File(dir, key + ".part")
                    val offset = part.length()
                    val http = source.openConnection() as HttpURLConnection
                    connection = http
                    active[http] = ticket
                    check(ticket == epoch.get())
                    http.connectTimeout = 15000
                    http.readTimeout = 20000
                    http.instanceFollowRedirects = false
                    http.useCaches = false
                    http.setRequestProperty("Authorization", "Bearer $token")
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
                    val clip = File.createTempFile("pc-", ".audio", dir)
                    check(part.renameTo(clip))
                    promise.resolve(Arguments.createMap().apply {
                        putString("url", Uri.fromFile(clip).toString())
                        putDouble("durationMs", duration)
                    })
                }
            } catch (e: Exception) { promise.reject("DOWNLOAD", "Network request failed: " + e.message, e) }
            finally {
                connection?.let { active.remove(it); it.disconnect() }
                if (ticket != epoch.get()) directory(ticket).deleteRecursively()
            }
        }
    }
}
