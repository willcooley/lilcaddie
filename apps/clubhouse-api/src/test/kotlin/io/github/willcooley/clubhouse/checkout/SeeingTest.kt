package io.github.willcooley.clubhouse.checkout

import io.github.willcooley.clubhouse.testing.CompanyServerTest
import io.github.willcooley.clubhouse.testing.Linked
import io.github.willcooley.clubhouse.testing.MadeEvent
import io.github.willcooley.clubhouse.testing.eventsOfRun
import io.github.willcooley.clubhouse.testing.madeRecord
import io.github.willcooley.clubhouse.testing.seal
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.mock.web.MockHttpServletResponse
import org.springframework.mock.web.MockHttpSession
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import tools.jackson.databind.JsonNode

private const val ADA = "ada@example.com"
private const val BOB = "bob@example.com"

class SeeingTest : CompanyServerTest() {
    private fun listFor(session: MockHttpSession?): JsonNode = json(call(get("/api/checkouts"), session).contentAsString)

    private fun repositoriesOf(list: JsonNode): List<String> = list.required("repositories").toList().map { it.required("name").stringValue() }

    private fun withARun(repository: String): Linked = linked(repository).also { send(it, it.checkout.seal(madeRecord("results"))) }

    private fun said(answer: MockHttpServletResponse): Pair<Int, String> = answer.status to answer.contentAsString

    @Test
    fun `shows a member the checkouts of their own projects, and no others`() {
        // Arrange
        listOf("shop", "billing", "loose").forEach(::linked)
        project("Shop", repositories = listOf("shop"), people = listOf(ADA))
        project("Billing", repositories = listOf("billing"), people = listOf(BOB))

        // Act
        val list = listFor(signedInAs(ADA))

        // Assert
        assertEquals(listOf("shop"), repositoriesOf(list))
        assertEquals("""["member",1]""", "[${list.required("role")},${list.required("projects")}]")
    }

    @Test
    fun `shows a member of two projects the checkouts of both`() {
        // Arrange
        listOf("shop", "billing", "loose").forEach(::linked)
        project("Shop", repositories = listOf("shop"), people = listOf(ADA))
        project("Billing", repositories = listOf("billing"), people = listOf(ADA, BOB))

        // Act
        val list = listFor(signedInAs(ADA))

        // Assert
        assertEquals(listOf("billing", "shop"), repositoriesOf(list))
        assertEquals(2, list.required("projects").intValue())
    }

    @Test
    fun `shows a member on the second page of checkouts only those of their own projects`() {
        // Arrange
        val mine = List(101) { linked("shop").id }
        listOf("billing", "tools", "tools").forEach(::linked)
        project("Shop", repositories = listOf("shop"), people = listOf(ADA))
        val ada = signedInAs(ADA)
        val first = listFor(ada)

        // Act
        val second = json(call(get("/api/checkouts?after=${first.required("next").stringValue()}"), ada).contentAsString)

        // Assert
        val pages = listOf(first, second).map { page -> page.required("repositories").toList().flatMap { it.required("checkouts").toList() } }
        assertEquals(listOf(100, 1), pages.map { it.size })
        assertEquals(mine.toSet(), pages.flatten().map { it.required("id").stringValue() }.toSet())
        assertEquals(listOf(listOf("shop"), listOf("shop")), listOf(first, second).map(::repositoriesOf))
        assertEquals(true, second.required("next").isNull)
    }

    @Test
    fun `shows a person added in another letter case, before they first signed in, their project's checkouts`() {
        // Arrange
        linked("shop")
        project("Shop", repositories = listOf("shop"), people = listOf("ADA@Example.com"))

        // Act
        val list = listFor(signedInAs(ADA))

        // Assert
        assertEquals(listOf("shop"), repositoriesOf(list))
    }

    @Test
    fun `tells a member who is named in no project that they are in none, showing no checkout`() {
        // Arrange
        linked("shop")
        project("Shop", repositories = listOf("shop"), people = listOf(BOB))

        // Act
        val list = listFor(signedInAs(ADA))

        // Assert
        assertEquals(emptyList<String>(), repositoriesOf(list))
        assertEquals(0, list.required("projects").intValue())
    }

    @Test
    fun `shows an administrator every checkout, those of no project among them`() {
        // Arrange
        listOf("shop", "loose").forEach(::linked)
        project("Shop", repositories = listOf("shop"))

        // Act
        val list = listFor(administrator())

        // Assert
        assertEquals(listOf("loose", "shop"), repositoriesOf(list))
        assertEquals("""["administrator",null]""", "[${list.required("role")},${list.required("projects")}]")
    }

    @Test
    fun `answers a member for another project's checkout in the words for one that does not exist`() {
        // Arrange
        val theirs = withARun("billing")
        project("Billing", repositories = listOf("billing"), people = listOf(BOB))
        project("Shop", people = listOf(ADA))
        val ada = signedInAs(ADA)
        val missing = said(call(get("/api/checkouts/no-such-checkout/runs"), ada))

        // Act
        val answer = call(get("/api/checkouts/${theirs.id}/runs"), ada)

        // Assert
        assertEquals(404, missing.first)
        assertEquals(missing, said(answer))
    }

    @Test
    fun `answers a member for a run of another project's checkout in the words for one that does not exist`() {
        // Arrange
        val theirs = withARun("billing")
        val mine = withARun("shop")
        project("Billing", repositories = listOf("billing"), people = listOf(BOB))
        project("Shop", repositories = listOf("shop"), people = listOf(ADA))
        val ada = signedInAs(ADA)
        val missing = said(call(get("/api/checkouts/${mine.id}/runs/r_none"), ada))

        // Act
        val answer = call(get("/api/checkouts/${theirs.id}/runs/r_1"), ada)

        // Assert
        assertEquals(404, missing.first)
        assertEquals(missing, said(answer))
    }

    @Test
    fun `answers a member who asks for such a run to be checked again as for one that does not exist`() {
        // Arrange
        val theirs = withARun("billing")
        val mine = withARun("shop")
        project("Billing", repositories = listOf("billing"), people = listOf(BOB))
        project("Shop", repositories = listOf("shop"), people = listOf(ADA))
        val ada = signedInAs(ADA)
        val missing = said(call(post("/api/checkouts/${mine.id}/runs/r_none/check"), ada))

        // Act
        val answer = call(post("/api/checkouts/${theirs.id}/runs/r_1/check"), ada)

        // Assert
        assertEquals(404, missing.first)
        assertEquals(missing, said(answer))
    }

    @Test
    fun `opens for a member the runs of their own project's checkout, and checks one again`() {
        // Arrange
        val mine = withARun("shop")
        project("Shop", repositories = listOf("shop"), people = listOf(ADA))
        val ada = signedInAs(ADA)

        // Act
        val statuses =
            listOf(
                call(get("/api/checkouts/${mine.id}/runs"), ada),
                call(get("/api/checkouts/${mine.id}/runs/r_1"), ada),
                call(post("/api/checkouts/${mine.id}/runs/r_1/check"), ada),
            ).map { it.status }

        // Assert
        assertEquals(listOf(200, 200, 200), statuses)
    }

    @Test
    fun `gives what people did in a run to a member of its project, and to another member the words for a run that does not exist`() {
        // Arrange
        val approved = MadeEvent(6, "approval.granted", mapOf("phase" to "build", "resumed" to true))
        val linked = linked("shop")
        send(linked, linked.checkout.seal(madeRecord("results", eventsOfRun() + approved)))
        project("Shop", repositories = listOf("shop"), people = listOf(ADA))
        project("Billing", repositories = listOf("billing"), people = listOf(BOB))
        val (ada, bob) = listOf(ADA, BOB).map(::signedInAs)
        val missing = said(call(get("/api/checkouts/${linked.id}/runs/r_none"), ada))

        // Act
        val (hers, his) = listOf(ada, bob).map { call(get("/api/checkouts/${linked.id}/runs/r_1"), it) }

        // Assert
        assertEquals(1, json(hers.contentAsString).required("acts").required("total").intValue())
        assertEquals(404, his.status)
        assertEquals(missing, said(his))
    }

    @Test
    fun `stops showing a removed repository's checkouts to the project's members from their next request`() {
        // Arrange
        val mine = withARun("shop")
        val project = project("Shop", repositories = listOf("shop"), people = listOf(ADA))
        val ada = signedInAs(ADA)
        val before = repositoriesOf(listFor(ada))

        // Act
        sent("/api/projects/$project/repositories/removal", """{"name":"shop"}""", administrator())

        // Assert
        assertEquals(listOf("shop") to emptyList<String>(), before to repositoriesOf(listFor(ada)))
        assertEquals(404, call(get("/api/checkouts/${mine.id}/runs/r_1"), ada).status)
    }

    @Test
    fun `stops showing a project's checkouts to a removed person from their next request`() {
        // Arrange
        val mine = withARun("shop")
        val project = project("Shop", repositories = listOf("shop"), people = listOf(ADA, BOB))
        val ada = signedInAs(ADA)
        val before = repositoriesOf(listFor(ada))

        // Act
        sent("/api/projects/$project/people/removal", """{"email":"$ADA"}""", administrator())

        // Assert
        assertEquals(listOf("shop") to emptyList<String>(), before to repositoriesOf(listFor(ada)))
        assertEquals(404, call(get("/api/checkouts/${mine.id}/runs"), ada).status)
        assertEquals(listOf("shop"), repositoriesOf(listFor(signedInAs(BOB))))
    }

    @Test
    fun `refuses a member a link code with 403, making none`() {
        // Arrange
        project("Shop", repositories = listOf("shop"), people = listOf(ADA))
        val ada = signedInAs(ADA)

        // Act
        val answer = sent("/api/link-codes", """{"repository":"shop"}""", ada)

        // Assert
        assertEquals(403, answer.status)
        assertEquals(0L, database.sql("select count(*) from link_codes").query(Long::class.java).single())
    }

    @Test
    fun `refuses a member's revoking of their own project's checkout with 403, leaving it linked`() {
        // Arrange
        val mine = linked("shop")
        project("Shop", repositories = listOf("shop"), people = listOf(ADA))
        val ada = signedInAs(ADA)

        // Act
        val answer = call(post("/api/checkouts/${mine.id}/revocation"), ada)

        // Assert
        assertEquals(403, answer.status)
        assertEquals(200, send(mine, mine.checkout.seal(madeRecord("full"))).status)
    }

    @Test
    fun `refuses checkouts and runs to nobody signed in with 401`() {
        // Arrange
        val linked = withARun("shop")
        val paths = listOf("/api/checkouts", "/api/checkouts/${linked.id}/runs", "/api/checkouts/${linked.id}/runs/r_1")

        // Act
        val statuses = paths.map { call(get(it)).status }

        // Assert
        assertEquals(listOf(401, 401, 401), statuses)
    }
}
