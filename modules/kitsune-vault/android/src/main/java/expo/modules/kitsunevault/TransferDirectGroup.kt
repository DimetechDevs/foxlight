package expo.modules.kitsunevault

import android.content.Context
import android.net.wifi.p2p.WifiP2pConfig
import android.net.wifi.p2p.WifiP2pManager
import android.os.Handler
import android.os.Looper
import androidx.annotation.RequiresApi
import java.io.Closeable
import java.security.SecureRandom
import java.util.concurrent.CompletableFuture
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

/** On Android 10–15, Wi-Fi Direct can create a 5 GHz group that peers join as normal Wi-Fi. */
@RequiresApi(29)
internal class TransferDirectGroup(private val context: Context, private val onStopped: () -> Unit) : Closeable {
  private val manager = context.getSystemService(WifiP2pManager::class.java)
  private val main = Handler(Looper.getMainLooper())
  private val result = CompletableFuture<TransferHotspot.Credentials?>()
  private val closing = AtomicBoolean()
  private val random = SecureRandom()
  private val network = "DIRECT-FX-Foxlight-${random.nextInt(1_000_000).toString().padStart(6, '0')}"
  private val password = ByteArray(12).also(random::nextBytes).joinToString("") { "%02x".format(it) }
  private var channel: WifiP2pManager.Channel? = null
  private var established = false
  private var removing = false

  fun start(): TransferHotspot.Credentials? {
    main.post {
      if (result.isDone) return@post
      val p2p = manager
      if (p2p == null) {
        result.complete(null)
        return@post
      }
      try {
        val connection = p2p.initialize(context, main.looper) {
          channel = null
          if (!result.complete(null) && established) onStopped()
        }
        channel = connection
        val config = WifiP2pConfig.Builder()
          .setNetworkName(network)
          .setPassphrase(password)
          .setGroupOperatingBand(WifiP2pConfig.GROUP_OWNER_BAND_5GHZ)
          .build()
        p2p.createGroup(connection, config, object : WifiP2pManager.ActionListener {
          override fun onSuccess() = findGroup(connection, 20)
          override fun onFailure(reason: Int) {
            result.complete(null)
            finish(connection)
          }
        })
      } catch (_: Exception) {
        result.complete(null)
      }
    }
    return try {
      result.get(12, TimeUnit.SECONDS)
    } catch (_: Exception) {
      null
    }
  }

  private fun findGroup(connection: WifiP2pManager.Channel, remaining: Int) {
    if (connection !== channel) return
    manager?.requestGroupInfo(connection) { group ->
      if (connection !== channel) return@requestGroupInfo
      if (group?.isGroupOwner == true && group.networkName == network) {
        val passphrase = group.passphrase
        if (group.frequency in 5_000..5_895 && !passphrase.isNullOrEmpty()) {
          established = result.complete(TransferHotspot.Credentials(network, passphrase))
          if (established) return@requestGroupInfo
        }
        removeGroup(connection)
      } else if (remaining > 0) {
        main.postDelayed({ findGroup(connection, remaining - 1) }, 400)
      } else {
        result.complete(null)
        finish(connection)
      }
    }
  }

  override fun close() {
    if (!closing.compareAndSet(false, true)) return
    result.complete(null)
    main.post {
      established = false
      val connection = channel ?: return@post
      // Check ownership before removing anything. A pending create callback cleans up a late group.
      manager?.requestGroupInfo(connection) { group ->
        if (connection !== channel) return@requestGroupInfo
        if (group?.isGroupOwner == true && group.networkName == network) removeGroup(connection)
        else if (result.isDone && channel === connection) main.postDelayed({ finish(connection) }, 10_000)
      }
    }
  }

  private fun removeGroup(connection: WifiP2pManager.Channel) {
    if (channel !== connection || removing) return
    removing = true
    established = false
    manager?.removeGroup(connection, object : WifiP2pManager.ActionListener {
      override fun onSuccess() = removed(connection)
      override fun onFailure(reason: Int) = removed(connection)
    })
  }

  private fun removed(connection: WifiP2pManager.Channel) {
    finish(connection)
    result.complete(null)
  }

  private fun finish(connection: WifiP2pManager.Channel) {
    if (channel !== connection) return
    channel = null
    established = false
    connection.close()
  }
}
