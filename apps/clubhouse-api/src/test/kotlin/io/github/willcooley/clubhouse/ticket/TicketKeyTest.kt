package io.github.willcooley.clubhouse.ticket

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

/** A ticket's key: `T-` and its number. */
class TicketKeyTest {
    @Test
    fun `writes a ticket's number as its key, T- and the number`() {
        // Arrange
        val numbers = listOf(1L, 12L, 5_000L, 999_999_999L)

        // Act
        val keys = numbers.map { keyOf(it) }

        // Assert
        assertEquals(listOf("T-1", "T-12", "T-5000", "T-999999999"), keys)
    }

    @Test
    fun `reads the number of a key`() {
        // Arrange
        val keys = listOf("T-1", "T-12", "T-5000", "T-999999999")

        // Act
        val numbers = keys.map { numberIn(it) }

        // Assert
        assertEquals(listOf<Long?>(1L, 12L, 5_000L, 999_999_999L), numbers)
    }

    @Test
    fun `reads no number from a text of another form`() {
        // Arrange
        // No number, zero, a leading zero, a small letter, no letter, a sign, a fraction, spaces around it, a digit of
        // another script, and a number no storage counts to.
        val texts = listOf("", "T-", "T-0", "T-01", "t-1", "1", "T1", "T--1", "T-+1", "T-1.0", " T-1", "T-1 ", "T-1\n", "T-\u0967", "T-99999999999999999999")

        // Act
        val numbers = texts.map { numberIn(it) }

        // Assert
        assertEquals(List<Long?>(15) { null }, numbers)
    }

    @Test
    fun `reads no number from a key whose number is past 999,999,999, the highest a key holds`() {
        // Arrange
        // One past the highest, ten digits of nines, and the highest number the storage counts to.
        val texts = listOf("T-1000000000", "T-9999999999", "T-9223372036854775807")

        // Act
        val numbers = texts.map { numberIn(it) }

        // Assert
        assertEquals(listOf<Long?>(null, null, null), numbers)
    }
}
