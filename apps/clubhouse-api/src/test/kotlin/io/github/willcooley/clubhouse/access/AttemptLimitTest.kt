package io.github.willcooley.clubhouse.access

import io.github.willcooley.clubhouse.testing.TestClock
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import java.time.Duration

private val A_DAY_BACK: Duration = Duration.ofDays(-1)

class AttemptLimitTest {
    private val clock = TestClock()
    private val limit = AttemptLimit(3, clock)

    /** One attempt more for [name], which must be admitted. */
    private fun admitted(name: String): Attempt = limit.admit(name) as Attempt

    private fun wrong(name: String) {
        limit.wrong(admitted(name))
    }

    /** In how many minutes one attempt more for [name] is told to try again; null where it is admitted. */
    private fun minutesHeldOff(name: String): Int? = (limit.admit(name) as? HeldOff)?.minutes

    @Test
    fun `admits a name again that was held off before the clock was set back`() {
        // Arrange
        repeat(3) { wrong("ada") }
        val before = minutesHeldOff("ada")
        clock.pass(A_DAY_BACK)

        // Act
        val after = minutesHeldOff("ada")

        // Assert
        assertEquals(listOf(15, null), listOf(before, after))
    }

    @Test
    fun `does not count wrong attempts made before the clock was set back`() {
        // Arrange
        repeat(2) { wrong("ada") }
        clock.pass(A_DAY_BACK)
        repeat(2) { wrong("ada") }

        // Act
        val third = minutesHeldOff("ada")

        // Assert
        assertEquals(null, third)
    }

    @Test
    fun `still holds off a name after 10,000 others whose only attempt was taken back`() {
        // Arrange
        repeat(3) { wrong("ada") }
        repeat(10_000) { limit.takeBack(admitted("name $it")) }

        // Act
        val minutes = minutesHeldOff("ada")

        // Assert
        assertEquals(15, minutes)
    }

    @Test
    fun `goes on counting the attempts under way for a name when another of them is taken back`() {
        // Arrange
        val attempts = List(3) { admitted("ada") }
        limit.takeBack(attempts[0])
        admitted("ada")

        // Act
        val minutes = minutesHeldOff("ada")

        // Assert
        assertEquals(15, minutes)
    }
}
