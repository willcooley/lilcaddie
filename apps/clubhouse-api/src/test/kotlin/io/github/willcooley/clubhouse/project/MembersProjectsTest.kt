package io.github.willcooley.clubhouse.project

import io.github.willcooley.clubhouse.testing.CompanyServerTest
import io.github.willcooley.clubhouse.testing.HeldRunRow
import io.github.willcooley.clubhouse.testing.Person
import io.github.willcooley.clubhouse.testing.WAITING_FOR_A_PERSON
import io.github.willcooley.clubhouse.testing.checkoutIn
import io.github.willcooley.clubhouse.testing.listedRuns
import io.github.willcooley.clubhouse.testing.minute
import io.github.willcooley.clubhouse.testing.projectAsListed
import io.github.willcooley.clubhouse.testing.runsIn
import io.github.willcooley.clubhouse.testing.said
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get

private const val ADA = "ada@example.com"
private const val BOB = "bob@example.com"

/** What a member, who signed in with a company account, is given of the projects. */
class MembersProjectsTest : CompanyServerTest() {
    @Test
    fun `lists for a member only the projects that name them, as an administrator sees them`() {
        // Arrange
        val shop = project("Shop", repositories = listOf("shop"), people = listOf(ADA))
        project("Billing", repositories = listOf("billing"), people = listOf(BOB))
        val tools = project("Tools", repositories = listOf("tools"), people = listOf(BOB, ADA))
        project("Loose")
        listOf("c_shop" to "shop", "c_billing" to "billing", "c_tools" to "tools").forEach { (id, repository) ->
            checkoutIn(database, id, repository)
        }
        val runs =
            listOf(
                HeldRunRow("c_shop", "shop", "r_1", minute(1)),
                HeldRunRow("c_billing", "billing", "r_1", minute(2), state = "failed"),
                HeldRunRow("c_tools", "tools", "r_1", minute(3)),
            )
        runsIn(database, runs)
        val ada = signedInAs(ADA)

        // Act
        val answer = call(get("/api/projects"), ada)

        // Assert
        assertEquals(
            200 to
                projects(
                    projectAsListed(shop, "Shop", repositories = listOf("shop"), people = listOf(ADA), latestRuns = listOf(runs[0])),
                    projectAsListed(tools, "Tools", repositories = listOf("tools"), people = listOf(ADA, BOB), latestRuns = listOf(runs[2])),
                ),
            said(answer),
        )
    }

    @Test
    fun `lists for a member the projects that name them in another letter case`() {
        // Arrange
        val shop = project("Shop", people = listOf("ADA@Example.com"))
        project("Billing", people = listOf(BOB))
        val ada = signedInAs(Person("Ada@Example.COM"))

        // Act
        val answer = call(get("/api/projects"), ada)

        // Assert
        assertEquals(200 to projects(projectAsListed(shop, "Shop", people = listOf(ADA))), said(answer))
    }

    @Test
    fun `lists no project for a member that no project names`() {
        // Arrange
        project("Shop", repositories = listOf("shop"), people = listOf(BOB))
        val ada = signedInAs(ADA)

        // Act
        val answer = call(get("/api/projects"), ada)

        // Assert
        assertEquals(200 to projects(), said(answer))
    }

    @Test
    fun `gives a member a project that names them as an administrator sees it`() {
        // Arrange
        val shop = project("Shop", repositories = listOf("shop", "shop-web"), people = listOf(ADA, BOB))
        checkoutIn(database, "c_shop", "shop")
        val runs = listOf(HeldRunRow("c_shop", "shop", "r_1", minute(1), state = "escalated"))
        runsIn(database, runs)
        val administrators = said(call(get("/api/projects/$shop"), administrator()))
        val ada = signedInAs(ADA)

        // Act
        val answer = call(get("/api/projects/$shop"), ada)

        // Assert
        val expected =
            projectAsListed(
                shop,
                "Shop",
                repositories = listOf("shop", "shop-web"),
                people = listOf(ADA, BOB),
                latestRuns = runs,
                attention = listOf(WAITING_FOR_A_PERSON),
            )
        assertEquals(200 to json(expected), said(answer))
        assertEquals(administrators, said(answer))
    }

    @Test
    fun `refuses a member's changes to a project that does not name them with 403, changing nothing`() {
        // Arrange
        val billing = project("Billing", repositories = listOf("billing"), people = listOf(BOB))
        project("Shop", people = listOf(ADA))
        val ada = signedInAs(ADA)
        val before = said(call(get("/api/projects/$billing"), administrator()))
        val changes =
            listOf(
                "/api/projects/$billing/repositories" to """{"name":"tools"}""",
                "/api/projects/$billing/repositories/removal" to """{"name":"billing"}""",
                "/api/projects/$billing/people" to """{"email":"$ADA"}""",
                "/api/projects/$billing/people/removal" to """{"email":"$BOB"}""",
            )

        // Act
        val answers = changes.map { (path, body) -> sent(path, body, ada) }

        // Assert
        assertEquals(
            List(4) { 403 to json("""{"reason":"You are signed in, but may not do this."}""") },
            answers.map(::said),
        )
        assertEquals(before, said(call(get("/api/projects/$billing"), administrator())))
        assertEquals(listOf(2L, 1L, 2L), listOf("projects", "project_repositories", "project_people").map(::count))
    }

    @Test
    fun `stops giving a person removed from a project that project and its runs from their next request`() {
        // Arrange
        val shop = project("Shop", repositories = listOf("shop"), people = listOf(ADA, BOB))
        checkoutIn(database, "c_shop", "shop")
        val runs = listOf(HeldRunRow("c_shop", "shop", "r_1", minute(1)))
        runsIn(database, runs)
        val ada = signedInAs(ADA)
        val before =
            listOf(
                said(call(get("/api/projects"), ada)),
                said(call(get("/api/projects/$shop"), ada)),
                said(call(get("/api/runs"), ada)),
            )

        // Act
        sent("/api/projects/$shop/people/removal", """{"email":"$ADA"}""", administrator())

        // Assert
        val shown = projectAsListed(shop, "Shop", repositories = listOf("shop"), people = listOf(ADA, BOB), latestRuns = runs)
        assertEquals(
            listOf(
                200 to projects(shown),
                200 to json(shown),
                200 to json("""{"runs":${listedRuns(runs)},"next":null}"""),
            ),
            before,
        )
        assertEquals(200 to projects(), said(call(get("/api/projects"), ada)))
        assertEquals(404 to json("""{"reason":"No project is held under this id."}"""), said(call(get("/api/projects/$shop"), ada)))
        assertEquals(200 to json("""{"runs":[],"next":null}"""), said(call(get("/api/runs"), ada)))
    }

    @Test
    fun `stops giving a project's members the runs of a repository removed from it from their next request`() {
        // Arrange
        val shop = project("Shop", repositories = listOf("shop", "shop-web"), people = listOf(ADA))
        checkoutIn(database, "c_shop", "shop")
        checkoutIn(database, "c_web", "shop-web")
        val runs = listOf(HeldRunRow("c_shop", "shop", "r_1", minute(1)), HeldRunRow("c_web", "shop-web", "r_1", minute(2)))
        runsIn(database, runs)
        val ada = signedInAs(ADA)
        val before = said(call(get("/api/projects"), ada))

        // Act
        sent("/api/projects/$shop/repositories/removal", """{"name":"shop-web"}""", administrator())

        // Assert
        assertEquals(
            200 to
                projects(
                    projectAsListed(shop, "Shop", repositories = listOf("shop", "shop-web"), people = listOf(ADA), latestRuns = runs.reversed()),
                ),
            before,
        )
        assertEquals(
            200 to projects(projectAsListed(shop, "Shop", repositories = listOf("shop"), people = listOf(ADA), latestRuns = listOf(runs[0]))),
            said(call(get("/api/projects"), ada)),
        )
        assertEquals(200 to json("""{"runs":${listedRuns(listOf(runs[0]))},"next":null}"""), said(call(get("/api/runs"), ada)))
    }
}
