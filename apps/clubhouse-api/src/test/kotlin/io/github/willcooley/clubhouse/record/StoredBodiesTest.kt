package io.github.willcooley.clubhouse.record

import io.github.willcooley.clubhouse.testing.ServerTest
import io.github.willcooley.clubhouse.testing.eventsOfRun
import io.github.willcooley.clubhouse.testing.madeRecord
import io.github.willcooley.clubhouse.testing.seal
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

class StoredBodiesTest : ServerTest() {
    /** Every body the database holds, in whatever table and column of bytes it is kept. */
    private fun storedBodies(): List<String> =
        database
            .sql("select table_name, column_name from information_schema.columns where table_schema = 'public' and data_type = 'bytea'")
            .query { row, _ -> row.getString("table_name") to row.getString("column_name") }
            .list()
            .flatMap { (table, column) ->
                database
                    .sql("select \"$column\" from \"$table\" where \"$column\" is not null")
                    .query { row, _ -> row.getBytes(1).decodeToString() }
                    .list()
            }

    @Test
    fun `holds one body of a run sent three times, each continuing the last, and it is the latest`() {
        // Arrange
        val linked = linked()
        val bodies =
            listOf(
                madeRecord("full", eventsOfRun().take(2), "active"),
                madeRecord("full", eventsOfRun().take(3), "active"),
                madeRecord("full"),
            ).map { linked.checkout.seal(it) }

        // Act
        val statuses = bodies.map { send(linked, it).status }

        // Assert
        assertEquals(listOf(200, 200, 200), statuses)
        assertEquals(listOf(bodies.last()), storedBodies())
    }
}
