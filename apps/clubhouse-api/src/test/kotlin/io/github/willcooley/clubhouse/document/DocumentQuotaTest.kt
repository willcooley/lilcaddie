package io.github.willcooley.clubhouse.document

import io.github.willcooley.clubhouse.testing.ServerTest
import io.github.willcooley.clubhouse.testing.documentsKept
import io.github.willcooley.clubhouse.testing.eventsOfRun
import io.github.willcooley.clubhouse.testing.linkedWithARun
import io.github.willcooley.clubhouse.testing.madeRecord
import io.github.willcooley.clubhouse.testing.madeSet
import io.github.willcooley.clubhouse.testing.padded
import io.github.willcooley.clubhouse.testing.plainJson
import io.github.willcooley.clubhouse.testing.seal
import io.github.willcooley.clubhouse.testing.sendDocuments
import io.github.willcooley.clubhouse.testing.storedBytes
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.boot.test.context.SpringBootTest

private const val SPEC = "docs/features/export/spec.md"

/** What a checkout may store here, records and documents together: 10 KiB. */
private const val QUOTA = 10_240

@SpringBootTest(properties = ["clubhouse.checkout-quota=10KB"])
class DocumentQuotaTest : ServerTest() {
    /** A set of one document, of exactly [size] bytes. */
    private fun setOfSize(size: Int): String = padded(size) { plainJson(madeSet(listOf(SPEC to it))) }.decodeToString()

    @Test
    fun `takes a set that fills the checkout's quota to the byte, and refuses one a byte larger as it refuses such a record, keeping the first`() {
        // Arrange
        val linked = linkedWithARun()
        val room = QUOTA - storedBytes(linked).toInt()

        // Act
        val answers = listOf(room, room + 1).map { sendDocuments(linked, setOfSize(it)) }

        // Assert
        assertEquals(listOf(200, 403), answers.map { it.status })
        assertEquals("over-quota", json(answers[1].contentAsString).required("code").stringValue())
        assertEquals(QUOTA.toLong(), storedBytes(linked))
        assertEquals(1, documentsKept().size)
        assertEquals(room.toLong(), database.sql("select bytes from document_sets").query(Long::class.java).single())
    }

    @Test
    fun `refuses a record for which the checkout's documents leave no room`() {
        // Arrange
        val linked = linkedWithARun()
        sendDocuments(linked, setOfSize(QUOTA - storedBytes(linked).toInt()))

        // Act
        val answer = send(linked, linked.checkout.seal(madeRecord("full", eventsOfRun("r_2"))))

        // Assert
        assertEquals(403 to "over-quota", answer.status to json(answer.contentAsString).required("code").stringValue())
        assertEquals(1, runsOf(linked).required("runs").size())
    }
}
