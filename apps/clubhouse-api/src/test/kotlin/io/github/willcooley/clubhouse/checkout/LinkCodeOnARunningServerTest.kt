package io.github.willcooley.clubhouse.checkout

import io.github.willcooley.clubhouse.testing.READER
import io.github.willcooley.clubhouse.testing.RunningServerTest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

class LinkCodeOnARunningServerTest : RunningServerTest() {
    @Test
    fun `refuses a link code to a caller without the administrator key, 401 signed out and 403 with the reader's key`() {
        // Arrange
        val callers = listOf(signedOut(), signedInOverSocket(READER))

        // Act
        val statuses = callers.map { askForCodeOverSocket(it).statusCode() }

        // Assert
        assertEquals(listOf(401, 403), statuses)
    }

    @Test
    fun `stores no link code for a caller without the administrator key`() {
        // Arrange
        val callers = listOf(signedOut(), signedInOverSocket(READER))

        // Act
        callers.forEach(::askForCodeOverSocket)

        // Assert
        assertEquals(0L, database.sql("select count(*) from link_codes").query(Long::class.java).single())
    }
}
