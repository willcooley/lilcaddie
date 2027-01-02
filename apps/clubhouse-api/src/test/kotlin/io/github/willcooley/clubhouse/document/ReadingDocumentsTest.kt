package io.github.willcooley.clubhouse.document

import io.github.willcooley.clubhouse.testing.ADMINISTRATOR
import io.github.willcooley.clubhouse.testing.READER
import io.github.willcooley.clubhouse.testing.ServerTest
import io.github.willcooley.clubhouse.testing.linkedWithARun
import io.github.willcooley.clubhouse.testing.madeSet
import io.github.willcooley.clubhouse.testing.plainJson
import io.github.willcooley.clubhouse.testing.sendDocuments
import io.github.willcooley.clubhouse.testing.written
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post

private const val SPEC = "docs/features/export/spec.md"
private const val PLAN = "docs/features/export/plan.md"

/** What a person, or a program with the reader's key, is given of the documents of a run. */
class ReadingDocumentsTest : ServerTest() {
    private fun listOf(checkout: String) = "/api/checkouts/$checkout/runs/r_1/documents"

    private fun textOf(
        checkout: String,
        file: String,
        run: String = "r_1",
    ) = get("/api/checkouts/$checkout/runs/$run/documents/text").param("file", file)

    @Test
    fun `lists the documents of a run in the order sent, each with its size, what was left out with why, and when the set came`() {
        // Arrange
        val linked = linkedWithARun()
        val set = madeSet(listOf(SPEC to "# Spéc", PLAN to "# Plan"), listOf("docs/a\\b.md" to "name", "docs/big.md" to "size"))
        sendDocuments(linked, plainJson(set))

        // Act
        val answer = call(get(listOf(linked.id)), signedIn(ADMINISTRATOR))

        // Assert
        val expected =
            """
            {"receivedAt":"${written(clock.instant())}",
             "documents":[{"file":"$SPEC","bytes":7},{"file":"$PLAN","bytes":6}],
             "leftOut":[{"file":"docs/a\\b.md","why":"name"},{"file":"docs/big.md","why":"size"}]}
            """.trimIndent()
        assertEquals(200 to json(expected), answer.status to json(answer.contentAsString))
    }

    @Test
    fun `lists nothing, received at no time, for a run without a set`() {
        // Arrange
        val linked = linkedWithARun()

        // Act
        val listed = read(listOf(linked.id))

        // Assert
        assertEquals(json("""{"receivedAt":null,"documents":[],"leftOut":[]}"""), listed)
    }

    @Test
    fun `gives the text of a document as it was sent, its markup and line breaks as they are`() {
        // Arrange
        val linked = linkedWithARun()
        val text = "# Spec\n\n<script>alert(1)</script>\n  - \"one\""
        sendDocuments(linked, plainJson(madeSet(listOf(SPEC to text))))

        // Act
        val answer = call(textOf(linked.id, SPEC), signedIn(ADMINISTRATOR))

        // Assert
        assertEquals(200, answer.status)
        assertEquals("application/json", answer.contentType)
        assertEquals(json(plainJson(mapOf("file" to SPEC, "text" to text))), json(answer.contentAsString))
    }

    @Test
    fun `gives the reader what it gives an administrator`() {
        // Arrange
        val linked = linkedWithARun()
        sendDocuments(linked, plainJson(madeSet(listOf(SPEC to "# Spec"))))

        // Act
        val answers =
            listOf(ADMINISTRATOR, READER).map { key ->
                listOf(get(listOf(linked.id)), textOf(linked.id, SPEC)).map { call(it, signedIn(key)).run { status to contentAsString } }
            }

        // Assert
        assertEquals(listOf(200, 200), answers[1].map { it.first })
        assertEquals(answers[0], answers[1])
    }

    @Test
    fun `answers 404 for a file the set does not hold, for a run it does not hold and for a checkout there is not`() {
        // Arrange
        val linked = linkedWithARun()
        sendDocuments(linked, plainJson(madeSet(listOf(SPEC to "# Spec"), listOf(PLAN to "size"))))
        val session = signedIn(ADMINISTRATOR)
        val asked =
            listOf(
                textOf(linked.id, PLAN),
                textOf(linked.id, "../$SPEC"),
                textOf(linked.id, "$SPEC\u0000"),
                textOf(linked.id, SPEC, run = "r_2"),
                textOf("c_none", SPEC),
                get("/api/checkouts/${linked.id}/runs/r_2/documents"),
                get(listOf("c_none")),
            )

        // Act
        val answers = asked.map { call(it, session).status }

        // Assert
        assertEquals(List(7) { 404 }, answers)
    }

    @Test
    fun `refuses to list or give a document to nobody signed in with 401`() {
        // Arrange
        val linked = linkedWithARun()
        val sent = sendDocuments(linked, plainJson(madeSet(listOf(SPEC to "# Spec"))))

        // Act
        val answers = listOf(get(listOf(linked.id)), textOf(linked.id, SPEC)).map { call(it) }

        // Assert
        assertEquals(200, sent.status)
        assertEquals(List(2) { 401 to false }, answers.map { it.status to it.contentAsString.contains("Spec") })
    }

    @Test
    fun `goes on giving the documents of a revoked checkout`() {
        // Arrange
        val linked = linkedWithARun()
        sendDocuments(linked, plainJson(madeSet(listOf(SPEC to "# Spec"))))
        call(post("/api/checkouts/${linked.id}/revocation"), signedIn(ADMINISTRATOR))

        // Act
        val answer = call(textOf(linked.id, SPEC), signedIn(READER))

        // Assert
        assertEquals(200 to json("""{"file":"$SPEC","text":"# Spec"}"""), answer.status to json(answer.contentAsString))
    }
}
