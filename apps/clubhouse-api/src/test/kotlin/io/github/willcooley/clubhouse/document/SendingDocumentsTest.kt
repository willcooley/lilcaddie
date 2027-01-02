package io.github.willcooley.clubhouse.document

import io.github.willcooley.clubhouse.testing.ADMINISTRATOR
import io.github.willcooley.clubhouse.testing.Linked
import io.github.willcooley.clubhouse.testing.ServerTest
import io.github.willcooley.clubhouse.testing.TestCheckout
import io.github.willcooley.clubhouse.testing.atOnce
import io.github.willcooley.clubhouse.testing.documentsKept
import io.github.willcooley.clubhouse.testing.eventsOfRun
import io.github.willcooley.clubhouse.testing.linkedWithARun
import io.github.willcooley.clubhouse.testing.madeRecord
import io.github.willcooley.clubhouse.testing.madeSet
import io.github.willcooley.clubhouse.testing.padded
import io.github.willcooley.clubhouse.testing.plainJson
import io.github.willcooley.clubhouse.testing.seal
import io.github.willcooley.clubhouse.testing.sendDocuments
import io.github.willcooley.clubhouse.testing.storedBytes
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.MethodSource
import org.springframework.mock.web.MockHttpServletResponse
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import java.time.Duration

private const val SPEC = "docs/features/export/spec.md"
private const val PLAN = "docs/features/export/plan.md"

/** The largest document: 512 KiB. */
private const val LARGEST_DOCUMENT = 512 * 1024

/** The largest set: 16 MiB. */
private const val LARGEST_SET = 16 * 1024 * 1024

/** A set of one good document, whose last field, or one more, is as a test says. */
private fun spoiled(vararg fields: Pair<String, Any?>): String = plainJson(madeSet(listOf(SPEC to "# Spec")) + fields)

private fun named(file: String): String = plainJson(madeSet(listOf(file to "# Spec")))

/** A linked checkout sends the documents of a run: what the server keeps of a set, and what it refuses. */
class SendingDocumentsTest : ServerTest() {
    private fun codeOf(answer: MockHttpServletResponse): Pair<Int, String?> =
        answer.status to answer.contentAsString.takeIf { it.isNotEmpty() }?.let { json(it).get("code")?.stringValue() }

    @Test
    fun `keeps a set as the documents of a run it holds, and answers how many it kept`() {
        // Arrange
        val linked = linkedWithARun()
        val body = plainJson(madeSet(listOf(SPEC to "# Spec\n\nAC-1", PLAN to "# Plan")))

        // Act
        val answer = sendDocuments(linked, body)

        // Assert
        assertEquals(200 to json("""{"documents":2}"""), answer.status to json(answer.contentAsString))
        assertEquals(listOf(listOf(linked.id, "r_1", SPEC, "# Spec\n\nAC-1"), listOf(linked.id, "r_1", PLAN, "# Plan")), documentsKept())
    }

    @Test
    fun `keeps a new set of a run in place of the old one, leaving another run's as it was`() {
        // Arrange
        val linked = linkedWithARun()
        send(linked, linked.checkout.seal(madeRecord("full", eventsOfRun("r_2"))))
        sendDocuments(linked, plainJson(madeSet(listOf(SPEC to "# Spec", PLAN to "# Plan"))))
        sendDocuments(linked, plainJson(madeSet(listOf(SPEC to "# Of the other"), run = "r_2")))

        // Act
        val answer = sendDocuments(linked, plainJson(madeSet(listOf(PLAN to "# Another plan"))))

        // Assert
        assertEquals(200, answer.status)
        assertEquals(listOf(listOf(linked.id, "r_1", PLAN, "# Another plan"), listOf(linked.id, "r_2", SPEC, "# Of the other")), documentsKept())
    }

    @Test
    fun `counts the bytes of a set with those of the checkout's records, and of the new one alone once it takes the old one's place`() {
        // Arrange
        val linked = linkedWithARun()
        val ofTheRecord = storedBytes(linked)
        val first = plainJson(madeSet(listOf(SPEC to "x".repeat(3_000))))
        val second = plainJson(madeSet(listOf(SPEC to "é".repeat(500))))

        // Act
        val counted =
            listOf(first, second).map {
                sendDocuments(linked, it)
                storedBytes(linked)
            }

        // Assert
        assertEquals(listOf(ofTheRecord + first.toByteArray().size, ofTheRecord + second.toByteArray().size), counted)
    }

    @Test
    fun `counts the bytes of the set it keeps where two of one run come at once`() {
        // Arrange
        val linked = linkedWithARun()
        val ofTheRecord = storedBytes(linked)
        val bodies = listOf(1_000, 2_000).map { plainJson(madeSet(listOf(SPEC to "x".repeat(it)))) }

        // Act
        val answers = atOnce(bodies.map { { sendDocuments(linked, it).status } })

        // Assert
        val kept = database.sql("select bytes from document_sets").query(Long::class.java).single()
        assertEquals(listOf(200, 200), answers)
        assertEquals(true, kept in bodies.map { it.length.toLong() })
        assertEquals(ofTheRecord + kept, storedBytes(linked))
    }

    @Test
    fun `refuses a set of a checkout that is not linked, for another server, of another time, or not as signed, as it refuses such a record`() {
        // Arrange
        val linked = linkedWithARun()
        val body = plainJson(madeSet(listOf(SPEC to "# Spec")))
        val record = linked.checkout.seal(madeRecord("full"))
        val stranger = Linked(linked.id, TestCheckout())
        val late = clock.instant() - Duration.ofMinutes(6)
        val other = "https://other.example.com"

        // Act
        val answers =
            listOf(
                sendDocuments(stranger, body),
                sendDocuments(linked, body, server = other),
                sendDocuments(linked, body, time = late),
                sendDocuments(linked, body, signed = body.replace("Spec", "Spek")),
            )

        // Assert
        val ofRecords =
            listOf(
                send(stranger, record),
                send(linked, record, server = other),
                send(linked, record, time = late),
                send(linked, record, signed = record.replace("Ship", "Shop")),
            )
        assertEquals(List(4) { 403 }, answers.map { it.status })
        assertEquals(ofRecords.map(::codeOf), answers.map(::codeOf))
        assertEquals(emptyList<List<String>>(), documentsKept())
    }

    @Test
    fun `refuses the set of a revoked checkout with 403, keeping what it held`() {
        // Arrange
        val linked = linkedWithARun()
        sendDocuments(linked, plainJson(madeSet(listOf(SPEC to "# Spec"))))
        call(post("/api/checkouts/${linked.id}/revocation"), signedIn(ADMINISTRATOR))

        // Act
        val answer = sendDocuments(linked, plainJson(madeSet(listOf(SPEC to "# Another"))))

        // Assert
        assertEquals(403, answer.status)
        assertEquals(listOf(listOf(linked.id, "r_1", SPEC, "# Spec")), documentsKept())
    }

    @Test
    fun `refuses with 409 a set of a run it does not hold for that checkout, though it holds one of that id for another`() {
        // Arrange
        linkedWithARun("shop")
        val other = linked("billing")

        // Act
        val answer = sendDocuments(other, plainJson(madeSet(listOf(SPEC to "# Spec"))))

        // Assert
        assertEquals(409, answer.status)
        assertEquals(emptyList<List<String>>() to 0L, documentsKept() to storedBytes(other))
    }

    @Test
    fun `takes a set of 80 documents, 1,000 names left out, and a document of 512 KiB under a name of 400 characters`() {
        // Arrange
        val linked = linkedWithARun()
        val longest = "d/".padEnd(400, 'n')
        val documents = List(79) { "d/$it.md" to "a" } + (longest to "é".repeat(LARGEST_DOCUMENT / 2))

        // Act
        val answer = sendDocuments(linked, plainJson(madeSet(documents, List(1_000) { "d/left$it.md" to "number" })))

        // Assert
        assertEquals(200 to json("""{"documents":80}"""), answer.status to json(answer.contentAsString))
        assertEquals(80, documentsKept().size)
    }

    @Test
    fun `takes a set of 16 MiB and refuses one a byte larger with 413, keeping the first`() {
        // Arrange
        val linked = linkedWithARun()
        val full = List(31) { "d/$it.md" to "a".repeat(LARGEST_DOCUMENT) }
        val ofSize = { size: Int -> padded(size) { plainJson(madeSet(full + ("d/last.md" to it))) }.decodeToString() }

        // Act
        val answers = listOf(LARGEST_SET, LARGEST_SET + 1).map { sendDocuments(linked, ofSize(it)).status }

        // Assert
        assertEquals(listOf(200, 413), answers)
        assertEquals(LARGEST_SET.toLong(), database.sql("select bytes from document_sets").query(Long::class.java).single())
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("tooLarge")
    fun `refuses with 413, keeping what it held, a set of`(
        what: String,
        body: String,
    ) {
        // Arrange
        val linked = linkedWithARun()
        sendDocuments(linked, plainJson(madeSet(listOf(SPEC to "# Spec"))))

        // Act
        val answer = sendDocuments(linked, body)

        // Assert
        assertEquals(413, answer.status, what)
        assertEquals(listOf(listOf(linked.id, "r_1", SPEC, "# Spec")), documentsKept())
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("ofAnotherForm")
    fun `refuses with 400, keeping what it held, a set`(
        what: String,
        body: String,
    ) {
        // Arrange
        val linked = linkedWithARun()
        sendDocuments(linked, plainJson(madeSet(listOf(SPEC to "# Spec"))))

        // Act
        val answer = sendDocuments(linked, body)

        // Assert
        assertEquals(400, answer.status, what)
        assertEquals(listOf(listOf(linked.id, "r_1", SPEC, "# Spec")), documentsKept())
    }

    @Test
    fun `takes 60 sets of a checkout in a minute beside its records, and refuses the next with 429, keeping the last it took`() {
        // Arrange
        val linked = linkedWithARun()

        // Act
        val answers = List(61) { sendDocuments(linked, plainJson(madeSet(listOf(SPEC to "# Number $it")))).status }

        // Assert
        assertEquals(List(60) { 200 } + 429, answers)
        assertEquals(listOf(listOf(linked.id, "r_1", SPEC, "# Number 59")), documentsKept())
    }

    @Test
    fun `counts a refused set among no refusals of the checkout's records`() {
        // Arrange
        val linked = linkedWithARun()

        // Act
        val answer = sendDocuments(linked, "{}")

        // Assert
        assertEquals(400, answer.status)
        assertEquals(0, runsOf(linked).required("refusals").size())
    }

    companion object {
        @JvmStatic
        fun tooLarge(): List<Array<String>> =
            listOf(
                arrayOf("81 documents", plainJson(madeSet(List(81) { "d/$it.md" to "a" }))),
                arrayOf("a document a byte larger than 512 KiB", plainJson(madeSet(listOf(SPEC to "é".repeat(LARGEST_DOCUMENT / 2) + "a")))),
                arrayOf("1,001 names left out", plainJson(madeSet(listOf(SPEC to "a"), List(1_001) { "d/$it.md" to "number" }))),
            )

        @JvmStatic
        fun ofAnotherForm(): List<Array<String>> =
            listOf(
                arrayOf("that is a list", "[]"),
                arrayOf("that is no JSON", "# Spec"),
                arrayOf("written with a space, not in the one form", spoiled().replaceFirst(":", ": ")),
                arrayOf("of another format", spoiled("format" to "lilcaddie.documents/2")),
                arrayOf("with a field too many", spoiled("also" to "this")),
                arrayOf("without its list of what was left out", plainJson(madeSet(listOf(SPEC to "# Spec")) - "leftOut")),
                arrayOf("of a run whose id is no id", spoiled("run" to "../r_1")),
                arrayOf("whose documents are a text", spoiled("documents" to "# Spec")),
                arrayOf("of a document whose text is a number", spoiled("documents" to listOf(mapOf("file" to SPEC, "text" to 1)))),
                arrayOf("of a document with a field too many", spoiled("documents" to listOf(mapOf("file" to SPEC, "text" to "a", "by" to "me")))),
                arrayOf("of a file without a name", named("")),
                arrayOf("of an absolute file", named("/etc/passwd")),
                arrayOf("of a file on a drive", named("C:/secret.md")),
                arrayOf("of a file that climbs out", named("docs/../../secret.md")),
                arrayOf("of a file with an empty part", named("docs//spec.md")),
                arrayOf("of a file named with a backslash", named("docs\\spec.md")),
                arrayOf("of a file whose name holds a character nobody sees", named("docs/sp\u200Bec.md")),
                arrayOf("of a file whose name has 401 characters", named("d/".padEnd(401, 'n'))),
                arrayOf("that names one file twice", plainJson(madeSet(listOf(SPEC to "a", SPEC to "b")))),
                arrayOf("that leaves a file out for a reason nobody agreed", plainJson(madeSet(listOf(SPEC to "a"), listOf(PLAN to "boring")))),
                arrayOf("that leaves out a file without a name", plainJson(madeSet(listOf(SPEC to "a"), listOf("" to "size")))),
                arrayOf("whose text holds a NUL character", plainJson(madeSet(listOf(SPEC to "a\u0000b")))),
                arrayOf("whose text holds half a character", plainJson(madeSet(listOf(SPEC to "HALF"))).replace("HALF", "\\ud83d")),
            )
    }
}
