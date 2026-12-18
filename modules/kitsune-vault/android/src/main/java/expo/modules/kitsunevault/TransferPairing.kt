package expo.modules.kitsunevault

import java.io.DataInputStream
import java.io.DataOutputStream
import java.io.IOException
import java.math.BigInteger
import java.security.MessageDigest
import java.security.SecureRandom
import java.security.cert.Certificate
import org.bouncycastle.crypto.agreement.jpake.JPAKEParticipant
import org.bouncycastle.crypto.agreement.jpake.JPAKEPrimeOrderGroups
import org.bouncycastle.crypto.agreement.jpake.JPAKERound1Payload
import org.bouncycastle.crypto.agreement.jpake.JPAKERound2Payload
import org.bouncycastle.crypto.agreement.jpake.JPAKERound3Payload
import org.bouncycastle.crypto.digests.SHA256Digest

/** Verifies the PIN on both phones and binds that proof to this TLS certificate. */
internal object TransferPairing {
  fun authenticate(
    input: DataInputStream,
    output: DataOutputStream,
    pin: String,
    certificate: Certificate,
    sending: Boolean,
  ) {
    val fingerprint = MessageDigest.getInstance("SHA-256").digest(certificate.encoded)
    val password = (pin + fingerprint.joinToString("") { "%02x".format(it) }).toCharArray()
    val id = if (sending) "foxlight-sender" else "foxlight-receiver"
    val peer = if (sending) "foxlight-receiver" else "foxlight-sender"
    val participant = JPAKEParticipant(id, password, JPAKEPrimeOrderGroups.NIST_3072, SHA256Digest(), SecureRandom())
    password.fill('\u0000')
    val first = participant.createRound1PayloadToSend()
    output.writeInt(0x464F5832) // FOX2
    output.number(first.gx1)
    output.number(first.gx2)
    output.proof(first.knowledgeProofForX1)
    output.proof(first.knowledgeProofForX2)
    output.flush()
    if (input.readInt() != 0x464F5832) throw IOException("The other phone needs the latest Foxlight APK.")
    participant.validateRound1PayloadReceived(JPAKERound1Payload(peer, input.number(), input.number(), input.proof(), input.proof()))

    val second = participant.createRound2PayloadToSend()
    output.number(second.a)
    output.proof(second.knowledgeProofForX2s)
    output.flush()
    participant.validateRound2PayloadReceived(JPAKERound2Payload(peer, input.number(), input.proof()))

    val material = participant.calculateKeyingMaterial()
    output.number(participant.createRound3PayloadToSend(material).macTag)
    output.flush()
    participant.validateRound3PayloadReceived(JPAKERound3Payload(peer, input.number()), material)
  }

  private fun DataOutputStream.number(value: BigInteger) {
    val bytes = value.toByteArray()
    writeShort(bytes.size)
    write(bytes)
  }

  private fun DataInputStream.number(): BigInteger {
    val length = readUnsignedShort()
    if (length !in 1..385) throw IOException("Invalid Foxlight pairing message.")
    return BigInteger(ByteArray(length).also(::readFully))
  }

  private fun DataOutputStream.proof(values: Array<BigInteger>) {
    values.forEach { number(it) }
  }

  private fun DataInputStream.proof() = arrayOf(number(), number())
}
