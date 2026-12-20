package io.github.willcooley.clubhouse.record

import io.github.willcooley.clubhouse.testing.RunningServerTest
import io.github.willcooley.clubhouse.testing.SERVER
import io.github.willcooley.clubhouse.testing.runWithinLimit
import io.github.willcooley.clubhouse.testing.written
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import java.nio.file.Path
import java.time.Duration

/** lilcaddie's own script, run from this project's folder on core's built code. */
private val SEND_FRESH_RECORDS: Path = Path.of("..", "..", "packages", "core", "scripts", "send_fresh_records.mjs")

/** The longest the script may take, and the most of what it prints that is kept. */
private val SCRIPT_LIMIT: Duration = Duration.ofSeconds(60)
private const val MOST_PRINTED = 1 shl 20

class LilcaddieAndARunningServerTest : RunningServerTest() {
    /** Runs lilcaddie's script with [arguments], given as they are with no shell, and gives what it printed. */
    private fun sendFreshRecords(vararg arguments: String): String =
        runWithinLimit("The script", listOf("node", SEND_FRESH_RECORDS.toString(), *arguments), SCRIPT_LIMIT, MOST_PRINTED)

    @Test
    fun `gives the answer lilcaddie gives to a record of each kind lilcaddie makes with a fresh key`() {
        // Arrange
        val code = linkCodeOverSocket()

        // Act
        val printed = sendFreshRecords(address, SERVER, code, written(clock.instant()))

        // Assert
        assertEquals(
            json(
                """
                {
                  "verified": {"lilcaddie": "verified", "server": "verified"},
                  "signed": {"lilcaddie": "signed", "server": "signed"},
                  "changedEvent": {"lilcaddie": 422, "server": 422},
                  "brokenSeal": {"lilcaddie": 403, "server": 403}
                }
                """,
            ),
            json(printed),
        )
    }
}
