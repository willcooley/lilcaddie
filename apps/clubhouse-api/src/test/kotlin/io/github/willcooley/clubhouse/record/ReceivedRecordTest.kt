package io.github.willcooley.clubhouse.record

import io.github.willcooley.clubhouse.testing.MadeEvent
import io.github.willcooley.clubhouse.testing.TestCheckout
import io.github.willcooley.clubhouse.testing.eventsIn
import io.github.willcooley.clubhouse.testing.madeRecord
import io.github.willcooley.clubhouse.testing.plainJson
import io.github.willcooley.clubhouse.testing.seal
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.ValueSource

class ReceivedRecordTest {
    private val checkout = TestCheckout()

    private fun statusOf(text: String): Int = assertThrows<RecordRefused> { readRecord(text.toByteArray()) }.status

    @Test
    fun `reads a record as it was made`() {
        // Arrange
        val text = checkout.seal(madeRecord("results"))

        // Act
        val record = readRecord(text.toByteArray())

        // Assert
        assertEquals("r_1", record.run.id)
        assertEquals(listOf(1L, 2L, 4L, 5L), record.events.map { it.seq })
    }

    @ParameterizedTest
    @ValueSource(strings = ["", "not a record", "[]", "{}", "{\"format\":\"lilcaddie.record/2\"}", "{\"format\":"])
    fun `refuses what is not a record with 400`(text: String) {
        // Arrange: the text is given.

        // Act
        val status = statusOf(text)

        // Assert
        assertEquals(400, status)
    }

    @Test
    fun `refuses a field the format does not name, a wrong type and a repeated key with 400`() {
        // Arrange
        val record = madeRecord("results")
        val texts =
            listOf(
                checkout.seal(record + ("extra" to 1)),
                checkout.seal(record + ("events" to "none")),
                checkout.seal(record).replaceFirst("{", "{\"level\":\"full\","),
            )

        // Act
        val statuses = texts.map(::statusOf)

        // Assert
        assertEquals(listOf(400, 400, 400), statuses)
    }

    @Test
    fun `reads a kind of event and a payload field it does not know`() {
        // Arrange
        val events = listOf(MadeEvent(1, "run.started", mapOf("loop" to "ship", "hash" to "abc")), MadeEvent(2, "not.known", mapOf("new" to 1)))
        val text = checkout.seal(madeRecord("results", events, "active"))

        // Act
        val record = readRecord(text.toByteArray())

        // Assert
        assertEquals("not.known", record.events.last().kind)
    }

    @Test
    fun `reads 64 levels and refuses 65`() {
        // Arrange: the record, its events, the event, its payload and a plain value are five levels.
        fun nested(levels: Int): String {
            var value: Any? = 1
            repeat(levels - 5) { value = listOf(value) }
            return checkout.seal(madeRecord("full", listOf(MadeEvent(1, "run.started", mapOf("deep" to value))), "active"))
        }
        val atLimit = readRecord(nested(64).toByteArray()).events.size

        // Act
        val status = statusOf(nested(65))

        // Assert
        assertEquals(1, atLimit)
        assertEquals(400, status)
    }

    @Test
    fun `reads 20,000 events and refuses 20,001 with 413`() {
        // Arrange
        val record = madeRecord("results")
        val one = eventsIn(record).first()

        fun holding(count: Int) = plainJson(record + ("events" to List(count) { one }) + ("seal" to mapOf("key" to "k", "value" to "v")))
        val atLimit = readRecord(holding(20_000).toByteArray()).events.size

        // Act
        val status = statusOf(holding(20_001))

        // Assert
        assertEquals(20_000, atLimit)
        assertEquals(413, status)
    }

    @Test
    fun `judges 32 MiB by its form and refuses one byte more with 413`() {
        // Arrange
        val atLimit = " ".repeat(33_554_432)

        // Act
        val statuses = listOf(atLimit, "$atLimit ").map(::statusOf)

        // Assert
        assertEquals(listOf(400, 413), statuses)
    }
}
