package io.github.willcooley.clubhouse.record

import io.github.willcooley.clubhouse.testing.Linked
import io.github.willcooley.clubhouse.testing.MadeEvent
import io.github.willcooley.clubhouse.testing.ServerTest
import io.github.willcooley.clubhouse.testing.TestCheckout
import io.github.willcooley.clubhouse.testing.eventsEndingFor
import io.github.willcooley.clubhouse.testing.madeRecord
import io.github.willcooley.clubhouse.testing.padded
import io.github.willcooley.clubhouse.testing.paddingFor
import io.github.willcooley.clubhouse.testing.seal
import io.github.willcooley.clubhouse.testing.written
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.boot.test.context.SpringBootTest

/** A checkout may keep 10 KiB of bodies here: 10,240 bytes. */
@SpringBootTest(properties = ["clubhouse.checkout-quota=10KB"])
class QuotaTest : ServerTest() {
    private fun refusalsOf(linked: Linked): List<Pair<String, String>> =
        runsOf(linked).required("refusals").toList().map { it.required("at").stringValue() to it.required("reason").stringValue() }

    /** The ids of the runs shown, and of the runs whose records the database holds, of this checkout. */
    private fun runsHeld(linked: Linked): Pair<List<String>, List<String>> =
        runsOf(linked).required("runs").toList().map { it.required("id").stringValue() } to
            database
                .sql("select distinct run_id from records where checkout_id = :checkout order by run_id")
                .param("checkout", linked.id)
                .query { row, _ -> row.getString("run_id") }
                .list()

    /** A completed run of this id, sealed, of exactly [size] bytes. */
    private fun runOfSize(
        checkout: TestCheckout,
        runId: String,
        size: Int,
    ): String = padded(size) { checkout.seal(madeRecord("full", eventsEndingFor(it, runId))) }.decodeToString()

    /**
     * Records of one run, each continuing the one before by a phase entered, of exactly the sizes given. Each new event
     * is padded, so that the events before it stay as they were sent.
     */
    private fun growingRun(
        checkout: TestCheckout,
        sizes: List<Int>,
    ): List<String> {
        val events = mutableListOf(MadeEvent(1, "run.started", mapOf("loop" to "ship", "hash" to "abc", "goal" to "Ship it")))
        return sizes.map { size ->
            val seq = events.size + 1
            val entered = { note: String -> MadeEvent(seq, "phase.entered", mapOf("index" to seq, "note" to note, "phase" to "build")) }
            val sealed = { note: String -> checkout.seal(madeRecord("full", events + entered(note), "active")) }
            val body = padded(size, sealed).decodeToString()
            events += entered(paddingFor(size, sealed))
            body
        }
    }

    @Test
    fun `refuses with over-quota a record that would take its checkout past the quota, keeping why and nothing of it`() {
        // Arrange
        val linked = linked()
        val taken = listOf("r_1", "r_2").map { send(linked, runOfSize(linked.checkout, it, 4_000)).status }

        // Act
        val answer = send(linked, runOfSize(linked.checkout, "r_3", 4_000))

        // Assert
        val refusal = json(answer.contentAsString)
        assertEquals(listOf(200, 200), taken)
        assertEquals(403 to "over-quota", answer.status to refusal.get("code")?.stringValue())
        assertEquals(listOf(written(clock.instant()) to refusal.required("reason").stringValue()), refusalsOf(linked))
        assertEquals(listOf("r_2", "r_1") to listOf("r_1", "r_2"), runsHeld(linked))
    }

    @Test
    fun `takes a run sent again and again under the quota, counting each record for what it adds to the one it replaces`() {
        // Arrange
        val linked = linked()
        val bodies = growingRun(linked.checkout, listOf(3_000, 5_000, 7_000, 9_000, 10_000))

        // Act
        val statuses = bodies.map { send(linked, it).status }

        // Assert
        assertEquals(List(5) { 200 }, statuses)
        assertEquals(emptyList<Pair<String, String>>(), refusalsOf(linked))
        assertEquals(listOf("r_1") to listOf("r_1"), runsHeld(linked))
    }

    @Test
    fun `counts the bytes of each checkout apart, so that one near its quota leaves another's records taken`() {
        // Arrange
        val one = linked("one")
        val other = linked("other")
        val filled = send(one, runOfSize(one.checkout, "r_1", 9_000)).status

        // Act
        val answer = send(other, runOfSize(other.checkout, "r_1", 9_000))

        // Assert
        assertEquals(200 to 200, filled to answer.status)
    }
}
