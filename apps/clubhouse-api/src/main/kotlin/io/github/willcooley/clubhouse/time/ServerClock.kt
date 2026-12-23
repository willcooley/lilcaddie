package io.github.willcooley.clubhouse.time

import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import java.sql.ResultSet
import java.time.Clock
import java.time.Instant
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.time.temporal.ChronoUnit

/** How long one use of the storage may take, waiting for another's lock included. */
const val STORAGE_SECONDS = 10

@Configuration(proxyBeanMethods = false)
class ServerClock {
    @Bean
    fun clock(): Clock = Clock.systemUTC()
}

/** Now, in the milliseconds this server stores and shows, so that a time read back is the one written. */
fun Clock.now(): Instant = instant().truncatedTo(ChronoUnit.MILLIS)

/** A time in the form the database's driver takes one. */
fun stored(time: Instant): OffsetDateTime = time.atOffset(ZoneOffset.UTC)

/** The time in `column` of a database row, which is never null there. */
fun instantIn(
    row: ResultSet,
    column: String,
): Instant = checkNotNull(instantOrNullIn(row, column)) { "$column is null" }

/** The time in `column` of a database row, or null where the column holds none. */
fun instantOrNullIn(
    row: ResultSet,
    column: String,
): Instant? = row.getObject(column, OffsetDateTime::class.java)?.toInstant()
