package io.github.willcooley.clubhouse.record

import io.github.willcooley.clubhouse.testing.CompanyServerTest
import io.github.willcooley.clubhouse.testing.HeldRunRow
import io.github.willcooley.clubhouse.testing.checkoutIn
import io.github.willcooley.clubhouse.testing.listedRuns
import io.github.willcooley.clubhouse.testing.minute
import io.github.willcooley.clubhouse.testing.runsIn
import io.github.willcooley.clubhouse.testing.said
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.mock.web.MockHttpServletResponse
import org.springframework.mock.web.MockHttpSession
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import tools.jackson.databind.JsonNode

private const val ADA = "ada@example.com"
private const val BOB = "bob@example.com"

/** The list of runs across checkouts: `GET /api/runs`. */
class RunsEverywhereTest : CompanyServerTest() {
    private fun page(
        runs: List<HeldRunRow>,
        next: String? = null,
    ): JsonNode = json("""{"runs":${listedRuns(runs)},"next":${next?.let { "\"$it\"" } ?: "null"}}""")

    /** The mark a page gave for the next one; where it gave none, a text that is no mark. */
    private fun nextOf(next: JsonNode): String = if (next.isString) next.stringValue() else "no-mark-was-given"

    private fun runsFor(
        session: MockHttpSession,
        after: String? = null,
    ): MockHttpServletResponse = call(get(if (after == null) "/api/runs" else "/api/runs?after=$after"), session)

    @Test
    fun `lists for an administrator the runs of every checkout, most recently received first`() {
        // Arrange
        listOf("c_shop" to "shop", "c_loose" to "loose", "c_web" to "shop-web").forEach { (id, repository) ->
            checkoutIn(database, id, repository)
        }
        project("Shop", repositories = listOf("shop"), people = listOf(ADA))
        val runs =
            listOf(
                HeldRunRow("c_shop", "shop", "r_1", minute(1)),
                HeldRunRow("c_loose", "loose", "r_1", minute(2), state = "failed", mark = "signed"),
                HeldRunRow("c_web", "shop-web", "r_7", minute(3), state = "escalated", loop = "feature"),
                HeldRunRow("c_shop", "shop", "r_2", minute(4), mark = "not verified"),
            )
        runsIn(database, runs)
        val administrator = administrator()

        // Act
        val answer = runsFor(administrator)

        // Assert
        assertEquals(200 to page(runs.reversed()), said(answer))
    }

    @Test
    fun `lists 100 runs to a page with a mark for the next, and the 101st on the next page`() {
        // Arrange
        checkoutIn(database, "c_shop", "shop")
        checkoutIn(database, "c_loose", "loose")
        val runs =
            List(101) {
                if (it % 2 == 0) HeldRunRow("c_shop", "shop", "r_$it", minute(it)) else HeldRunRow("c_loose", "loose", "r_$it", minute(it))
            }
        runsIn(database, runs)
        val administrator = administrator()
        val first = json(runsFor(administrator).contentAsString)
        val next = first.path("next")

        // Act
        val second = runsFor(administrator, nextOf(next))

        // Assert
        assertEquals(true, next.isString)
        assertEquals(page(runs.reversed().take(100), nextOf(next)), first)
        assertEquals(200 to page(listOf(runs[0])), said(second))
    }

    @Test
    fun `lists once each of two runs of different checkouts received at the same time where the page ends between them`() {
        // Arrange
        checkoutIn(database, "c_shop", "shop")
        checkoutIn(database, "c_loose", "loose")
        // The two oldest runs share their time and their id: only their checkouts set them apart, c_shop first.
        val lastOnTheFirst = HeldRunRow("c_shop", "shop", "r_1", minute(0))
        val onTheSecond = HeldRunRow("c_loose", "loose", "r_1", minute(0))
        val newer = List(99) { HeldRunRow("c_shop", "shop", "r_${it + 2}", minute(it + 1)) }
        runsIn(database, listOf(onTheSecond, lastOnTheFirst) + newer)
        val administrator = administrator()
        val first = json(runsFor(administrator).contentAsString)
        val next = first.path("next")

        // Act
        val second = runsFor(administrator, nextOf(next))

        // Assert
        assertEquals(true, next.isString)
        assertEquals(page(newer.reversed() + lastOnTheFirst, nextOf(next)), first)
        assertEquals(200 to page(listOf(onTheSecond)), said(second))
    }

    @Test
    fun `lists once each of two runs of one checkout received at the same time where the page ends between them, the higher id first`() {
        // Arrange
        checkoutIn(database, "c_shop", "shop")
        // The two oldest runs share their checkout and their time: only their ids set them apart, r_2 first. Stored
        // r_2 first, they were seen listed r_1 first where the list's order left out the id.
        val onTheSecond = HeldRunRow("c_shop", "shop", "r_1", minute(0))
        val lastOnTheFirst = HeldRunRow("c_shop", "shop", "r_2", minute(0))
        val newer = List(99) { HeldRunRow("c_shop", "shop", "r_${it + 3}", minute(it + 1)) }
        runsIn(database, listOf(lastOnTheFirst, onTheSecond) + newer)
        val administrator = administrator()
        val first = json(runsFor(administrator).contentAsString)
        val next = first.path("next")

        // Act
        val second = runsFor(administrator, nextOf(next))

        // Assert
        assertEquals(true, next.isString)
        assertEquals(page(newer.reversed() + lastOnTheFirst, nextOf(next)), first)
        assertEquals(200 to page(listOf(onTheSecond)), said(second))
    }

    @Test
    fun `gives a run in a project's latest runs field for field as the list of runs gives it`() {
        // Arrange
        checkoutIn(database, "c_shop", "shop")
        val shop = project("Shop", repositories = listOf("shop"), people = listOf(ADA))
        val run = HeldRunRow("c_shop", "shop", "r_7", minute(3), state = "escalated", mark = "signed", loop = "feature", checkedAt = minute(5))
        runsIn(database, listOf(run))
        val administrator = administrator()

        // Act
        val answers = listOf("/api/projects/$shop", "/api/runs").map { call(get(it), administrator) }

        // Assert
        val expected =
            json(
                """{"checkout":"c_shop","repository":"shop","id":"r_7","loop":"feature","state":"escalated","mark":"signed",""" +
                    """"receivedAt":"2026-03-01T11:03:00.000Z","checkedAt":"2026-03-01T11:05:00.000Z"}""",
            )
        assertEquals(listOf(200, 200), answers.map { it.status })
        val (inProject, inRuns) = answers.map { json(it.contentAsString) }
        assertEquals(listOf(expected), inProject.path("latestRuns").toList())
        assertEquals(inProject.path("latestRuns").toList(), inRuns.path("runs").toList())
    }

    @Test
    fun `lists exactly 100 runs on one page with no mark for a next`() {
        // Arrange
        checkoutIn(database, "c_shop", "shop")
        val runs = List(100) { HeldRunRow("c_shop", "shop", "r_$it", minute(it)) }
        runsIn(database, runs)
        val administrator = administrator()

        // Act
        val answer = runsFor(administrator)

        // Assert
        assertEquals(200 to page(runs.reversed()), said(answer))
    }

    @Test
    fun `lists no run where no checkout holds one`() {
        // Arrange
        checkoutIn(database, "c_shop", "shop")
        val administrator = administrator()

        // Act
        val answer = runsFor(administrator)

        // Assert
        assertEquals(200 to page(emptyList()), said(answer))
    }

    @Test
    fun `leaves out for a member every run of a checkout whose repository is in none of their projects`() {
        // Arrange
        listOf("c_shop" to "shop", "c_billing" to "billing", "c_loose" to "loose", "c_tools" to "tools").forEach { (id, repository) ->
            checkoutIn(database, id, repository)
        }
        project("Shop", repositories = listOf("shop"), people = listOf(ADA))
        project("Billing", repositories = listOf("billing"), people = listOf(BOB))
        project("Tools", repositories = listOf("tools"), people = listOf(BOB, ADA))
        val runs =
            listOf(
                HeldRunRow("c_shop", "shop", "r_1", minute(1)),
                HeldRunRow("c_billing", "billing", "r_1", minute(2)),
                HeldRunRow("c_loose", "loose", "r_1", minute(3)),
                HeldRunRow("c_tools", "tools", "r_1", minute(4)),
                HeldRunRow("c_billing", "billing", "r_2", minute(5)),
            )
        runsIn(database, runs)
        val ada = signedInAs(ADA)

        // Act
        val answer = runsFor(ada)

        // Assert
        assertEquals(200 to page(listOf(runs[3], runs[0])), said(answer))
    }

    @Test
    fun `lists for a member on the next page only the runs of their own projects' checkouts`() {
        // Arrange
        checkoutIn(database, "c_shop", "shop")
        checkoutIn(database, "c_billing", "billing")
        project("Shop", repositories = listOf("shop"), people = listOf(ADA))
        project("Billing", repositories = listOf("billing"), people = listOf(BOB))
        val mine = List(101) { HeldRunRow("c_shop", "shop", "r_$it", minute(2 * it)) }
        val theirs = List(101) { HeldRunRow("c_billing", "billing", "r_$it", minute(2 * it + 1)) }
        runsIn(database, mine + theirs)
        val ada = signedInAs(ADA)
        val first = json(runsFor(ada).contentAsString)
        val next = first.path("next")

        // Act
        val second = runsFor(ada, nextOf(next))

        // Assert
        assertEquals(true, next.isString)
        assertEquals(page(mine.reversed().take(100), nextOf(next)), first)
        assertEquals(200 to page(listOf(mine[0])), said(second))
    }

    @Test
    fun `lists no run for a member that no project names`() {
        // Arrange
        checkoutIn(database, "c_shop", "shop")
        project("Shop", repositories = listOf("shop"), people = listOf(BOB))
        runsIn(database, listOf(HeldRunRow("c_shop", "shop", "r_1", minute(1))))
        val ada = signedInAs(ADA)

        // Act
        val answer = runsFor(ada)

        // Assert
        assertEquals(200 to page(emptyList()), said(answer))
    }

    @Test
    fun `refuses with 400 a list of runs asked for after a mark no earlier page gave`() {
        // Arrange
        checkoutIn(database, "c_shop", "shop")
        runsIn(database, listOf(HeldRunRow("c_shop", "shop", "r_1", minute(1))))
        val administrator = administrator()
        // "1772362800000.r_1" is in the form a checkout's runs list gives, with no checkout in it; the
        // marks after it have the three parts this list gives, each with one part out of its form.
        val marks =
            listOf(
                "not-a-mark",
                "1772362800000",
                "1772362800000.",
                "x.r_1",
                "1772362800000.r%201",
                "1234567890123456.r_1",
                "1772362800000.r_1",
                "1234567890123456.c_shop.r_1",
                "12345678901234567890.c_shop.r_1",
                "1772362800000.c%20shop.r_1",
                "1772362800000.c_shop.r_1.x",
                "x1772362800000.c_shop.r_1",
            )

        // Act
        val answers = marks.map { runsFor(administrator, it) }

        // Assert
        assertEquals(
            List(marks.size) { 400 to json("""{"reason":"\"after\" is not what an earlier page gave as \"next\"."}""") },
            answers.map(::said),
        )
        assertEquals(1L, count("runs"))
    }

    @Test
    fun `refuses the list of runs and the list of projects to nobody signed in with 401, saying nothing of them`() {
        // Arrange
        checkoutIn(database, "c_shop", "shop")
        project("Shop", repositories = listOf("shop"), people = listOf(ADA))
        runsIn(database, listOf(HeldRunRow("c_shop", "shop", "r_1", minute(1))))

        // Act
        val answers = listOf("/api/runs", "/api/runs?after=not-a-mark", "/api/projects").map { call(get(it)) }

        // Assert
        assertEquals(List(3) { 401 to "" }, answers.map { it.status to it.contentAsString })
    }
}
