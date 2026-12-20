package io.github.willcooley.clubhouse.record

import java.time.Clock
import java.time.Duration

const val SENDS_A_MINUTE = 60
private const val SENDERS_REMEMBERED = 10_000
private val MINUTE = Duration.ofMinutes(1).toMillis()

/** Counts what each sender sends. With too many to remember, the one not heard of for longest is forgotten. */
class SendLimit(
    private val clock: Clock,
) {
    /** When the records each sender sent in the last minute came. The sender heard of last is at the end. */
    private val sent =
        object : LinkedHashMap<String, ArrayDeque<Long>>() {
            override fun removeEldestEntry(eldest: Map.Entry<String, ArrayDeque<Long>>): Boolean = size > SENDERS_REMEMBERED
        }

    /** Counts one more record of this sender, unless it has sent as many in the last minute as it may. */
    @Synchronized
    fun allows(sender: String): Boolean {
        val now = clock.millis()
        val times = sent.remove(sender) ?: ArrayDeque()
        sent[sender] = times
        // A time still to come was counted before the clock was set back.
        times.removeAll { it <= now - MINUTE || it > now }
        return times.size < SENDS_A_MINUTE && times.add(now)
    }

    /** No longer counts the latest record [allows] counted of this sender, which turned out to be counted elsewhere. */
    @Synchronized
    fun takeBack(sender: String) {
        sent[sender]?.removeLastOrNull()
    }
}
