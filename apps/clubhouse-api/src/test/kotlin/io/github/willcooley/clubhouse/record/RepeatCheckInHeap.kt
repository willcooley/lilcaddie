package io.github.willcooley.clubhouse.record

import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.jdbc.datasource.DriverManagerDataSource
import org.springframework.util.unit.DataSize
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset

/**
 * Run by [RepeatCheckHeapTest] in a JVM of its own, whose heap is the one to be tried: takes up the part of the heap
 * the rest of the server has, then checks again, as opening a run does, the run named fifth of the checkout named
 * fourth, held in the PostgreSQL at the address named first, whose user and password are named second and third.
 * Prints the mark; ends with an error where the heap runs out or the check is put off.
 */
fun main(args: Array<String>) {
    val (url, user, password, checkout, run) = args
    val checked =
        withTheRestOfTheServer { heap ->
            val clock = Clock.fixed(Instant.parse("2026-03-01T12:00:00Z"), ZoneOffset.UTC)
            val database = JdbcClient.create(DriverManagerDataSource(url, user, password))
            val store = RecordStore(database, clock, DataSize.ofGigabytes(1))
            RepeatCheck(store, RecordMemory(heap), clock).check(checkout, run)
        }
    println(checked?.mark)
}
