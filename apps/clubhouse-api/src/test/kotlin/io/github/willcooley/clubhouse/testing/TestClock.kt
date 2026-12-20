package io.github.willcooley.clubhouse.testing

import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset

/** A clock that stands still until a test moves it. */
class TestClock : Clock() {
    private var now: Instant = START

    fun reset() {
        now = START
    }

    fun pass(time: Duration) {
        now += time
    }

    override fun instant(): Instant = now

    override fun getZone(): ZoneId = ZoneOffset.UTC

    override fun withZone(zone: ZoneId): Clock = this

    companion object {
        val START: Instant = Instant.parse("2026-03-01T11:00:00.000Z")
    }
}
