package io.github.willcooley.clubhouse.record

import io.github.willcooley.clubhouse.testing.TestClock
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import java.time.Duration

class SendLimitTest {
    private val clock = TestClock()
    private val limit = SendLimit(clock)

    @Test
    fun `allows 60 in a minute and refuses the 61st`() {
        // Arrange
        val first = List(60) { limit.allows("c1") }

        // Act
        val next = limit.allows("c1")

        // Assert
        assertEquals(List(60) { true }, first)
        assertEquals(false, next)
    }

    @Test
    fun `allows a sender again after a minute`() {
        // Arrange
        repeat(61) { limit.allows("c1") }
        clock.pass(Duration.ofSeconds(60))

        // Act
        val allowed = limit.allows("c1")

        // Assert
        assertEquals(true, allowed)
    }

    @Test
    fun `counts each sender apart`() {
        // Arrange
        repeat(61) { limit.allows("c1") }

        // Act
        val allowed = limit.allows("c2")

        // Assert
        assertEquals(true, allowed)
    }

    @Test
    fun `still counts the latest of more than 10,000 senders`() {
        // Arrange
        repeat(10_001) { limit.allows("sender $it") }
        repeat(59) { limit.allows("sender 10000") }

        // Act
        val allowed = limit.allows("sender 10000")

        // Assert
        assertEquals(false, allowed)
    }
}
