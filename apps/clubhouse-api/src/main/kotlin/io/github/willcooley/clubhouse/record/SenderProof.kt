package io.github.willcooley.clubhouse.record

import io.github.willcooley.clubhouse.access.isSignedBy
import io.github.willcooley.clubhouse.access.sendMessage
import io.github.willcooley.clubhouse.checkout.CheckoutStore
import io.github.willcooley.clubhouse.checkout.ServerAddress
import io.github.willcooley.clubhouse.http.Refusal
import io.github.willcooley.clubhouse.json.objectIn
import io.github.willcooley.clubhouse.json.textIn
import io.github.willcooley.clubhouse.time.parseWrittenTime
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Component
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

/** The one place that decides who sends a record. It needs nothing but the headers. */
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
        val key = checkouts.keyOf(claim.checkout) ?: return Unproven(NOT_LINKED)
        if (!isSignedBy(message, signature, key)) return Unproven(NOT_LINKED)
        return when {
            claim.server != address.text -> RefusedSender(claim.checkout, wrongAddress(address.text))
            Duration.between(claim.time, clock.instant()).abs() > MOST_TIME_OFF -> RefusedSender(claim.checkout, WRONG_TIME)
            else -> Sender(claim.checkout, key, claim.digest, claim.length)
        }
    }

    private fun claimIn(message: String): Claim? {
        val said = json.objectIn(message) ?: return null
        val server = textIn(said, "server") ?: return null
        val checkout = textIn(said, "checkout") ?: return null
        val digest = textIn(said, "digest") ?: return null
        val length = said.get("length")?.takeIf { it.isIntegralNumber && it.canConvertToLong() }?.longValue() ?: return null
        val writtenTime = textIn(said, "time") ?: return null
        val time = parseWrittenTime(writtenTime) ?: return null
        val isWhole = length >= 0 && message == sendMessage(server, checkout, digest, length, writtenTime)
        return if (isWhole) Claim(server, checkout, digest, length, time) else null
    }
}

/** What a message of sending says, before any of it is known to be true. */
private class Claim(
    val server: String,
    val checkout: String,
    val digest: String,
    val length: Long,
    val time: Instant,
)

private fun decoded(text: String): String? =
    try {
        Base64.getUrlDecoder().decode(text).decodeToString()
    } catch (_: IllegalArgumentException) {
        null
    }
