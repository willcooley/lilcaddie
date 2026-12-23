package io.github.willcooley.clubhouse.record

import io.github.willcooley.clubhouse.testing.Linked
import io.github.willcooley.clubhouse.testing.MadeEvent
import io.github.willcooley.clubhouse.testing.ServerTest
import io.github.willcooley.clubhouse.testing.TestCheckout
import io.github.willcooley.clubhouse.testing.eventsIn
import io.github.willcooley.clubhouse.testing.eventsOfRun
import io.github.willcooley.clubhouse.testing.madeRecord
import io.github.willcooley.clubhouse.testing.seal
import io.github.willcooley.clubhouse.testing.written
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.CsvSource
import org.springframework.http.MediaType
import org.springframework.mock.web.MockHttpServletResponse
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import java.time.Duration

class ReceivingTest : ServerTest() {
    private fun field(
        answer: MockHttpServletResponse,
        name: String,
    ): String = json(answer.contentAsString).required(name).asString()

    private fun held(linked: Linked): Int = runsOf(linked).required("runs").size()

    private fun refusals(linked: Linked): Int = runsOf(linked).required("refusals").size()

    private fun stateHeld(linked: Linked): String = runsOf(linked).required("runs")[0].required("state").stringValue()

    @ParameterizedTest
    @CsvSource("full,verified", "results,signed")
    fun `marks a record by its level`(
        level: String,
        mark: String,
    ) {
        // Arrange
        val linked = linked()

        // Act
        val answer = send(linked, linked.checkout.seal(madeRecord(level)))

        // Assert
        assertEquals(200, answer.status)
        assertEquals(mark, field(answer, "mark"))
    }

    @Test
    fun `holds a record received 10 times once`() {
        // Arrange
        val linked = linked()
        val body = linked.checkout.seal(madeRecord("full"))

        // Act
        val statuses = List(10) { send(linked, body).status }

        // Assert
        assertEquals(List(10) { 200 }, statuses)
        assertEquals(1, held(linked))
    }

    @Test
    fun `refuses a changed event by its number and keeps the time and reason without the content`() {
        // Arrange
        val linked = linked()
        val record = madeRecord("full")
        val events = eventsIn(record).map { if (it["seq"] == 2) it + ("actor" to "a-changed-actor") else it }

        // Act
        val answer = send(linked, linked.checkout.seal(record + ("events" to events)))

        // Assert
        val list = runsOf(linked)
        val refusal = list.required("refusals")[0]
        assertEquals(422 to "2", answer.status to field(answer, "event"))
        assertEquals(0, list.required("runs").size())
        assertEquals(written(clock.instant()), refusal.required("at").stringValue())
        assertEquals(field(answer, "reason"), refusal.required("reason").stringValue())
        assertEquals(false, "a-changed-actor" in list.toString())
    }

    @Test
    fun `names the event changed on the way, though the body is not the one signed`() {
        // Arrange
        val linked = linked()
        val signed = linked.checkout.seal(madeRecord("full"))

        // Act
        val answer = send(linked, signed.replace("evidence:built", "evidence:spoil"), signed = signed)

        // Assert
        assertEquals(422 to "4", answer.status to field(answer, "event"))
        assertEquals(0, held(linked))
    }

    @Test
    fun `refuses a body that is not the one signed where every event agrees`() {
        // Arrange
        val linked = linked()
        val signed = linked.checkout.seal(madeRecord("full"))

        // Act
        val answer = send(linked, "$signed ", signed = signed)

        // Assert
        assertEquals(403, answer.status)
        assertEquals(0, held(linked))
    }

    @Test
    fun `refuses a sender that is not linked, a signature that is not its own and no signature`() {
        // Arrange
        val linked = linked()
        val body = linked.checkout.seal(madeRecord("full"))
        val bare = post("/api/records").contentType(MediaType.APPLICATION_JSON).content(body)

        // Act
        val statuses =
            listOf(
                send(Linked("not-a-checkout", linked.checkout), body).status,
                send(Linked(linked.id, TestCheckout()), body).status,
                mvc.perform(bare).andReturn().response.status,
            )

        // Assert
        assertEquals(listOf(403, 403, 403), statuses)
        assertEquals(0 to 0, held(linked) to refusals(linked))
    }

    @Test
    fun `refuses a record sealed by another checkout than its sender`() {
        // Arrange
        val linked = linked()

        // Act
        val answer = send(linked, TestCheckout().seal(madeRecord("full")))

        // Assert
        assertEquals(403, answer.status)
        assertEquals(0 to 1, held(linked) to refusals(linked))
    }

    @Test
    fun `refuses a message for another server with a code of its own`() {
        // Arrange
        val linked = linked()
        val body = linked.checkout.seal(madeRecord("full"))

        // Act
        val answer = send(linked, body, server = "https://elsewhere.example.com")

        // Assert
        assertEquals(403 to "wrong-address", answer.status to field(answer, "code"))
        assertEquals(0, held(linked))
    }

    @ParameterizedTest
    @CsvSource("300000,200,1", "300001,403,0", "-300000,200,1", "-300001,403,0")
    fun `takes a message whose time is at most 5 minutes off`(
        millis: Long,
        status: Int,
        kept: Int,
    ) {
        // Arrange
        val linked = linked()
        val body = linked.checkout.seal(madeRecord("full"))
        val time = clock.instant().minusMillis(millis)

        // Act
        val answer = send(linked, body, time = time)

        // Assert
        assertEquals(status, answer.status)
        assertEquals(kept, held(linked))
    }

    @Test
    fun `refuses what is no record with 400 and what is over 32 MiB with 413, keeping neither`() {
        // Arrange
        val linked = linked()
        val bodies = listOf("not a record", " ".repeat(33_554_432), " ".repeat(33_554_433))

        // Act
        val statuses = bodies.map { send(linked, it).status }

        // Assert
        assertEquals(listOf(400, 400, 413), statuses)
        assertEquals(0 to 3, held(linked) to refusals(linked))
    }

    @Test
    fun `refuses the 61st record in a minute, from that checkout only`() {
        // Arrange
        val linked = linked()
        val other = linked("other")
        val body = linked.checkout.seal(madeRecord("full"))
        val first = List(60) { send(linked, body).status }

        // Act
        val next = send(linked, body).status

        // Assert
        assertEquals(List(60) { 200 }, first)
        assertEquals(429, next)
        assertEquals(200, send(other, other.checkout.seal(madeRecord("full"))).status)
    }

    @Test
    fun `takes a later record that continues the one it holds`() {
        // Arrange
        val linked = linked()
        send(linked, linked.checkout.seal(madeRecord("full", eventsOfRun().take(3), "active")))

        // Act
        val answer = send(linked, linked.checkout.seal(madeRecord("full")))

        // Assert
        assertEquals(200, answer.status)
        assertEquals(1 to "completed", held(linked) to stateHeld(linked))
    }

    @Test
    fun `refuses a later record that does not continue the one it holds, and keeps that one`() {
        // Arrange
        val linked = linked()
        send(linked, linked.checkout.seal(madeRecord("full")))
        val another = eventsOfRun().take(2) + MadeEvent(3, "run.failed", mapOf("reason" to "Another"))

        // Act
        val answer = send(linked, linked.checkout.seal(madeRecord("full", another, "failed")))

        // Assert
        assertEquals(409, answer.status)
        assertEquals("completed", stateHeld(linked))
    }

    @Test
    fun `refuses a record of as many events as the one it holds whose last event is another, and keeps that one`() {
        // Arrange
        val linked = linked()
        send(linked, linked.checkout.seal(madeRecord("full", eventsOfRun().take(3), "active")))
        val another = eventsOfRun().take(2) + MadeEvent(3, "run.failed", mapOf("reason" to "Another"))

        // Act
        val answer = send(linked, linked.checkout.seal(madeRecord("full", another, "failed")))

        // Assert
        assertEquals(409, answer.status)
        assertEquals(1 to "active", held(linked) to stateHeld(linked))
    }

    @Test
    fun `refuses a shorter record than the one it holds, and keeps that one`() {
        // Arrange
        val linked = linked()
        send(linked, linked.checkout.seal(madeRecord("full")))

        // Act
        val answer = send(linked, linked.checkout.seal(madeRecord("full", eventsOfRun().take(3), "active")))

        // Assert
        assertEquals(409, answer.status)
        assertEquals("completed", stateHeld(linked))
    }

    @Test
    fun `shows the level sent last, also where that record was received before`() {
        // Arrange
        val linked = linked()
        val full = linked.checkout.seal(madeRecord("full"))
        send(linked, full)
        send(linked, linked.checkout.seal(madeRecord("results")))

        // Act
        val answer = send(linked, full)

        // Assert
        assertEquals("verified", field(answer, "mark"))
        val run = read("/api/checkouts/${linked.id}/runs/r_1")
        assertEquals(listOf("verified", "full", "Ship it"), listOf("mark", "level", "goal").map { run.required(it).stringValue() })
    }

    @Test
    fun `keeps the later record where an older one is received again`() {
        // Arrange
        val linked = linked()
        val older = linked.checkout.seal(madeRecord("full", eventsOfRun().take(3), "active"))
        send(linked, older)
        send(linked, linked.checkout.seal(madeRecord("full")))

        // Act
        val answer = send(linked, older)

        // Assert
        assertEquals(200, answer.status)
        assertEquals(1 to "completed", held(linked) to stateHeld(linked))
    }

    @Test
    fun `keeps the latest 100 refusals of a checkout`() {
        // Arrange
        val linked = linked()
        List(2) { List(50) { send(linked, "{}") }.also { clock.pass(Duration.ofMinutes(2)) } }
        val oldest = written(clock.instant().minus(Duration.ofMinutes(4)))

        // Act
        send(linked, "{}")

        // Assert
        val times = runsOf(linked).required("refusals").toList().map { it.required("at").stringValue() }
        assertEquals(100, times.size)
        assertEquals(49, times.count { it == oldest })
    }

    @Test
    fun `keeps the runs of two checkouts apart though their ids are the same`() {
        // Arrange
        val one = linked("one")
        val two = linked("two")
        send(one, one.checkout.seal(madeRecord("full")))

        // Act
        val answer = send(two, two.checkout.seal(madeRecord("full", eventsOfRun().take(3), "active")))

        // Assert
        assertEquals(200, answer.status)
        assertEquals("completed" to "active", stateHeld(one) to stateHeld(two))
    }
}
