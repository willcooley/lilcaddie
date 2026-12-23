package io.github.willcooley.clubhouse.record

import org.springframework.beans.factory.annotation.Autowired
import org.springframework.stereotype.Component
import java.time.Duration
import java.util.concurrent.locks.ReentrantLock
import kotlin.concurrent.withLock
import kotlin.math.ceil

/**
 * What reading and checking a body takes of the heap, the body included: so much for each byte, and so much more for
 * each mark of JSON outside its texts. Measured with G1 on bodies of 32 MiB, by the smallest heap that was enough with
 * a fifth of it taken, and rounded up: 5.6 a byte where the body was text, and 81 more a mark for one of 580,015.
 */
private const val HEAP_FOR_A_BYTE = 6L
private const val HEAP_FOR_A_MARK = 100L
private const val MARKS = "{[:,"

/**
 * The marks of JSON of the largest record of the most events, each a phase entered as lilcaddie writes one, with 29.
 * It takes more of the heap than the largest record of fewer events, which has fewer marks for the same bytes.
 */
private const val MARKS_OF_MOST_EVENTS = 580_015L

/** One part in this many of the heap is left to the rest of the server, and to the collector. */
internal const val SERVER_SHARE = 5L

private const val MEBIBYTE = 1024L * 1024

/**
 * How long a request may wait for room, counted from when its first wait began, so that the read of its body counts
 * too: one whose check must grow after a slow read is put off sooner. Longer than one check of the largest record of
 * the most events at the smallest heap, about two seconds, so that a request behind one is not put off; shorter than
 * lilcaddie's wait for an answer ([LILCADDIE_WAIT]), so that a small record put off is heard of. That 5 s also covers
 * building and sending the record, so a large upload put off, or answered late after a wait, can reach lilcaddie after
 * it gave up: it takes the sending as failed and sends the record again. Nothing is lost.
 */
internal val LONGEST_WAIT: Duration = Duration.ofSeconds(4)

private const val NO_ROOM_YET = "The server is at work on as many records as it has room for. Try again in a minute."
private const val NEVER_ROOM =
    "Checking this record needs more memory than the server has, however long it waits. Whoever runs it can give it more."

/** What a body of so many bytes and marks of JSON takes of the heap while it is read and checked. */
private fun shareOf(
    bytes: Long,
    marks: Long,
): Long = HEAP_FOR_A_BYTE * bytes + HEAP_FOR_A_MARK * marks

/** What the largest record of the most events takes of the heap while it is read and checked. */
private val LARGEST_OF_EVENTS = shareOf(MAX_RECORD_BYTES.toLong(), MARKS_OF_MOST_EVENTS)

/** The smallest heap the server starts with: the part of it records may take holds the largest of the most events. */
val SMALLEST_HEAP = (LARGEST_OF_EVENTS * SERVER_SHARE + SERVER_SHARE - 2) / (SERVER_SHARE - 1)

/** Says what the server cannot do at this moment, though it can when it is asked again. */
class NotNow(
    reason: String,
) : RuntimeException(reason)

/** Says that checking a record takes more of the heap than the part for records, so that the server never can. */
class NeverFits(
    reason: String,
) : RuntimeException(reason)

/**
 * Bounds how much of the heap records take up at once, whoever asks for them, so that none of them exhausts it. A
 * request holds its room from before its body is read or loaded until its check ends, so a body waiting to be checked
 * is counted; but one whose check needs more than its read held lets go of it while it waits for the whole share, so
 * that two such never hold what the other needs, and its body is not counted for that wait. It is let in only where
 * the room has what it needs beside what those let in before it hold: those waiting to grow first, then the rest, each
 * in the order they came.
 */
@Component
class RecordMemory(
    heap: Long,
) {
    @Autowired
    constructor() : this(Runtime.getRuntime().maxMemory())

    init {
        check(heap >= SMALLEST_HEAP) {
            "The server has ${heap / MEBIBYTE} MiB of memory for its heap, and needs at least " +
                "${Math.ceilDiv(SMALLEST_HEAP, MEBIBYTE)} MiB to take the largest record. Start it with more, as with -Xmx1g."
        }
    }

    private val room = heap - heap / SERVER_SHARE
    private val lock = ReentrantLock()
    private val roomChanged = lock.newCondition()

    /**
     * Those waiting for room: those that must grow to check their bodies, in the order they began to, then the rest, in
     * the order they came. Only the first of them is let in.
     */
    private val waiting = ArrayDeque<Turn>()

    private class Turn(
        val growing: Boolean,
    )

    /** The bytes of the room that requests hold. */
    private var held = 0L

    /** As [taking] a body of `toRead` bytes whose read takes as many bytes of the heap. */
    fun <B : ByteArray?, T> taking(
        toRead: Long,
        read: () -> B,
        check: (B) -> T,
    ): T = taking(toRead, toRead, read, check)

    /**
     * Reads a body of `size` bytes with `read`, then checks it with `check`. From before the read until it ends, it
     * holds the larger of `reading`, what the read takes of the heap, and what checking a body of `size` bytes is
     * likely to take where it has as many marks of JSON a byte as the largest record of the most events (about 7.7
     * times `size`), and no more than the room. From the end of the read until its check ends, it holds the share that
     * check takes, the body included; where that is more, it lets go of what it holds and waits for the whole share,
     * ahead of every request still waiting to read, so that requests waiting to grow never hold the room from
     * each other. A body `read` does not find takes nothing to check. Throws [NeverFits] where the read or the check's
     * share is more than the part of the heap for records, and [NotNow] where what it needs does not come free within
     * [LONGEST_WAIT] of the request's first wait.
     */
    fun <B : ByteArray?, T> taking(
        size: Long,
        reading: Long,
        read: () -> B,
        check: (B) -> T,
    ): T {
        if (reading > room) throw NeverFits(NEVER_ROOM)
        val until = System.nanoTime() + LONGEST_WAIT.toNanos()
        val forReading = maxOf(reading, shareOf(size, likelyMarksIn(size))).coerceAtMost(room)
        take(forReading, until)
        var holds = forReading
        try {
            val body = read()
            val share = body?.let { shareOf(it.size.toLong(), marksIn(it)) } ?: 0L
            if (share > room) throw NeverFits(NEVER_ROOM)
            if (share > holds) {
                val had = holds
                holds = 0
                grow(had, share, until)
            } else {
                letGo(holds - share)
            }
            holds = share
            return check(body)
        } finally {
            letGo(holds)
        }
    }

    /** Adds `bytes` to what is held, once the room has them and those before it in line are let in, by `until`. */
    private fun take(
        bytes: Long,
        until: Long,
    ) {
        lock.withLock {
            val turn = Turn(growing = false)
            waiting.addLast(turn)
            waitFor(turn, bytes, until)
        }
    }

    /** Lets go of `holding` and takes `bytes` in its place, waiting behind those that grow already and ahead of the rest. */
    private fun grow(
        holding: Long,
        bytes: Long,
        until: Long,
    ) {
        lock.withLock {
            letGo(holding)
            val turn = Turn(growing = true)
            val firstNotGrowing = waiting.indexOfFirst { !it.growing }
            waiting.add(if (firstNotGrowing < 0) waiting.size else firstNotGrowing, turn)
            waitFor(turn, bytes, until)
        }
    }

    /** With the lock held: adds `bytes` to what is held once `turn` is first in line and the room has them, by `until`. */
    private fun waitFor(
        turn: Turn,
        bytes: Long,
        until: Long,
    ) {
        try {
            while (waiting.first() !== turn || held + bytes > room) {
                val left = until - System.nanoTime()
                if (left <= 0) throw NotNow(NO_ROOM_YET)
                roomChanged.awaitNanos(left)
            }
            held += bytes
        } finally {
            waiting.remove(turn)
            roomChanged.signalAll()
        }
    }

    private fun letGo(bytes: Long) {
        lock.withLock {
            held -= bytes
            roomChanged.signalAll()
        }
    }
}

/** The marks of JSON a body of so many bytes has where they are as many a byte as in the largest record of the most events. */
private fun likelyMarksIn(bytes: Long): Long = ceil(bytes.toDouble() * MARKS_OF_MOST_EVENTS / MAX_RECORD_BYTES).toLong()

/** How many marks of JSON stand outside its texts: each stands for a value, which takes far more room than its bytes. */
private fun marksIn(body: ByteArray): Long {
    var marks = 0L
    var inText = false
    var escaped = false
    for (byte in body) {
        val char = byte.toInt().toChar()
        when {
            escaped -> escaped = false
            char == '"' -> inText = !inText
            inText -> escaped = char == '\\'
            char in MARKS -> marks += 1
        }
    }
    return marks
}
