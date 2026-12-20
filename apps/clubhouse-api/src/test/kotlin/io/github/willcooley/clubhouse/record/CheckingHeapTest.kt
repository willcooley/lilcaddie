package io.github.willcooley.clubhouse.record

import io.github.willcooley.clubhouse.testing.TestCheckout
import io.github.willcooley.clubhouse.testing.eventsEndingFor
import io.github.willcooley.clubhouse.testing.largestRecord
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import java.nio.file.Files
import java.nio.file.Path

/**
 * What [RecordMemory] counts a record to take of the heap holds for a real check: each record is checked in a JVM of
 * its own whose heap is exactly [SMALLEST_HEAP], with G1, as the measures were taken.
 */
class CheckingHeapTest {
    @TempDir lateinit var folder: Path

    /** The exit status and what [main] in `CheckInHeap.kt` said, having checked this body in a heap of [SMALLEST_HEAP]. */
    private fun checkedInSmallestHeap(
        body: ByteArray,
        key: String,
    ): Pair<Int, String> {
        val record = Files.write(folder.resolve("record.json"), body)
        return inSmallestHeap(folder, "io.github.willcooley.clubhouse.record.CheckInHeapKt", record.toString(), key)
    }

    @Test
    fun `checks the largest record that is nearly all text in the smallest heap, the rest of the server's part taken`() {
        // Arrange
        val checkout = TestCheckout()
        val body = largestRecord(checkout, ::eventsEndingFor)

        // Act
        val checked = checkedInSmallestHeap(body, checkout.key)

        // Assert
        assertEquals(0 to "VERIFIED", checked)
    }

    @Test
    fun `checks the largest record of the most events in the smallest heap, the rest of the server's part taken`() {
        // Arrange
        val checkout = TestCheckout()
        val body = largestRecord(checkout)

        // Act
        val checked = checkedInSmallestHeap(body, checkout.key)

        // Assert
        assertEquals(0 to "VERIFIED", checked)
    }
}
