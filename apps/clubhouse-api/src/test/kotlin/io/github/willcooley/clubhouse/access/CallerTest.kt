package io.github.willcooley.clubhouse.access

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import java.time.Instant

private val SIGNED_IN_AT: Instant = Instant.parse("2026-03-01T11:00:00Z")

/** Who a session belongs to: a member is always somebody, whose email address limits what they are shown. */
class CallerTest {
    @Test
    fun `refuses to make a member without an email address`() {
        // Arrange
        val role = Role.MEMBER

        // Act
        val made = runCatching { Caller(role, SIGNED_IN_AT) }

        // Assert
        assertEquals(IllegalArgumentException::class.java, made.exceptionOrNull()?.javaClass)
    }

    @Test
    fun `makes an administrator and a key's caller without an email address, who see everything`() {
        // Arrange
        val roles = listOf(Role.ADMINISTRATOR, Role.READER)

        // Act
        val made = roles.map { Caller(it, SIGNED_IN_AT) }

        // Assert
        assertEquals(listOf<String?>(null, null), made.map { it.seenBy })
        assertEquals(listOf("the administrator's key", "the reader's key"), made.map { it.who })
    }

    @Test
    fun `limits what a member is shown to their own email address`() {
        // Arrange
        val email = "ada@example.com"

        // Act
        val made = Caller(Role.MEMBER, SIGNED_IN_AT, email, "Ada Example")

        // Assert
        assertEquals("ada@example.com", made.seenBy)
        assertEquals("ada@example.com", made.who)
    }
}
