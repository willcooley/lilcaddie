package io.github.willcooley.clubhouse.record

import io.github.willcooley.clubhouse.testing.MOST_EVENTS
import io.github.willcooley.clubhouse.testing.MadeEvent
import io.github.willcooley.clubhouse.testing.RunningServerTest
import io.github.willcooley.clubhouse.testing.eventsOfRun
import io.github.willcooley.clubhouse.testing.madeRecord
import io.github.willcooley.clubhouse.testing.mostEventsEndingFor
import io.github.willcooley.clubhouse.testing.seal
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

class RecordsOnARunningServerTest : RunningServerTest() {
    /** A run of 20,001 events: the 20,000 of [mostEventsEndingFor] with one more phase entered before it completes. */
    private fun oneEventTooMany(): List<MadeEvent> =
        mostEventsEndingFor("Done").dropLast(1) +
            MadeEvent(MOST_EVENTS, "phase.entered", mapOf("index" to MOST_EVENTS, "phase" to "build", "tree" to mapOf("dirty" to listOf("a.ts", "b.ts"), "head" to "abc"))) +
            MadeEvent(MOST_EVENTS + 1, "run.completed", mapOf("reason" to "Done"))

    @Test
    fun `takes a record of exactly 20,000 events from a linked checkout`() {
        // Arrange
        val linked = linkedOverSocket()
        val record = linked.checkout.seal(madeRecord("full", mostEventsEndingFor("Done")))

        // Act
        val answer = sendOverSocket(linked, record)

        // Assert
        assertEquals(200 to "verified", answer.statusCode() to json(answer.body()).required("mark").stringValue())
    }

    @Test
    fun `refuses a record of 20,001 events with 413`() {
        // Arrange
        val linked = linkedOverSocket()
        val record = linked.checkout.seal(madeRecord("full", oneEventTooMany()))

        // Act
        val answer = sendOverSocket(linked, record)

        // Assert
        assertEquals(413, answer.statusCode())
    }

    @Test
    fun `holds no run from a refused record of 20,001 events`() {
        // Arrange
        val linked = linkedOverSocket()
        val record = linked.checkout.seal(madeRecord("full", oneEventTooMany()))

        // Act
        sendOverSocket(linked, record)

        // Assert
        assertEquals(0, readOverSocket("/api/checkouts/${linked.id}/runs").required("runs").size())
    }

    @Test
    fun `refuses with 409 a later record that does not continue the one held`() {
        // Arrange
        val linked = linkedOverSocket()
        sendOverSocket(linked, linked.checkout.seal(madeRecord("full")))
        val another = eventsOfRun().take(2) + MadeEvent(3, "run.failed", mapOf("reason" to "Another"))

        // Act
        val answer = sendOverSocket(linked, linked.checkout.seal(madeRecord("full", another, "failed")))

        // Assert
        assertEquals(409, answer.statusCode())
    }

    @Test
    fun `keeps the record it held unchanged after refusing one that does not continue`() {
        // Arrange
        val linked = linkedOverSocket()
        sendOverSocket(linked, linked.checkout.seal(madeRecord("full")))
        val held = readOverSocket("/api/checkouts/${linked.id}/runs/r_1")
        val another = eventsOfRun().take(2) + MadeEvent(3, "run.failed", mapOf("reason" to "Another"))

        // Act
        sendOverSocket(linked, linked.checkout.seal(madeRecord("full", another, "failed")))

        // Assert
        assertEquals(held, readOverSocket("/api/checkouts/${linked.id}/runs/r_1"))
    }
}
