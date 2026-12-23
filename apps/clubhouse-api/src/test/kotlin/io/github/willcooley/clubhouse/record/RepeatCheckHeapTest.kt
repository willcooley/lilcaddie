package io.github.willcooley.clubhouse.record

import io.github.willcooley.clubhouse.testing.MadeEvent
import io.github.willcooley.clubhouse.testing.TestCheckout
import io.github.willcooley.clubhouse.testing.eventsEndingFor
import io.github.willcooley.clubhouse.testing.holdingRun
import io.github.willcooley.clubhouse.testing.largestRecord
import io.github.willcooley.clubhouse.testing.linkedIn
import io.github.willcooley.clubhouse.testing.migrated
import io.github.willcooley.clubhouse.testing.mostEventsEndingFor
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import org.testcontainers.junit.jupiter.Container
import org.testcontainers.junit.jupiter.Testcontainers
import org.testcontainers.postgresql.PostgreSQLContainer
import java.nio.file.Path

/**
 * The largest records, held by a server of the smallest heap it starts with, are checked again from what is stored, as
 * opening a run does: each in a JVM of its own whose heap is exactly [SMALLEST_HEAP], with G1, as the measures were
 * taken, reading its body from PostgreSQL through the driver the server uses.
 */
@Testcontainers
class RepeatCheckHeapTest {
    @TempDir lateinit var folder: Path

    @Container
    private val postgres = PostgreSQLContainer("postgres:18.7")

    /** Holds a record of exactly [MAX_RECORD_BYTES] of these events, sealed by a checkout, as run `r_1` of `c_1`. */
    private fun held(events: (String) -> List<MadeEvent>) {
        val database = migrated(postgres)
        val checkout = TestCheckout()
        linkedIn(database, "c_1", checkout)
        holdingRun(database, "c_1", largestRecord(checkout, events))
    }

    /**
     * The exit status and the last line [main] in `RepeatCheckInHeap.kt` said, having checked run `r_1` again in the
     * heap, and all it said: what it logs comes before.
     */
    private fun checkedAgainInSmallestHeap(): Pair<Pair<Int, String>, String> {
        val (exit, said) =
            inSmallestHeap(
                folder,
                "io.github.willcooley.clubhouse.record.RepeatCheckInHeapKt",
                postgres.jdbcUrl,
                postgres.username,
                postgres.password,
                "c_1",
                "r_1",
            )
        return (exit to said.lines().last()) to said
    }

    @Test
    fun `checks again the largest record that is nearly all text in the smallest heap, the rest of the server's part taken`() {
        // Arrange
        held(::eventsEndingFor)

        // Act
        val (checked, said) = checkedAgainInSmallestHeap()

        // Assert
        assertEquals(0 to "verified", checked, said)
    }

    @Test
    fun `checks again the largest record of the most events in the smallest heap, the rest of the server's part taken`() {
        // Arrange
        held(::mostEventsEndingFor)

        // Act
        val (checked, said) = checkedAgainInSmallestHeap()

        // Assert
        assertEquals(0 to "verified", checked, said)
    }
}
