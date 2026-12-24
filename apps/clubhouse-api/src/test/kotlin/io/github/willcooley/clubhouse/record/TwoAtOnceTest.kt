package io.github.willcooley.clubhouse.record

import io.github.willcooley.clubhouse.testing.LONGEST_TO_COME_TO_WAIT
import io.github.willcooley.clubhouse.testing.Linked
import io.github.willcooley.clubhouse.testing.READER
import io.github.willcooley.clubhouse.testing.ServerTest
import io.github.willcooley.clubhouse.testing.WAITING_OR_ENDED
import io.github.willcooley.clubhouse.testing.largestRecord
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.context.annotation.Import
import org.springframework.mock.web.MockHttpServletResponse
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import java.time.Duration
import kotlin.concurrent.thread

/**
 * A length of body whose read holds less of the room than any of these records takes, some eight MB, and more than the
 * room for records has left once the largest has taken its share.
 */
private const val SLIVER = 1024L * 1024

/**
 * Two runs of the largest records of the most events, opened or checked again at once by a server whose memory for
 * records is that of the smallest heap it starts with. Its room holds one check of them at a time, so one waits for the
 * other, and the first is served and then the second. The second waits as long as the first takes to load and check its
 * record, which is less than the server's longest wait: that wait is longer than one check of the largest record at
 * this heap.
 *
 * A request asks for its room before its body is loaded: what checking a body of that length is likely to take, where
 * it has as many marks of JSON a byte as the largest record of the most events. These records have just so many, so a
 * request waiting here holds none of the room while it waits. (A body with more marks a byte holds what it took for
 * its load while it waits for the rest of its check's share.)
 *
 * So that this does not rest on timing, the test itself holds a sliver of the room, as a read of a body of [SLIVER]
 * bytes holds it, while both requests come to ask for theirs, which neither can then have, and lets it go once both are
 * waiting: where a request held part of its share while it waited for the rest, neither could have the rest until one
 * gave up, and that one would be put off.
 */
@Import(SmallestHeap::class)
class TwoAtOnceTest : ServerTest() {
    @Autowired lateinit var memory: RecordMemory

    /** The status and the mark of an answer. */
    private fun marked(answer: MockHttpServletResponse): Pair<Int, String?> =
        answer.status to json(answer.contentAsString).get("mark")?.stringValue()

    /** What the answers said, for a failure to show. */
    private fun said(answers: List<MockHttpServletResponse>): String =
        answers.joinToString(" | ") { it.contentAsString.take(200) }

    /** A record of exactly [MAX_RECORD_BYTES] and of the most events, sealed by the checkout. */
    private fun largest(linked: Linked): String = largestRecord(linked.checkout).decodeToString()

    /** A checkout that has sent the largest record of the most events, as its run `r_1`; an hour passes. */
    private fun holding(repository: String): Linked {
        val linked = linked(repository)
        val answer = send(linked, largest(linked))
        check(answer.status == 200) { "Sending the record answered ${answer.status}: ${answer.contentAsString}" }
        clock.pass(Duration.ofHours(1))
        return linked
    }

    /**
     * The answers to both requests, made at once while the test holds a sliver of the room for records, as reading a body
     * of [SLIVER] bytes holds it; it lets the sliver go, having read nothing, once neither is running, each having come to
     * wait for room, or ended.
     */
    private fun askedAtOnce(vararg requests: () -> MockHttpServletResponse): List<MockHttpServletResponse> {
        val answers = arrayOfNulls<MockHttpServletResponse>(requests.size)
        var asking = emptyList<Thread>()
        val nothingRead = {
            asking = requests.mapIndexed { at, request -> thread { answers[at] = request() } }
            val until = System.nanoTime() + LONGEST_TO_COME_TO_WAIT.toNanos()
            while (asking.any { it.state !in WAITING_OR_ENDED } && System.nanoTime() < until) Thread.sleep(1)
            ByteArray(0)
        }
        memory.taking(SLIVER, nothingRead) {}
        asking.forEach { it.join() }
        return answers.map { checkNotNull(it) { "A request ended without an answer." } }
    }

    @Test
    fun `opens two runs of the largest records of the most events at once at the smallest heap, each with its mark`() {
        // Arrange
        val first = holding("shop")
        val second = holding("garden")
        val session = signedIn(READER)

        // Act
        val answers =
            askedAtOnce(
                { call(get("/api/checkouts/${first.id}/runs/r_1"), session) },
                { call(get("/api/checkouts/${second.id}/runs/r_1"), session) },
            )

        // Assert
        assertEquals(listOf(200 to "verified", 200 to "verified"), answers.map(::marked), said(answers))
    }

    @Test
    fun `checks again two runs of the largest records of the most events at once at the smallest heap, each with its mark`() {
        // Arrange
        val first = holding("shop")
        val second = holding("garden")
        val session = signedIn(READER)

        // Act
        val answers =
            askedAtOnce(
                { call(post("/api/checkouts/${first.id}/runs/r_1/check"), session) },
                { call(post("/api/checkouts/${second.id}/runs/r_1/check"), session) },
            )

        // Assert
        assertEquals(listOf(200 to "verified", 200 to "verified"), answers.map(::marked), said(answers))
    }
}
