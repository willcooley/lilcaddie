package io.github.willcooley.clubhouse.record

import io.github.willcooley.clubhouse.testing.MadeEvent
import io.github.willcooley.clubhouse.testing.TestCheckout
import io.github.willcooley.clubhouse.testing.eventsIn
import io.github.willcooley.clubhouse.testing.eventsOfRun
import io.github.willcooley.clubhouse.testing.madeRecord
import io.github.willcooley.clubhouse.testing.plainJson
import io.github.willcooley.clubhouse.testing.runIn
import io.github.willcooley.clubhouse.testing.seal
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.CsvSource
import org.junit.jupiter.params.provider.ValueSource

class RecordCheckTest {
    private val checkout = TestCheckout()

    private fun check(
        text: String,
        key: String = checkout.key,
    ): Mark = checkRecord(readRecord(text.toByteArray()), key)

    private fun refusalOf(
        text: String,
        key: String = checkout.key,
    ): Pair<Int, Long?> = assertThrows<RecordRefused> { check(text, key) }.let { it.status to it.event }

    @ParameterizedTest
    @CsvSource("full,VERIFIED", "results,SIGNED")
    fun `marks a record that agrees by its level`(
        level: String,
        mark: Mark,
    ) {
        // Arrange
        val text = checkout.seal(madeRecord(level))

        // Act
        val given = check(text)

        // Assert
        assertEquals(mark, given)
    }

    @ParameterizedTest
    @ValueSource(strings = ["full", "results"])
    fun `names the event that was changed`(level: String) {
        // Arrange
        val record = madeRecord(level)
        val events = eventsIn(record).map { if (it["seq"] == 4) it + ("actor" to "cli:someone") else it }

        // Act
        val refusal = refusalOf(checkout.seal(record + ("events" to events)))

        // Assert
        assertEquals(422 to 4L, refusal)
    }

    @ParameterizedTest
    @CsvSource("full,2,4", "full,4,5", "results,2,4", "results,4,5")
    fun `names the event after one that was removed`(
        level: String,
        removed: Int,
        named: Long,
    ) {
        // Arrange
        val record = madeRecord(level)
        val events = eventsIn(record).filter { it["seq"] != removed }

        // Act
        val refusal = refusalOf(checkout.seal(record + ("events" to events)))

        // Assert
        assertEquals(422 to named, refusal)
    }

    @ParameterizedTest
    @ValueSource(strings = ["full", "results"])
    fun `names the first event out of order`(level: String) {
        // Arrange
        val record = madeRecord(level)
        val (first, second, third, fourth) = eventsIn(record)

        // Act
        val refusal = refusalOf(checkout.seal(record + ("events" to listOf(first, third, second, fourth))))

        // Assert
        assertEquals(422 to 4L, refusal)
    }

    @Test
    fun `refuses a break that is not named, one named wider than it is and one where there is none`() {
        // Arrange
        val record = madeRecord("results")
        val wrong =
            listOf(
                emptyList(),
                listOf(mapOf("from" to 2, "to" to 3)),
                listOf(mapOf("from" to 3, "to" to 3), mapOf("from" to 4, "to" to 4)),
            )

        // Act
        val statuses = wrong.map { refusalOf(checkout.seal(record + ("withheld" to it))).first }

        // Assert
        assertEquals(listOf(422, 422, 422), statuses)
    }

    @ParameterizedTest
    @CsvSource("status,failed", "loop,other", "loopHash,def", "goal,Another goal", "id,r_2", "startedAt,2026-03-01T10:00:00.001Z", "startedAt,2026-03-01T09:58:59.999Z")
    fun `refuses a run its events do not give`(
        field: String,
        value: String,
    ) {
        // Arrange
        val record = madeRecord("full")
        val run = runIn(record) + (field to value)

        // Act
        val refusal = refusalOf(checkout.seal(record + ("run" to run)))

        // Assert
        assertEquals(422, refusal.first)
    }

    @ParameterizedTest
    @ValueSource(strings = ["active", "paused", "escalated", "completed", "failed", "aborted"])
    fun `accepts a run in each state whose last event gives that state`(state: String) {
        // Arrange: a pause first, so that the start alone cannot give the state looked for
        val events =
            eventsOfRun().dropLast(1) +
                MadeEvent(5, "run.paused", mapOf("reason" to "Waiting")) +
                MadeEvent(6, "run.$state", mapOf("reason" to "Done"))
        val text = checkout.seal(madeRecord("full", events, status = state))

        // Act
        val mark = check(text)

        // Assert
        assertEquals(Mark.VERIFIED, mark)
    }

    @Test
    fun `accepts a start 60 seconds before the first event`() {
        // Arrange
        val record = madeRecord("full")
        val run = runIn(record) + ("startedAt" to "2026-03-01T09:59:00.000Z")

        // Act
        val mark = check(checkout.seal(record + ("run" to run)))

        // Assert
        assertEquals(Mark.VERIFIED, mark)
    }

    @Test
    fun `refuses a seal that is missing, another checkout's or made over something else`() {
        // Arrange
        val record = madeRecord("full")
        val other = TestCheckout()
        val misused = checkout.sign("""{"digest":"${"0".repeat(64)}","type":"lilcaddie.record/1"}""")
        val texts =
            listOf(
                plainJson(record),
                other.seal(record),
                plainJson(record + ("seal" to mapOf("key" to checkout.key, "value" to misused))),
            )

        // Act
        val statuses = texts.map { refusalOf(it).first }

        // Assert
        assertEquals(listOf(403, 403, 403), statuses)
    }

    @Test
    fun `refuses an event of another run`() {
        // Arrange
        val events = eventsOfRun().map { if (it.seq == 4) it.copy(runId = "r_2") else it }

        // Act
        val refusal = refusalOf(checkout.seal(madeRecord("full", events)))

        // Assert
        assertEquals(422 to 4L, refusal)
    }
}
