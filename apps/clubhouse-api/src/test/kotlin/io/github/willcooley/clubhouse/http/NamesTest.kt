package io.github.willcooley.clubhouse.http

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

class NamesTest {
    @Test
    fun `takes a name of 1 to 200 characters that a reader sees whole, and no other`() {
        // Arrange
        val names = listOf("shop", "my shop", "café", "a".repeat(200))
        val others = listOf("", "   ", "a".repeat(201), "a\u0000b", "a\nb", "a​b", "a b", "a\uD800b")

        // Act
        val taken = (names + others).map(::isName)

        // Assert
        assertEquals(List(names.size) { true } + List(others.size) { false }, taken)
    }
}
