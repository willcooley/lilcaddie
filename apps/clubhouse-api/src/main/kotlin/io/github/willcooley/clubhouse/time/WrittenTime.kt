package io.github.willcooley.clubhouse.time

import java.time.Instant
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import java.time.format.DateTimeFormatterBuilder
import java.time.format.DateTimeParseException
import java.time.format.ResolverStyle
import java.time.temporal.ChronoField

/** JavaScript's `toISOString` writes the years 0000 to 9999 in these digits; a year outside them is neither written nor read. */
private const val YEAR_DIGITS = 4

/** A time as lilcaddie writes one, and as the page is given it: `2026-03-01T10:00:00.000Z`. */
val WRITTEN_TIME: DateTimeFormatter =
    DateTimeFormatterBuilder()
        .appendValue(ChronoField.YEAR, YEAR_DIGITS)
        .appendPattern("-MM-dd'T'HH:mm:ss.SSS'Z'")
        .toFormatter()
        .withResolverStyle(ResolverStyle.STRICT)
        .withZone(ZoneOffset.UTC)

/** The time in a text written as [WRITTEN_TIME] writes one, or null where the text is written in any other way. */
fun parseWrittenTime(text: String): Instant? =
    try {
        WRITTEN_TIME.parse(text, Instant::from)
    } catch (_: DateTimeParseException) {
        null
    }
