package io.github.willcooley.clubhouse.record

import io.github.willcooley.clubhouse.access.sha256
import io.github.willcooley.clubhouse.http.Refusal
import jakarta.servlet.http.HttpServletRequest
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Component
import java.io.InputStream
import java.time.Duration

/** The bytes of a body put off that are read at a time, to be let go. */
private const val PIECE_LET_GO = 64 * 1024

/** Two refusals for good, told apart by their codes: lilcaddie does not send such a body again, as it does after 503. */
private const val TOO_LARGE_FOR_MEMORY = "too-large-for-memory"
internal const val OVER_QUOTA = "over-quota"

/** Something a checkout sends whole in one body: what a refusal calls it, and how many bytes it may have. */
class SentThing(
    val name: String,
    val most: Int,
)

/** The one place that reads a body a proven sender signed: within a size, the memory for bodies and the longest time. */
@Component
class SignedBodies(
    private val memory: RecordMemory,
    private val uploadTimeout: UploadTimeout,
) {
    /**
     * What `taken` makes of the body, read whole, once its length and digest are those its sender signed; where they
     * are not, `ofAnother` says why it is refused. Throws [RecordRefused] or [NeverFits] for one refused, and [NotNow]
     * for one put off.
     */
    fun <T> taking(
        sender: Sender,
        request: HttpServletRequest,
        thing: SentThing,
        ofAnother: (ByteArray) -> RecordRefused = { notTheSignedBody() },
        taken: (ByteArray) -> T,
    ): T {
        val stated = maxOf(sender.length, request.contentLengthLong)
        if (stated > thing.most) {
            throw refused(HttpStatus.CONTENT_TOO_LARGE, "Too large: a ${thing.name} has at most ${thing.most} bytes.")
        }
        val started = System.nanoTime()
        try {
            return memory.taking(stated, { readAtMost(request.inputStream, stated.toInt(), thing, started) }) { body ->
                if (body.size.toLong() != sender.length || sha256(body) != sender.digest) throw ofAnother(body)
                taken(body)
            }
        } catch (notNow: NotNow) {
            readToTheEnd(request.inputStream, thing.most, started)
            throw notNow
        }
    }

    /**
     * The first `size` bytes there are. Throws [RecordRefused] where there are more, and [NotNow] where they are still
     * arriving the longest time after `started`, a time of [System.nanoTime].
     */
    private fun readAtMost(
        input: InputStream,
        size: Int,
        thing: SentThing,
        started: Long,
    ): ByteArray {
        val longest = uploadTimeout.longest
        val bytes = ByteArray(size)
        var read = 0
        while (read < size) {
            val more = input.read(bytes, read, size - read)
            if (more < 0) return bytes.copyOf(read)
            read += more
            if (isPast(longest, started)) {
                throw NotNow("The ${thing.name} took longer than ${longest.toSeconds()} seconds to arrive. Send it again.")
            }
        }
        if (input.read() >= 0) throw refused(HttpStatus.FORBIDDEN, "The body is longer than its sender signed.")
        return bytes
    }

    /**
     * Reads what is left of a body put off, a piece at a time, and lets it go: Tomcat cuts off the answer to a request
     * that leaves more of its body unread than Tomcat reads itself. Stops after `most` bytes, or the longest time after
     * `started`.
     */
    private fun readToTheEnd(
        input: InputStream,
        most: Int,
        started: Long,
    ) {
        val piece = ByteArray(PIECE_LET_GO)
        var left = most
        while (left > 0 && !isPast(uploadTimeout.longest, started)) {
            val more = input.read(piece, 0, minOf(piece.size, left))
            if (more < 0) return
            left -= more
        }
    }
}

private fun isPast(
    longest: Duration,
    started: Long,
): Boolean = System.nanoTime() - started > longest.toNanos()

internal fun notTheSignedBody() = refused(HttpStatus.FORBIDDEN, "The body is not the one its sender signed.")

internal fun refused(
    status: HttpStatus,
    reason: String,
) = RecordRefused(status.value(), null, reason)

internal fun tooLargeForMemory(neverFits: NeverFits) =
    Refusal(HttpStatus.CONTENT_TOO_LARGE.value(), neverFits.message.orEmpty(), code = TOO_LARGE_FOR_MEMORY)

internal fun answerOfLater(notNow: NotNow) = Refusal(HttpStatus.SERVICE_UNAVAILABLE, notNow.message.orEmpty())
