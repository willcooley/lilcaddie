package io.github.willcooley.clubhouse.record

import io.github.willcooley.clubhouse.testing.MadeEvent
import io.github.willcooley.clubhouse.testing.ServerTest
import io.github.willcooley.clubhouse.testing.eventsOfRun
import io.github.willcooley.clubhouse.testing.madeRecord
import io.github.willcooley.clubhouse.testing.seal
import io.github.willcooley.clubhouse.testing.written
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.context.annotation.Import

/** As many marks of JSON as a list of numbers of 20 MB has: far more than any record of the most events. */
private const val MARKS = 10_000_000

/** The memory for records is that of a server with the smallest heap it starts with. */
@Import(SmallestHeap::class)
class NeverFitsTest : ServerTest() {
    @Test
    fun `refuses for good with too-large-for-memory a record that needs more memory than the server can ever give it`() {
        // Arrange
        val linked = linked()
        val numbers = mapOf("loop" to "ship", "hash" to "abc", "goal" to "Ship it", "numbers" to List(MARKS) { 0 })
        val events = listOf(MadeEvent(1, "run.started", numbers)) + eventsOfRun().drop(1)
        val body = linked.checkout.seal(madeRecord("full", events))

        // Act
        val answer = send(linked, body)

        // Assert
        val refusal = json(answer.contentAsString)
        assertEquals(413 to "too-large-for-memory", answer.status to refusal.get("code")?.stringValue())
        val kept = runsOf(linked)
        assertEquals(0, kept.required("runs").size())
        assertEquals(
            listOf(written(clock.instant()) to refusal.required("reason").stringValue()),
            kept.required("refusals").toList().map { it.required("at").stringValue() to it.required("reason").stringValue() },
        )
    }
}
