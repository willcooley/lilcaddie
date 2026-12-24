package io.github.willcooley.clubhouse.access

import io.github.willcooley.clubhouse.testing.READER
import io.github.willcooley.clubhouse.testing.RunningServerTest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.boot.test.context.SpringBootTest
import java.time.Duration

/** How long one of the two callers goes without a request between two of the other's: well within the limit. */
private val BETWEEN_REQUESTS: Duration = Duration.ofSeconds(10)

/** 70 seconds in all, past the limit of 60 by more than the whole second Tomcat counts a session's idle time in. */
private const val REQUESTS_WHILE_WAITING = 7

/**
 * Over a real port, whose sessions Tomcat keeps and ends by its own clock. One minute is the shortest limit the
 * server honours: Spring Boot gives Tomcat the limit in whole minutes, and no fewer than one.
 */
@SpringBootTest(
    webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
    properties = ["server.servlet.session.timeout=1m"],
)
class IdleSessionOnARunningServerTest : RunningServerTest() {
    @Test
    fun `refuses with 401 a signed-in person's request made after the session limit has passed without one`() {
        // Arrange
        val idle = signedInOverSocket(READER)
        val busy = signedInOverSocket(READER)
        val before = exchange(idle, "/api/checkouts").statusCode()
        val meanwhile =
            List(REQUESTS_WHILE_WAITING) {
                Thread.sleep(BETWEEN_REQUESTS)
                exchange(busy, "/api/checkouts").statusCode()
            }

        // Act
        val after = exchange(idle, "/api/checkouts").statusCode()

        // Assert
        assertEquals(200, before)
        assertEquals(List(REQUESTS_WHILE_WAITING) { 200 }, meanwhile)
        assertEquals(401, after)
    }
}
