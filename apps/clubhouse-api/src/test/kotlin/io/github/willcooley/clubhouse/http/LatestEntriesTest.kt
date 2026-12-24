package io.github.willcooley.clubhouse.http

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

class LatestEntriesTest {
    private val entries = LatestEntries<Int>(2)

    @Test
    fun `makes a name that is set again the latest, so that another is forgotten`() {
        // Arrange
        entries["a"] = 1
        entries["b"] = 2
        entries["a"] = 3

        // Act
        entries["c"] = 4

        // Assert
        assertEquals(listOf(3, null, 4), listOf("a", "b", "c").map { entries[it] })
    }

    @Test
    fun `does not make a name later when its value is read`() {
        // Arrange
        entries["a"] = 1
        entries["b"] = 2
        val read = entries["a"]

        // Act
        entries["c"] = 3

        // Assert
        assertEquals(1, read)
        assertEquals(listOf(null, 2, 3), listOf("a", "b", "c").map { entries[it] })
    }

    @Test
    fun `gives the value of a name it is told to forget, and leaves the others`() {
        // Arrange
        entries["a"] = 1
        entries["b"] = 2

        // Act
        val removed = entries.remove("a")

        // Assert
        assertEquals(1, removed)
        assertEquals(listOf(null, 2), listOf("a", "b").map { entries[it] })
    }
}
