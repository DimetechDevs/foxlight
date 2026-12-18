package expo.modules.kitsunevault

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.wifi.SoftApConfiguration
import android.net.wifi.WifiManager
import android.net.wifi.WifiSsid
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.util.SparseIntArray
import java.io.Closeable
import java.io.IOException
import java.net.Inet4Address
import java.security.SecureRandom
import java.util.concurrent.CompletableFuture
import java.util.concurrent.TimeUnit

internal class TransferHotspot(context: Context) : Closeable {
  private val appContext = context.applicationContext
  private val wifi = appContext.getSystemService(WifiManager::class.java)
  private val main = Handler(Looper.getMainLooper())
  private val ready = CompletableFuture<WifiManager.LocalOnlyHotspotReservation>()
  @Volatile private var directGroup: TransferDirectGroup? = null

  data class Credentials(val network: String, val password: String)

  fun start(pin: String, onStopped: () -> Unit): Credentials {
    if (Build.VERSION.SDK_INT >= 29 && Build.VERSION.SDK_INT < 36 && wifi.is5GHzBandSupported) {
      val group = TransferDirectGroup(appContext, onStopped)
      directGroup = group
      if (!ready.isDone) group.start()?.let { return it }
      group.close()
    }

    fun callback(retryOn24GHz: (() -> Unit)? = null) = object : WifiManager.LocalOnlyHotspotCallback() {
      override fun onStarted(reservation: WifiManager.LocalOnlyHotspotReservation) {
        if (!ready.complete(reservation)) reservation.close()
      }

      override fun onStopped() {
        ready.completeExceptionally(IOException("The transfer hotspot stopped."))
        onStopped()
      }

      override fun onFailed(reason: Int) {
        if (ready.isDone) return
        if (retryOn24GHz != null && (reason == ERROR_NO_CHANNEL || reason == ERROR_GENERIC)) {
          retryOn24GHz()
          return
        }
        ready.completeExceptionally(IOException(when (reason) {
          ERROR_INCOMPATIBLE_MODE -> "Turn off Mobile Hotspot in Android Settings, then try again."
          ERROR_TETHERING_DISALLOWED -> "This phone disallows local hotspots."
          ERROR_NO_CHANNEL -> "Android could not find an available Wi-Fi channel. Try again."
          else -> "Android could not start the local hotspot. Try again or use shared Wi-Fi."
        }))
      }
    }
    main.post {
      if (ready.isDone) return@post
      try {
        if (Build.VERSION.SDK_INT >= 36) {
          val name = "Foxlight-${SecureRandom().nextInt(10_000).toString().padStart(4, '0')}"
          fun request(band: Int, retryOn24GHz: (() -> Unit)? = null) {
            if (ready.isDone) return
            try {
              val config = SoftApConfiguration.Builder()
                .setWifiSsid(WifiSsid.fromBytes(name.encodeToByteArray()))
                .setPassphrase(pin, SoftApConfiguration.SECURITY_TYPE_WPA2_PSK)
                .setChannels(SparseIntArray(1).apply { put(band, 0) })
                .build()
              wifi.startLocalOnlyHotspotWithConfiguration(config, { main.post(it) }, callback(retryOn24GHz))
            } catch (exception: Exception) {
              ready.completeExceptionally(exception)
            }
          }
          if (wifi.is5GHzBandSupported) {
            request(SoftApConfiguration.BAND_5GHZ) { request(SoftApConfiguration.BAND_2GHZ) }
          } else {
            request(SoftApConfiguration.BAND_2GHZ)
          }
        } else {
          wifi.startLocalOnlyHotspot(callback(), main)
        }
      } catch (exception: Exception) {
        ready.completeExceptionally(exception)
      }
    }
    val reservation = try {
      ready.get(30, TimeUnit.SECONDS)
    } catch (exception: Exception) {
      close()
      throw IOException(exception.cause?.message ?: "The hotspot did not start. Try again.", exception)
    }
    if (Build.VERSION.SDK_INT >= 30) {
      val config = reservation.softApConfiguration
      return Credentials(config.ssid ?: throw IOException("Android did not provide a hotspot name."),
        config.passphrase ?: throw IOException("Android did not provide a hotspot password."))
    }
    @Suppress("DEPRECATION")
    val config = reservation.wifiConfiguration
    return Credentials(config?.SSID?.trim('"') ?: throw IOException("Android did not provide a hotspot name."),
      config.preSharedKey?.trim('"') ?: throw IOException("Android did not provide a hotspot password."))
  }

  override fun close() {
    if (!ready.cancel(false)) runCatching { ready.getNow(null)?.close() }
    directGroup?.close()
  }

  companion object {
    /** Bind transfer sockets to Wi-Fi even when mobile data is the default network. */
    fun endpoints(context: Context): List<Pair<Network, Inet4Address>> {
      val connectivity = context.getSystemService(ConnectivityManager::class.java)
      return connectivity.allNetworks.flatMap { network ->
        if (connectivity.getNetworkCapabilities(network)?.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) != true)
          return@flatMap emptyList()
        val link = connectivity.getLinkProperties(network) ?: return@flatMap emptyList()
        val dhcp = if (Build.VERSION.SDK_INT >= 30) link.dhcpServerAddress else null
        val gateway = link.routes.firstOrNull { it.isDefaultRoute && it.gateway is Inet4Address }?.gateway as? Inet4Address
        val address = dhcp ?: gateway
        if (address != null && address.isSiteLocalAddress) listOf(network to address) else emptyList()
      }
    }
  }
}
