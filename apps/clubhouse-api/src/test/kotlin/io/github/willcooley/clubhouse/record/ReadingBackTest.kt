package io.github.willcooley.clubhouse.record

import io.github.willcooley.clubhouse.testing.Linked
import io.github.willcooley.clubhouse.testing.MadeEvent
import io.github.willcooley.clubhouse.testing.READER
import io.github.willcooley.clubhouse.testing.ServerTest
import io.github.willcooley.clubhouse.testing.eventsEndingFor
import io.github.willcooley.clubhouse.testing.largestRecord
import io.github.willcooley.clubhouse.testing.mostEventsEndingFor
import io.github.willcooley.clubhouse.testing.written
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.context.annotation.Import
import org.springframework.mock.web.MockHttpServletResponse
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import java.time.Duration

/**
 * The largest records, taken by a server whose memory for records is that of the smallest heap it starts with, are
 * read back by the same server: opening the run and checking it again answer with the mark, and are not put off.
 */
@Import(SmallestHeap::class)
class ReadingBackTest : ServerTest() {
    /** The status and the mark of an answer. */
    private fun marked(answer: MockHttpServletResponse): Pair<Int, String?> =
        answer.status to json(answer.contentAsString).get("mark")?.stringValue()

    /** A record of exactly [MAX_RECORD_BYTES] of these events, sealed by the checkout and taken; an hour passes. */
    private fun taken(
        linked: Linked,
        events: (String) -> List<MadeEvent>,
    ): MockHttpServletResponse {
        val body = largestRecord(linked.checkout, events)
        val answer = send(linked, body.decodeToString())
        clock.pass(Duration.ofHours(1))
        return answer
    }

    @Test
    fun `opens the run of the largest record that is nearly all text at the smallest heap, with its mark`() {
        // Arrange
        val linked = linked()
        val taken = taken(linked, ::eventsEndingFor)

        // Act
        val answer = call(get("/api/checkouts/${linked.id}/runs/r_1"), signedIn(READER))

        // Assert
        assertEquals(200 to "verified", marked(taken))
        assertEquals(200 to "verified", marked(answer))
    }

    @Test
    fun `checks again the largest record that is nearly all text at the smallest heap, with its mark`() {
        // Arrange
        val linked = linked()
        val taken = taken(linked, ::eventsEndingFor)

        // Act
        val answer = call(post("/api/checkouts/${linked.id}/runs/r_1/check"), signedIn(READER))

        // Assert
        assertEquals(200 to "verified", marked(taken))
        assertEquals(200 to "verified", marked(answer))
        assertEquals(written(clock.instant()), json(answer.contentAsString).get("checkedAt")?.stringValue())
    }

    @Test
    fun `opens the run of the largest record of the most events at the smallest heap, with its mark`() {
        // Arrange
        val linked = linked()
        val taken = taken(linked, ::mostEventsEndingFor)

        // Act
        val answer = call(get("/api/checkouts/${linked.id}/runs/r_1"), signedIn(READER))

        // Assert
        assertEquals(200 to "verified", marked(taken))
        assertEquals(200 to "verified", marked(answer))
    }

    @Test
    fun `checks again the largest record of the most events at the smallest heap, with its mark`() {
        // Arrange
        val linked = linked()
        val taken = taken(linked, ::mostEventsEndingFor)

        // Act
        val answer = call(post("/api/checkouts/${linked.id}/runs/r_1/check"), signedIn(READER))

        // Assert
        assertEquals(200 to "verified", marked(taken))
        assertEquals(200 to "verified", marked(answer))
        assertEquals(written(clock.instant()), json(answer.contentAsString).get("checkedAt")?.stringValue())
    }
}
