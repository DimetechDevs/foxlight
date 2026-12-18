package expo.modules.kitsunevault

import android.content.ComponentCallbacks2
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.media.AudioManager
import android.net.Uri
import android.os.Process
import android.provider.Settings
import android.view.WindowManager
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicLong
import javax.crypto.Cipher
import javax.crypto.spec.IvParameterSpec
import javax.crypto.spec.SecretKeySpec
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.asCoroutineDispatcher
import kotlinx.coroutines.cancel

class HttpStatusException(status: Int, retryAfter: String?) :
  CodedException("ERR_HTTP_$status", "Server returned HTTP $status" +
    (retryAfter?.let { " (Retry-After: $it)" } ?: ""), null)

class VaultIOException(message: String, cause: Throwable?) :
  CodedException("ERR_VAULT_IO", message, cause)

/**
 * Downloads a media segment and writes it AES-128-CBC encrypted, in one streaming pass,
 * so unencrypted video never lands on disk. The output is exactly what an HLS player
 * expects for `#EXT-X-KEY:METHOD=AES-128`, so playback decrypts natively.
 */
class KitsuneVaultModule : Module() {
  companion object {
    var instance: KitsuneVaultModule? = null
  }

  fun emitAction(action: String) = sendEvent("onDownloadAction", mapOf("action" to action))

  // One thread per parallel connection (the app allows up to 12), at background priority so
  // downloading never competes with scrolling or the video player for the CPU
  private val downloadPool = Executors.newFixedThreadPool(12) { task ->
    Thread({
      Process.setThreadPriority(Process.THREAD_PRIORITY_BACKGROUND)
      task.run()
    }, "foxlight-download").apply { isDaemon = true }
  }
  private val downloadScope = CoroutineScope(downloadPool.asCoroutineDispatcher() + SupervisorJob())
  private val seriesTransfer = SeriesTransfer()

  // Bytes received so far by segments still downloading, per tag (one tag per episode), so
  // progress can move while large segments are in flight instead of jumping when they finish
  private val inflight = ConcurrentHashMap<String, AtomicLong>()

  private val context
    get() = appContext.reactContext ?: throw VaultIOException("React context lost", null)

  // React Native only reports memory warnings on iOS, so forward Android's trim requests to JS
  @Suppress("DEPRECATION")
  private val memoryCallbacks = object : ComponentCallbacks2 {
    override fun onTrimMemory(level: Int) {
      // Foreground "running" levels (5, 10, 15) are pressure; 20+ means the UI is hidden or we're backgrounded
      if (level < ComponentCallbacks2.TRIM_MEMORY_RUNNING_LOW) return
      val critical = level >= ComponentCallbacks2.TRIM_MEMORY_RUNNING_CRITICAL
      sendEvent("onMemoryPressure", mapOf("level" to level, "critical" to critical))
    }

    override fun onLowMemory() {
      sendEvent("onMemoryPressure", mapOf("level" to 80, "critical" to true))
    }

    override fun onConfigurationChanged(newConfig: Configuration) {}
  }

  override fun definition() = ModuleDefinition {
    Name("KitsuneVault")
    Events("onDownloadAction", "onMemoryPressure")

    OnCreate {
      instance = this@KitsuneVaultModule
      appContext.reactContext?.applicationContext?.registerComponentCallbacks(memoryCallbacks)
    }
    OnDestroy {
      seriesTransfer.cancel()
      appContext.reactContext?.applicationContext?.unregisterComponentCallbacks(memoryCallbacks)
      downloadScope.cancel()
      downloadPool.shutdownNow()
      if (instance === this@KitsuneVaultModule) instance = null
    }

    AsyncFunction("offerSeriesTransfer") { manifest: String, files: List<String>, hotspot: Boolean ->
      seriesTransfer.listen(context, manifest, files, File(context.filesDir, "downloads"), hotspot)
    }.runOnQueue(downloadScope)

    AsyncFunction("receiveSeries") { code: String, id: String ->
      require(Regex("[a-f0-9-]{36}").matches(id)) { "Invalid transfer ID." }
      seriesTransfer.receive(context, code, File(context.filesDir, "transfer/$id"))
    }.runOnQueue(downloadScope)

    Function("seriesTransferProgress") { seriesTransfer.progress() }
    Function("cancelSeriesTransfer") { seriesTransfer.cancel() }
    AsyncFunction("openSeriesWifiSettings") {
      context.startActivity(Intent(Settings.ACTION_WIFI_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }.runOnQueue(Queues.MAIN)

    // Images live in GPU memory as hardware bitmaps, which are only freed once the Java object
    // behind them is collected; this app's Java heap is small, so that rarely happens on its own
    AsyncFunction("collectGarbage") {
      Runtime.getRuntime().gc()
    }

    // Runs on the download pool, not Expo's shared queue: a segment holds its thread for the
    // whole transfer, and on the shared queue every other library's async call (the video
    // player, file system, images) would wait behind it. Returns the number of bytes written.
    AsyncFunction("downloadSegment") { options: Map<String, Any?> ->
      downloadSegment(options)
    }.runOnQueue(downloadScope)

    Function("inflightBytes") { tag: String ->
      inflight[tag]?.get()?.toDouble() ?: 0.0
    }

    Function("updateDownloadNotification") { title: String, text: String, progress: Int, subText: String? ->
      DownloadNotifications.update(context, NotificationState(title, text, progress, subText))
    }

    Function("stopDownloadNotification") { doneTitle: String?, doneText: String? ->
      DownloadNotifications.stop(context, doneTitle, doneText)
    }

    // ---- Player swipe gestures: media volume and this window's brightness (0–1) ----

    Function("getVolume") {
      val audio = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
      val max = audio.getStreamMaxVolume(AudioManager.STREAM_MUSIC)
      if (max > 0) audio.getStreamVolume(AudioManager.STREAM_MUSIC).toDouble() / max else 0.0
    }

    // No flags: the player draws its own level indicator instead of the system slider
    Function("setVolume") { level: Double ->
      val audio = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
      val max = audio.getStreamMaxVolume(AudioManager.STREAM_MUSIC)
      val index = Math.round(level.coerceIn(0.0, 1.0) * max).toInt()
      runCatching { audio.setStreamVolume(AudioManager.STREAM_MUSIC, index, 0) }
    }

    // The window's own override, else the system brightness the screen is using now
    Function("getBrightness") {
      val own = appContext.currentActivity?.window?.attributes?.screenBrightness ?: -1f
      if (own >= 0f) {
        own.toDouble()
      } else {
        val system = runCatching { Settings.System.getInt(context.contentResolver, Settings.System.SCREEN_BRIGHTNESS) }.getOrDefault(128)
        (system / 255.0).coerceIn(0.0, 1.0)
      }
    }

    // Only this app's window changes (no permission needed); a negative level returns to the system setting
    AsyncFunction("setBrightness") { level: Double ->
      val window = appContext.currentActivity?.window ?: return@AsyncFunction
      val attrs = window.attributes
      attrs.screenBrightness =
        if (level < 0) WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE else level.coerceIn(0.01, 1.0).toFloat()
      window.attributes = attrs
    }.runOnQueue(Queues.MAIN)
  }

  private fun downloadSegment(options: Map<String, Any?>): Double {
    val url = options["url"] as? String ?: throw VaultIOException("Missing url", null)
    val destUri = options["dest"] as? String ?: throw VaultIOException("Missing dest", null)
    val keyHex = options["keyHex"] as? String
    val ivHex = options["ivHex"] as? String
    val sourceKeyHex = options["sourceKeyHex"] as? String
    val sourceIvHex = options["sourceIvHex"] as? String
    val rangeStart = (options["rangeStart"] as? Number)?.toLong()
    val rangeLength = (options["rangeLength"] as? Number)?.toLong()
    // Extra request headers (e.g. Referer) for fetching straight from a CDN
    @Suppress("UNCHECKED_CAST")
    val headers = (options["headers"] as? Map<String, Any?>).orEmpty()
    val counter = (options["tag"] as? String)?.let { inflight.getOrPut(it) { AtomicLong() } }
    var counted = 0L

    val dest = File(Uri.parse(destUri).path ?: destUri)
    dest.parentFile?.mkdirs()
    val part = File(dest.path + ".part")

    val connection = (URL(url).openConnection() as HttpURLConnection).apply {
      connectTimeout = 20_000
      readTimeout = 45_000
      instanceFollowRedirects = true
      setRequestProperty("User-Agent", "KitsuneMobile/1.0")
      for ((name, value) in headers) {
        if (value is String) setRequestProperty(name, value)
      }
      if (rangeStart != null && rangeLength != null) {
        setRequestProperty("Range", "bytes=$rangeStart-${rangeStart + rangeLength - 1}")
      }
    }

    try {
      val status = connection.responseCode
      if (status !in 200..299) throw HttpStatusException(status, connection.getHeaderField("Retry-After"))

      // Source stream is itself AES-128 encrypted: decrypt on the fly before re-encrypting with our key
      val decrypt =
        if (!sourceKeyHex.isNullOrEmpty() && !sourceIvHex.isNullOrEmpty()) cipher(Cipher.DECRYPT_MODE, sourceKeyHex, sourceIvHex) else null
      val encrypt = if (!keyHex.isNullOrEmpty() && !ivHex.isNullOrEmpty()) cipher(Cipher.ENCRYPT_MODE, keyHex, ivHex) else null

      // Ciphers are fed whole 64 KB chunks into reused buffers: CipherInputStream works in
      // 512-byte steps and allocates as it goes, which costs CPU and garbage at full speed.
      // AES output is at most one block (plus padding) longer than its input.
      var total = 0L
      val chunk = 64 * 1024
      val buffer = ByteArray(chunk)
      val plainBuf = ByteArray(chunk + 32)
      val sealedBuf = ByteArray(chunk + 32)
      connection.inputStream.use { inp ->
        FileOutputStream(part).buffered(chunk).use { out ->
          fun write(plain: ByteArray, length: Int) {
            if (length <= 0) return
            total += length
            if (encrypt == null) {
              out.write(plain, 0, length)
            } else {
              out.write(sealedBuf, 0, encrypt.update(plain, 0, length, sealedBuf, 0))
            }
          }
          while (true) {
            val read = inp.read(buffer)
            if (read < 0) break
            counter?.addAndGet(read.toLong())
            counted += read
            if (decrypt == null) write(buffer, read) else write(plainBuf, decrypt.update(buffer, 0, read, plainBuf, 0))
          }
          if (decrypt != null) write(plainBuf, decrypt.doFinal(plainBuf, 0))
          if (encrypt != null) out.write(sealedBuf, 0, encrypt.doFinal(sealedBuf, 0))
        }
      }
      if (total == 0L) throw VaultIOException("Empty response", null)

      if (dest.exists()) dest.delete()
      if (!part.renameTo(dest)) throw VaultIOException("Could not finalize ${dest.name}", null)
      return dest.length().toDouble()
    } catch (e: CodedException) {
      part.delete()
      throw e
    } catch (e: Exception) {
      part.delete()
      throw VaultIOException(e.message ?: e.javaClass.simpleName, e)
    } finally {
      // Once a segment is done (or failed) its bytes are counted by the caller, not here
      counter?.addAndGet(-counted)
      connection.disconnect()
    }
  }

  private fun cipher(mode: Int, keyHex: String, ivHex: String): Cipher =
    Cipher.getInstance("AES/CBC/PKCS5Padding").apply {
      init(mode, SecretKeySpec(hex(keyHex), "AES"), IvParameterSpec(hex(ivHex)))
    }

  private fun hex(s: String): ByteArray {
    val clean = s.removePrefix("0x").removePrefix("0X")
    return ByteArray(clean.length / 2) { i -> clean.substring(i * 2, i * 2 + 2).toInt(16).toByte() }
  }
}
