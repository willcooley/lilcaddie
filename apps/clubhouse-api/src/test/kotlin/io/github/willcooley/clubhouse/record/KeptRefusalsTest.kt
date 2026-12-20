package io.github.willcooley.clubhouse.record

import io.github.willcooley.clubhouse.testing.Linked
import io.github.willcooley.clubhouse.testing.ServerTest
import io.github.willcooley.clubhouse.testing.madeRecord
import io.github.willcooley.clubhouse.testing.seal
import io.github.willcooley.clubhouse.testing.written
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.mock.web.MockHttpServletResponse
import java.time.Duration

/** The refusals of a proven checkout that are kept and shown on its page. */
class KeptRefusalsTest : ServerTest() {
    private fun field(
        answer: MockHttpServletResponse,
        name: String,
    ): String = json(answer.contentAsString).required(name).stringValue()

    private fun refusalsOf(linked: Linked): List<Pair<String, String>> =
        runsOf(linked).required("refusals").toList().map { it.required("at").stringValue() to it.required("reason").stringValue() }

    @Test
    fun `refuses a message signed more than 5 minutes from the server's time with the code wrong-time`() {
        // Arrange
        val linked = linked()
        val body = linked.checkout.seal(madeRecord("full"))

        // Act
        val answer = send(linked, body, time = clock.instant().minusMillis(300_001))

        // Assert
        assertEquals(403 to "wrong-time", answer.status to field(answer, "code"))
    }

    @Test
    fun `keeps a refusal for a wrong time among the checkout's refusals, with the reason it answered`() {
        // Arrange
        val linked = linked()
        val body = linked.checkout.seal(madeRecord("full"))

        // Act
        val answer = send(linked, body, time = clock.instant().plusMillis(300_001))

        // Assert
        assertEquals(403 to "wrong-time", answer.status to field(answer, "code"))
        assertEquals(listOf(written(clock.instant()) to field(answer, "reason")), refusalsOf(linked))
    }

    @Test
    fun `keeps a refusal for another server's address among the checkout's refusals, with the reason it answered`() {
        // Arrange
        val linked = linked()
        val body = linked.checkout.seal(madeRecord("full"))

        // Act
        val answer = send(linked, body, server = "https://elsewhere.example.com")

        // Assert
        assertEquals(403 to "wrong-address", answer.status to field(answer, "code"))
        assertEquals(listOf(written(clock.instant()) to field(answer, "reason")), refusalsOf(linked))
    }

    @Test
    fun `keeps a wrong-address refusal that comes 30 seconds after a wrong-time one of the same checkout, each with its reason`() {
        // Arrange
        val linked = linked()
        val body = linked.checkout.seal(madeRecord("full"))
        val wrongTime = send(linked, body, time = clock.instant().plusMillis(300_001))
        val firstAt = written(clock.instant())
        clock.pass(Duration.ofSeconds(30))

        // Act
        val wrongAddress = send(linked, body, server = "https://elsewhere.example.com")

        // Assert
        assertEquals(listOf("wrong-time", "wrong-address"), listOf(field(wrongTime, "code"), field(wrongAddress, "code")))
        assertEquals(
            listOf(written(clock.instant()) to field(wrongAddress, "reason"), firstAt to field(wrongTime, "reason")),
            refusalsOf(linked),
        )
    }

    @Test
    fun `keeps only the first of two wrong-time refusals of one checkout 30 seconds apart`() {
        // Arrange
        val linked = linked()
        val body = linked.checkout.seal(madeRecord("full"))
        val first = send(linked, body, time = clock.instant().plusMillis(300_001))
        val firstAt = written(clock.instant())
        clock.pass(Duration.ofSeconds(30))

        // Act
        val second = send(linked, body, time = clock.instant().plusMillis(300_001))

        // Assert
        assertEquals(listOf("wrong-time", "wrong-time"), listOf(field(first, "code"), field(second, "code")))
        assertEquals(listOf(firstAt to field(first, "reason")), refusalsOf(linked))
    }
}
