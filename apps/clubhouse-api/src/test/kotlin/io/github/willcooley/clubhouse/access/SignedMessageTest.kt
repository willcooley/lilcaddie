package io.github.willcooley.clubhouse.access

import io.github.willcooley.clubhouse.testing.TestCheckout
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

class SignedMessageTest {
    private val checkout = TestCheckout()
    private val message = """{"type":"lilcaddie.link/1"}"""

    @Test
    fun `holds for the key that signed it`() {
        // Arrange
        val signature = checkout.sign(message)

        // Act
        val holds = isSignedBy(message, signature, checkout.key)

        // Assert
        assertEquals(true, holds)
    }

    @Test
    fun `does not hold for another key, another message or a signature that is none`() {
        // Arrange
        val signature = checkout.sign(message)
        val attempts =
            listOf(
                Triple(message, signature, TestCheckout().key),
                Triple("$message ", signature, checkout.key),
                Triple(message, "", checkout.key),
                Triple(message, "not base64url!", checkout.key),
                Triple(message, "$signature=", checkout.key),
                Triple(message, signature, "MCow"),
            )

        // Act
        val answers = attempts.map { (said, by, key) -> isSignedBy(said, by, key) }

        // Assert
        assertEquals(List(6) { false }, answers)
    }
}
