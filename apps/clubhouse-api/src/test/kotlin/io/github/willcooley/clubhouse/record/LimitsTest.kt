package io.github.willcooley.clubhouse.record

import io.github.willcooley.clubhouse.testing.Linked
import io.github.willcooley.clubhouse.testing.ServerTest
import io.github.willcooley.clubhouse.testing.TestCheckout
import io.github.willcooley.clubhouse.testing.largestRecord
import io.github.willcooley.clubhouse.testing.madeRecord
import io.github.willcooley.clubhouse.testing.seal
import io.github.willcooley.clubhouse.testing.signedHeaders
import io.github.willcooley.clubhouse.testing.written
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.context.annotation.Import
import org.springframework.http.MediaType
import org.springframework.mock.web.MockHttpServletResponse
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import java.time.Duration
import java.time.Instant
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlin.concurrent.thread

/** Far longer than [LONGEST_WAIT]: another request holds the memory no longer than this. */
private val HELD_AT_MOST: Duration = Duration.ofSeconds(60)

/**
 * What the server puts off, and what it keeps of that: the limits by checkout, by address and by memory. The memory for
 * records is that of a server with the smallest heap it starts with, which the check of one of the largest records
 * takes whole.
 */
@Import(SmallestHeap::class)
class LimitsTest : ServerTest() {
    @Autowired lateinit var memory: RecordMemory

    private fun held(linked: Linked): Int = runsOf(linked).required("runs").size()

    private fun refusalsOf(linked: Linked): List<Pair<String, String>> =
        runsOf(linked).required("refusals").toList().map { it.required("at").stringValue() to it.required("reason").stringValue() }

    /** The answer to [request], made as if it came from [address]. */
    private fun from(
        address: String,
        request: MockHttpServletRequestBuilder,
    ): MockHttpServletResponse =
        mvc
            .perform(
                request.with {
                    it.remoteAddr = address
                    it
                },
            ).andReturn()
            .response

    /** Sends [body] as [linked] signs it at [time], from [address]. */
    private fun sendFrom(
        address: String,
        linked: Linked,
        body: String,
        time: Instant = clock.instant(),
    ): MockHttpServletResponse {
        val request = post("/api/records").contentType(MediaType.APPLICATION_JSON).content(body)
        signedHeaders(linked, body.toByteArray(), time).forEach { (name, value) -> request.header(name, value) }
        return from(address, request)
    }

    /**
     * Does [work] while another thread takes the largest record of the most events, whose check holds all the memory for
     * records of a server of the smallest heap, and goes on holding it until [work] is done or [HELD_AT_MOST] has passed.
     */
    private fun <T> whileAnotherThreadHoldsAllMemory(work: () -> T): T {
        val largest = largestRecord(TestCheckout())
        val holds = CountDownLatch(1)
        val done = CountDownLatch(1)
        val holder =
            thread {
                memory.taking(largest.size.toLong(), { largest }) {
                    holds.countDown()
                    done.await(HELD_AT_MOST.toMillis(), TimeUnit.MILLISECONDS)
                }
            }
        check(holds.await(1, TimeUnit.MINUTES)) { "The other thread did not come to hold the memory for records." }
        try {
            return work()
        } finally {
            done.countDown()
            holder.join()
        }
    }

    @Test
    fun `keeps no refusal for the records put off by the limit of 60 a minute`() {
        // Arrange
        val linked = linked()
        val first = send(linked, "not a record")
        val body = linked.checkout.seal(madeRecord("full"))

        // Act
        val statuses = List(70) { send(linked, body).status }

        // Assert
        assertEquals(List(59) { 200 } + List(11) { 429 }, statuses)
        val reason = json(first.contentAsString).required("reason").stringValue()
        assertEquals(listOf(written(clock.instant()) to reason), refusalsOf(linked))
    }

    @Test
    fun `answers 429, not the refusal of a sender that is not linked, once its address sent 60 in a minute`() {
        // Arrange
        val stranger = Linked("not-a-checkout", TestCheckout())
        val first = List(60) { send(stranger, "{}").status }

        // Act
        val answer = send(stranger, "{}")

        // Assert
        assertEquals(List(60) { 403 }, first)
        assertEquals(429, answer.status)
    }

    @Test
    fun `answers 429 to an address over its limit before looking up who sends, a linked checkout included`() {
        // Arrange
        val linked = linked()
        val stranger = Linked("not-a-checkout", TestCheckout())
        repeat(60) { send(stranger, "{}") }
        val body = linked.checkout.seal(madeRecord("full"))

        // Act
        val answer = send(linked, body)

        // Assert
        assertEquals(429, answer.status)
        assertEquals(0 to emptyList<Pair<String, String>>(), held(linked) to refusalsOf(linked))
    }

    @Test
    fun `counts requests by the address they come from, not by the client a header names, where no proxy is trusted`() {
        // Arrange
        val naming = { client: String -> post("/api/records").contentType(MediaType.APPLICATION_JSON).header("X-Forwarded-For", client).content("{}") }
        val first = List(60) { from("127.0.0.1", naming("203.0.113.1")).status }

        // Act
        val answer = from("127.0.0.1", naming("203.0.113.2"))

        // Assert
        assertEquals(List(60) { 403 }, first)
        assertEquals(429, answer.status)
    }

    @Test
    fun `takes a checkout's record after 60 replays of its header signed 6 minutes ago, keeping one refusal of them`() {
        // Arrange
        val linked = linked()
        val body = linked.checkout.seal(madeRecord("full"))
        val old = clock.instant().minus(Duration.ofMinutes(6))
        val replays = List(60) { sendFrom("198.51.100.7", linked, body, old) }

        // Act
        val answer = sendFrom("198.51.100.8", linked, body)

        // Assert
        assertEquals(List(60) { 403 to "wrong-time" }, replays.map { it.status to json(it.contentAsString).required("code").stringValue() })
        assertEquals(200, answer.status)
        val reason = json(replays.first().contentAsString).required("reason").stringValue()
        assertEquals(listOf(written(clock.instant()) to reason), refusalsOf(linked))
    }

    @Test
    fun `puts a record off with 503 while the memory for records is spent, keeping no refusal`() {
        // Arrange
        val linked = linked()
        val body = linked.checkout.seal(madeRecord("full"))

        // Act
        val (answer, waited) =
            whileAnotherThreadHoldsAllMemory {
                val asked = System.nanoTime()
                send(linked, body) to Duration.ofNanos(System.nanoTime() - asked)
            }

        // Assert
        assertEquals(503, answer.status)
        assertEquals(true, waited >= LONGEST_WAIT && waited < LILCADDIE_WAIT, "Put off after $waited.")
        assertEquals(0 to emptyList<Pair<String, String>>(), held(linked) to refusalsOf(linked))
    }
}
