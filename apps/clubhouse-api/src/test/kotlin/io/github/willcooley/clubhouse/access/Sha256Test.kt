package io.github.willcooley.clubhouse.access

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

class Sha256Test {
    @Test
    fun `gives the SHA-256 of bytes in lower-case hexadecimal`() {
        // Arrange
        val texts = listOf("", "abc")

        // Act
        val digests = texts.map { sha256(it.toByteArray()) }

        // Assert
        assertEquals(
            listOf(
                "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
                "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
            ),
            digests,
        )
    }
}
