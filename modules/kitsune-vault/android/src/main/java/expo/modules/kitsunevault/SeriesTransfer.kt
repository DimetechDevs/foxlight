package expo.modules.kitsunevault

import android.content.Context
import android.os.SystemClock
import java.io.DataInputStream
import java.io.DataOutputStream
import java.io.File
import java.io.IOException
import java.math.BigInteger
import java.net.Inet4Address
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.NetworkInterface
import java.net.Socket
import java.net.SocketTimeoutException
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.MessageDigest
import java.security.SecureRandom
import java.security.cert.Certificate
import java.security.cert.CertificateException
import java.security.cert.CertificateFactory
import java.security.cert.X509Certificate
import java.util.Date
import javax.net.ssl.KeyManagerFactory
import javax.net.ssl.SSLContext
import javax.net.ssl.SSLServerSocket
import javax.net.ssl.SSLSocket
import javax.net.ssl.X509TrustManager
import org.bouncycastle.asn1.x500.X500Name
import org.bouncycastle.cert.jcajce.JcaX509v3CertificateBuilder
import org.bouncycastle.operator.jcajce.JcaContentSignerBuilder

/** One private series transfer at a time over local Wi-Fi. */
internal class SeriesTransfer {
  private val lock = Any()
  private var operation: Operation? = null

  private class Operation {
    @Volatile var bytes = 0L
    @Volatile var total = 0L
    @Volatile var status = "connecting"
    @Volatile var message = ""
    @Volatile var cancelled = false
    var server: SSLServerSocket? = null
    var socket: Socket? = null
    var hotspot: TransferHotspot? = null

    fun closeSockets() {
      runCatching { server?.close() }
      runCatching { socket?.close() }
    }
  }

  fun progress(): Map<String, Any> = synchronized(lock) {
    val current = operation
    mapOf(
      "bytes" to (current?.bytes ?: 0).toDouble(), "total" to (current?.total ?: 0).toDouble(),
      "status" to (current?.status ?: "idle"), "message" to (current?.message ?: ""),
    )
  }

  fun cancel() {
    val hotspot = synchronized(lock) {
      operation?.apply {
        cancelled = true
        closeSockets()
      }?.hotspot
    }
    hotspot?.close()
  }

  fun listen(context: Context, metadata: String, names: List<String>, downloads: File, hotspotMode: Boolean): Map<String, String> {
    val current = begin()
    var handedOff = false
    try {
      val documents = metadata.encodeToByteArray()
      if (documents.size !in 1..MAX_METADATA || names.size !in 1..MAX_FILES || names.toSet().size != names.size)
        throw IOException("This series is too large to send in one transfer.")
      val files = names.map { name ->
        safeFile(downloads, name).also { if (!it.isFile) throw IOException("A downloaded file is missing.") }
      }
      val sizes = files.map { it.length() }
      current.total = sizes.sum()
      val random = SecureRandom()
      val secret = if (hotspotMode) random.nextInt(100_000_000).toString().padStart(8, '0')
        else ByteArray(24).also(random::nextBytes).hex()
      val (tls, certificate) = serverContext(random)
      val server = tls.serverSocketFactory.createServerSocket() as SSLServerSocket
      synchronized(lock) {
        if (current.cancelled) {
          server.close()
          throw IOException("Transfer cancelled.")
        }
        current.server = server
      }
      val address = if (hotspotMode) null else localAddress()
      server.bind(InetSocketAddress(address, if (hotspotMode) HOTSPOT_PORT else 0))
      val invitation = if (hotspotMode) {
        val hotspot = TransferHotspot(context)
        synchronized(lock) {
          if (current.cancelled) throw IOException("Transfer cancelled.")
          current.hotspot = hotspot
        }
        val wifi = hotspot.start(secret) {
          synchronized(lock) {
            if (!current.cancelled && current.status !in TERMINAL) {
              current.message = "The transfer hotspot stopped."
              current.closeSockets()
            }
          }
        }
        mapOf("network" to wifi.network, "password" to wifi.password, "pin" to secret)
      } else {
        mapOf("code" to "FOX1-${address?.hostAddress}-${server.localPort}-$secret-${digest(certificate).hex()}")
      }
      current.status = "waiting"
      Thread({
        try {
          server.use {
            sendToReceiver(current, server, certificate, secret, hotspotMode, documents, names, files, sizes)
          }
          current.status = "complete"
        } catch (error: Exception) {
          if (current.message != "The transfer hotspot stopped.") {
            current.message = if (current.status == "transferring")
              "The connection dropped while sending. Start a new transfer and try again."
            else error.message ?: "Pairing failed. Start a new transfer and try again."
          }
          current.status = if (current.cancelled) "cancelled" else "failed"
        } finally {
          current.hotspot?.close()
        }
      }, "foxlight-series-sender").apply { isDaemon = true }.start()
      handedOff = true
      return invitation
    } finally {
      if (!handedOff) {
        synchronized(lock) { current.closeSockets() }
        current.hotspot?.close()
        current.status = if (current.cancelled) "cancelled" else "failed"
      }
    }
  }

  private fun sendToReceiver(
    current: Operation,
    server: SSLServerSocket,
    certificate: X509Certificate,
    secret: String,
    hotspotMode: Boolean,
    documents: ByteArray,
    names: List<String>,
    files: List<File>,
    sizes: List<Long>,
  ) {
    val deadline = SystemClock.elapsedRealtime() + 300_000
    repeat(5) {
      val remaining = deadline - SystemClock.elapsedRealtime()
      if (remaining <= 0) throw IOException("The pairing session expired. Start a new transfer.")
      server.soTimeout = remaining.toInt()
      val socket = try {
        server.accept() as SSLSocket
      } catch (_: SocketTimeoutException) {
        throw IOException("Nobody joined within five minutes. Start a new transfer.")
      }
      socket.use {
        attach(current, socket)
        socket.soTimeout = 15_000
        current.status = "pairing"
        val input: DataInputStream
        val output: DataOutputStream
        try {
          socket.startHandshake()
          input = DataInputStream(socket.inputStream.buffered())
          output = DataOutputStream(socket.outputStream.buffered())
          if (hotspotMode) TransferPairing.authenticate(input, output, secret, certificate, sending = true)
          else if (!MessageDigest.isEqual(input.readUTF().encodeToByteArray(), secret.encodeToByteArray()))
            throw IOException("Pairing code did not match.")
        } catch (error: Exception) {
          if (current.cancelled || server.isClosed) throw error
          current.message = "Pairing did not complete. The other phone can try again."
          current.status = "waiting"
          return@use
        }
        current.message = ""
        current.status = "transferring"
        socket.soTimeout = 45_000
        output.writeInt(documents.size)
        output.write(documents)
        output.writeInt(files.size)
        output.writeLong(current.total)
        val buffer = ByteArray(128 * 1024)
        files.forEachIndexed { index, file ->
          output.writeUTF(names[index])
          output.writeLong(sizes[index])
          file.inputStream().use { source ->
            var left = sizes[index]
            while (left > 0) {
              val count = source.read(buffer, 0, minOf(buffer.size.toLong(), left).toInt())
              if (count < 0) throw IOException("A download changed during transfer.")
              output.write(buffer, 0, count)
              left -= count
              current.bytes += count
            }
          }
        }
        output.flush()
        if (!input.readBoolean()) throw IOException("The other phone could not receive the series.")
        return
      }
    }
    current.message = ""
    throw IOException("Too many failed pairing attempts. Start a new transfer.")
  }

  fun receive(context: Context, invitation: String, destination: File): String {
    val trimmed = invitation.trim()
    val pin = trimmed.takeIf { PIN.matches(it) }
    val legacy = if (pin == null) INVITE.matchEntire(trimmed)
      ?: throw IOException("Enter the eight-digit transfer PIN or full Wi-Fi code.") else null
    val current = begin()
    var received = false
    try {
      val tls = clientContext(legacy?.groupValues?.get(4))
      val socket = if (pin != null) connectToHotspot(context, current, tls)
        else connectToInvite(current, tls, requireNotNull(legacy))
      return socket.use {
        socket.soTimeout = 15_000
        val output: DataOutputStream
        val input: DataInputStream
        try {
          current.status = "pairing"
          socket.startHandshake()
          output = DataOutputStream(socket.outputStream.buffered())
          input = DataInputStream(socket.inputStream.buffered())
          if (pin != null) TransferPairing.authenticate(input, output, pin, socket.session.peerCertificates.first(), sending = false)
          else {
            output.writeUTF(requireNotNull(legacy).groupValues[3])
            output.flush()
          }
        } catch (error: Exception) {
          throw IOException("Pairing failed. Check the code and keep both transfer screens open.", error)
        }
        socket.soTimeout = 45_000
        val manifest = readFiles(current, input, destination)
        output.writeBoolean(true)
        output.flush()
        received = true
        current.status = "complete"
        manifest
      }
    } finally {
      if (!received) {
        destination.deleteRecursively()
        current.status = if (current.cancelled) "cancelled" else "failed"
      }
    }
  }

  private fun readFiles(current: Operation, input: DataInputStream, destination: File): String {
    val size = input.readInt()
    if (size !in 1..MAX_METADATA) throw IOException("Invalid transfer manifest.")
    val manifest = ByteArray(size).also(input::readFully).decodeToString()
    val count = input.readInt()
    val total = input.readLong()
    if (count !in 1..MAX_FILES || total < 0 || !destination.mkdirs() || total > destination.usableSpace)
      throw IOException("The series cannot fit in the available storage.")
    current.total = total
    current.status = "transferring"
    val buffer = ByteArray(128 * 1024)
    repeat(count) {
      val file = safeFile(destination, input.readUTF())
      var remaining = input.readLong()
      if (remaining < 0 || remaining > total - current.bytes || file.exists())
        throw IOException("Invalid transferred file.")
      file.parentFile?.mkdirs()
      file.outputStream().use { sink ->
        while (remaining > 0) {
          val length = minOf(buffer.size.toLong(), remaining).toInt()
          input.readFully(buffer, 0, length)
          sink.write(buffer, 0, length)
          remaining -= length
          current.bytes += length
        }
      }
    }
    if (current.bytes != total) throw IOException("Incomplete transfer.")
    return manifest
  }

  private fun connectToHotspot(context: Context, current: Operation, tls: SSLContext): SSLSocket {
    val candidates = TransferHotspot.endpoints(context)
    if (candidates.isEmpty()) throw IOException("Join the sending phone's hotspot in Android Wi-Fi settings.")
    for ((network, address) in candidates) {
      val transport = network.socketFactory.createSocket()
      try {
        return connect(current, tls, transport, address, HOTSPOT_PORT)
      } catch (error: IOException) {
        transport.close()
        if (current.cancelled) throw error
      }
    }
    throw IOException("Could not reach the sender. Check that you joined its hotspot and that the sender is waiting.")
  }

  private fun connectToInvite(current: Operation, tls: SSLContext, match: MatchResult): SSLSocket {
    val address = InetAddress.getByName(match.groupValues[1])
    val port = match.groupValues[2].toInt()
    if (address !is Inet4Address || !address.isSiteLocalAddress || port !in 1..65535)
      throw IOException("This code does not point to a local Wi-Fi device.")
    val transport = Socket()
    try {
      return connect(current, tls, transport, address, port)
    } catch (error: Exception) {
      transport.close()
      throw error
    }
  }

  private fun connect(current: Operation, tls: SSLContext, transport: Socket, address: InetAddress, port: Int): SSLSocket {
    attach(current, transport)
    transport.connect(InetSocketAddress(address, port), 6_000)
    val socket = tls.socketFactory.createSocket(transport, address.hostAddress, port, true) as SSLSocket
    attach(current, socket)
    return socket
  }

  private fun begin() = synchronized(lock) {
    if (operation?.status?.let { it !in TERMINAL } == true)
      throw IOException("A transfer is already running.")
    Operation().also { operation = it }
  }

  private fun attach(current: Operation, socket: Socket) = synchronized(lock) {
    if (current.cancelled) {
      socket.close()
      throw IOException("Transfer cancelled.")
    }
    current.socket = socket
  }

  private fun localAddress() = NetworkInterface.getNetworkInterfaces().toList()
    .filter { it.isUp && !it.isLoopback && (it.name.startsWith("wlan") || it.name.startsWith("ap")) }
    .flatMap { it.inetAddresses.toList() }
    .filterIsInstance<Inet4Address>().firstOrNull { it.isSiteLocalAddress }
    ?: throw IOException("Connect this phone to Wi-Fi first.")

  private fun clientContext(fingerprint: String?): SSLContext {
    val trust = object : X509TrustManager {
      override fun getAcceptedIssuers() = emptyArray<X509Certificate>()
      override fun checkClientTrusted(chain: Array<X509Certificate>, authType: String) {
        throw CertificateException("Unexpected client certificate.")
      }
      override fun checkServerTrusted(chain: Array<X509Certificate>, authType: String) {
        if (chain.isEmpty() || fingerprint != null &&
          !MessageDigest.isEqual(fingerprint.encodeToByteArray(), digest(chain[0]).hex().encodeToByteArray()))
          throw CertificateException("This phone does not match the pairing code.")
        // Hotspot peers prove knowledge of the PIN bound to this certificate in J-PAKE.
        chain[0].checkValidity()
      }
    }
    return SSLContext.getInstance("TLS").apply { init(null, arrayOf(trust), null) }
  }

  private fun serverContext(random: SecureRandom): Pair<SSLContext, X509Certificate> {
    // Ephemeral software key so the TLS provider can use it without AndroidKeyStore restrictions.
    val pair = KeyPairGenerator.getInstance("EC").apply { initialize(256, random) }.generateKeyPair()
    val name = X500Name("CN=Foxlight transfer")
    val now = System.currentTimeMillis()
    val certData = JcaX509v3CertificateBuilder(name, BigInteger(128, random).setBit(127), Date(now - 86_400_000),
      Date(now + 86_400_000), name, pair.public)
      .build(JcaContentSignerBuilder("SHA256withECDSA").build(pair.private)).encoded
    val certificate = CertificateFactory.getInstance("X.509").generateCertificate(certData.inputStream()) as X509Certificate
    val password = ByteArray(16).also(random::nextBytes).hex().toCharArray()
    val store = KeyStore.getInstance("PKCS12").apply {
      load(null)
      setKeyEntry("foxlight", pair.private, password, arrayOf(certificate))
    }
    val managers = KeyManagerFactory.getInstance(KeyManagerFactory.getDefaultAlgorithm()).apply { init(store, password) }.keyManagers
    password.fill('\u0000')
    return SSLContext.getInstance("TLS").apply { init(managers, null, random) } to certificate
  }

  companion object {
    private const val MAX_FILES = 150_000
    private const val MAX_METADATA = 8 * 1024 * 1024
    private const val HOTSPOT_PORT = 39744
    private val TERMINAL = setOf("complete", "failed", "cancelled")
    private val PIN = Regex("[0-9]{8}")
    private val INVITE = Regex("""FOX1-((?:\d{1,3}\.){3}\d{1,3})-(\d{1,5})-([a-f0-9]{48})-([a-f0-9]{64})""")
    private val FILE = Regex("""\d+_\d+(?:\.\d+)?_(?:sub|dub)/(?:master\.m3u8|video\.m3u8|audio\.m3u8|[av]/(?:init\.mp4|\d+\.(?:ts|m4s))|subs/\d+\.txt)""")
    private fun safeFile(root: File, name: String): File {
      if (!FILE.matches(name)) throw IOException("Unexpected file in transfer.")
      return File(root, name).canonicalFile.also {
        if (!it.path.startsWith(root.canonicalPath + File.separator)) throw IOException("Invalid transfer location.")
      }
    }
    private fun digest(cert: Certificate) = MessageDigest.getInstance("SHA-256").digest(cert.encoded)
    private fun ByteArray.hex() = joinToString("") { "%02x".format(it) }
  }
}
