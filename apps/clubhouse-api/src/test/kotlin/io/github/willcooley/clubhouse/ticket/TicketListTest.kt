package io.github.willcooley.clubhouse.ticket

import io.github.willcooley.clubhouse.testing.ADA
import io.github.willcooley.clubhouse.testing.CompanyServerTest
import io.github.willcooley.clubhouse.testing.FIRST_RECEIVED
import io.github.willcooley.clubhouse.testing.HeldRunRow
import io.github.willcooley.clubhouse.testing.checkoutIn
import io.github.willcooley.clubhouse.testing.minute
import io.github.willcooley.clubhouse.testing.runsIn
import io.github.willcooley.clubhouse.testing.said
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.mock.web.MockHttpSession
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import tools.jackson.databind.JsonNode
import java.time.Duration

/** What a list of tickets says of each ticket beside what it is, and the tickets it leaves out where it is asked for some only. */
class TicketListTest : CompanyServerTest() {
    /** What the server answers [session] for the list of tickets asked for with [asked], each a parameter and its text as written. */
    private fun listed(
        session: MockHttpSession,
        vararg asked: Pair<String, String>,
    ): Pair<Int, JsonNode> {
        val request = get("/api/tickets")
        asked.forEach { (name, text) -> request.param(name, text) }
        return said(call(request, session))
    }

    /** The keys of the tickets an answer lists, in its order. */
    private fun keysIn(answer: Pair<Int, JsonNode>): List<String> = answer.second.required("tickets").toList().map { it.required("key").stringValue() }

    private fun nextOf(answer: Pair<Int, JsonNode>): String = answer.second.required("next").stringValue()

    private fun addRun(
        key: String,
        run: HeldRunRow,
        session: MockHttpSession,
    ): Int = posted("/api/tickets/$key/runs", mapOf("checkout" to run.checkout, "run" to run.id), session).status

    /** The project Shop, which lists `shop` and `shop-web`, with the checkouts `c_shop` and `c_web` of those. */
    private fun shopWithCheckouts(): String {
        val shop = project("Shop", repositories = listOf("shop", "shop-web"))
        checkoutIn(database, "c_shop", "shop")
        checkoutIn(database, "c_web", "shop-web")
        return shop
    }

    /** Tickets of [project] with these titles, in this order from T-1 on, made by an administrator. */
    private fun tickets(
        project: String,
        vararg titles: String,
    ) {
        val administrator = administrator()
        titles.forEach { madeTicket(project, it, administrator) }
    }

    @Test
    fun `lists each ticket with the run on it that was received most recently, and with none where it has no run`() {
        // Arrange
        val shop = shopWithCheckouts()
        val administrator = administrator()
        tickets(shop, "Fix the door", "Paint the wall")
        val older = HeldRunRow("c_shop", "shop", "r_1", minute(1))
        val newer = HeldRunRow("c_web", "shop-web", "r_7", minute(3), state = "escalated", mark = "signed", loop = "feature")
        runsIn(database, listOf(older, newer, HeldRunRow("c_shop", "shop", "r_9", minute(9))))
        val added = listOf(newer, older).map { addRun("T-1", it, administrator) }

        // Act
        val answer = listed(administrator)

        // Assert
        assertEquals(listOf(204, 204), added)
        assertEquals(
            200 to
                ticketList(
                    listOf(
                        listedTicket("T-2", "Paint the wall", shop to "Shop"),
                        listedTicket("T-1", "Fix the door", shop to "Shop", latestRun = newer),
                    ),
                ),
            answer,
        )
    }

    @Test
    fun `lists as a ticket's latest run, of two received in the same moment, the one its own address gives first`() {
        // Arrange
        val shop = shopWithCheckouts()
        val administrator = administrator()
        tickets(shop, "Fix the door")
        val together = listOf(HeldRunRow("c_shop", "shop", "r_1", minute(1)), HeldRunRow("c_web", "shop-web", "r_1", minute(1)))
        runsIn(database, together)
        together.forEach { addRun("T-1", it, administrator) }

        // Act
        val answer = listed(administrator)

        // Assert
        assertEquals(200 to ticketList(listOf(listedTicket("T-1", "Fix the door", shop to "Shop", latestRun = together[1]))), answer)
        assertEquals(answer.second.required("tickets")[0].required("latestRun"), openedTicket("T-1", administrator).required("runs")[0])
    }

    @Test
    fun `lists as a ticket's latest run none of a repository its project lists no longer`() {
        // Arrange
        val shop = shopWithCheckouts()
        val administrator = administrator()
        tickets(shop, "Fix the door", "Paint the wall")
        val ofShop = HeldRunRow("c_shop", "shop", "r_1", minute(1))
        val ofWeb = HeldRunRow("c_web", "shop-web", "r_7", minute(3))
        runsIn(database, listOf(ofShop, ofWeb))
        listOf("T-1" to ofShop, "T-1" to ofWeb, "T-2" to ofWeb).forEach { (key, run) -> addRun(key, run, administrator) }
        val before = listed(administrator)

        // Act
        val removed = postedText("/api/projects/$shop/repositories/removal", """{"name":"shop-web"}""", administrator)

        // Assert
        assertEquals(204, removed.status)
        assertEquals(
            ticketList(
                listOf(
                    listedTicket("T-2", "Paint the wall", shop to "Shop", latestRun = ofWeb),
                    listedTicket("T-1", "Fix the door", shop to "Shop", latestRun = ofWeb),
                ),
            ),
            before.second,
        )
        assertEquals(
            200 to
                ticketList(
                    listOf(
                        listedTicket("T-2", "Paint the wall", shop to "Shop"),
                        listedTicket("T-1", "Fix the door", shop to "Shop", latestRun = ofShop),
                    ),
                ),
            listed(administrator),
        )
    }

    @Test
    fun `opens a ticket with its latest run, the first of its runs, and when it was last changed, given once`() {
        // Arrange
        val shop = shopWithCheckouts()
        val administrator = administrator()
        tickets(shop, "Fix the door")
        val runs = listOf(HeldRunRow("c_shop", "shop", "r_1", minute(1)), HeldRunRow("c_web", "shop-web", "r_7", minute(3)))
        runsIn(database, runs)
        runs.forEach { addRun("T-1", it, administrator) }

        // Act
        val answer = call(get("/api/tickets/T-1"), administrator)

        // Assert
        val opened = json(answer.contentAsString)
        assertEquals(opened.required("runs")[0], opened.required("latestRun"))
        assertEquals("r_7", opened.required("latestRun").required("id").stringValue())
        assertEquals(1, Regex("\"changedAt\"").findAll(answer.contentAsString).count())
    }

    @Test
    fun `lists each ticket with when its title, description or state was last changed, which assigning it does not move`() {
        // Arrange
        val shop = project("Shop", people = listOf(ADA))
        val administrator = administrator()
        tickets(shop, "Fix the door", "Paint the wall")
        val made = clock.instant()
        clock.pass(Duration.ofHours(1))
        posted("/api/tickets/T-1", mapOf("version" to 1, "title" to "Fix the front door", "description" to "", "state" to "open"), administrator)
        val changed = clock.instant()
        clock.pass(Duration.ofHours(1))
        posted("/api/tickets/T-1/assignee", mapOf("email" to ADA), administrator)

        // Act
        val answer = listed(administrator)

        // Assert
        assertEquals(
            200 to
                ticketList(
                    listOf(
                        listedTicket("T-2", "Paint the wall", shop to "Shop", changedAt = made),
                        listedTicket("T-1", "Fix the front door", shop to "Shop", assignee = ADA, assigneeInProject = true, changedAt = changed),
                    ),
                ),
            answer,
        )
    }

    @Test
    fun `lists only the tickets in the state asked for, for each of the three states`() {
        // Arrange
        val shop = project("Shop")
        val administrator = administrator()
        tickets(shop, "Fix the door", "Paint the wall", "Mow the lawn", "Sweep the yard")
        listOf("T-2" to "in progress", "T-3" to "done", "T-4" to "in progress").forEach { (key, state) ->
            posted("/api/tickets/$key/state", mapOf("state" to state), administrator)
        }

        // Act
        val answers = listOf("open", "in progress", "done").map { listed(administrator, "state" to it) }

        // Assert
        assertEquals(listOf(200, 200, 200), answers.map { it.first })
        assertEquals(listOf(listOf("T-1"), listOf("T-4", "T-2"), listOf("T-3")), answers.map(::keysIn))
        assertEquals(listOf("in progress", "in progress"), answers[1].second.required("tickets").toList().map { it.required("state").stringValue() })
    }

    @Test
    fun `refuses with 400 a list of tickets asked for in a state that is none of the three`() {
        // Arrange
        val shop = project("Shop")
        val administrator = administrator()
        tickets(shop, "Fix the door")
        val states = listOf("closed", "Open", "in-progress", "", " open")

        // Act
        val answers = states.map { listed(administrator, "state" to it) }

        // Assert
        assertEquals(List(5) { refusedWith(400, NO_SUCH_STATE_SAID) }, answers)
    }

    @Test
    fun `lists only the tickets whose title holds the text asked for, whatever the case of its letters`() {
        // Arrange
        val shop = project("Shop")
        val administrator = administrator()
        tickets(shop, "Fix the door", "Paint the wall", "Oil the DOOR hinge", "Doorbell")

        // Act
        val answers = listOf("door", "DOOR", "the Door").map { listed(administrator, "q" to it) }

        // Assert
        assertEquals(listOf(listOf("T-4", "T-3", "T-1"), listOf("T-4", "T-3", "T-1"), listOf("T-3", "T-1")), answers.map(::keysIn))
    }

    @Test
    fun `finds in titles the text asked for as it is written, a percent sign, an underscore and a backslash standing for themselves`() {
        // Arrange
        val shop = project("Shop")
        val administrator = administrator()
        tickets(shop, "100% done", "100 percent", "a_b", "axb", "back\\slash", "backslash")

        // Act
        val answers = listOf("%", "_", "\\", "0% d", "a_", "k\\s").map { listed(administrator, "q" to it) }

        // Assert
        assertEquals(
            listOf(listOf("T-1"), listOf("T-3"), listOf("T-5"), listOf("T-1"), listOf("T-3"), listOf("T-5")),
            answers.map(::keysIn),
        )
    }

    @Test
    fun `lists the ticket whose key is the text asked for, in either case, whatever its title says, and no ticket whose key only begins with it`() {
        // Arrange
        val shop = project("Shop")
        val administrator = administrator()
        ticketsIn(database, shop, 1..12)

        // Act
        val answers = listOf("T-1", "t-1", "T-12", "t-13", "T-01").map { listed(administrator, "q" to it) }

        // Assert
        assertEquals(listOf(listOf("T-1"), listOf("T-1"), listOf("T-12"), emptyList(), emptyList()), answers.map(::keysIn))
        assertEquals(
            200 to ticketList(listOf(listedTicket("T-1", "Ticket 1", shop to "Shop", changedAt = FIRST_RECEIVED))),
            answers[1],
        )
    }

    @Test
    fun `lists the ticket whose key is the text asked for beside those whose title holds it`() {
        // Arrange
        val shop = project("Shop")
        val administrator = administrator()
        tickets(shop, "Fix the door", "Paint the wall", "Goes with t-1")

        // Act
        val answer = listed(administrator, "q" to "T-1")

        // Assert
        assertEquals(listOf("T-3", "T-1"), keysIn(answer))
    }

    @Test
    fun `lists every ticket where the text asked for is blank`() {
        // Arrange
        val shop = project("Shop")
        val administrator = administrator()
        tickets(shop, "Fix the door", "Paint the wall")
        val unasked = listed(administrator)

        // Act
        val answers = listOf("", "   ").map { listed(administrator, "q" to it) }

        // Assert
        assertEquals(listOf("T-2", "T-1"), keysIn(unasked))
        assertEquals(listOf(unasked, unasked), answers)
    }

    @Test
    fun `finds a title by a text of exactly 200 characters, and refuses one of 201 with 400`() {
        // Arrange
        val shop = project("Shop")
        val administrator = administrator()
        tickets(shop, "t".repeat(200), "Paint the wall")

        // Act
        val answers = listOf(200, 201).map { listed(administrator, "q" to "T".repeat(it)) }

        // Assert
        assertEquals(200 to listOf("T-1"), answers[0].first to keysIn(answers[0]))
        assertEquals(refusedWith(400, SEARCH_TOO_LONG_SAID), answers[1])
    }

    @Test
    fun `lists no ticket where the text asked for holds a character no title holds`() {
        // Arrange
        val shop = project("Shop")
        val administrator = administrator()
        tickets(shop, "Fix the door")
        // A line break, and a NUL, which the storage takes in no text.
        val texts = listOf("the\ndoor", "door\u0000")

        // Act
        val answers = texts.map { listed(administrator, "q" to it) }

        // Assert
        assertEquals(List(2) { 200 to ticketList(emptyList()) }, answers)
    }

    @Test
    fun `gives a person nothing of the tickets of a project that does not name them, whatever state or text is asked for`() {
        // Arrange
        val shop = project("Shop", people = listOf(ADA))
        val billing = project("Billing")
        val administrator = administrator()
        tickets(shop, "Fix the door")
        tickets(billing, "Fix the door of the safe")
        val ada = signedInAs(ADA)

        // Act
        val answers = listOf("q" to "door", "q" to "T-2", "state" to "open").map { listed(ada, it) }

        // Assert
        assertEquals(listOf(listOf("T-1"), emptyList(), listOf("T-1")), answers.map(::keysIn))
        assertEquals(listOf("T-2", "T-1"), keysIn(listed(administrator, "q" to "door")))
    }

    @Test
    fun `lists 100 of the 125 tickets in the state asked for on the first page, and the other 25 on the next, which is the last`() {
        // Arrange
        val shop = project("Shop")
        val administrator = administrator()
        ticketsIn(database, shop, 1..250)
        database.sql("update tickets set state = 'done' where number % 2 = 0").update()
        val first = listed(administrator, "state" to "done")

        // Act
        val second = listed(administrator, "state" to "done", "after" to nextOf(first))

        // Assert
        assertEquals((250 downTo 52 step 2).map { "T-$it" }, keysIn(first))
        assertEquals((50 downTo 2 step 2).map { "T-$it" }, keysIn(second))
        assertEquals(200 to true, second.first to second.second.required("next").isNull)
    }

    @Test
    fun `pages through the tickets of one project, in one state, whose title holds a text, leaving out every other ticket on each page`() {
        // Arrange
        val shop = project("Shop")
        val billing = project("Billing")
        val administrator = administrator()
        ticketsIn(database, shop, 1..300)
        ticketsIn(database, billing, 301..310)
        // Of Shop's tickets whose title holds "Ticket 1", which are T-1, T-10 to T-19 and T-100 to T-199, all but T-150 stay open.
        database.sql("update tickets set state = 'done' where number = 150 or number >= 200").update()
        val asked = arrayOf("project" to shop, "state" to "open", "q" to "ticket 1")
        val first = listed(administrator, *asked)

        // Act
        val second = listed(administrator, *asked, "after" to nextOf(first))

        // Assert
        val found = (199 downTo 100).filter { it != 150 } + (19 downTo 10) + 1
        assertEquals(found.take(100).map { "T-$it" }, keysIn(first))
        assertEquals(found.drop(100).map { "T-$it" }, keysIn(second))
        assertEquals(listOf(10, true), listOf(keysIn(second).size, second.second.required("next").isNull))
    }

    @Test
    fun `refuses with 400 a filtered list of tickets asked for after a place no page gave`() {
        // Arrange
        val shop = project("Shop")
        val administrator = administrator()
        tickets(shop, "Fix the door")

        // Act
        val answer = listed(administrator, "state" to "open", "q" to "door", "after" to "abc")

        // Assert
        assertEquals(refusedWith(400, NO_SUCH_PAGE_SAID), answer)
    }
}
