package io.github.willcooley.clubhouse.access

import io.github.willcooley.clubhouse.http.Refusal
import org.springframework.http.HttpStatus
import java.time.Duration
import java.util.concurrent.Semaphore
import java.util.concurrent.TimeUnit

/** The answer to a request whose password had no turn to be hashed. */
val BUSY_WITH_SIGN_INS =
    Refusal(HttpStatus.SERVICE_UNAVAILABLE, "The server is busy with other sign-ins. Try again in a moment.")

/**
 * Says that a password was neither hashed nor compared, as too many waited already or it had no turn in time. It is
 * answered [BUSY_WITH_SIGN_INS].
 */
class NoTurnToHash(
    cause: InterruptedException? = null,
) : RuntimeException(BUSY_WITH_SIGN_INS.reason, cause)

/** Lets [atOnce] hash at the same time, and [mostWaiting] more wait for a turn, each for up to [longestWait]. */
internal class Turns(
    atOnce: Int,
    mostWaiting: Int,
    private val longestWait: Duration,
) {
    /** Fair: whoever has waited longest is next. */
    private val turns = Semaphore(atOnce, true)

    /** One for each that hashes or waits to. */
    private val places = Semaphore(atOnce + mostWaiting)

    /** What `work` gives, once it has a turn. Throws [NoTurnToHash], with `work` not begun, where it gets none. */
    fun <T> inTurn(work: () -> T): T {
        if (!places.tryAcquire()) throw NoTurnToHash()
        try {
            return onceItsTurn(work)
        } finally {
            places.release()
        }
    }

    private fun <T> onceItsTurn(work: () -> T): T {
        val hasTurn =
            try {
                turns.tryAcquire(longestWait.toMillis(), TimeUnit.MILLISECONDS)
            } catch (interrupted: InterruptedException) {
                Thread.currentThread().interrupt()
                throw NoTurnToHash(interrupted)
            }
        if (!hasTurn) throw NoTurnToHash()
        try {
            return work()
        } finally {
            turns.release()
        }
    }
}
