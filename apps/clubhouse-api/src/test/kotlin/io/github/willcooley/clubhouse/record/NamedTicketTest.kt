package io.github.willcooley.clubhouse.record

import io.github.willcooley.clubhouse.testing.MadeEvent
import io.github.willcooley.clubhouse.testing.TestCheckout
import io.github.willcooley.clubhouse.testing.eventsOfRun
import io.github.willcooley.clubhouse.testing.madeRecord
import io.github.willcooley.clubhouse.testing.seal
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

/** The ticket a record's run names: the `ticket` of the payload of its first `run.started`. */
class NamedTicketTest {
    private val started = mapOf("loop" to "ship", "hash" to "abc", "goal" to "Ship it")

    /** The number of the ticket that a record of [events] at [level] names. */
    private fun namedBy(
        events: List<MadeEvent>,
        level: String = "results",
    ): Long? = ticketNamedBy(readRecord(TestCheckout().seal(madeRecord(level, events, "active")).toByteArray()))

    /** The events of a run whose start names [ticket]. */
    private fun naming(ticket: Any?): List<MadeEvent> = listOf(MadeEvent(1, "run.started", started + ("ticket" to ticket))) + eventsOfRun().drop(1)

    @Test
    fun `reads the number of the ticket a run's start names, at the level results as at full`() {
        // Arrange
        val events = naming("T-12")

        // Act
        val named = listOf("results", "full").map { namedBy(events, it) }

        // Assert
        assertEquals(listOf<Long?>(12L, 12L), named)
    }

    @Test
    fun `reads no ticket from a run whose start names none`() {
        // Arrange
        val events = eventsOfRun()

        // Act
        val named = namedBy(events)

        // Assert
        assertEquals(null, named)
    }

    @Test
    fun `reads no ticket where what the start names is no text of the form of a key`() {
        // Arrange
        val tickets = listOf("T-01", "t-12", "12", "T-0", "", 12, null, mapOf("key" to "T-12"), listOf("T-12"))

        // Act
        val named = tickets.map { namedBy(naming(it)) }

        // Assert
        assertEquals(List<Long?>(9) { null }, named)
    }

    @Test
    fun `reads the ticket of the first start of a record, whatever a later event names`() {
        // Arrange
        val events = naming("T-12").take(2) + MadeEvent(3, "run.started", started + ("ticket" to "T-7")) + MadeEvent(4, "phase.entered", mapOf("phase" to "build", "index" to 1, "ticket" to "T-9"))

        // Act
        val named = namedBy(events)

        // Assert
        assertEquals(12L, named)
    }

    @Test
    fun `reads the ticket of the start of a record, whatever an event before it names`() {
        // Arrange
        val events = listOf(MadeEvent(1, "phase.entered", mapOf("phase" to "build", "index" to 1, "ticket" to "T-9")), MadeEvent(2, "run.started", started + ("ticket" to "T-12")))

        // Act
        val named = namedBy(events)

        // Assert
        assertEquals(12L, named)
    }

    @Test
    fun `reads no ticket from a record that holds no start, whatever its events name`() {
        // Arrange
        val events = listOf(MadeEvent(1, "phase.entered", mapOf("phase" to "build", "index" to 1, "ticket" to "T-9")))

        // Act
        val named = namedBy(events)

        // Assert
        assertEquals(null, named)
    }
}
