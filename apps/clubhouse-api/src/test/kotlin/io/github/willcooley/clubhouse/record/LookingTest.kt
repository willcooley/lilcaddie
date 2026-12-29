package io.github.willcooley.clubhouse.record

import io.github.willcooley.clubhouse.testing.READER
import io.github.willcooley.clubhouse.testing.ServerTest
import io.github.willcooley.clubhouse.testing.eventsOfRun
import io.github.willcooley.clubhouse.testing.madeRecord
import io.github.willcooley.clubhouse.testing.plainJson
import io.github.willcooley.clubhouse.testing.seal
import io.github.willcooley.clubhouse.testing.written
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import tools.jackson.databind.JsonNode
import java.time.Duration

class LookingTest : ServerTest() {
    private fun texts(
        node: JsonNode,
        vararg fields: String,
    ): List<String> = fields.map { node.required(it).stringValue() }

    @Test
    fun `lists a checkout with the level it last sent and when`() {
        // Arrange
        val linked = linked("shop")
        send(linked, linked.checkout.seal(madeRecord("results")))

        // Act
        val list = read("/api/checkouts")

        // Assert
        val repository = list.required("repositories")[0]
        assertEquals(listOf("shop"), texts(repository, "name"))
        assertEquals(
            listOf(linked.id, "results", written(clock.instant())),
            texts(repository.required("checkouts")[0], "id", "level", "lastRecordAt"),
        )
    }

    @Test
    fun `lists a checkout's runs with state, mark and time received`() {
        // Arrange
        val linked = linked()
        send(linked, linked.checkout.seal(madeRecord("results")))

        // Act
        val run = runsOf(linked).required("runs")[0]

        // Assert
        assertEquals(
            listOf("r_1", "completed", "signed", written(clock.instant())),
            texts(run, "id", "state", "mark", "receivedAt"),
        )
    }

    @Test
    fun `lists 100 runs to a page and the 101st on the next`() {
        // Arrange
        val linked = linked()
        repeat(101) {
            if (it == 60) clock.pass(Duration.ofSeconds(60))
            send(linked, linked.checkout.seal(madeRecord("results", eventsOfRun("r_$it"))))
        }
        val first = runsOf(linked)

        // Act
        val second = read("/api/checkouts/${linked.id}/runs?after=${first.required("next").stringValue()}")

        // Assert
        assertEquals(listOf(100, 1), listOf(first, second).map { it.required("runs").size() })
        assertEquals(true, second.required("next").isNull)
    }

    @Test
    fun `shows a run's phases with the result of each check`() {
        // Arrange
        val linked = linked()
        send(linked, linked.checkout.seal(madeRecord("results")))

        // Act
        val run = read("/api/checkouts/${linked.id}/runs/r_1")

        // Assert
        val judged = mapOf("enforced" to true, "evaluated" to true)
        val checks =
            listOf(
                mapOf("name" to "command:test", "passed" to true) + judged,
                mapOf("name" to "evidence:built", "passed" to false) + judged,
            )
        assertEquals(json(plainJson(listOf(mapOf("name" to "build", "checks" to checks)))), run.required("phases"))
    }

    @Test
    fun `checks a held record again from what is stored`() {
        // Arrange
        val linked = linked()
        send(linked, linked.checkout.seal(madeRecord("full")))
        clock.pass(Duration.ofHours(1))

        // Act
        val answer = call(post("/api/checkouts/${linked.id}/runs/r_1/check"), signedIn(READER))

        // Assert
        assertEquals(200, answer.status)
        assertEquals(listOf("verified", written(clock.instant())), texts(json(answer.contentAsString), "mark", "checkedAt"))
    }

    @Test
    fun `says not verified of a held record that no longer agrees, in place of its mark`() {
        // Arrange
        val linked = linked()
        val body = linked.checkout.seal(madeRecord("full"))
        send(linked, body)
        database
            .sql("update records set body = ?")
            .param(body.replace("evidence:built", "evidence:spoil").toByteArray())
            .update()

        // Act
        val run = read("/api/checkouts/${linked.id}/runs/r_1")

        // Assert
        assertEquals(listOf("not verified"), texts(run, "mark"))
        assertEquals(listOf("not verified"), texts(runsOf(linked).required("runs")[0], "mark"))
    }

    @Test
    fun `lists 100 checkouts with 1,000 runs within 2 seconds`() {
        // Arrange
        repeat(100) { number ->
            val linked = linked("repository $number")
            repeat(10) { send(linked, linked.checkout.seal(madeRecord("results", eventsOfRun("r_$it")))) }
        }
        val session = signedIn(READER)
        val before = System.nanoTime()

        // Act
        val answer = call(get("/api/checkouts"), session)

        // Assert
        val millis = (System.nanoTime() - before) / 1_000_000
        assertEquals(100, json(answer.contentAsString).required("repositories").size())
        assertEquals(true, millis <= 2_000, "It took $millis ms.")
    }

    @Test
    fun `lists 100 checkouts to a page and the 101st on the next`() {
        // Arrange
        val ids = List(101) { linked("repository %03d".format(it)).id }
        val first = read("/api/checkouts")

        // Act
        val second = read("/api/checkouts?after=${first.required("next").stringValue()}")

        // Assert
        val pages = listOf(first, second).map { page -> page.required("repositories").toList().flatMap { it.required("checkouts").toList() } }
        assertEquals(listOf(100, 1), pages.map { it.size })
        assertEquals(ids.toSet(), pages.flatten().map { it.required("id").stringValue() }.toSet())
        assertEquals(listOf("repository 100"), texts(second.required("repositories")[0], "name"))
        assertEquals(true, second.required("next").isNull)
    }
}
