package io.github.willcooley.clubhouse.access

import io.github.willcooley.clubhouse.testing.ADMINISTRATOR
import io.github.willcooley.clubhouse.testing.BEGIN_SIGN_IN
import io.github.willcooley.clubhouse.testing.HeldRunRow
import io.github.willcooley.clubhouse.testing.READER
import io.github.willcooley.clubhouse.testing.ServerTest
import io.github.willcooley.clubhouse.testing.checkoutIn
import io.github.willcooley.clubhouse.testing.listedRuns
import io.github.willcooley.clubhouse.testing.minute
import io.github.willcooley.clubhouse.testing.runsIn
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import java.time.Duration

/** A server where no identity provider is set: the two keys are the way in, as before. */
class KeysWithoutCompanySignInTest : ServerTest() {
    @Test
    fun `says to anyone that the way of signing in is the keys, and begins no company sign-in`() {
        // Arrange
        val nobody = null

        // Act
        val answer = call(get("/api/session"), nobody)

        // Assert
        assertEquals(200, answer.status)
        assertEquals("""{"way":"keys","caller":null}""", json(answer.contentAsString).toString())
        assertEquals(401 to null, call(get(BEGIN_SIGN_IN), nobody).let { it.status to it.getHeader("Location") })
    }

    @Test
    fun `says which key a session was opened with, and no name`() {
        // Arrange
        val sessions = listOf(READER, ADMINISTRATOR).map(::signedIn)

        // Act
        val answers = sessions.map { json(call(get("/api/session"), it).contentAsString).toString() }

        // Assert
        assertEquals(
            listOf(
                """{"way":"keys","caller":{"role":"reader","name":null,"account":false}}""",
                """{"way":"keys","caller":{"role":"administrator","name":null,"account":false}}""",
            ),
            answers,
        )
    }

    @Test
    fun `lets the administrator's key make and list projects`() {
        // Arrange
        val administrator = signedIn(ADMINISTRATOR)

        // Act
        val made = call(post("/api/projects").contentType(MediaType.APPLICATION_JSON).content("""{"name":"Shop"}"""), administrator)

        // Assert
        assertEquals(200, made.status)
        assertEquals(
            listOf("Shop"),
            json(call(get("/api/projects"), administrator).contentAsString).required("projects").toList().map { it.required("name").stringValue() },
        )
    }

    @Test
    fun `refuses the reader's key the projects with 403, recording which key asked for what`() {
        // Arrange
        val reader = signedIn(READER)

        // Act
        val answer = call(get("/api/projects"), reader)

        // Assert
        assertEquals(403, answer.status)
        assertEquals(
            listOf(listOf("the reader's key", "refused", "GET /api/projects")),
            database.sql("select who, kind, what from use_record").query { row, _ -> (1..3).map(row::getString) }.list(),
        )
    }

    @Test
    fun `refuses the reader's key one project with 403, saying nothing of it and recording which key asked for what`() {
        // Arrange
        val administrator = signedIn(ADMINISTRATOR)
        val made = call(post("/api/projects").contentType(MediaType.APPLICATION_JSON).content("""{"name":"Shop"}"""), administrator)
        val id = json(made.contentAsString).required("id").stringValue()
        val reader = signedIn(READER)
        database.sql("delete from use_record").update()

        // Act
        val answer = call(get("/api/projects/$id"), reader)

        // Assert
        assertEquals(403 to """{"reason":"You are signed in, but may not do this."}""", answer.status to json(answer.contentAsString).toString())
        assertEquals(
            listOf(listOf("the reader's key", "refused", "GET /api/projects/$id")),
            database.sql("select who, kind, what from use_record").query { row, _ -> (1..3).map(row::getString) }.list(),
        )
    }

    @Test
    fun `shows the reader's key the runs of every checkout, in no project or in one, most recently received first`() {
        // Arrange
        checkoutIn(database, "c_shop", "shop")
        checkoutIn(database, "c_loose", "loose")
        val made = call(post("/api/projects").contentType(MediaType.APPLICATION_JSON).content("""{"name":"Shop"}"""), signedIn(ADMINISTRATOR))
        val id = json(made.contentAsString).required("id").stringValue()
        call(
            post("/api/projects/$id/repositories").contentType(MediaType.APPLICATION_JSON).content("""{"name":"shop"}"""),
            signedIn(ADMINISTRATOR),
        )
        val runs = listOf(HeldRunRow("c_loose", "loose", "r_1", minute(1)), HeldRunRow("c_shop", "shop", "r_1", minute(2), state = "failed"))
        runsIn(database, runs)
        val reader = signedIn(READER)

        // Act
        val answer = call(get("/api/runs"), reader)

        // Assert
        assertEquals(
            200 to json("""{"runs":${listedRuns(runs.reversed())},"next":null}"""),
            answer.status to json(answer.contentAsString),
        )
    }

    @Test
    fun `shows the reader's key every checkout, in no project or in one`() {
        // Arrange
        listOf("shop", "loose").forEach { linked(it) }
        val made = call(post("/api/projects").contentType(MediaType.APPLICATION_JSON).content("""{"name":"Shop"}"""), signedIn(ADMINISTRATOR))
        val id = json(made.contentAsString).required("id").stringValue()
        call(
            post("/api/projects/$id/repositories").contentType(MediaType.APPLICATION_JSON).content("""{"name":"shop"}"""),
            signedIn(ADMINISTRATOR),
        )

        // Act
        val list = read("/api/checkouts")

        // Assert
        assertEquals(listOf("loose", "shop"), list.required("repositories").toList().map { it.required("name").stringValue() })
        assertEquals("""["reader",null]""", "[${list.required("role")},${list.required("projects")}]")
    }

    @Test
    fun `still takes a key's session that is exactly 8 hours old, and refuses it a second later`() {
        // Arrange
        val session = signedIn(READER)
        clock.pass(Duration.ofHours(8))
        val atTheLimit = call(get("/api/checkouts"), session).status

        // Act
        clock.pass(Duration.ofSeconds(1))
        val answer = call(get("/api/checkouts"), session)

        // Assert
        assertEquals(200 to 401, atTheLimit to answer.status)
    }
}
