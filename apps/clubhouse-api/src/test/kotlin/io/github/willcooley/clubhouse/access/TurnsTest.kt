package io.github.willcooley.clubhouse.access

import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.Timeout
import org.junit.jupiter.api.assertThrows
import java.time.Duration
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference
import kotlin.concurrent.thread
import kotlin.time.Duration.Companion.seconds
import kotlin.time.measureTime
import kotlin.time.toKotlinDuration

/** So long that nothing in a test waits it out. */
private val LONG_WAIT: Duration = Duration.ofMinutes(2)

private val SHORT_WAIT: Duration = Duration.ofMillis(200)

/** Far less than [LONG_WAIT], and far more than a refusal without a wait takes on a machine busy with others. */
private val AT_ONCE = 20.seconds

/** How long a thread of a test may take to get where the test wants it. */
private const val SECONDS_FOR_A_THREAD = 30L

/** Longer than any wait above but [LONG_WAIT], so that a wait without a limit fails a test and does not hold up the run. */
private const val SECONDS_FOR_A_TEST = 60L

/** Every queue here lets one work and one wait. */
@Timeout(SECONDS_FOR_A_TEST)
class TurnsTest {
    /** Work in a turn of its own thread, which goes on until it is told to end. */
    private class Work(
        turns: Turns,
    ) {
        private val begun = CountDownLatch(1)
        private val mayEnd = CountDownLatch(1)
        private val worker =
            thread {
                turns.inTurn {
                    begun.countDown()
                    mayEnd.await()
                }
            }

        init {
            check(begun.await(SECONDS_FOR_A_THREAD, TimeUnit.SECONDS)) { "The work got no turn." }
        }

        fun end() {
            mayEnd.countDown()
            worker.join()
        }
    }

    /** Somebody who waits for a turn in a thread of their own, and what they got. */
    private class Waiting(
        turns: Turns,
    ) {
        private val got = AtomicReference<String>()
        private val waiter =
            thread {
                got.set(
                    try {
                        turns.inTurn { "a turn" }
                    } catch (_: NoTurnToHash) {
                        "no turn"
                    },
                )
            }

        init {
            val deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(SECONDS_FOR_A_THREAD)
            while (waiter.state != Thread.State.TIMED_WAITING) {
                check(waiter.isAlive && System.nanoTime() < deadline) { "Nobody waits: ${waiter.state}, ${got.get()}." }
                Thread.onSpinWait()
            }
        }

        fun got(): String {
            waiter.join()
            return got.get()
        }
    }

    private val works = mutableListOf<Work>()

    private fun workIn(turns: Turns): Work = Work(turns).also { works += it }

    @AfterEach
    fun endAllWork() {
        works.forEach { it.end() }
    }

    @Test
    fun `refuses at once whoever comes while one works and one waits, however often they come`() {
        // Arrange
        val turns = Turns(atOnce = 1, mostWaiting = 1, longestWait = LONG_WAIT)
        workIn(turns)
        Waiting(turns)
        var turnsGiven = 0

        // Act
        val took = measureTime { repeat(3) { assertThrows<NoTurnToHash> { turns.inTurn { turnsGiven += 1 } } } }

        // Assert
        assertEquals(0, turnsGiven)
        assertEquals(true, took < AT_ONCE, "Three refusals took $took.")
    }

    @Test
    fun `refuses one who waits once the longest wait is over, and not before`() {
        // Arrange
        val turns = Turns(atOnce = 1, mostWaiting = 1, longestWait = SHORT_WAIT)
        workIn(turns)
        var turnsGiven = 0

        // Act
        val took = measureTime { assertThrows<NoTurnToHash> { turns.inTurn { turnsGiven += 1 } } }

        // Assert
        assertEquals(0, turnsGiven)
        assertEquals(true, took >= SHORT_WAIT.toKotlinDuration(), "The refusal came after $took.")
        assertEquals(true, took < AT_ONCE, "The refusal came after $took.")
    }

    @Test
    fun `gives one who waits their turn when the work before them ends`() {
        // Arrange
        val turns = Turns(atOnce = 1, mostWaiting = 1, longestWait = LONG_WAIT)
        val work = workIn(turns)
        val waiting = Waiting(turns)

        // Act
        work.end()

        // Assert
        assertEquals("a turn", waiting.got())
    }

    @Test
    fun `has room for one to work and one to wait again after a wait that ran out and after work that failed`() {
        // Arrange
        val turns = Turns(atOnce = 1, mostWaiting = 1, longestWait = SHORT_WAIT)
        val before = workIn(turns)
        assertThrows<NoTurnToHash> { turns.inTurn { } }
        before.end()
        assertThrows<IllegalArgumentException> { turns.inTurn { throw IllegalArgumentException("The work failed.") } }
        val work = workIn(turns)

        // Act
        val took = measureTime { assertThrows<NoTurnToHash> { turns.inTurn { } } }

        // Assert
        assertEquals(true, took >= SHORT_WAIT.toKotlinDuration(), "There was no room to wait: refused after $took.")
        work.end()
        assertEquals("a turn", turns.inTurn { "a turn" })
    }
}
