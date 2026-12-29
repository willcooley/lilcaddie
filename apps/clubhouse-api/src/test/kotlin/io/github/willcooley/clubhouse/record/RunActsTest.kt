package io.github.willcooley.clubhouse.record

import io.github.willcooley.clubhouse.testing.MadeEvent
import io.github.willcooley.clubhouse.testing.ServerTest
import io.github.willcooley.clubhouse.testing.madeRecord
import io.github.willcooley.clubhouse.testing.plainJson
import io.github.willcooley.clubhouse.testing.seal
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.CsvSource
import tools.jackson.databind.JsonNode

private const val STARTED = 1
private const val BUILD = 2
private const val AT_NINE = "2026-03-01T09:00:00.000Z"
private const val AT_TEN = "2026-03-01T10:00:00.000Z"
private const val AT_ELEVEN = "2026-03-01T11:00:00.000Z"

private val start = MadeEvent(STARTED, "run.started", mapOf("loop" to "ship", "hash" to "abc", "goal" to "Ship it"))
private val build = MadeEvent(BUILD, "phase.entered", mapOf("phase" to "build", "index" to 0))

private fun waiver(
    seq: Int,
    id: String = "w_1",
) = MadeEvent(
    seq,
    "waiver.recorded",
    mapOf("id" to id, "gate" to "grep:todo", "scope" to "file", "file" to "src/a.ts", "reason" to "It is a name", "state" to "awaiting"),
    AT_NINE,
    actor = "mcp:claude",
)

private fun settled(
    seq: Int,
    how: String,
    at: String,
    id: String = "w_1",
) = MadeEvent(seq, "waiver.$how", mapOf("id" to id, "gate" to "grep:todo"), at, actor = "cli:dana")

private fun breakGlass(
    seq: Int,
    paths: List<Any?> = listOf("ci/**"),
) = MadeEvent(
    seq,
    "invariant.break-glass",
    mapOf("reason" to "The build is stuck", "by" to "Dana", "paths" to paths, "expiresAt" to AT_ELEVEN, "minutes" to 60),
    AT_TEN,
    actor = "cli:dana",
)

private fun approval(
    seq: Int,
    note: Any? = "Looks right",
) = MadeEvent(
    seq,
    "approval.granted",
    mapOf("phase" to "build", "note" to note, "by" to "Dana", "resumed" to true),
    AT_TEN,
    actor = "cli:dana",
)

/** What people did in a run, as the answer for one run gives it. */
class RunActsTest : ServerTest() {
    /** The answer for a run whose record holds [events] after its start and its entry into the phase "build". */
    private fun answered(
        vararg events: MadeEvent,
        level: String = "full",
    ): JsonNode {
        val linked = linked()
        val sent = send(linked, linked.checkout.seal(madeRecord(level, listOf(start, build) + events, "active")))
        check(sent.status in 200..299) { "The record was answered ${sent.status}: ${sent.contentAsString}" }
        return read("/api/checkouts/${linked.id}/runs/r_1")
    }

    private fun latest(answer: JsonNode): List<JsonNode> = answer.required("acts").required("latest").toList()

    private fun JsonNode.said(field: String): String? = required(field).takeIf { !it.isNull }?.stringValue()

    @Test
    fun `gives an approval with its phase, when, who by the name the record gives, and its note`() {
        // Arrange
        val event = approval(3)

        // Act
        val answer = answered(event)

        // Assert
        val act =
            mapOf(
                "kind" to "approval",
                "at" to AT_TEN,
                "by" to "Dana",
                "phase" to "build",
                "check" to null,
                "standing" to null,
                "settled" to emptyList<Any>(),
                "until" to null,
                "texts" to listOf(mapOf("of" to "note", "text" to "Looks right", "cut" to false)),
                "paths" to null,
            )
        assertEquals(json(plainJson(mapOf("total" to 1, "latest" to listOf(act)))), answer.required("acts"))
    }

    @Test
    fun `names whoever the event names where the record holds no other name, and gives no text at the level results`() {
        // Arrange
        val event = MadeEvent(3, "approval.granted", mapOf("phase" to "build", "resumed" to true), AT_TEN, actor = "cli:dana")

        // Act
        val answer = answered(event, level = "results")

        // Assert
        val act = latest(answer).single()
        assertEquals("cli:dana", act.said("by"))
        assertEquals(0, act.required("texts").size())
    }

    @Test
    fun `gives a waiver nobody settled as waiting, with its check, its phase and what was written of it`() {
        // Arrange
        val event = waiver(3)

        // Act
        val answer = answered(event)

        // Assert
        val act = latest(answer).single()
        assertEquals(
            listOf("waiver", AT_NINE, "mcp:claude", "build", "grep:todo", "waiting"),
            listOf("kind", "at", "by", "phase", "check", "standing").map { act.said(it) },
        )
        assertEquals(0, act.required("settled").size())
        assertEquals(
            listOf("reason" to "It is a name", "file" to "src/a.ts"),
            act.required("texts").toList().map { it.said("of") to it.said("text") },
        )
    }

    @ParameterizedTest
    @CsvSource("confirmed", "refused")
    fun `gives a waiver a person settled with how it stands, who settled it and when`(how: String) {
        // Arrange
        val events = arrayOf(waiver(3), settled(4, how, AT_TEN))

        // Act
        val answer = answered(*events)

        // Assert
        val act = latest(answer).single()
        assertEquals(how, act.said("standing"))
        assertEquals(
            json(plainJson(listOf(mapOf("standing" to how, "at" to AT_TEN, "by" to "cli:dana")))),
            act.required("settled"),
        )
    }

    @Test
    fun `gives a waiver confirmed and then revoked as revoked, with both`() {
        // Arrange
        val events = arrayOf(waiver(3), settled(4, "confirmed", AT_TEN), settled(5, "revoked", AT_ELEVEN))

        // Act
        val answer = answered(*events)

        // Assert
        val act = latest(answer).single()
        assertEquals("revoked", act.said("standing"))
        assertEquals(
            listOf("confirmed" to AT_TEN, "revoked" to AT_ELEVEN),
            act.required("settled").toList().map { it.said("standing") to it.said("at") },
        )
    }

    @Test
    fun `settles only the waiver that is named, and no other for one it does not hold`() {
        // Arrange
        val events = arrayOf(waiver(3, "w_1"), waiver(4, "w_2"), settled(5, "refused", AT_TEN, "w_2"), settled(6, "refused", AT_TEN, "w_9"))

        // Act
        val answer = answered(*events)

        // Assert
        assertEquals(listOf("waiting", "refused"), latest(answer).map { it.said("standing") })
    }

    @Test
    fun `gives one settling of each kind where a record repeats it, the later one`() {
        // Arrange
        val events = arrayOf(waiver(3), settled(4, "confirmed", AT_NINE), settled(5, "confirmed", AT_ELEVEN))

        // Act
        val answer = answered(*events)

        // Assert
        assertEquals(listOf(AT_ELEVEN), latest(answer).single().required("settled").toList().map { it.said("at") })
    }

    @Test
    fun `gives a break-glass with the time until which it held, its phase, its reason and its paths`() {
        // Arrange
        val event = breakGlass(3, listOf("ci/**", "LICENSE"))

        // Act
        val answer = answered(event)

        // Assert
        val act = latest(answer).single()
        assertEquals(
            listOf("break-glass", AT_TEN, "Dana", "build", AT_ELEVEN),
            listOf("kind", "at", "by", "phase", "until").map { act.said(it) },
        )
        assertEquals(json("""[{"of":"reason","text":"The build is stuck","cut":false}]"""), act.required("texts"))
        assertEquals(json("""{"first":["ci/**","LICENSE"],"total":2}"""), act.required("paths"))
    }

    @Test
    fun `gives a protected change let through, with its phase and the files the record names`() {
        // Arrange
        val event = MadeEvent(3, "invariant.accepted", mapOf("breakGlass" to 7, "files" to mapOf("ci/build.yml" to "abc")), AT_TEN)

        // Act
        val answer = answered(event)

        // Assert
        val act = latest(answer).single()
        assertEquals(listOf("change-let-through", AT_TEN, "build"), listOf("kind", "at", "phase").map { act.said(it) })
        assertEquals(json("""{"first":["ci/build.yml"],"total":1}"""), act.required("paths"))
    }

    @Test
    fun `names the phase the run was in at each act, and none before the first`() {
        // Arrange
        val linked = linked()
        val events =
            listOf(
                start,
                waiver(2, "w_1"),
                build.copy(seq = 3),
                waiver(4, "w_2"),
                MadeEvent(5, "phase.entered", mapOf("phase" to "check", "index" to 1)),
                breakGlass(6),
            )
        send(linked, linked.checkout.seal(madeRecord("full", events, "active")))

        // Act
        val answer = read("/api/checkouts/${linked.id}/runs/r_1")

        // Assert
        assertEquals(listOf(null, "build", "check"), latest(answer).map { it.said("phase") })
    }

    @Test
    fun `gives acts in the order the record holds them`() {
        // Arrange
        val events = arrayOf(breakGlass(3), approval(4), waiver(5))

        // Act
        val answer = answered(*events)

        // Assert
        assertEquals(listOf("break-glass", "approval", "waiver"), latest(answer).map { it.said("kind") })
    }

    @Test
    fun `leaves out what an act lacks or holds in another kind, and gives the rest of the run`() {
        // Arrange
        val odd =
            arrayOf(
                MadeEvent(3, "approval.granted", mapOf("phase" to 7, "note" to listOf("x"), "by" to true), "yesterday"),
                MadeEvent(4, "waiver.recorded", mapOf("gate" to mapOf("id" to "x"))),
                MadeEvent(5, "invariant.break-glass", mapOf("expiresAt" to "tomorrow", "paths" to "ci")),
                MadeEvent(6, "invariant.accepted", emptyMap()),
            )

        // Act
        val answer = answered(*odd)

        // Assert
        val acts = latest(answer)
        assertEquals(listOf("approval", "waiver", "break-glass", "change-let-through"), acts.map { it.said("kind") })
        assertEquals(listOf(null, "cli:dev", null), listOf("at", "by", "phase").map { acts[0].said(it) })
        assertEquals(listOf(null, null), listOf("check", "standing").map { acts[1].said(it) })
        assertEquals(null, acts[2].said("until"))
        assertEquals(listOf(true, true), listOf(acts[2], acts[3]).map { it.required("paths").isNull })
        assertEquals(0, acts.sumOf { it.required("texts").size() })
        assertEquals(listOf("build"), answer.required("phases").toList().map { it.said("name") })
    }

    @Test
    fun `counts only what is a path among the paths of a break-glass`() {
        // Arrange
        val event = breakGlass(3, listOf("ci/**", 7, null))

        // Act
        val answer = answered(event)

        // Assert
        assertEquals(json("""{"first":["ci/**"],"total":1}"""), latest(answer).single().required("paths"))
    }

    @ParameterizedTest
    @CsvSource("200, 200, 1", "201, 200, 2")
    fun `gives the latest 200 acts and says how many there are`(
        held: Int,
        given: Int,
        first: Int,
    ) {
        // Arrange
        val events = Array(held) { approval(it + 3, "Note ${it + 1}") }

        // Act
        val answer = answered(*events)

        // Assert
        assertEquals(held, answer.required("acts").required("total").intValue())
        assertEquals(given, latest(answer).size)
        assertEquals(
            "Note $first",
            latest(answer)
                .first()
                .required("texts")[0]
                .said("text"),
        )
    }

    @ParameterizedTest
    @CsvSource("2000, 2000, false", "2001, 2000, true")
    fun `cuts a text of an act at 2,000 characters and says so`(
        written: Int,
        given: Int,
        cut: Boolean,
    ) {
        // Arrange
        val event = approval(3, "n".repeat(written))

        // Act
        val answer = answered(event)

        // Assert
        val text = latest(answer).single().required("texts")[0]
        assertEquals("n".repeat(given), text.said("text"))
        assertEquals(cut, text.required("cut").booleanValue())
    }

    @Test
    fun `never splits a character in two where it cuts`() {
        // Arrange
        val event = approval(3, "n".repeat(1_999) + "\uD83D\uDE00")

        // Act
        val answer = answered(event)

        // Assert
        val text = latest(answer).single().required("texts")[0]
        assertEquals("n".repeat(1_999), text.said("text"))
        assertEquals(true, text.required("cut").booleanValue())
    }

    @ParameterizedTest
    @CsvSource("20, 20", "21, 20")
    fun `gives the first 20 paths of a break-glass and how many it names`(
        named: Int,
        given: Int,
    ) {
        // Arrange
        val event = breakGlass(3, List(named) { "ci/$it" })

        // Act
        val answer = answered(event)

        // Assert
        val paths = latest(answer).single().required("paths")
        assertEquals(List(given) { "ci/$it" }, paths.required("first").toList().map { it.stringValue() })
        assertEquals(named, paths.required("total").intValue())
    }

    @Test
    fun `shortens a name or a path of more than 300 characters, ending it in an ellipsis`() {
        // Arrange
        val exact = "p".repeat(300)
        val event = breakGlass(3, listOf(exact, exact + "p"))

        // Act
        val answer = answered(event)

        // Assert
        val paths = latest(answer).single().required("paths").required("first").toList().map { it.stringValue() }
        assertEquals(listOf(exact, "p".repeat(299) + "…"), paths)
    }

    @Test
    fun `gives an empty list where the record holds no act`() {
        // Arrange
        val events = emptyArray<MadeEvent>()

        // Act
        val answer = answered(*events)

        // Assert
        assertEquals(json("""{"total":0,"latest":[]}"""), answer.required("acts"))
    }

    @Test
    fun `gives no list at all where the record can no longer be read`() {
        // Arrange
        val linked = linked()
        send(linked, linked.checkout.seal(madeRecord("full", listOf(start, build, approval(3)), "active")))
        database.sql("update records set body = ?").param("not a record".toByteArray()).update()

        // Act
        val answer = read("/api/checkouts/${linked.id}/runs/r_1")

        // Assert
        assertEquals("not verified", answer.said("mark"))
        assertEquals(true, answer.required("acts").isNull)
    }

    @Test
    fun `says of each check whether it is required, which it is unless the record says that it is not`() {
        // Arrange
        val results =
            listOf(
                mapOf("gate" to "advice", "pass" to false, "enforced" to false),
                mapOf("gate" to "rule", "pass" to true, "enforced" to true),
                mapOf("gate" to "older", "pass" to false),
                mapOf("gate" to "odd", "pass" to false, "enforced" to "no"),
            )

        // Act
        val answer = answered(MadeEvent(3, "gates.evaluated", mapOf("phase" to "build", "results" to results)), level = "results")

        // Assert
        val checks = answer.required("phases")[0].required("checks")
        assertEquals(
            listOf("advice" to false, "rule" to true, "older" to true, "odd" to true),
            checks.toList().map { it.said("name") to it.required("required").booleanValue() },
        )
    }
}
