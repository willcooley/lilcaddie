package io.github.willcooley.clubhouse.access

import io.github.willcooley.clubhouse.testing.A_PASSWORD
import io.github.willcooley.clubhouse.testing.WRONG_PASSWORD
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import java.util.concurrent.Callable
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import kotlin.time.Duration
import kotlin.time.Duration.Companion.seconds
import kotlin.time.measureTime
import kotlin.time.measureTimedValue

/** Far less than the 5 seconds a password waits for its turn, and far more than a refusal without a wait takes. */
private val AT_ONCE = 2.seconds

/** How long the threads of a test may take to start, and then to end, on a machine busy with others. */
private const val MINUTES_FOR_THREADS = 2L

class PasswordHashTest {
    private val passwords = PasswordHash()

    /** The hash made, or null where there was no turn for it, and how long the call took. */
    private fun timedHash(): Pair<String?, Duration> {
        val (hash, took) =
            measureTimedValue {
                try {
                    passwords.hashOf(A_PASSWORD)
                } catch (_: NoTurnToHash) {
                    null
                }
            }
        return hash to took
    }

    /** What [ask] gives each of [number] threads that call it at the same moment. None is left running, whatever fails. */
    private fun <T> onThreadsAtOnce(
        number: Int,
        ask: () -> T,
    ): List<T> {
        val ready = CountDownLatch(number)
        val start = CountDownLatch(1)
        // Of the system's own kind: a virtual thread that hashes would keep the others from running where processors are few.
        val threads = Executors.newFixedThreadPool(number)
        try {
            val asked =
                List(number) {
                    threads.submit(
                        Callable {
                            ready.countDown()
                            start.await()
                            ask()
                        },
                    )
                }
            check(ready.await(MINUTES_FOR_THREADS, TimeUnit.MINUTES)) { "The threads did not all start." }
            start.countDown()
            return asked.map { it.get(MINUTES_FOR_THREADS, TimeUnit.MINUTES) }
        } finally {
            threads.shutdownNow()
        }
    }

    @Test
    fun `refuses to compare a password with a hash made another way, saying what to do and nothing of the hash`() {
        // Arrange
        val kept = passwords.hashOf(A_PASSWORD).replace("{pbkdf2-sha256-600000}", "{pbkdf2-sha256-600001}")

        // Act
        val failure = assertThrows<IllegalStateException> { passwords.matches(A_PASSWORD, kept) }

        // Assert
        assertEquals(true, kept.startsWith("{pbkdf2-sha256-600001}"))
        assertEquals(
            "A kept password hash does not begin with {pbkdf2-sha256-600000}, so this version of the server cannot compare it. " +
                "Run the version that made it, or give the person a new setup link.",
            failure.message,
        )
    }

    @Test
    fun `takes as long to compare an empty password as another wrong one, whether or not there is a hash to compare with`() {
        // Arrange
        val kept = passwords.hashOf(A_PASSWORD)
        val middleTime = { password: String, hash: String? -> List(5) { measureTime { passwords.matches(password, hash) } }.sorted()[2] }
        val another = middleTime(WRONG_PASSWORD, kept)

        // Act
        val empty = listOf(middleTime("", kept), middleTime("", null))

        // Assert
        assertEquals(List(2) { true }, empty.map { it > another / 2 }, "An empty password took $empty, and another $another.")
        assertEquals(listOf(false, false), listOf(kept, null).map { passwords.matches("", it) })
    }

    /**
     * Those that hash take half the processors, and 50 wait. Beside them come 200 to be refused, and 4 more for each that
     * hashes, for the places that become free before the last thread has called.
     */
    @Test
    fun `lets 50 wait for a turn beside those that hash, and refuses the others at once`() {
        // Arrange
        val hashing = maxOf(1, Runtime.getRuntime().availableProcessors() / 2)
        val number = hashing + 50 + 200 + 4 * hashing

        // Act
        val answers = onThreadsAtOnce(number, ::timedHash)

        // Assert
        val refusedAtOnce = answers.count { (hash, took) -> hash == null && took < AT_ONCE }
        assertEquals(true, refusedAtOnce >= 200, "Of $number, $refusedAtOnce were refused at once.")
        assertEquals(true, number - refusedAtOnce >= hashing + 50, "Of $number, $refusedAtOnce were refused at once.")
        assertEquals(true, answers.any { (hash, _) -> hash != null }, "No password was hashed.")
    }
}
