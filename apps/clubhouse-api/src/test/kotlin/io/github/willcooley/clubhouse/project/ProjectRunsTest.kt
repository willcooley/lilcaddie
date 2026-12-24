package io.github.willcooley.clubhouse.project

import io.github.willcooley.clubhouse.testing.A_RUN_FAILED
import io.github.willcooley.clubhouse.testing.COULD_NOT_BE_VERIFIED
import io.github.willcooley.clubhouse.testing.CompanyServerTest
import io.github.willcooley.clubhouse.testing.HeldRunRow
import io.github.willcooley.clubhouse.testing.WAITING_FOR_A_PERSON
import io.github.willcooley.clubhouse.testing.checkoutIn
import io.github.willcooley.clubhouse.testing.minute
import io.github.willcooley.clubhouse.testing.projectAsListed
import io.github.willcooley.clubhouse.testing.projectIn
import io.github.willcooley.clubhouse.testing.runsIn
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import tools.jackson.databind.JsonNode

private const val ADA = "ada@example.com"

/** What the projects give of the runs of their repositories' checkouts: the latest of them, and why to look. */
class ProjectRunsTest : CompanyServerTest() {
    private fun listed(): JsonNode = json(call(get("/api/projects"), administrator()).contentAsString)

    /** Checkouts `c_a` and `c_c` of `shop` and `c_b` of `shop-web`, the repositories of the project Shop, and `c_x` of `billing`. */
    private fun shopWithCheckouts(): String {
        val shop = project("Shop", repositories = listOf("shop", "shop-web"), people = listOf(ADA))
        listOf("c_a" to "shop", "c_b" to "shop-web", "c_c" to "shop", "c_x" to "billing").forEach { (id, repository) ->
            checkoutIn(database, id, repository)
        }
        return shop
    }

    @Test
    fun `lists a project with its five most recently received runs across its repositories' checkouts, newest first, leaving out the sixth`() {
        // Arrange
        val shop = shopWithCheckouts()
        val runs =
            listOf(
                HeldRunRow("c_a", "shop", "r_1", minute(1)),
                HeldRunRow("c_b", "shop-web", "r_1", minute(2)),
                HeldRunRow("c_c", "shop", "r_1", minute(3)),
                HeldRunRow("c_a", "shop", "r_2", minute(4)),
                HeldRunRow("c_b", "shop-web", "r_2", minute(5)),
                HeldRunRow("c_c", "shop", "r_2", minute(6)),
                // The latest of all, but of a checkout of a repository no project lists.
                HeldRunRow("c_x", "billing", "r_1", minute(7)),
            )
        runsIn(database, runs)

        // Act
        val list = listed()

        // Assert
        assertEquals(
            projects(
                projectAsListed(
                    shop,
                    "Shop",
                    repositories = listOf("shop", "shop-web"),
                    people = listOf(ADA),
                    latestRuns = listOf(runs[5], runs[4], runs[3], runs[2], runs[1]),
                ),
            ),
            list,
        )
    }

    @Test
    fun `lists a project whose checkouts hold exactly five runs with all five, newest first`() {
        // Arrange
        val shop = shopWithCheckouts()
        val runs = List(5) { HeldRunRow(if (it % 2 == 0) "c_a" else "c_b", if (it % 2 == 0) "shop" else "shop-web", "r_$it", minute(it)) }
        runsIn(database, runs)

        // Act
        val list = listed()

        // Assert
        assertEquals(
            projects(
                projectAsListed(
                    shop,
                    "Shop",
                    repositories = listOf("shop", "shop-web"),
                    people = listOf(ADA),
                    latestRuns = runs.reversed(),
                ),
            ),
            list,
        )
    }

    @Test
    fun `lists a project's runs received at the same time by different checkouts in descending order of checkout, as the list of runs does`() {
        // Arrange
        val shop = shopWithCheckouts()
        val runs =
            listOf(
                // Ordered by run, these would come the other way round: r_2 before r_1.
                HeldRunRow("c_a", "shop", "r_2", minute(1)),
                HeldRunRow("c_c", "shop", "r_1", minute(1)),
            )
        runsIn(database, runs)

        // Act
        val list = listed()

        // Assert
        assertEquals(
            projects(
                projectAsListed(
                    shop,
                    "Shop",
                    repositories = listOf("shop", "shop-web"),
                    people = listOf(ADA),
                    latestRuns = listOf(runs[1], runs[0]),
                ),
            ),
            list,
        )
    }

    @Test
    fun `keeps, of two runs tied at the fifth newest, the one of the checkout that comes last`() {
        // Arrange
        val shop = shopWithCheckouts()
        runsIn(
            database,
            listOf(
                // Tied at the fifth and sixth newest. Ordered by run, c_a's r_2 would be kept; ordered by checkout, c_b's r_1.
                HeldRunRow("c_a", "shop", "r_2", minute(1)),
                HeldRunRow("c_b", "shop-web", "r_1", minute(1)),
                HeldRunRow("c_c", "shop", "r_1", minute(2)),
                HeldRunRow("c_c", "shop", "r_2", minute(3)),
                HeldRunRow("c_a", "shop", "r_3", minute(4)),
                HeldRunRow("c_b", "shop-web", "r_2", minute(5)),
            ),
        )

        // Act
        val list = listed()

        // Assert
        assertEquals(
            projects(
                projectAsListed(
                    shop,
                    "Shop",
                    repositories = listOf("shop", "shop-web"),
                    people = listOf(ADA),
                    latestRuns =
                        listOf(
                            HeldRunRow("c_b", "shop-web", "r_2", minute(5)),
                            HeldRunRow("c_a", "shop", "r_3", minute(4)),
                            HeldRunRow("c_c", "shop", "r_2", minute(3)),
                            HeldRunRow("c_c", "shop", "r_1", minute(2)),
                            HeldRunRow("c_b", "shop-web", "r_1", minute(1)),
                        ),
                ),
            ),
            list,
        )
    }

    @Test
    fun `lists each project with the runs of its own repositories' checkouts only`() {
        // Arrange
        val shop = shopWithCheckouts()
        val billing = project("Billing", repositories = listOf("billing"))
        val tools = project("Tools")
        val runs =
            listOf(
                HeldRunRow("c_a", "shop", "r_1", minute(1)),
                HeldRunRow("c_x", "billing", "r_1", minute(2)),
                HeldRunRow("c_b", "shop-web", "r_1", minute(3)),
            )
        runsIn(database, runs)

        // Act
        val list = listed()

        // Assert
        assertEquals(
            projects(
                projectAsListed(billing, "Billing", repositories = listOf("billing"), latestRuns = listOf(runs[1])),
                projectAsListed(
                    shop,
                    "Shop",
                    repositories = listOf("shop", "shop-web"),
                    people = listOf(ADA),
                    latestRuns = listOf(runs[2], runs[0]),
                ),
                projectAsListed(tools, "Tools"),
            ),
            list,
        )
    }

    @Test
    fun `gives one project with its five latest runs and its reasons for attention`() {
        // Arrange
        val shop = shopWithCheckouts()
        val runs =
            listOf(
                HeldRunRow("c_a", "shop", "r_1", minute(1)),
                HeldRunRow("c_b", "shop-web", "r_1", minute(2)),
                HeldRunRow("c_c", "shop", "r_1", minute(3)),
                HeldRunRow("c_a", "shop", "r_2", minute(4)),
                HeldRunRow("c_b", "shop-web", "r_2", minute(5), state = "failed"),
                HeldRunRow("c_c", "shop", "r_2", minute(6)),
            )
        runsIn(database, runs)

        // Act
        val answer = call(get("/api/projects/$shop"), administrator())

        // Assert
        assertEquals(200, answer.status)
        assertEquals(
            json(
                projectAsListed(
                    shop,
                    "Shop",
                    repositories = listOf("shop", "shop-web"),
                    people = listOf(ADA),
                    latestRuns = listOf(runs[5], runs[4], runs[3], runs[2], runs[1]),
                    attention = listOf(A_RUN_FAILED),
                ),
            ),
            json(answer.contentAsString),
        )
    }

    @Test
    fun `gives a project whose checkout's latest run is escalated as waiting for a person`() {
        // Arrange
        val shop = shopWithCheckouts()
        val runs =
            listOf(
                HeldRunRow("c_a", "shop", "r_1", minute(1), state = "failed"),
                HeldRunRow("c_a", "shop", "r_2", minute(2), state = "escalated"),
                HeldRunRow("c_b", "shop-web", "r_1", minute(3)),
            )
        runsIn(database, runs)

        // Act
        val list = listed()

        // Assert
        assertEquals(
            projects(
                projectAsListed(
                    shop,
                    "Shop",
                    repositories = listOf("shop", "shop-web"),
                    people = listOf(ADA),
                    latestRuns = runs.reversed(),
                    attention = listOf(WAITING_FOR_A_PERSON),
                ),
            ),
            list,
        )
    }

    @Test
    fun `gives a project whose checkout's latest run failed as having a run that failed`() {
        // Arrange
        val shop = shopWithCheckouts()
        val runs =
            listOf(
                HeldRunRow("c_b", "shop-web", "r_1", minute(1), state = "escalated"),
                HeldRunRow("c_b", "shop-web", "r_2", minute(2)),
                HeldRunRow("c_c", "shop", "r_1", minute(3), state = "failed"),
            )
        runsIn(database, runs)

        // Act
        val list = listed()

        // Assert
        assertEquals(
            projects(
                projectAsListed(
                    shop,
                    "Shop",
                    repositories = listOf("shop", "shop-web"),
                    people = listOf(ADA),
                    latestRuns = runs.reversed(),
                    attention = listOf(A_RUN_FAILED),
                ),
            ),
            list,
        )
    }

    @Test
    fun `takes of two runs of one checkout received at the same time the one with the higher id as its latest`() {
        // Arrange
        val shop = shopWithCheckouts()
        val runs =
            listOf(
                // Tied in time: only their ids set them apart, and r_2, the one that failed, comes last.
                HeldRunRow("c_a", "shop", "r_1", minute(1)),
                HeldRunRow("c_a", "shop", "r_2", minute(1), state = "failed"),
            )
        runsIn(database, runs)

        // Act
        val list = listed()

        // Assert
        assertEquals(
            projects(
                projectAsListed(
                    shop,
                    "Shop",
                    repositories = listOf("shop", "shop-web"),
                    people = listOf(ADA),
                    latestRuns = listOf(runs[1], runs[0]),
                    attention = listOf(A_RUN_FAILED),
                ),
            ),
            list,
        )
    }

    @Test
    fun `gives a project whose checkout's latest run is marked not verified as having a run that could not be verified`() {
        // Arrange
        val shop = shopWithCheckouts()
        val runs =
            listOf(
                HeldRunRow("c_a", "shop", "r_1", minute(1)),
                HeldRunRow("c_a", "shop", "r_2", minute(2), mark = "not verified"),
            )
        runsIn(database, runs)

        // Act
        val list = listed()

        // Assert
        assertEquals(
            projects(
                projectAsListed(
                    shop,
                    "Shop",
                    repositories = listOf("shop", "shop-web"),
                    people = listOf(ADA),
                    latestRuns = runs.reversed(),
                    attention = listOf(COULD_NOT_BE_VERIFIED),
                ),
            ),
            list,
        )
    }

    @Test
    fun `gives each reason for attention once, however many checkouts give it`() {
        // Arrange
        val shop = shopWithCheckouts()
        val runs =
            listOf(
                HeldRunRow("c_a", "shop", "r_1", minute(1), state = "escalated", mark = "not verified"),
                HeldRunRow("c_b", "shop-web", "r_1", minute(2), state = "failed"),
                HeldRunRow("c_c", "shop", "r_1", minute(3), state = "escalated"),
                HeldRunRow("c_c", "shop", "r_0", minute(0), state = "completed"),
            )
        runsIn(database, runs)

        // Act
        val list = listed()

        // Assert
        assertEquals(
            projects(
                projectAsListed(
                    shop,
                    "Shop",
                    repositories = listOf("shop", "shop-web"),
                    people = listOf(ADA),
                    latestRuns = listOf(runs[2], runs[1], runs[0], runs[3]),
                    attention = listOf(WAITING_FOR_A_PERSON, A_RUN_FAILED, COULD_NOT_BE_VERIFIED),
                ),
            ),
            list,
        )
    }

    @Test
    fun `gives no reason for attention where every checkout's latest run completed, verified, though earlier runs did not`() {
        // Arrange
        val shop = shopWithCheckouts()
        val runs =
            listOf(
                HeldRunRow("c_a", "shop", "r_1", minute(1), state = "escalated"),
                HeldRunRow("c_b", "shop-web", "r_1", minute(2), state = "failed", mark = "not verified"),
                HeldRunRow("c_a", "shop", "r_2", minute(3)),
                HeldRunRow("c_b", "shop-web", "r_2", minute(4), mark = "signed"),
                // A run of a repository no project lists needs nobody's attention here.
                HeldRunRow("c_x", "billing", "r_1", minute(5), state = "failed"),
            )
        runsIn(database, runs)

        // Act
        val list = listed()

        // Assert
        assertEquals(
            projects(
                projectAsListed(
                    shop,
                    "Shop",
                    repositories = listOf("shop", "shop-web"),
                    people = listOf(ADA),
                    latestRuns = listOf(runs[3], runs[2], runs[1], runs[0]),
                ),
            ),
            list,
        )
    }

    @Test
    fun `lists 200 projects, each with its own repository, person, latest run and reasons`() {
        // Arrange
        val numbers = List(200) { "%03d".format(it) }
        val runs =
            numbers.mapIndexed { at, number ->
                projectIn(database, "p_$number", "Project $number", listOf("repository-$number"), listOf("person-$number@example.com"))
                checkoutIn(database, "c_$number", "repository-$number")
                HeldRunRow("c_$number", "repository-$number", "r_1", minute(at), state = if (at % 2 == 0) "escalated" else "completed")
            }
        runsIn(database, runs)

        // Act
        val list = listed()

        // Assert
        val expected =
            numbers.mapIndexed { at, number ->
                projectAsListed(
                    "p_$number",
                    "Project $number",
                    repositories = listOf("repository-$number"),
                    people = listOf("person-$number@example.com"),
                    latestRuns = listOf(runs[at]),
                    attention = if (at % 2 == 0) listOf(WAITING_FOR_A_PERSON) else emptyList(),
                )
            }
        assertEquals(projects(*expected.toTypedArray()), list)
    }
}
