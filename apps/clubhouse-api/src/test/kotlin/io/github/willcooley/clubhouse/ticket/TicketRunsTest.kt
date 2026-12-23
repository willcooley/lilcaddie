package io.github.willcooley.clubhouse.ticket

import io.github.willcooley.clubhouse.testing.ADA
import io.github.willcooley.clubhouse.testing.AN_ADMINISTRATOR
import io.github.willcooley.clubhouse.testing.CompanyServerTest
import io.github.willcooley.clubhouse.testing.HeldRunRow
import io.github.willcooley.clubhouse.testing.checkoutIn
import io.github.willcooley.clubhouse.testing.listedRuns
import io.github.willcooley.clubhouse.testing.minute
import io.github.willcooley.clubhouse.testing.reasonOf
import io.github.willcooley.clubhouse.testing.runsIn
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.mock.web.MockHttpServletResponse
import java.time.Duration
import org.springframework.mock.web.MockHttpSession
import tools.jackson.databind.JsonNode

/** The runs a person adds to a ticket and removes from it, and the runs that can be added. */
class TicketRunsTest : CompanyServerTest() {
    private fun add(
        key: String,
        checkout: String,
        run: String,
        session: MockHttpSession,
    ): MockHttpServletResponse = posted("/api/tickets/$key/runs", mapOf("checkout" to checkout, "run" to run), session)

    private fun remove(
        key: String,
        checkout: String,
        run: String,
        session: MockHttpSession,
    ): MockHttpServletResponse = posted("/api/tickets/$key/runs/removal", mapOf("checkout" to checkout, "run" to run), session)

    private fun runsOn(
        key: String,
        session: MockHttpSession,
    ): JsonNode = openedTicket(key, session).required("runs")

    private fun runs(vararg held: HeldRunRow): JsonNode = json(listedRuns(held.toList()))

    /**
     * The project Shop, which lists `shop` and `shop-web` and names Ada, holding T-1, "Fix the door". Checkouts `c_shop`
     * of `shop`, `c_web` of `shop-web` and `c_billing` of `billing`, which the project Billing lists and Shop does not. The record of use empty.
     */
    private fun shopWithATicket(): String {
        val shop = project("Shop", repositories = listOf("shop", "shop-web"), people = listOf(ADA))
        project("Billing", repositories = listOf("billing"))
        listOf("c_shop" to "shop", "c_web" to "shop-web", "c_billing" to "billing").forEach { (id, repository) -> checkoutIn(database, id, repository) }
        madeTicket(shop, "Fix the door", administrator())
        forgetWhatWasUsed()
        return shop
    }

    @Test
    fun `keeps on a ticket a run of the project that an administrator adds to it`() {
        // Arrange
        shopWithATicket()
        val run = HeldRunRow("c_shop", "shop", "r_1", minute(1))
        runsIn(database, listOf(run))
        val administrator = administrator()

        // Act
        val answer = add("T-1", "c_shop", "r_1", administrator)

        // Assert
        assertEquals(204 to "", answer.status to answer.contentAsString)
        assertEquals(listOf(listOf("1", "c_shop", "r_1")), runsKeptOnTickets())
        assertEquals(runs(run), runsOn("T-1", administrator))
    }

    @Test
    fun `keeps on a ticket a run of the project that a person the project names adds to it`() {
        // Arrange
        shopWithATicket()
        runsIn(database, listOf(HeldRunRow("c_web", "shop-web", "r_1", minute(1))))
        val ada = signedInAs(ADA)

        // Act
        val answer = add("T-1", "c_web", "r_1", ada)

        // Assert
        assertEquals(204, answer.status)
        assertEquals(listOf(listOf("1", "c_web", "r_1")), runsKeptOnTickets())
    }

    @Test
    fun `keeps one run on two tickets`() {
        // Arrange
        val shop = shopWithATicket()
        runsIn(database, listOf(HeldRunRow("c_shop", "shop", "r_1", minute(1))))
        val administrator = administrator()
        madeTicket(shop, "Paint the wall", administrator)
        add("T-1", "c_shop", "r_1", administrator)

        // Act
        val answer = add("T-2", "c_shop", "r_1", administrator)

        // Assert
        assertEquals(204, answer.status)
        assertEquals(listOf(listOf("1", "c_shop", "r_1"), listOf("2", "c_shop", "r_1")), runsKeptOnTickets())
    }

    @Test
    fun `opens a ticket with the runs on it, the most recently received first, each with its checkout, repository, kind of work, state, trust mark and times`() {
        // Arrange
        val shop = shopWithATicket()
        val held =
            listOf(
                HeldRunRow("c_shop", "shop", "r_1", minute(1)),
                HeldRunRow("c_web", "shop-web", "r_7", minute(3), state = "escalated", mark = "signed", loop = "feature"),
                HeldRunRow("c_shop", "shop", "r_2", minute(2), state = "failed", mark = "not verified"),
                // Of the project, and not on the ticket.
                HeldRunRow("c_shop", "shop", "r_3", minute(4)),
            )
        runsIn(database, held)
        val administrator = administrator()
        val made = clock.instant()
        // Added in another order than they were received in.
        listOf(held[1], held[0], held[2]).forEach { add("T-1", it.checkout, it.id, administrator) }

        // Act
        val answer = got("/api/tickets/T-1", administrator)

        // Assert
        assertEquals(
            200 to
                openedTicketOf(
                    listedTicket("T-1", "Fix the door", shop to "Shop"),
                    description = "",
                    madeBy = AN_ADMINISTRATOR,
                    madeAt = made,
                    runs = listOf(held[1], held[2], held[0]),
                ),
            answer,
        )
    }

    /**
     * Holds five runs of the project: four received at one moment, two of each checkout, and one received later. They
     * are held in another order than any they are given in.
     */
    private fun heldAtOneMoment(): List<HeldRunRow> {
        val held =
            listOf(
                HeldRunRow("c_shop", "shop", "r_2", minute(1)),
                HeldRunRow("c_web", "shop-web", "r_1", minute(1)),
                HeldRunRow("c_shop", "shop", "r_9", minute(2)),
                HeldRunRow("c_web", "shop-web", "r_2", minute(1)),
                HeldRunRow("c_shop", "shop", "r_1", minute(1)),
            )
        runsIn(database, held)
        return held
    }

    @Test
    fun `opens a ticket with its runs received at one moment after the later one, the later checkout id first and of one checkout the later run id first`() {
        // Arrange
        shopWithATicket()
        val held = heldAtOneMoment()
        val administrator = administrator()
        val added = held.map { add("T-1", it.checkout, it.id, administrator).status }

        // Act
        val answer = runsOn("T-1", administrator)

        // Assert
        assertEquals(List(5) { 204 }, added)
        assertEquals(runs(held[2], held[3], held[1], held[0], held[4]), answer)
    }

    @Test
    fun `gives the runs that can be added that were received at one moment after the later one, the later checkout id first and of one checkout the later run id first`() {
        // Arrange
        shopWithATicket()
        val held = heldAtOneMoment()
        val administrator = administrator()

        // Act
        val answer = got("/api/tickets/T-1/runs/addable", administrator)

        // Assert
        assertEquals(200 to json("""{"runs":${listedRuns(listOf(held[2], held[3], held[1], held[0], held[4]))}}"""), answer)
    }

    @Test
    fun `refuses with 404, and not as one on the ticket already, a run on the ticket whose repository the project lists no longer`() {
        // Arrange
        val shop = shopWithATicket()
        runsIn(database, listOf(HeldRunRow("c_web", "shop-web", "r_1", minute(1))))
        val administrator = administrator()
        add("T-1", "c_web", "r_1", administrator)
        postedText("/api/projects/$shop/repositories/removal", """{"name":"shop-web"}""", administrator)
        forgetWhatWasUsed()

        // Act
        val answer = add("T-1", "c_web", "r_1", administrator)

        // Assert
        assertEquals(404 to NO_RUN_HELD, reasonOf(answer))
        assertEquals(listOf(listOf("1", "c_web", "r_1")), runsKeptOnTickets())
        assertEquals(0L, rowsIn("use_record"))
    }

    @Test
    fun `refuses with 404 to add a run that is no run of the project, or that does not exist, changing nothing`() {
        // Arrange
        shopWithATicket()
        runsIn(database, listOf(HeldRunRow("c_shop", "shop", "r_1", minute(1)), HeldRunRow("c_billing", "billing", "r_1", minute(2))))
        val administrator = administrator()
        forgetWhatWasUsed()
        // A run of a repository the project does not list, a run its checkout does not hold, and a checkout nobody linked.
        val asked = listOf("c_billing" to "r_1", "c_shop" to "r_none", "c_none" to "r_1")

        // Act
        val answers = asked.map { (checkout, run) -> reasonOf(add("T-1", checkout, run, administrator)) }

        // Assert
        assertEquals(List(3) { 404 to NO_RUN_HELD }, answers)
        assertEquals(emptyList<List<String?>>(), runsKeptOnTickets())
        assertEquals(0L, rowsIn("use_record"))
    }

    @Test
    fun `refuses with 404 to add a run to a ticket that does not exist, changing nothing`() {
        // Arrange
        shopWithATicket()
        runsIn(database, listOf(HeldRunRow("c_shop", "shop", "r_1", minute(1))))
        val administrator = administrator()
        forgetWhatWasUsed()

        // Act
        val answer = add("T-2", "c_shop", "r_1", administrator)

        // Assert
        // The reason is that of a ticket that is not held, not that of a run that is not.
        assertEquals(404 to "No ticket is held under this key.", reasonOf(answer))
        assertEquals(emptyList<List<String?>>(), runsKeptOnTickets())
        assertEquals(0L, rowsIn("use_record"))
    }

    @Test
    fun `refuses with 409 to add a run that is on the ticket already, changing nothing`() {
        // Arrange
        shopWithATicket()
        runsIn(database, listOf(HeldRunRow("c_shop", "shop", "r_1", minute(1))))
        val administrator = administrator()
        add("T-1", "c_shop", "r_1", administrator)
        forgetWhatWasUsed()

        // Act
        val answer = add("T-1", "c_shop", "r_1", administrator)

        // Assert
        assertEquals(409 to RUN_ON_THE_TICKET_SAID, reasonOf(answer))
        assertEquals(listOf(listOf("1", "c_shop", "r_1")), runsKeptOnTickets())
        assertEquals(0L, rowsIn("use_record"))
    }

    @Test
    fun `adds the 200th run to a ticket`() {
        // Arrange
        shopWithATicket()
        runsOnTicketIn(database, ticket = 1, checkout = "c_shop", number = 199)
        runsIn(database, listOf(HeldRunRow("c_web", "shop-web", "r_1", minute(1))))
        val administrator = administrator()

        // Act
        val answer = add("T-1", "c_web", "r_1", administrator)

        // Assert
        assertEquals(204, answer.status)
        assertEquals(200L, rowsIn("ticket_runs"))
        assertEquals(200, runsOn("T-1", administrator).size())
    }

    @Test
    fun `refuses with 409 another run for a ticket that has 200, changing nothing`() {
        // Arrange
        shopWithATicket()
        runsOnTicketIn(database, ticket = 1, checkout = "c_shop", number = 200)
        runsIn(database, listOf(HeldRunRow("c_web", "shop-web", "r_1", minute(1))))
        val administrator = administrator()
        forgetWhatWasUsed()

        // Act
        val answer = add("T-1", "c_web", "r_1", administrator)

        // Assert
        assertEquals(409 to TOO_MANY_RUNS_SAID, reasonOf(answer))
        assertEquals(200L, rowsIn("ticket_runs"))
        assertEquals(0L, database.sql("select count(*) from ticket_runs where checkout_id = 'c_web'").query(Long::class.java).single())
        assertEquals(0L, rowsIn("use_record"))
    }

    @Test
    fun `gives the runs of a repository on its former project's ticket no longer once another project lists the repository`() {
        // Arrange
        val shop = shopWithATicket()
        runsIn(database, listOf(HeldRunRow("c_web", "shop-web", "r_1", minute(1))))
        val administrator = administrator()
        val added = add("T-1", "c_web", "r_1", administrator).status
        postedText("/api/projects/$shop/repositories/removal", """{"name":"shop-web"}""", administrator)
        project("Web", repositories = listOf("shop-web"))

        // Act
        val answer = runsOn("T-1", administrator)

        // Assert
        assertEquals(204, added)
        assertEquals(runs(), answer)
        assertEquals(listOf(listOf("1", "c_web", "r_1")), runsKeptOnTickets())
    }

    @Test
    fun `adds a run to a ticket whose 200 runs are of a repository its project lists no longer, and so are on it no longer`() {
        // Arrange
        val shop = shopWithATicket()
        runsOnTicketIn(database, ticket = 1, checkout = "c_web", number = 200)
        val run = HeldRunRow("c_shop", "shop", "r_1", minute(1))
        runsIn(database, listOf(run))
        val administrator = administrator()
        postedText("/api/projects/$shop/repositories/removal", """{"name":"shop-web"}""", administrator)
        // Another project lists the repository from now on: its runs are no more Shop's for that.
        project("Web", repositories = listOf("shop-web"))
        val before = runsOn("T-1", administrator)

        // Act
        val answer = add("T-1", "c_shop", "r_1", administrator)

        // Assert
        assertEquals(runs(), before)
        assertEquals(204 to "", answer.status to answer.contentAsString)
        assertEquals(runs(run), runsOn("T-1", administrator))
        assertEquals(1L, database.sql("select count(*) from ticket_runs where checkout_id = 'c_shop'").query(Long::class.java).single())
    }

    @Test
    fun `refuses with 404, as for any ticket, a run that is no run of the project for a ticket that has 200, changing nothing`() {
        // Arrange
        shopWithATicket()
        runsOnTicketIn(database, ticket = 1, checkout = "c_web", number = 200)
        runsIn(database, listOf(HeldRunRow("c_billing", "billing", "r_1", minute(1))))
        val administrator = administrator()
        forgetWhatWasUsed()
        // A run of a repository the project does not list, and a run its checkout does not hold.
        val asked = listOf("c_billing" to "r_1", "c_shop" to "r_none")

        // Act
        val answers = asked.map { (checkout, run) -> reasonOf(add("T-1", checkout, run, administrator)) }

        // Assert
        assertEquals(List(2) { 404 to NO_RUN_HELD }, answers)
        assertEquals(200L, rowsIn("ticket_runs"))
        assertEquals(0L, rowsIn("use_record"))
    }

    @Test
    fun `adds a run to a ticket that has none, though another ticket of the project has 200`() {
        // Arrange
        val shop = shopWithATicket()
        val administrator = administrator()
        madeTicket(shop, "Paint the door", administrator)
        runsOnTicketIn(database, ticket = 2, checkout = "c_web", number = 200)
        val run = HeldRunRow("c_shop", "shop", "r_1", minute(1))
        runsIn(database, listOf(run))

        // Act
        val answer = add("T-1", "c_shop", "r_1", administrator)

        // Assert
        assertEquals(204 to "", answer.status to answer.contentAsString)
        assertEquals(runs(run), runsOn("T-1", administrator))
        assertEquals(201L, rowsIn("ticket_runs"))
    }

    @Test
    fun `refuses with 409 another run for a ticket that shows 200, whatever runs it shows no longer, changing nothing`() {
        // Arrange
        val shop = shopWithATicket()
        runsOnTicketIn(database, ticket = 1, checkout = "c_shop", number = 200)
        // Three runs of the repository that leaves: held on the ticket by the storage, and shown no longer.
        runsOnTicketIn(database, ticket = 1, checkout = "c_web", number = 3)
        runsIn(database, listOf(HeldRunRow("c_shop", "shop", "r_1", minute(1))))
        val administrator = administrator()
        postedText("/api/projects/$shop/repositories/removal", """{"name":"shop-web"}""", administrator)
        forgetWhatWasUsed()

        // Act
        val answer = add("T-1", "c_shop", "r_1", administrator)

        // Assert
        assertEquals(409 to TOO_MANY_RUNS_SAID, reasonOf(answer))
        assertEquals(203L, rowsIn("ticket_runs"))
        assertEquals(0L, database.sql("select count(*) from ticket_runs where run_id = 'r_1'").query(Long::class.java).single())
        assertEquals(0L, rowsIn("use_record"))
    }

    @Test
    fun `answers 204 for removing a run that is not on the ticket, changing nothing and recording nothing`() {
        // Arrange
        shopWithATicket()
        runsIn(database, listOf(HeldRunRow("c_shop", "shop", "r_1", minute(1)), HeldRunRow("c_shop", "shop", "r_2", minute(2))))
        val administrator = administrator()
        add("T-1", "c_shop", "r_1", administrator)
        forgetWhatWasUsed()

        // Act
        val answer = remove("T-1", "c_shop", "r_2", administrator)

        // Assert
        assertEquals(204 to "", answer.status to answer.contentAsString)
        assertEquals(listOf(listOf("1", "c_shop", "r_1")), runsKeptOnTickets())
        assertEquals(0L, rowsIn("use_record"))
    }

    @Test
    fun `gives a run on a ticket no longer once an editor removes it, keeping the run and its other ticket`() {
        // Arrange
        val shop = shopWithATicket()
        val held = listOf(HeldRunRow("c_shop", "shop", "r_1", minute(1)), HeldRunRow("c_web", "shop-web", "r_1", minute(2)))
        runsIn(database, held)
        val administrator = administrator()
        madeTicket(shop, "Paint the wall", administrator)
        held.forEach { add("T-1", it.checkout, it.id, administrator) }
        add("T-2", "c_shop", "r_1", administrator)
        val ada = signedInAs(ADA)

        // Act
        val answer = remove("T-1", "c_shop", "r_1", ada)

        // Assert
        assertEquals(204 to "", answer.status to answer.contentAsString)
        assertEquals(runs(held[1]), runsOn("T-1", administrator))
        assertEquals(listOf(listOf("1", "c_web", "r_1"), listOf("2", "c_shop", "r_1")), runsKeptOnTickets())
        assertEquals(2L, rowsIn("runs"))
    }

    @Test
    fun `answers 404 for removing a run from a ticket that does not exist, changing nothing`() {
        // Arrange
        shopWithATicket()
        runsIn(database, listOf(HeldRunRow("c_shop", "shop", "r_1", minute(1))))
        val administrator = administrator()
        add("T-1", "c_shop", "r_1", administrator)
        forgetWhatWasUsed()

        // Act
        val answer = remove("T-2", "c_shop", "r_1", administrator)

        // Assert
        assertEquals(404 to NO_TICKET_HELD, reasonOf(answer))
        assertEquals(listOf(listOf("1", "c_shop", "r_1")), runsKeptOnTickets())
        assertEquals(0L, rowsIn("use_record"))
    }

    @Test
    fun `gives as the runs that can be added the project's runs that are not on the ticket, the most recently received first`() {
        // Arrange
        shopWithATicket()
        val held =
            listOf(
                HeldRunRow("c_shop", "shop", "r_1", minute(1)),
                HeldRunRow("c_web", "shop-web", "r_1", minute(2), state = "failed", mark = "signed"),
                HeldRunRow("c_shop", "shop", "r_2", minute(3)),
                // The latest of all, but of a checkout of a repository the project does not list.
                HeldRunRow("c_billing", "billing", "r_1", minute(4)),
            )
        runsIn(database, held)
        val administrator = administrator()
        add("T-1", "c_shop", "r_2", administrator)
        val ada = signedInAs(ADA)

        // Act
        val answer = got("/api/tickets/T-1/runs/addable", ada)

        // Assert
        assertEquals(200 to json("""{"runs":${listedRuns(listOf(held[1], held[0]))}}"""), answer)
    }

    @Test
    fun `gives as runs that can be added a run that is on another ticket, and a run whose id a run of another checkout on the ticket has`() {
        // Arrange
        val shop = shopWithATicket()
        val administrator = administrator()
        madeTicket(shop, "Paint the door", administrator)
        val held =
            listOf(
                HeldRunRow("c_shop", "shop", "r_1", minute(1)),
                HeldRunRow("c_web", "shop-web", "r_1", minute(2)),
                HeldRunRow("c_shop", "shop", "r_2", minute(3)),
            )
        runsIn(database, held)
        // On T-1 the run r_1 of the other checkout; on T-2, the other ticket, the run r_2.
        add("T-1", "c_web", "r_1", administrator)
        add("T-2", "c_shop", "r_2", administrator)

        // Act
        val answer = got("/api/tickets/T-1/runs/addable", administrator)

        // Assert
        assertEquals(200 to json("""{"runs":${listedRuns(listOf(held[2], held[0]))}}"""), answer)
    }

    @Test
    fun `gives of a checkout's 51 runs received at one moment the 50 with the highest ids as the runs that can be added, the highest first`() {
        // Arrange
        shopWithATicket()
        // Ids of one length, so that their order as text is their order as numbers.
        val held = List(51) { HeldRunRow("c_shop", "shop", "r_${10 + it}", minute(1)) }
        runsIn(database, held)
        val administrator = administrator()

        // Act
        val answer = got("/api/tickets/T-1/runs/addable", administrator)

        // Assert
        assertEquals(200 to json("""{"runs":${listedRuns(held.subList(1, 51).reversed())}}"""), answer)
    }

    @Test
    fun `keeps with a run on a ticket when it was added`() {
        // Arrange
        shopWithATicket()
        runsIn(database, listOf(HeldRunRow("c_shop", "shop", "r_1", minute(1))))
        val administrator = administrator()
        clock.pass(Duration.ofHours(3))
        val now = clock.instant()

        // Act
        val answer = add("T-1", "c_shop", "r_1", administrator)

        // Assert
        assertEquals(204, answer.status)
        assertEquals(listOf(now), database.sql("select added_at from ticket_runs").query { row, _ -> row.getTimestamp(1).toInstant() }.list())
    }

    @Test
    fun `gives the 50 most recently received of a checkout's 51 runs that can be added, though the oldest has the highest id`() {
        // Arrange
        shopWithATicket()
        // The later a run was received, the lower its id: r_99 is the oldest, r_49 the newest.
        val held = List(51) { HeldRunRow("c_shop", "shop", "r_${99 - it}", minute(it)) }
        runsIn(database, held)
        val administrator = administrator()

        // Act
        val answer = got("/api/tickets/T-1/runs/addable", administrator)

        // Assert
        assertEquals(200 to json("""{"runs":${listedRuns(held.subList(1, 51).reversed())}}"""), answer)
    }

    @Test
    fun `answers 404 for a key of another form at every other address of a ticket, though a ticket has its number, changing nothing`() {
        // Arrange
        shopWithATicket()
        runsIn(database, listOf(HeldRunRow("c_shop", "shop", "r_1", minute(1)), HeldRunRow("c_shop", "shop", "r_2", minute(2))))
        val administrator = administrator()
        add("T-1", "c_shop", "r_1", administrator)
        forgetWhatWasUsed()
        val keys = listOf("T-01", "t-1")

        // Act
        val answers =
            keys.map { key ->
                listOf(
                    reasonOf(posted("/api/tickets/$key/assignee", mapOf("email" to ADA), administrator)),
                    reasonOf(add(key, "c_shop", "r_2", administrator)),
                    reasonOf(remove(key, "c_shop", "r_1", administrator)),
                    got("/api/tickets/$key/runs/addable", administrator).let { it.first to it.second.path("reason").stringValue() },
                    reasonOf(posted("/api/tickets/$key/deletion", null, administrator)),
                )
            }

        // Assert
        assertEquals(0L, rowsIn("use_record"))
        assertEquals(List(2) { List(5) { 404 to NO_TICKET_HELD } }, answers)
        assertEquals(listOf(listOf("1", "Fix the door", "", "open", null, "1")), ticketsKept())
        assertEquals(listOf(listOf("1", "c_shop", "r_1")), runsKeptOnTickets())
    }

    @Test
    fun `gives all of exactly 50 runs that can be added`() {
        // Arrange
        shopWithATicket()
        val held = List(50) { HeldRunRow(if (it % 2 == 0) "c_shop" else "c_web", if (it % 2 == 0) "shop" else "shop-web", "r_$it", minute(it)) }
        runsIn(database, held)
        val administrator = administrator()

        // Act
        val answer = got("/api/tickets/T-1/runs/addable", administrator)

        // Assert
        assertEquals(200 to json("""{"runs":${listedRuns(held.reversed())}}"""), answer)
    }

    @Test
    fun `gives the 50 most recently received of a checkout's 51 runs that can be added, newest first, where the newest of its 52 is on the ticket`() {
        // Arrange
        shopWithATicket()
        val held = List(52) { HeldRunRow("c_shop", "shop", "r_$it", minute(it)) }
        runsIn(database, held)
        val administrator = administrator()
        // The newest of the checkout's 52 is on the ticket; of the 51 others the oldest, r_0, is one too many.
        add("T-1", "c_shop", "r_51", administrator)

        // Act
        val answer = got("/api/tickets/T-1/runs/addable", administrator)

        // Assert
        assertEquals(200 to json("""{"runs":${listedRuns(held.subList(1, 51).reversed())}}"""), answer)
    }

    @Test
    fun `gives all 50 other runs of a checkout as the runs that can be added where the newest of its 51 is on the ticket`() {
        // Arrange
        shopWithATicket()
        val held = List(51) { HeldRunRow("c_shop", "shop", "r_$it", minute(it)) }
        runsIn(database, held)
        val administrator = administrator()
        // The newest of the checkout's 51 is on the ticket: it takes the place of none of the 50 that can be added.
        add("T-1", "c_shop", "r_50", administrator)

        // Act
        val answer = got("/api/tickets/T-1/runs/addable", administrator)

        // Assert
        assertEquals(200 to json("""{"runs":${listedRuns(held.subList(0, 50).reversed())}}"""), answer)
    }

    /**
     * Bodies that name no run: no field, one of the two, a number for either, an id that holds a NUL or a line break,
     * written as JSON escapes them, and no JSON at all.
     */
    private val namingNoRun =
        listOf(
            """{}""",
            """{"checkout":"c_shop"}""",
            """{"run":"r_2"}""",
            """{"checkout":7,"run":"r_2"}""",
            """{"checkout":"c_shop","run":7}""",
            """{"checkout":"c_shop\u0000","run":"r_2"}""",
            """{"checkout":"c_shop","run":"r_2\u0000"}""",
            """{"checkout":"c_shop","run":"r_2\n"}""",
            "not json",
        )

    /** What the server says where a body names no run. */
    private val noRunNamed = 400 to NO_RUN_NAMED_SAID

    /** T-1 of Shop with `r_1` of `c_shop` on it, and `r_2` of `c_shop` held and on no ticket; the record of use empty. */
    private fun aTicketWithARunOnItAndOneBeside(administrator: MockHttpSession) {
        shopWithATicket()
        runsIn(database, listOf(HeldRunRow("c_shop", "shop", "r_1", minute(1)), HeldRunRow("c_shop", "shop", "r_2", minute(2))))
        add("T-1", "c_shop", "r_1", administrator)
        forgetWhatWasUsed()
    }

    @Test
    fun `refuses with 415 a body sent as plain text at each address that takes one, though as JSON it would be taken, changing nothing`() {
        // Arrange
        val administrator = administrator()
        aTicketWithARunOnItAndOneBeside(administrator)
        val shop = database.sql("select id from projects where name = 'Shop'").query(String::class.java).single()
        val asked =
            listOf(
                "/api/tickets" to mapOf("project" to shop, "title" to "Not to be made", "description" to ""),
                "/api/tickets/T-1" to mapOf("version" to 1, "title" to "Not to be kept", "description" to "", "state" to "done"),
                "/api/tickets/T-1/assignee" to mapOf("email" to ADA),
                "/api/tickets/T-1/runs" to mapOf("checkout" to "c_shop", "run" to "r_2"),
                "/api/tickets/T-1/runs/removal" to mapOf("checkout" to "c_shop", "run" to "r_1"),
            )

        // Act
        val answers = asked.map { (path, body) -> postedAsPlainText(path, asJson(body), administrator).let { it.status to it.contentAsString } }

        // Assert
        assertEquals(0L, rowsIn("use_record"))
        assertEquals(List(5) { 415 to "" }, answers)
        assertEquals(listOf(listOf("1", "Fix the door", "", "open", null, "1")), ticketsKept())
        assertEquals(listOf(listOf("1", "c_shop", "r_1")), runsKeptOnTickets())
        assertEquals(listOf(1L), lastNumber())
    }

    @Test
    fun `refuses with 400 to add a run where the body names none, changing nothing`() {
        // Arrange
        val administrator = administrator()
        aTicketWithARunOnItAndOneBeside(administrator)

        // Act
        val answers = namingNoRun.map { reasonOf(postedText("/api/tickets/T-1/runs", it, administrator)) }

        // Assert
        assertEquals(List(9) { noRunNamed }, answers)
        assertEquals(0L, rowsIn("use_record"))
        assertEquals(listOf(listOf("1", "c_shop", "r_1")), runsKeptOnTickets())
    }

    @Test
    fun `refuses with 400 to remove a run where the body names none, changing nothing`() {
        // Arrange
        val administrator = administrator()
        aTicketWithARunOnItAndOneBeside(administrator)
        // The run that is on the ticket in place of the one beside it, so that a body taken as naming it would remove it.
        val bodies = namingNoRun.map { it.replace("r_2", "r_1") }

        // Act
        val answers = bodies.map { reasonOf(postedText("/api/tickets/T-1/runs/removal", it, administrator)) }

        // Assert
        assertEquals(List(9) { noRunNamed }, answers)
        assertEquals(0L, rowsIn("use_record"))
        assertEquals(listOf(listOf("1", "c_shop", "r_1")), runsKeptOnTickets())
    }

    @Test
    fun `gives the 50 most recently received of 51 runs that can be added, leaving out the oldest and the one on the ticket`() {
        // Arrange
        shopWithATicket()
        val held = List(52) { HeldRunRow(if (it % 2 == 0) "c_shop" else "c_web", if (it % 2 == 0) "shop" else "shop-web", "r_$it", minute(it)) }
        runsIn(database, held)
        val administrator = administrator()
        // The newest of the 52 is on the ticket, which leaves 51 that can be added.
        add("T-1", held[51].checkout, held[51].id, administrator)

        // Act
        val answer = got("/api/tickets/T-1/runs/addable", administrator)

        // Assert
        assertEquals(200 to json("""{"runs":${listedRuns(held.subList(1, 51).reversed())}}"""), answer)
    }

    @Test
    fun `gives the runs of a repository on its project's tickets no longer once the repository is taken out of the project`() {
        // Arrange
        val shop = shopWithATicket()
        val held = listOf(HeldRunRow("c_shop", "shop", "r_1", minute(1)), HeldRunRow("c_web", "shop-web", "r_1", minute(2)))
        runsIn(database, held)
        val administrator = administrator()
        held.forEach { add("T-1", it.checkout, it.id, administrator) }
        val before = runsOn("T-1", administrator)

        // Act
        val removed = postedText("/api/projects/$shop/repositories/removal", """{"name":"shop-web"}""", administrator)

        // Assert
        assertEquals(204, removed.status)
        assertEquals(runs(held[1], held[0]), before)
        assertEquals(runs(held[0]), runsOn("T-1", administrator))
        assertEquals(2L, rowsIn("runs"))
    }

    /** The run `r_held_`[n] of `c_web` as [runsOnTicketIn] holds it: received, and checked, [n] minutes after the first. */
    private fun heldOfWeb(n: Int) = HeldRunRow("c_web", "shop-web", "r_held_$n", minute(n), checkedAt = minute(n))

    /** The run of `c_shop` that is on the ticket of [aTicketWhoseRepositoryCameBack], received after every run of `c_web`. */
    private val latest = HeldRunRow("c_shop", "shop", "r_1", minute(300))

    /**
     * T-1 of Shop with 201 runs on it, more than a ticket takes: the 200 runs `r_held_1` to `r_held_200` of `c_web` were
     * on it when `shop-web` left the project, `r_1` of `c_shop` was added while they did not count, and `shop-web` was
     * added back. `r_2` of `c_shop`, received last of all, is held and on no ticket. The record of use is empty, and
     * [administrator] signed in before it was emptied.
     */
    private fun aTicketWhoseRepositoryCameBack(administrator: MockHttpSession) {
        val shop = shopWithATicket()
        runsOnTicketIn(database, ticket = 1, checkout = "c_web", number = 200)
        runsIn(database, listOf(latest, HeldRunRow("c_shop", "shop", "r_2", minute(301))))
        val left = postedText("/api/projects/$shop/repositories/removal", """{"name":"shop-web"}""", administrator)
        val added = add("T-1", "c_shop", "r_1", administrator)
        val back = postedText("/api/projects/$shop/repositories", """{"name":"shop-web"}""", administrator)
        check(listOf(left, added, back).all { it.status in 200..204 }) { "Arranging answered ${listOf(left, added, back).map { it.status }}." }
        forgetWhatWasUsed()
    }

    @Test
    fun `gives again the runs of a repository that is added back to the project, of the 201 then on the ticket the 200 received most recently`() {
        // Arrange
        val administrator = administrator()
        aTicketWhoseRepositoryCameBack(administrator)

        // Act
        val answer = runsOn("T-1", administrator)

        // Assert
        assertEquals(201L, rowsIn("ticket_runs"))
        assertEquals(runs(latest, *(200 downTo 2).map(::heldOfWeb).toTypedArray()), answer)
    }

    @Test
    fun `refuses with 409 another run for a ticket that has 201 once a repository came back, changing nothing`() {
        // Arrange
        val administrator = administrator()
        aTicketWhoseRepositoryCameBack(administrator)

        // Act
        val answer = add("T-1", "c_shop", "r_2", administrator)

        // Assert
        assertEquals(409 to TOO_MANY_RUNS_SAID, reasonOf(answer))
        assertEquals(0L, rowsIn("use_record"))
        assertEquals(201L, rowsIn("ticket_runs"))
        assertEquals(0L, database.sql("select count(*) from ticket_runs where run_id = 'r_2'").query(Long::class.java).single())
    }

    @Test
    fun `refuses with 409 another run for a ticket that had 201 and has 200 after one was removed, changing nothing`() {
        // Arrange
        val administrator = administrator()
        aTicketWhoseRepositoryCameBack(administrator)
        remove("T-1", "c_web", "r_held_200", administrator)
        forgetWhatWasUsed()

        // Act
        val answer = add("T-1", "c_shop", "r_2", administrator)

        // Assert
        assertEquals(409 to TOO_MANY_RUNS_SAID, reasonOf(answer))
        assertEquals(0L, rowsIn("use_record"))
        assertEquals(200L, rowsIn("ticket_runs"))
        assertEquals(0L, database.sql("select count(*) from ticket_runs where run_id = 'r_2'").query(Long::class.java).single())
    }

    @Test
    fun `adds a run to a ticket that had 201 and has 199 after two were removed`() {
        // Arrange
        val administrator = administrator()
        aTicketWhoseRepositoryCameBack(administrator)
        listOf("r_held_200", "r_held_199").forEach { remove("T-1", "c_web", it, administrator) }
        val before = rowsIn("ticket_runs")

        // Act
        val answer = add("T-1", "c_shop", "r_2", administrator)

        // Assert
        assertEquals(199L, before)
        assertEquals(204, answer.status)
        assertEquals(200L, rowsIn("ticket_runs"))
        assertEquals(1L, database.sql("select count(*) from ticket_runs where run_id = 'r_2'").query(Long::class.java).single())
    }

    @Test
    fun `gives the next older run of a ticket that had 201 once one of the 200 it gave is removed`() {
        // Arrange
        val administrator = administrator()
        aTicketWhoseRepositoryCameBack(administrator)
        val before = runsOn("T-1", administrator)

        // Act
        val answer = remove("T-1", "c_web", "r_held_200", administrator)

        // Assert
        assertEquals(204, answer.status)
        assertEquals(false, before.any { it.required("id").stringValue() == "r_held_1" })
        assertEquals(runs(latest, *(199 downTo 1).map(::heldOfWeb).toTypedArray()), runsOn("T-1", administrator))
    }
}
