package io.github.willcooley.clubhouse.ticket

import io.github.willcooley.clubhouse.testing.ADA
import io.github.willcooley.clubhouse.testing.BOB
import io.github.willcooley.clubhouse.testing.CompanyServerTest
import io.github.willcooley.clubhouse.testing.HeldRunRow
import io.github.willcooley.clubhouse.testing.Linked
import io.github.willcooley.clubhouse.testing.checkoutIn
import io.github.willcooley.clubhouse.testing.madeRecord
import io.github.willcooley.clubhouse.testing.minute
import io.github.willcooley.clubhouse.testing.runsIn
import io.github.willcooley.clubhouse.testing.seal
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.mock.web.MockHttpSession

/** What a run, opened, gives of the tickets it is on. */
class TicketsOfARunTest : CompanyServerTest() {
    /** A checkout of `shop` that sent the record of its run `r_1`. */
    private fun checkoutWithARun(): Linked {
        val linked = linked("shop")
        send(linked, linked.checkout.seal(madeRecord("results")))
        return linked
    }

    private fun addTo(
        key: String,
        linked: Linked,
        session: MockHttpSession,
    ) {
        val answer = posted("/api/tickets/$key/runs", mapOf("checkout" to linked.id, "run" to "r_1"), session)
        check(answer.status == 204) { "Adding the run to $key answered ${answer.status}: ${answer.contentAsString}" }
    }

    @Test
    fun `opens a run with the key and title of each ticket it is on, the lowest key first`() {
        // Arrange
        val shop = project("Shop", repositories = listOf("shop"), people = listOf(ADA))
        val linked = checkoutWithARun()
        val administrator = administrator()
        listOf("Fix the door", "Paint the wall", "Mow the lawn").forEach { madeTicket(shop, it, administrator) }
        // Added to the higher key first; T-2 is left without the run.
        listOf("T-3", "T-1").forEach { addTo(it, linked, administrator) }
        val ada = signedInAs(ADA)

        // Act
        val answer = got("/api/checkouts/${linked.id}/runs/r_1", ada)

        // Assert
        assertEquals(200, answer.first)
        assertEquals(json("""[{"key":"T-1","title":"Fix the door"},{"key":"T-3","title":"Mow the lawn"}]"""), answer.second.path("tickets"))
    }

    @Test
    fun `opens a run that is on no ticket with an empty list of tickets`() {
        // Arrange
        val shop = project("Shop", repositories = listOf("shop"))
        val linked = checkoutWithARun()
        val administrator = administrator()
        madeTicket(shop, "Fix the door", administrator)

        // Act
        val answer = got("/api/checkouts/${linked.id}/runs/r_1", administrator)

        // Assert
        assertEquals(200, answer.first)
        assertEquals(json("[]"), answer.second.path("tickets"))
    }

    @Test
    fun `opens a run without the tickets of a project that does not name the caller, though the run was added to one`() {
        // Arrange
        val shop = project("Shop", repositories = listOf("shop"), people = listOf(ADA))
        val linked = checkoutWithARun()
        val administrator = administrator()
        madeTicket(shop, "Fix the door", administrator)
        addTo("T-1", linked, administrator)
        // The repository moves to Billing, which names Bob and not Ada. The run stays held on Shop's ticket.
        postedText("/api/projects/$shop/repositories/removal", """{"name":"shop"}""", administrator)
        val billing = project("Billing", repositories = listOf("shop"), people = listOf(BOB))
        madeTicket(billing, "Send the bill", administrator)
        addTo("T-2", linked, administrator)
        val bob = signedInAs(BOB)

        // Act
        val answer = got("/api/checkouts/${linked.id}/runs/r_1", bob)

        // Assert
        assertEquals(200, answer.first)
        assertEquals(json("""[{"key":"T-2","title":"Send the bill"}]"""), answer.second.path("tickets"))
        assertEquals(false, "Fix the door" in answer.second.toString())
        assertEquals(listOf(listOf("1", linked.id, "r_1"), listOf("2", linked.id, "r_1")), runsKeptOnTickets())
    }

    @Test
    fun `opens a run for an administrator with only the tickets of the project that lists its repository now, though it was added to one of another`() {
        // Arrange
        val shop = project("Shop", repositories = listOf("shop"))
        val linked = checkoutWithARun()
        val administrator = administrator()
        madeTicket(shop, "Fix the door", administrator)
        addTo("T-1", linked, administrator)
        // The repository moves to Billing. The run stays held on Shop's ticket, which the administrator reads too.
        postedText("/api/projects/$shop/repositories/removal", """{"name":"shop"}""", administrator)
        val billing = project("Billing", repositories = listOf("shop"))
        madeTicket(billing, "Send the bill", administrator)
        addTo("T-2", linked, administrator)

        // Act
        val answer = got("/api/checkouts/${linked.id}/runs/r_1", administrator)

        // Assert
        assertEquals(200, answer.first)
        assertEquals(json("""[{"key":"T-2","title":"Send the bill"}]"""), answer.second.path("tickets"))
        assertEquals(listOf(listOf("1", linked.id, "r_1"), listOf("2", linked.id, "r_1")), runsKeptOnTickets())
    }

    @Test
    fun `opens a run with its ticket once, though the ticket's project lists another repository besides the run's`() {
        // Arrange
        val shop = project("Shop", repositories = listOf("shop", "shop-web"))
        val linked = checkoutWithARun()
        val administrator = administrator()
        madeTicket(shop, "Fix the door", administrator)
        addTo("T-1", linked, administrator)

        // Act
        val answer = got("/api/checkouts/${linked.id}/runs/r_1", administrator)

        // Assert
        assertEquals(200, answer.first)
        assertEquals(json("""[{"key":"T-1","title":"Fix the door"}]"""), answer.second.path("tickets"))
    }

    @Test
    fun `opens a run without the ticket it was added to once its repository leaves the ticket's project, though the project lists another still`() {
        // Arrange
        val shop = project("Shop", repositories = listOf("shop", "shop-web"))
        val linked = checkoutWithARun()
        val administrator = administrator()
        madeTicket(shop, "Fix the door", administrator)
        addTo("T-1", linked, administrator)
        postedText("/api/projects/$shop/repositories/removal", """{"name":"shop"}""", administrator)

        // Act
        val answer = got("/api/checkouts/${linked.id}/runs/r_1", administrator)

        // Assert
        assertEquals(200, answer.first)
        assertEquals(json("[]"), answer.second.path("tickets"))
        assertEquals(listOf(listOf("1", linked.id, "r_1")), runsKeptOnTickets())
    }

    @Test
    fun `opens a run without the tickets that another run of its checkout, and a run of its id of another checkout, are on`() {
        // Arrange
        val shop = project("Shop", repositories = listOf("shop"))
        val linked = checkoutWithARun()
        checkoutIn(database, "c_other", "shop")
        runsIn(database, listOf(HeldRunRow(linked.id, "shop", "r_2", minute(1)), HeldRunRow("c_other", "shop", "r_1", minute(2))))
        val administrator = administrator()
        listOf("Fix the door", "Paint the wall", "Mow the lawn").forEach { madeTicket(shop, it, administrator) }
        addTo("T-2", linked, administrator)
        // On T-1 another run of the same checkout; on T-3 the run r_1 of another checkout.
        val others =
            listOf("T-1" to (linked.id to "r_2"), "T-3" to ("c_other" to "r_1")).map { (key, run) ->
                posted("/api/tickets/$key/runs", mapOf("checkout" to run.first, "run" to run.second), administrator).status
            }

        // Act
        val answer = got("/api/checkouts/${linked.id}/runs/r_1", administrator)

        // Assert
        assertEquals(listOf(204, 204), others)
        assertEquals(200, answer.first)
        assertEquals(json("""[{"key":"T-2","title":"Paint the wall"}]"""), answer.second.path("tickets"))
    }

    @Test
    fun `opens a run that is on all 5,000 tickets of its project with every one of them, the lowest key first`() {
        // Arrange
        val shop = project("Shop", repositories = listOf("shop"))
        val linked = checkoutWithARun()
        ticketsIn(database, shop, 1..5_000)
        database
            .sql(
                """
                insert into ticket_runs (ticket_number, checkout_id, run_id, added_at)
                select n, :checkout, 'r_1', cast(:at as timestamptz) from generate_series(1, 5000) n
                """.trimIndent(),
            ).param("checkout", linked.id)
            .param("at", minute(0).toString())
            .update()
        val administrator = administrator()

        // Act
        val answer = got("/api/checkouts/${linked.id}/runs/r_1", administrator)

        // Assert
        assertEquals(200, answer.first)
        assertEquals(json((1..5_000).joinToString(",", "[", "]") { """{"key":"T-$it","title":"Ticket $it"}""" }), answer.second.path("tickets"))
    }
}
