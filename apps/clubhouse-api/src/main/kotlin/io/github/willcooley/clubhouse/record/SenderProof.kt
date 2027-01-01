package io.github.willcooley.clubhouse.record

import io.github.willcooley.clubhouse.access.isSignedBy
import io.github.willcooley.clubhouse.access.readingMessage
import io.github.willcooley.clubhouse.access.sendMessage
import io.github.willcooley.clubhouse.checkout.CheckoutStore
import io.github.willcooley.clubhouse.checkout.ServerAddress
import io.github.willcooley.clubhouse.http.Refusal
import io.github.willcooley.clubhouse.json.objectIn
import io.github.willcooley.clubhouse.json.textIn
import io.github.willcooley.clubhouse.time.parseWrittenTime
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Component
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.util.Base64

const val MESSAGE_HEADER = "Clubhouse-Message"
const val SIGNATURE_HEADER = "Clubhouse-Signature"

/** Both headers together. */
private const val LONGEST_PROOF = 4 * 1024

private val MOST_TIME_OFF: Duration = Duration.ofMinutes(5)

/**
 * One answer to every cause that is not the sender's to put right, so that its words tell nobody which ids are known.
 * The time to answer does tell it: an id that is not known is answered before any signature is verified.
 */
val NOT_LINKED =
    Refusal(
        HttpStatus.FORBIDDEN,
        "This is not signed by a checkout linked to this server. Ask an administrator for a link code, and link it again.",
    )

/** lilcaddie knows these two codes, and keeps the record to send it again once a person put the cause right. */
private fun wrongAddress(server: String) =
    Refusal(
        HttpStatus.FORBIDDEN.value(),
        "This was signed for another server. This one is $server.",
        code = "wrong-address",
    )

private val WRONG_TIME =
    Refusal(
        HttpStatus.FORBIDDEN.value(),
        "This was signed more than ${MOST_TIME_OFF.toMinutes()} minutes from the server's time. " +
            "Check the clock it was signed by.",
        code = "wrong-time",
    )

/** What the headers of a request show of who sends it. */
sealed interface Proof

/** A linked checkout that signed the headers. */
sealed interface Proven : Proof {
    val checkout: String
}

/** A linked checkout, which signed that it sends the body of this digest and length. */
class Sender(
    override val checkout: String,
    val key: String,
    val digest: String,
    val length: Long,
) : Proven

/** A linked checkout whose message is refused for what it says, which is known only once its signature is verified. */
class RefusedSender(
    override val checkout: String,
    val refusal: Refusal,
) : Proven

class Unproven(
    val refusal: Refusal,
) : Proof

/** What a reading of a ticket shows of who asks. */
sealed interface ReadingProof

/** A linked checkout, which signed that it reads the ticket of this key. That the key is one is not known yet. */
class ProvenReading(
    val checkout: String,
    val ticket: String,
) : ReadingProof

class RefusedReading(
    val refusal: Refusal,
) : ReadingProof

/** The one place that decides who sends a record, by its headers alone, and who reads a ticket. */
@Component
class SenderProof(
    private val checkouts: CheckoutStore,
    private val address: ServerAddress,
    private val clock: Clock,
    private val json: JsonMapper,
) {
    fun prove(
        encodedMessage: String?,
        signature: String?,
    ): Proof {
        if (encodedMessage == null || signature == null) return Unproven(NOT_LINKED)
        if (encodedMessage.length + signature.length > LONGEST_PROOF) return Unproven(NOT_LINKED)
        val message = decoded(encodedMessage) ?: return Unproven(NOT_LINKED)
        val claim = claimIn(message) ?: return Unproven(NOT_LINKED)
        val signer = signerOf(message, signature, claim.by) ?: return Unproven(NOT_LINKED)
        if (signer.refusal != null) return RefusedSender(claim.by.checkout, signer.refusal)
        return Sender(claim.by.checkout, signer.key, claim.digest, claim.length)
    }

    fun proveReading(
        message: String,
        signature: String,
    ): ReadingProof {
        val claim = readingIn(message) ?: return RefusedReading(NOT_LINKED)
        val signer = signerOf(message, signature, claim.by) ?: return RefusedReading(NOT_LINKED)
        if (signer.refusal != null) return RefusedReading(signer.refusal)
        return ProvenReading(claim.by.checkout, claim.ticket)
    }

    /** The linked checkout that `by` names; null where there is none, or where `signature` is not its own over `message`. */
    private fun signerOf(
        message: String,
        signature: String,
        by: SignedBy,
    ): Signer? {
        val key = checkouts.keyOf(by.checkout) ?: return null
        if (!isSignedBy(message, signature, key)) return null
        val refusal =
            when {
                by.server != address.text -> wrongAddress(address.text)
                Duration.between(by.time, clock.instant()).abs() > MOST_TIME_OFF -> WRONG_TIME
                else -> null
            }
        return Signer(key, refusal)
    }

    private fun claimIn(message: String): Claim? {
        val said = json.objectIn(message) ?: return null
        val by = signedByIn(said) ?: return null
        val digest = textIn(said, "digest") ?: return null
        val length = said.get("length")?.takeIf { it.isIntegralNumber && it.canConvertToLong() }?.longValue() ?: return null
        val isWhole = length >= 0 && message == sendMessage(by.server, by.checkout, digest, length, by.writtenTime)
        return if (isWhole) Claim(by, digest, length) else null
    }

    private fun readingIn(message: String): ReadingClaim? {
        val said = json.objectIn(message) ?: return null
        val by = signedByIn(said) ?: return null
        val ticket = textIn(said, "ticket") ?: return null
        val isWhole = message == readingMessage(by.server, by.checkout, ticket, by.writtenTime)
        return if (isWhole) ReadingClaim(by, ticket) else null
    }
}

/** Who signed a message, for which server and when, as the message says and before any of it is known to be true. */
private class SignedBy(
    val server: String,
    val checkout: String,
    val writtenTime: String,
    val time: Instant,
)

/** What a message of sending says, before any of it is known to be true. */
private class Claim(
    val by: SignedBy,
    val digest: String,
    val length: Long,
)

/** What a message of a reading says, before any of it is known to be true. */
private class ReadingClaim(
    val by: SignedBy,
    val ticket: String,
)

/** A linked checkout whose signature was verified, with why its message is refused all the same, or null. */
private class Signer(
    val key: String,
    val refusal: Refusal?,
)

private fun signedByIn(said: JsonNode): SignedBy? {
    val server = textIn(said, "server") ?: return null
    val checkout = textIn(said, "checkout") ?: return null
    val writtenTime = textIn(said, "time") ?: return null
    val time = parseWrittenTime(writtenTime) ?: return null
    return SignedBy(server, checkout, writtenTime, time)
}

private fun decoded(text: String): String? =
    try {
        Base64.getUrlDecoder().decode(text).decodeToString()
    } catch (_: IllegalArgumentException) {
        null
    }
