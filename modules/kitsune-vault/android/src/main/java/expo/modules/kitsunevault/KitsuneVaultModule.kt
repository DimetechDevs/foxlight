package expo.modules.kitsunevault

import android.content.Context
import android.media.AudioManager
import android.net.Uri
import android.provider.Settings
import android.view.WindowManager
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.io.FileOutputStream
import java.io.InputStream
import java.io.OutputStream
import java.net.HttpURLConnection
import java.net.URL
import javax.crypto.Cipher
import javax.crypto.CipherInputStream
import javax.crypto.CipherOutputStream
import javax.crypto.spec.IvParameterSpec
import javax.crypto.spec.SecretKeySpec

class HttpStatusException(status: Int) :
  CodedException("ERR_HTTP_$status", "Server returned HTTP $status", null)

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

  private val context
    get() = appContext.reactContext ?: throw VaultIOException("React context lost", null)

  override fun definition() = ModuleDefinition {
    Name("KitsuneVault")
    Events("onDownloadAction")

    OnCreate { instance = this@KitsuneVaultModule }
    OnDestroy { if (instance === this@KitsuneVaultModule) instance = null }

    // Runs off the JS thread. Returns the number of bytes written.
    AsyncFunction("downloadSegment") { options: Map<String, Any?> ->
      downloadSegment(options)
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
      if (status !in 200..299) throw HttpStatusException(status)

      var input: InputStream = connection.inputStream.buffered(64 * 1024)
      // Source stream is itself AES-128 encrypted: decrypt on the fly before re-encrypting with our key
      if (!sourceKeyHex.isNullOrEmpty() && !sourceIvHex.isNullOrEmpty()) {
        input = CipherInputStream(input, cipher(Cipher.DECRYPT_MODE, sourceKeyHex, sourceIvHex))
      }

      var output: OutputStream = FileOutputStream(part).buffered(64 * 1024)
      if (!keyHex.isNullOrEmpty() && !ivHex.isNullOrEmpty()) {
        output = CipherOutputStream(output, cipher(Cipher.ENCRYPT_MODE, keyHex, ivHex))
      }

      var total = 0L
      input.use { inp ->
        output.use { out ->
          val buffer = ByteArray(64 * 1024)
          while (true) {
            val read = inp.read(buffer)
            if (read < 0) break
            out.write(buffer, 0, read)
            total += read
          }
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
