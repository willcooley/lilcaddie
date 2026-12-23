package io.github.willcooley.clubhouse.time

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.CsvSource
import org.junit.jupiter.params.provider.ValueSource
import java.time.Instant

/** The one form lilcaddie writes a time in: JavaScript's `Date.prototype.toISOString` for the years 0000 to 9999. */
class WrittenTimeTest {
    @ParameterizedTest(name = "writes {0} as {1}")
    @CsvSource(
        "2026-03-01T10:00:00Z,2026-03-01T10:00:00.000Z",
        "2026-03-01T10:00:00.120Z,2026-03-01T10:00:00.120Z",
        "2026-03-01T10:00:00.123456789Z,2026-03-01T10:00:00.123Z",
        "0000-01-01T00:00:00Z,0000-01-01T00:00:00.000Z",
        "0099-12-31T23:59:59.999Z,0099-12-31T23:59:59.999Z",
        "9999-12-31T23:59:59.999Z,9999-12-31T23:59:59.999Z",
    )
    fun `writes a time as lilcaddie writes one`(
        time: String,
        text: String,
    ) {
        // Arrange
        val instant = Instant.parse(time)

        // Act
        val written = WRITTEN_TIME.format(instant)

        // Assert
        assertEquals(text, written)
    }

    @Test
    fun `reads back each time it writes`() {
        // Arrange
        val times =
            listOf("0000-01-01T00:00:00.000Z", "1970-01-01T00:00:00.001Z", "2024-02-29T23:59:59.999Z", "9999-12-31T23:59:59.999Z")
                .map(Instant::parse)

        // Act
        val read = times.map { parseWrittenTime(WRITTEN_TIME.format(it)) }

        // Assert
        assertEquals(times, read)
    }

    @ParameterizedTest(name = "refuses \"{0}\"")
    @ValueSource(
        strings = [
            "",
            "2026-03-01T10:00:00Z",
            "2026-03-01T10:00:00.12Z",
            "2026-03-01T10:00:00.1234Z",
            "2026-03-01T10:00:00.000+01:00",
            "2026-03-01T10:00:00.000+00:00",
            "2026-03-01T10:00:00.000",
            "2026-03-01T10:00:00.000z",
            "2026-03-01 10:00:00.000Z",
            "12026-03-01T10:00:00.000Z",
            "+012026-03-01T10:00:00.000Z",
            "-000001-01-01T00:00:00.000Z",
            "2026-02-29T10:00:00.000Z",
            "2026-03-01T24:00:00.000Z",
            "2026-3-01T10:00:00.000Z",
        ],
    )
    fun `refuses a time not written as lilcaddie writes one`(text: String) {
        // Arrange: the text.

        // Act
        val read = parseWrittenTime(text)

        // Assert
        assertEquals(null, read)
    }
}
