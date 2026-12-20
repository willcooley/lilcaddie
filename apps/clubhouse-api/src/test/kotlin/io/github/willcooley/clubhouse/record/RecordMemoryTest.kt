package io.github.willcooley.clubhouse.record

import io.github.willcooley.clubhouse.testing.LONGEST_TO_COME_TO_WAIT
import io.github.willcooley.clubhouse.testing.TestCheckout
import io.github.willcooley.clubhouse.testing.WAITING_OR_ENDED
import io.github.willcooley.clubhouse.testing.largestRecord
import io.github.willcooley.clubhouse.testing.madeRecord
import io.github.willcooley.clubhouse.testing.seal
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import java.time.Duration
import java.util.Collections
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlin.concurrent.thread

private const val MEBIBYTE = 1024L * 1024

/**
 * A sealed record of exactly [MAX_RECORD_BYTES], its goal padded with letters: a real record's marks of JSON, 129
 * of them, and text in every other byte.
 */
private val LARGEST_OF_TEXT: ByteArray by lazy {
    val record = TestCheckout().seal(madeRecord("full"))
    val goal = "\"goal\":\"Ship it"
    val padding = "x".repeat(MAX_RECORD_BYTES - record.length)
    record.replaceFirst(goal, goal + padding).toByteArray()
}

/** A sealed record of exactly [MAX_RECORD_BYTES] and of the most events, some 580,000 marks of JSON, padded in its last. */
private val LARGEST_OF_EVENTS: ByteArray by lazy { largestRecord(TestCheckout()) }

/**
 * Far longer than a request takes to be let in once what it waits for is let go, and far shorter than the server's wait
 * for room, [LONGEST_WAIT], at whose end a request no one woke looks at the room again.
 */
private val LET_IN_AT_ONCE: Duration = Duration.ofSeconds(1)

/** A read that takes three quarters of the server's wait for room, as an upload arriving slowly does. */
private val SLOW_READ: Duration = LONGEST_WAIT.multipliedBy(3).dividedBy(4)

/**
 * A body of [bytes] commas, as dense in marks of JSON as a body can be: one in each byte, some 13.7 times as many a byte
 * as the largest record of the most events. Its check's share is so many times what its read holds, and a body of a
 * twentieth of [MAX_RECORD_BYTES] takes some 69 parts in 100 of the room at the smallest heap to check.
 */
private fun allMarks(bytes: Int): ByteArray = ByteArray(bytes) { ','.code.toByte() }

class RecordMemoryTest {
    /**
     * As the route takes a record: from before its body is read until the read ends, it holds what checking a body of
     * its length is likely to take, where the body has as many marks of JSON a byte as the largest record of the most
     * events (about 7.7 times its length, and no more than the room); from the end of the read until its check ends, it
     * holds the share that check takes, the body included.
     */
    private fun take(
        memory: RecordMemory,
        body: ByteArray,
    ): String = memory.taking(body.size.toLong(), { body }) { "checked" }

    @Test
    fun `takes the largest record that is nearly all text at a heap of 512 MiB`() {
        // Arrange
        val memory = RecordMemory(512 * MEBIBYTE)

        // Act
        val taken = take(memory, LARGEST_OF_TEXT)

        // Assert
        assertEquals(MAX_RECORD_BYTES to "checked", LARGEST_OF_TEXT.size to taken)
    }

    @Test
    fun `takes the largest record that is nearly all text at the smallest heap it starts with`() {
        // Arrange
        val memory = RecordMemory(SMALLEST_HEAP)

        // Act
        val taken = take(memory, LARGEST_OF_TEXT)

        // Assert
        assertEquals("checked", taken)
    }

    @Test
    fun `takes the largest record of the most events at the smallest heap it starts with`() {
        // Arrange
        val memory = RecordMemory(SMALLEST_HEAP)

        // Act
        val taken = take(memory, LARGEST_OF_EVENTS)

        // Assert
        assertEquals(MAX_RECORD_BYTES to "checked", LARGEST_OF_EVENTS.size to taken)
    }

    /**
     * Waits until [asking] has come to wait for room, or has been let in, as [letIn] says, or has ended; fails where it
     * does none of these within [LONGEST_TO_COME_TO_WAIT].
     */
    private fun comeToWait(
        asking: Thread,
        name: String,
        letIn: List<String>,
    ) {
        val until = System.nanoTime() + LONGEST_TO_COME_TO_WAIT.toNanos()
        while (asking.state !in WAITING_OR_ENDED && name !in letIn) {
            check(System.nanoTime() < until) { "The request $name did not come to wait for room." }
            Thread.sleep(1)
        }
    }

    /**
     * At the smallest heap, the room holds exactly what reading the largest record of the most events holds, so a read
     * of a part of [MAX_RECORD_BYTES] holds that part of the room. Another request holds a fifth of the room while it
     * reads; the first to wait needs the whole room, and the two that come after it each need 13 parts in 20, which
     * would fit beside what is held, but not beside each other or beside the first.
     */
    @Test
    fun `lets in first the request that came first to wait, though those that came after it would fit beside what is held`() {
        // Arrange
        val memory = RecordMemory(SMALLEST_HEAP)
        val holding = CountDownLatch(1)
        val letGo = CountDownLatch(1)
        val holder =
            thread {
                memory.taking(MAX_RECORD_BYTES / 5L, {
                    holding.countDown()
                    letGo.await()
                    ByteArray(0)
                }) {}
            }
        check(holding.await(LONGEST_TO_COME_TO_WAIT.toMillis(), TimeUnit.MILLISECONDS)) { "The other request did not come to hold its room." }
        val letIn = Collections.synchronizedList(mutableListOf<String>())
        val asking =
            listOf("first" to MAX_RECORD_BYTES.toLong(), "second" to MAX_RECORD_BYTES * 13L / 20, "third" to MAX_RECORD_BYTES * 13L / 20)
                .map { (name, toRead) ->
                    val waiting =
                        thread {
                            memory.taking(toRead, {
                                letIn += name
                                ByteArray(0)
                            }) {}
                        }
                    comeToWait(waiting, name, letIn)
                    waiting
                }

        // Act
        letGo.countDown()

        // Assert
        (asking + holder).forEach { it.join() }
        assertEquals(listOf("first", "second", "third"), letIn.toList())
    }

    /**
     * At the smallest heap, two requests each read a body of seven parts in 100 of [MAX_RECORD_BYTES] that is all marks
     * of JSON, each read holding seven parts in 100 of the room, which hold both. Each check's share is 96 parts in 100:
     * more than the room has beside the other's read, and so each must wait for more once its read ends. The first
     * comes to wait while the second still reads; then the second's read ends. Where a request kept what it holds while
     * it waits for more, neither could have its share until the first gave up, and that one would be put off. Where the
     * second let go without waking the first, the first would be let in only once its wait ran out.
     */
    @Test
    fun `lets go of what a request holds while it waits for more to check its body, so that another that waits for more can take it`() {
        // Arrange
        val memory = RecordMemory(SMALLEST_HEAP)
        val body = allMarks(MAX_RECORD_BYTES * 7 / 100)
        val checked = Collections.synchronizedList(mutableListOf<String>())
        val ended = Collections.synchronizedMap(mutableMapOf<String, String>())
        val reading = listOf("first", "second").associateWith { CountDownLatch(1) }
        val readEnds = listOf("first", "second").associateWith { CountDownLatch(1) }
        val asking =
            listOf("first", "second").associateWith { name ->
                val asked =
                    thread {
                        ended[name] =
                            try {
                                memory.taking(body.size.toLong(), {
                                    reading.getValue(name).countDown()
                                    readEnds.getValue(name).await()
                                    body
                                }) { checked += name }
                                "checked"
                            } catch (putOff: NotNow) {
                                "put off: ${putOff.message}"
                            }
                    }
                check(reading.getValue(name).await(LONGEST_TO_COME_TO_WAIT.toMillis(), TimeUnit.MILLISECONDS)) { "The $name request did not come to read." }
                asked
            }
        readEnds.getValue("first").countDown()
        comeToWait(asking.getValue("first"), "first", checked)

        // Act
        val acted = System.nanoTime()
        readEnds.getValue("second").countDown()

        // Assert
        asking.values.forEach { it.join() }
        val took = Duration.ofNanos(System.nanoTime() - acted)
        assertEquals(mapOf("first" to "checked", "second" to "checked"), ended.toMap())
        assertEquals(listOf("first", "second"), checked.toList())
        assertEquals(true, took < LET_IN_AT_ONCE, "Both were checked $took after the second's read ended.")
    }

    /**
     * At the smallest heap, another request holds two fifths of the room while it reads. The first request reads a body
     * of a twentieth of [MAX_RECORD_BYTES] that is all marks of JSON, its read holding a twentieth of the room; its check's
     * share is some 69 parts in 100, which does not fit beside the other's read. A request that came after it, while it
     * read, needs 23 parts in 40 to read, which fits beside the other's read alone, but not beside the first's too, nor
     * beside the first's check. Once the first's read ends it waits for its share, and the one after it must not be let
     * in before it, though it would fit beside what is held; once the other lets go, the first is let in, and the one
     * after it only once the first's check ends.
     */
    @Test
    fun `lets in a request that waits for more to check its body before one that came after it, though that one would fit beside what is held`() {
        // Arrange
        val memory = RecordMemory(SMALLEST_HEAP)
        val body = allMarks(MAX_RECORD_BYTES / 20)
        val letIn = Collections.synchronizedList(mutableListOf<String>())
        val holding = CountDownLatch(1)
        val letGo = CountDownLatch(1)
        val holder =
            thread {
                memory.taking(MAX_RECORD_BYTES * 2L / 5, {
                    holding.countDown()
                    letGo.await()
                    ByteArray(0)
                }) {}
            }
        check(holding.await(LONGEST_TO_COME_TO_WAIT.toMillis(), TimeUnit.MILLISECONDS)) { "The other request did not come to hold its room." }
        val reading = CountDownLatch(1)
        val readEnds = CountDownLatch(1)
        val first =
            thread {
                memory.taking(body.size.toLong(), {
                    reading.countDown()
                    readEnds.await()
                    body
                }) { letIn += "first" }
            }
        check(reading.await(LONGEST_TO_COME_TO_WAIT.toMillis(), TimeUnit.MILLISECONDS)) { "The first request did not come to read." }
        val after =
            thread {
                memory.taking(MAX_RECORD_BYTES * 23L / 40, {
                    letIn += "after"
                    ByteArray(0)
                }) {}
            }
        comeToWait(after, "after", letIn)
        readEnds.countDown()
        comeToWait(first, "first", letIn)

        // Act
        letGo.countDown()

        // Assert
        listOf(holder, first, after).forEach { it.join() }
        assertEquals(listOf("first", "after"), letIn.toList())
    }

    /** What [asking] gives, or "put off" where the server puts it off. */
    private fun outcomeOf(asking: () -> String): String =
        try {
            asking()
        } catch (_: NotNow) {
            "put off"
        }

    /**
     * Another request, which holds what its read of [toRead] bytes holds of the room until [letGo] counts down: once it
     * has come to hold it.
     */
    private fun holdingWhileReading(
        memory: RecordMemory,
        toRead: Long,
        letGo: CountDownLatch,
    ): Thread {
        val holding = CountDownLatch(1)
        val holder =
            thread {
                memory.taking(toRead, {
                    holding.countDown()
                    letGo.await()
                    ByteArray(0)
                }) {}
            }
        check(holding.await(LONGEST_TO_COME_TO_WAIT.toMillis(), TimeUnit.MILLISECONDS)) { "The other request did not come to hold its room." }
        return holder
    }

    /**
     * At the smallest heap, the room, 259,328,092 bytes, is exactly what the read of a body of [MAX_RECORD_BYTES] holds.
     * Another request holds a fifth of it, 51,865,616 bytes, while it reads. A request reads a body of seven parts in 100
     * of [MAX_RECORD_BYTES] that is all marks of JSON, its read holding 18,153,060 bytes; its check's share, 248,973,860,
     * does not fit beside the other's read, so it lets go of its read and waits for its share until it is put off. Once
     * the other lets go, nothing is held: a request of the whole room is let in, and while it holds it, a request whose
     * read holds 106 bytes is not. Where the request put off gave back its read's share a second time, the room would
     * have 18,153,060 bytes more than it is, and that one would be let in.
     */
    @Test
    fun `gives back exactly what a request held where it is put off while it waits for more to check its body`() {
        // Arrange
        val memory = RecordMemory(SMALLEST_HEAP)
        val body = allMarks(MAX_RECORD_BYTES * 7 / 100)
        val otherLetsGo = CountDownLatch(1)
        val other = holdingWhileReading(memory, MAX_RECORD_BYTES / 5L, otherLetsGo)
        val growing = outcomeOf { memory.taking(body.size.toLong(), { body }) { "checked" } }
        otherLetsGo.countDown()
        other.join()
        val wholeHolding = CountDownLatch(1)
        val wholeLetsGo = CountDownLatch(1)
        val whole =
            thread {
                outcomeOf {
                    memory.taking(MAX_RECORD_BYTES.toLong(), {
                        wholeHolding.countDown()
                        wholeLetsGo.await()
                        ByteArray(0)
                    }) { "checked" }
                }
            }
        val wholeLetIn = wholeHolding.await(LONGEST_TO_COME_TO_WAIT.toMillis(), TimeUnit.MILLISECONDS)

        // Act
        val sliver = outcomeOf { memory.taking(1L, { ByteArray(0) }) { "checked" } }

        // Assert
        wholeLetsGo.countDown()
        whole.join()
        assertEquals(Triple("put off", true, "put off"), Triple(growing, wholeLetIn, sliver))
    }

    /**
     * At the smallest heap, another request holds a fifth of the room while it reads, as long as the test runs. A request
     * reads a body of seven parts in 100 of [MAX_RECORD_BYTES] that is all marks of JSON, which fits beside it, but its
     * read takes [SLOW_READ]; then its check's share does not fit beside the other's read, and it waits for it. Its wait
     * ends [LONGEST_WAIT] after its first began, its read included: where its wait for its share began a wait of its own,
     * it would be put off only [SLOW_READ] and [LONGEST_WAIT] after it asked.
     */
    @Test
    fun `puts off a request whose check must wait for more within the server's wait of its first wait, its read's time included`() {
        // Arrange
        val memory = RecordMemory(SMALLEST_HEAP)
        val body = allMarks(MAX_RECORD_BYTES * 7 / 100)
        val otherLetsGo = CountDownLatch(1)
        val other = holdingWhileReading(memory, MAX_RECORD_BYTES / 5L, otherLetsGo)
        val asked = System.nanoTime()

        // Act
        val outcome =
            outcomeOf {
                memory.taking(body.size.toLong(), {
                    Thread.sleep(SLOW_READ)
                    body
                }) { "checked" }
            }

        // Assert
        val waited = Duration.ofNanos(System.nanoTime() - asked)
        otherLetsGo.countDown()
        other.join()
        assertEquals("put off", outcome)
        assertEquals(true, waited < LONGEST_WAIT + LET_IN_AT_ONCE, "Put off after $waited.")
    }

    /**
     * At the smallest heap, another request holds half the room while it reads, as long as the test runs. The first to
     * wait needs six parts in ten of the room to read, which does not fit beside it, and is put off at the end of its
     * wait. The one behind it came half the server's wait after it, and needs two fifths, which fits beside the other's
     * read: it must be let in as soon as the first leaves the line, not only at the end of its own wait, half the
     * server's wait later.
     */
    @Test
    fun `lets in at once a request that waits behind one that is put off, where it fits beside what is held`() {
        // Arrange
        val memory = RecordMemory(SMALLEST_HEAP)
        val otherLetsGo = CountDownLatch(1)
        val other = holdingWhileReading(memory, MAX_RECORD_BYTES / 2L, otherLetsGo)
        var firstPutOffAt = 0L
        val first =
            thread {
                try {
                    memory.taking(MAX_RECORD_BYTES * 6L / 10, { ByteArray(0) }) {}
                } catch (_: NotNow) {
                    firstPutOffAt = System.nanoTime()
                }
            }
        comeToWait(first, "first", emptyList())
        Thread.sleep(LONGEST_WAIT.dividedBy(2))
        var behindLetInAt = 0L

        // Act
        val behind =
            outcomeOf {
                memory.taking(MAX_RECORD_BYTES * 2L / 5, {
                    behindLetInAt = System.nanoTime()
                    ByteArray(0)
                }) { "checked" }
            }

        // Assert
        first.join()
        otherLetsGo.countDown()
        other.join()
        val after = Duration.ofNanos(behindLetInAt - firstPutOffAt)
        assertEquals(true to "checked", (firstPutOffAt != 0L) to behind)
        assertEquals(true, after < LET_IN_AT_ONCE, "The one behind was let in $after after the first was put off.")
    }

    @Test
    fun `refuses to start with a heap one byte smaller, saying the server has too little memory`() {
        // Arrange
        val heap = SMALLEST_HEAP - 1

        // Act
        val refused = assertThrows<IllegalStateException> { RecordMemory(heap) }

        // Assert
        assertEquals(true, "memory" in refused.message.orEmpty(), refused.message)
    }
}
