package io.github.willcooley.clubhouse.ticket

import io.github.willcooley.clubhouse.testing.ADA
import io.github.willcooley.clubhouse.testing.AN_ADMINISTRATOR
import io.github.willcooley.clubhouse.testing.BOB
import io.github.willcooley.clubhouse.testing.CompanyServerTest
import io.github.willcooley.clubhouse.testing.reasonOf
import io.github.willcooley.clubhouse.testing.written
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.mock.web.MockHttpServletResponse
import org.springframework.mock.web.MockHttpSession
import java.time.Duration

/** Giving a ticket to one of its project's people, or to nobody. */
class TicketAssigneeTest : CompanyServerTest() {
    private fun assign(
        key: String,
        email: Any?,
        session: MockHttpSession,
    ): MockHttpServletResponse = posted("/api/tickets/$key/assignee", mapOf("email" to email), session)

    /** The project Shop, which names Ada and Bob, holding T-1, "Fix the door"; the record of use empty. */
    private fun shopWithATicket(): String {
        val shop = project("Shop", people = listOf(ADA, BOB))
        madeTicket(shop, "Fix the door", administrator())
        forgetWhatWasUsed()
        return shop
    }

    @Test
    fun `keeps as a ticket's assignee an address its project names that an administrator assigns it to`() {
        // Arrange
        val shop = shopWithATicket()
        val administrator = administrator()

        // Act
        val answer = assign("T-1", ADA, administrator)

        // Assert
        assertEquals(204 to "", answer.status to answer.contentAsString)
        assertEquals(listOf(listOf("1", "Fix the door", "", "open", ADA, "1")), ticketsKept())
        assertEquals(
            200 to ticketList(listOf(listedTicket("T-1", "Fix the door", shop to "Shop", assignee = ADA, assigneeInProject = true))),
            got("/api/tickets", administrator),
        )
    }

    @Test
    fun `keeps as a ticket's assignee a person of the project who never signed in, assigned by another of its people`() {
        // Arrange
        shopWithATicket()
        val ada = signedInAs(ADA)

        // Act
        val answer = assign("T-1", BOB, ada)

        // Assert
        assertEquals(204, answer.status)
        // Only Ada ever signed in: the storage knows of no person Bob.
        assertEquals(listOf<String?>(ADA), database.sql("select email from people where email <> :administrator").param("administrator", AN_ADMINISTRATOR).query(String::class.java).list())
        assertEquals(listOf<String?>(BOB), ticketsKept().map { it[4] })
    }

    @Test
    fun `keeps an assignee's address in lower case, in whatever letter case it was given`() {
        // Arrange
        shopWithATicket()
        val administrator = administrator()

        // Act
        val answer = assign("T-1", "Ada@Example.COM", administrator)

        // Assert
        assertEquals(204, answer.status)
        assertEquals(listOf<String?>("ada@example.com"), ticketsKept().map { it[4] })
    }

    @Test
    fun `leaves a ticket's version as it is when the ticket is assigned`() {
        // Arrange
        shopWithATicket()
        val administrator = administrator()

        // Act
        val answer = assign("T-1", ADA, administrator)

        // Assert
        assertEquals(204, answer.status)
        assertEquals(1, openedTicket("T-1", administrator).required("version").intValue())
    }

    @Test
    fun `leaves the time a ticket was last changed as it is when the ticket is assigned later`() {
        // Arrange
        shopWithATicket()
        val administrator = administrator()
        val made = clock.instant()
        clock.pass(Duration.ofHours(3))

        // Act
        val answer = assign("T-1", ADA, administrator)

        // Assert
        assertEquals(204, answer.status)
        val opened = openedTicket("T-1", administrator)
        assertEquals(ADA, opened.required("assignee").stringValue())
        assertEquals(listOf(written(made), written(made)), listOf("madeAt", "changedAt").map { opened.required(it).stringValue() })
    }

    @Test
    fun `keeps a ticket without an assignee where an editor assigns it to nobody`() {
        // Arrange
        val shop = shopWithATicket()
        val administrator = administrator()
        assign("T-1", ADA, administrator)
        val before = ticketsKept().map { it[4] }

        // Act
        val answer = assign("T-1", null, administrator)

        // Assert
        assertEquals(listOf<String?>(ADA), before)
        assertEquals(204, answer.status)
        assertEquals(listOf<String?>(null), ticketsKept().map { it[4] })
        assertEquals(
            200 to ticketList(listOf(listedTicket("T-1", "Fix the door", shop to "Shop", assignee = null, assigneeInProject = false))),
            got("/api/tickets", administrator),
        )
    }

    @Test
    fun `refuses with 409 to assign a ticket to an address its project does not name, changing nothing`() {
        // Arrange
        shopWithATicket()
        project("Billing", people = listOf("cy@example.com"))
        val administrator = administrator()
        assign("T-1", ADA, administrator)
        forgetWhatWasUsed()
        // A person of another project, and the administrator, whom no project names.
        val addresses = listOf("cy@example.com", AN_ADMINISTRATOR)

        // Act
        val answers = addresses.map { reasonOf(assign("T-1", it, administrator)) }

        // Assert
        assertEquals(List(2) { 409 to NOT_IN_THE_PROJECT_SAID }, answers)
        assertEquals(listOf(listOf("1", "Fix the door", "", "open", ADA, "1")), ticketsKept())
        assertEquals(0L, rowsIn("use_record"))
    }

    @Test
    fun `refuses with 400 an assignee that is neither nobody nor an email address, changing nothing`() {
        // Arrange
        shopWithATicket()
        val administrator = administrator()
        assign("T-1", ADA, administrator)
        forgetWhatWasUsed()
        val bodies = listOf("""{"email":"ada"}""", """{"email":""}""", """{"email":7}""", """{"email":"ada lovelace@example.com"}""", "not json")

        // Act
        val answers = bodies.map { reasonOf(postedText("/api/tickets/T-1/assignee", it, administrator)) }

        // Assert
        assertEquals(List(5) { 400 to NO_ASSIGNEE_SAID }, answers)
        assertEquals(listOf(listOf("1", "Fix the door", "", "open", ADA, "1")), ticketsKept())
        assertEquals(0L, rowsIn("use_record"))
    }

    @Test
    fun `goes on giving an assignee the project no longer names, marked as no longer in the project`() {
        // Arrange
        val shop = shopWithATicket()
        val administrator = administrator()
        assign("T-1", ADA, administrator)
        val made = clock.instant()
        val before = got("/api/tickets", administrator)

        // Act
        val removed = postedText("/api/projects/$shop/people/removal", """{"email":"$ADA"}""", administrator)

        // Assert
        assertEquals(204, removed.status)
        assertEquals(200 to ticketList(listOf(listedTicket("T-1", "Fix the door", shop to "Shop", assignee = ADA, assigneeInProject = true))), before)
        assertEquals(
            200 to ticketList(listOf(listedTicket("T-1", "Fix the door", shop to "Shop", assignee = ADA, assigneeInProject = false))),
            got("/api/tickets", administrator),
        )
        assertEquals(
            openedTicketOf(
                listedTicket("T-1", "Fix the door", shop to "Shop", assignee = ADA, assigneeInProject = false),
                description = "",
                madeBy = AN_ADMINISTRATOR,
                madeAt = made,
            ),
            openedTicket("T-1", administrator),
        )
    }

    @Test
    fun `marks an assignee the ticket's project no longer names as no longer in the project, though another project names them`() {
        // Arrange
        val shop = shopWithATicket()
        project("Billing", repositories = listOf("billing"), people = listOf(ADA))
        val administrator = administrator()
        assign("T-1", ADA, administrator)
        val removed = postedText("/api/projects/$shop/people/removal", """{"email":"$ADA"}""", administrator)

        // Act
        val answer = got("/api/tickets", administrator)

        // Assert
        assertEquals(204, removed.status)
        assertEquals(200 to ticketList(listOf(listedTicket("T-1", "Fix the door", shop to "Shop", assignee = ADA, assigneeInProject = false))), answer)
    }

    @Test
    fun `answers 404 for assigning a ticket that does not exist, changing nothing`() {
        // Arrange
        shopWithATicket()
        val administrator = administrator()
        forgetWhatWasUsed()

        // Act
        val answer = assign("T-2", ADA, administrator)

        // Assert
        assertEquals(404 to NO_TICKET_HELD, reasonOf(answer))
        assertEquals(listOf(listOf("1", "Fix the door", "", "open", null, "1")), ticketsKept())
        assertEquals(0L, rowsIn("use_record"))
    }
}
