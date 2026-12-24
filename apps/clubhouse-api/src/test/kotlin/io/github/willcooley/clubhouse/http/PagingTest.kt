package io.github.willcooley.clubhouse.http

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

class PagingTest {
    @Test
    fun `gives the first 100 of 101 found, and where the next page starts`() {
        // Arrange
        val found = (1..101).toList()

        // Act
        val page = pageOf(found) { "after $it" }

        // Assert
        assertEquals((1..100).toList() to "after 100", page.rows to page.next)
    }

    @Test
    fun `gives no next page where 100 or fewer were found`() {
        // Arrange
        val found = listOf((1..100).toList(), emptyList())

        // Act
        val pages = found.map { pageOf(it) { number -> "after $number" } }

        // Assert
        assertEquals(listOf(100 to null, 0 to null), pages.map { it.rows.size to it.next })
    }
}
