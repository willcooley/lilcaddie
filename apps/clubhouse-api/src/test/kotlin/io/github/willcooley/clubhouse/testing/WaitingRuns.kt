package io.github.willcooley.clubhouse.testing

import org.junit.jupiter.api.extension.ExtendWith
import org.springframework.boot.test.system.CapturedOutput
import org.springframework.boot.test.system.OutputCaptureExtension
import org.springframework.mock.web.MockHttpServletResponse
import org.springframework.test.annotation.DirtiesContext
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import java.time.Duration

/** How long a message may take to come where no other is due, and longer than one thing a server does takes. */
val SOON: Duration = Duration.ofSeconds(15)

/** Waits until [holds], and fails, saying [what] did not come, where that takes longer than [within]. */
fun awaitThat(
    what: String,
    within: Duration = SOON,
    holds: () -> Boolean,
) {
    val end = System.nanoTime() + within.toNanos()
    while (!holds()) {
        check(System.nanoTime() < end) { "This did not come within ${within.toSeconds()} seconds: $what." }
        Thread.sleep(20)
    }
}

/** The start of a run, its one phase, and what came after, numbered on from there: each a kind of event and its payload. */
fun eventsFrom(
    phase: String = "ship",
    loop: String = "ship",
    vararg after: Pair<String, Map<String, Any?>>,
): List<MadeEvent> =
    listOf(
        MadeEvent(1, "run.started", mapOf("loop" to loop, "hash" to "abc", "goal" to "Ship it")),
        MadeEvent(2, "phase.entered", mapOf("phase" to phase, "index" to 0)),
    ) + after.mapIndexed { index, (kind, payload) -> MadeEvent(3 + index, kind, payload) }

val COMES_TO_WAIT = "run.escalated" to mapOf("reason" to "A person decides")
val GOES_ON = "run.active" to mapOf("reason" to "Approved")

/** Something that happens to a run and leaves the state it is in. */
val IS_JUDGED = "gates.evaluated" to mapOf("phase" to "ship", "results" to emptyList<Any>())

/** The whole server, which posts what waits to [StandInPlace]. Its thread ends with each class, whose tables it reads. */
@DirtiesContext
@ExtendWith(OutputCaptureExtension::class)
abstract class TellingServerTest : ServerTest() {
    /** Sends the record of a run of [from] with these events, in [status], as lilcaddie does each time a run changes. */
    fun sendRun(
        from: Linked,
        events: List<MadeEvent>,
        status: String = "escalated",
        level: String = "results",
    ): MockHttpServletResponse {
        val record = madeRecord(level, events, status)
        val loop = events.first().payload["loop"]
        return send(from, from.checkout.seal(record + ("run" to runIn(record) + ("loop" to loop))))
    }

    /** Sends the record of a run of [from] that came to wait, which the server keeps. */
    fun comesToWait(from: Linked) {
        val answer = sendRun(from, eventsFrom(after = arrayOf(COMES_TO_WAIT)))
        check(answer.status == 200) { "The record was answered with ${answer.status}: ${answer.contentAsString}" }
    }

    fun awaitPosts(
        from: Linked,
        count: Int,
    ) = awaitThat("message $count about the checkout") { StandInPlace.postedAbout(from).size >= count }

    /**
     * Waits until everything due now was posted. Messages go one after another, the one due first first, so that of a new
     * wait is the last. The clock stands still between passes: without this one, what is due at the same time has no order.
     */
    fun awaitAllThatIsDue() {
        clock.pass(Duration.ofMillis(1))
        val last = linked("the-last")
        comesToWait(last)
        awaitPosts(last, 1)
    }

    /** The lines of the log that name [from]. */
    fun linesAbout(
        from: Linked,
        output: CapturedOutput,
    ): List<String> = output.all.lines().filter { from.id in it }

    /** Waits until the server said [count] times that a message about [from] was not taken. */
    fun awaitNotTaken(
        from: Linked,
        output: CapturedOutput,
        count: Int,
    ) = awaitThat("line $count of the log about the checkout") { linesAbout(from, output).size >= count }

    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun place(registry: DynamicPropertyRegistry) {
            registry.add("CLUBHOUSE_WEBHOOK") { StandInPlace.address }
        }
    }
}
