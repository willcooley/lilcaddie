package io.github.willcooley.clubhouse.record

import io.github.willcooley.clubhouse.testing.CompanyServerTest
import io.github.willcooley.clubhouse.testing.Linked
import io.github.willcooley.clubhouse.testing.SERVER
import io.github.willcooley.clubhouse.testing.TestCheckout
import io.github.willcooley.clubhouse.testing.madeRecord
import io.github.willcooley.clubhouse.testing.reasonOf
import io.github.willcooley.clubhouse.testing.seal
import io.github.willcooley.clubhouse.testing.sha256
import io.github.willcooley.clubhouse.testing.written
import io.github.willcooley.clubhouse.ticket.NO_TICKET_HELD
import io.github.willcooley.clubhouse.ticket.asJson
import io.github.willcooley.clubhouse.ticket.asJsonOf
import io.github.willcooley.clubhouse.ticket.eventsNaming
import io.github.willcooley.clubhouse.ticket.madeTicket
import io.github.willcooley.clubhouse.ticket.openedTicket
import io.github.willcooley.clubhouse.ticket.runsKeptOnTickets
import io.github.willcooley.clubhouse.ticket.ticketsKept
import io.github.willcooley.clubhouse.ticket.used
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Test
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.ValueSource
import org.springframework.http.MediaType
import org.springframework.mock.web.MockHttpServletResponse
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import java.time.Duration
import java.time.Instant

/** The largest body of a reading, in bytes: 4 KiB. */
private const val LARGEST_READING = 4_096

private const val NOT_LINKED_SAID =
    "This is not signed by a checkout linked to this server. Ask an administrator for a link code, and link it again."

private const val WRONG_SERVER_SAID = "This was signed for another server. This one is $SERVER."

private const val WRONG_TIME_SAID = "This was signed more than 5 minutes from the server's time. Check the clock it was signed by."

/** A linked checkout asks for the words of a ticket: signed with its key, and only of a project that lists its repository. */
class TicketReadingsTest : CompanyServerTest() {
    private fun messageOf(
        checkout: String,
        ticket: String,
        server: String = SERVER,
        time: Instant = clock.instant(),
    ): String = """{"checkout":"$checkout","server":"$server","ticket":"$ticket","time":"${written(time)}","type":"lilcaddie.ticket/1"}"""

    /** Sends [body] as it is written, with no sign-in, no page's token and no cookie. */
    private fun sentAsIs(body: String): MockHttpServletResponse =
        mvc.perform(post("/api/ticket-readings").contentType(MediaType.APPLICATION_JSON).content(body)).andReturn().response

    /** Sends [message] with the signature [by] makes of it. */
    private fun readingOf(
        message: String,
        by: TestCheckout,
    ): MockHttpServletResponse = sentAsIs(asJson(mapOf("message" to message, "signature" to by.sign(message))))

    private fun readingBy(
        linked: Linked,
        ticket: String,
    ): MockHttpServletResponse = readingOf(messageOf(linked.id, ticket), linked.checkout)

    /** The project Shop, which lists `shop`, holding T-1. */
    private fun shopWithATicket(description: String = "It sticks."): String {
        val shop = project("Shop", repositories = listOf("shop"))
        madeTicket(shop, "Fix the door", administrator(), description)
        return shop
    }

    @Test
    fun `gives a linked checkout the key, title and description of a ticket whose project lists its repository`() {
        // Arrange
        shopWithATicket("It sticks.\nMost of all when it rains.")
        val linked = linked("shop")

        // Act
        val answer = readingBy(linked, "T-1")

        // Assert
        assertEquals(200, answer.status)
        assertEquals(
            json("""{"key":"T-1","title":"Fix the door","description":"It sticks.\nMost of all when it rains."}"""),
            json(answer.contentAsString),
        )
    }

    @Test
    fun `gives the longest title and description a ticket holds, whole`() {
        // Arrange
        val shop = project("Shop", repositories = listOf("shop"))
        val title = "t".repeat(200)
        val description = "d".repeat(10_000)
        madeTicket(shop, title, administrator(), description)
        val linked = linked("shop")

        // Act
        val answer = readingBy(linked, "T-1")

        // Assert
        assertEquals(json(asJson(mapOf("key" to "T-1", "title" to title, "description" to description))), json(answer.contentAsString))
    }

    @Test
    fun `refuses a ticket of a project that does not list the checkout's repository in the words for one that does not exist`() {
        // Arrange
        shopWithATicket()
        val other = linked("warehouse")

        // Act
        val answers = listOf("T-1", "T-2").map { reasonOf(readingBy(other, it)) }

        // Assert
        assertEquals(List(2) { 404 to NO_TICKET_HELD }, answers)
    }

    @Test
    fun `refuses a ticket once its project no longer lists the checkout's repository`() {
        // Arrange
        shopWithATicket()
        val linked = linked("shop")
        database.sql("delete from project_repositories").update()

        // Act
        val answer = readingBy(linked, "T-1")

        // Assert
        assertEquals(404 to NO_TICKET_HELD, reasonOf(answer))
    }

    @Test
    fun `refuses a reading signed by another key than that of the checkout it names`() {
        // Arrange
        shopWithATicket()
        val linked = linked("shop")

        // Act
        val answer = readingOf(messageOf(linked.id, "T-1"), TestCheckout())

        // Assert
        assertEquals(403 to NOT_LINKED_SAID, reasonOf(answer))
        assertFalse("Fix the door" in answer.contentAsString)
    }

    @Test
    fun `refuses a reading by a checkout that is not known`() {
        // Arrange
        shopWithATicket()
        val stranger = Linked("not-a-checkout", TestCheckout())

        // Act
        val answer = readingBy(stranger, "T-1")

        // Assert
        assertEquals(403 to NOT_LINKED_SAID, reasonOf(answer))
    }

    @Test
    fun `refuses a reading by a checkout that was revoked`() {
        // Arrange
        shopWithATicket()
        val linked = linked("shop")
        val revoked = call(post("/api/checkouts/${linked.id}/revocation"), administrator()).status

        // Act
        val answer = readingBy(linked, "T-1")

        // Assert
        assertEquals(204, revoked)
        assertEquals(403 to NOT_LINKED_SAID, reasonOf(answer))
    }

    @Test
    fun `refuses a reading signed for another server`() {
        // Arrange
        shopWithATicket()
        val linked = linked("shop")
        val message = messageOf(linked.id, "T-1", server = "https://elsewhere.example.com")

        // Act
        val answer = readingOf(message, linked.checkout)

        // Assert
        assertEquals(403 to WRONG_SERVER_SAID, reasonOf(answer))
    }

    @ParameterizedTest(name = "{0} ms from the server's time")
    @ValueSource(longs = [-300_000, 300_000])
    fun `takes a reading signed exactly 5 minutes from the server's time`(millis: Long) {
        // Arrange
        shopWithATicket()
        val linked = linked("shop")
        val message = messageOf(linked.id, "T-1", time = clock.instant().plusMillis(millis))

        // Act
        val answer = readingOf(message, linked.checkout)

        // Assert
        assertEquals(200, answer.status)
    }

    @ParameterizedTest(name = "{0} ms from the server's time")
    @ValueSource(longs = [-300_001, 300_001])
    fun `refuses a reading signed more than 5 minutes from the server's time`(millis: Long) {
        // Arrange
        shopWithATicket()
        val linked = linked("shop")
        val message = messageOf(linked.id, "T-1", time = clock.instant().plusMillis(millis))

        // Act
        val answer = readingOf(message, linked.checkout)

        // Assert
        assertEquals(403 to WRONG_TIME_SAID, reasonOf(answer))
    }

    @Test
    fun `refuses what a checkout signed to send a record`() {
        // Arrange
        shopWithATicket()
        val linked = linked("shop")
        val message =
            """{"checkout":"${linked.id}","digest":"${sha256("T-1")}","length":3,"server":"$SERVER",""" +
                """"time":"${written(clock.instant())}","type":"lilcaddie.send/1"}"""

        // Act
        val answer = readingOf(message, linked.checkout)

        // Assert
        assertEquals(403 to NOT_LINKED_SAID, reasonOf(answer))
    }

    @Test
    fun `refuses what a checkout signed to be linked`() {
        // Arrange
        shopWithATicket()
        val linked = linked("shop")
        val message = """{"code":"${linkCode()}","key":"${linked.checkout.key}","server":"$SERVER","type":"lilcaddie.link/1"}"""

        // Act
        val answer = readingOf(message, linked.checkout)

        // Assert
        assertEquals(403 to NOT_LINKED_SAID, reasonOf(answer))
    }

    @Test
    fun `refuses a message of a reading that holds more than one has`() {
        // Arrange
        shopWithATicket()
        val linked = linked("shop")
        val message = """{"also":"T-2",""" + messageOf(linked.id, "T-1").drop(1)

        // Act
        val answer = readingOf(message, linked.checkout)

        // Assert
        assertEquals(403 to NOT_LINKED_SAID, reasonOf(answer))
    }

    @Test
    fun `answers 60 readings of a checkout in a minute, refuses the next, and answers again a minute later`() {
        // Arrange
        shopWithATicket()
        val linked = linked("shop")

        // Act
        val inOneMinute = List(61) { readingBy(linked, "T-1").status }
        clock.pass(Duration.ofMinutes(1))
        val later = readingBy(linked, "T-1").status

        // Assert
        assertEquals(List(60) { 200 } + 429, inOneMinute)
        assertEquals(200, later)
    }

    @Test
    fun `refuses an address that made 60 readings it could not prove in a minute, whoever asks next`() {
        // Arrange
        shopWithATicket()
        val linked = linked("shop")
        val stranger = Linked("not-a-checkout", TestCheckout())
        val unproven = List(60) { readingBy(stranger, "T-1").status }

        // Act
        val answer = readingBy(linked, "T-1")

        // Assert
        assertEquals(List(60) { 403 }, unproven)
        assertEquals(429, answer.status)
    }

    @Test
    fun `counts readings apart from the records a checkout sends`() {
        // Arrange
        shopWithATicket()
        val linked = linked("shop")
        val readings = List(60) { readingBy(linked, "T-1").status }

        // Act
        val sent = send(linked, linked.checkout.seal(madeRecord("full")))

        // Assert
        assertEquals(List(60) { 200 }, readings)
        assertEquals(200, sent.status)
    }

    @Test
    fun `takes a body of 4 KiB, and refuses one of a byte more`() {
        // Arrange
        shopWithATicket()
        val linked = linked("shop")
        val message = messageOf(linked.id, "T-1")
        val fields = mapOf("message" to message, "signature" to linked.checkout.sign(message))

        // Act
        val answers = listOf(LARGEST_READING, LARGEST_READING + 1).map { sentAsIs(asJsonOf(it, fields)) }

        // Assert
        assertEquals(listOf(200, 413), answers.map { it.status })
        assertEquals(413 to "Send at most 4096 bytes.", reasonOf(answers[1]))
    }

    @ParameterizedTest(name = "{0}")
    @ValueSource(strings = ["", "T-1", "[]", "{}", """{"message":"T-1"}""", """{"message":1,"signature":"x"}""", """{"message":"T-1","signature":null}"""])
    fun `refuses a body that is not a message with its signature`(body: String) {
        // Arrange
        shopWithATicket()

        // Act
        val answer = sentAsIs(body)

        // Assert
        assertEquals(400 to "Send a JSON object with the \"message\" of a reading and its \"signature\", both texts.", reasonOf(answer))
    }

    @ParameterizedTest(name = "\"{0}\"")
    @ValueSource(strings = ["", "T-0", "T-01", "t-1", "12", "T-1000000000", " T-1"])
    fun `refuses a signed reading that names no ticket's key`(ticket: String) {
        // Arrange
        shopWithATicket()
        val linked = linked("shop")

        // Act
        val answer = readingBy(linked, ticket)

        // Assert
        assertEquals(400 to "A reading names the key of one ticket, such as T-12.", reasonOf(answer))
    }

    @Test
    fun `leaves the ticket, its state, its runs and the record of use as they were`() {
        // Arrange
        shopWithATicket()
        val linked = linked("shop")
        send(linked, linked.checkout.seal(madeRecord("results", eventsNaming("T-1"))))
        val session = administrator()
        val before = listOf(ticketsKept(), runsKeptOnTickets(), used(), openedTicket("T-1", session))
        clock.pass(Duration.ofMinutes(2))

        // Act
        val answer = readingBy(linked, "T-1")

        // Assert
        assertEquals(200, answer.status)
        assertEquals(before, listOf(ticketsKept(), runsKeptOnTickets(), used(), openedTicket("T-1", session)))
    }

    @Test
    fun `does not put a refused reading among the refusals shown on the checkout's page`() {
        // Arrange
        shopWithATicket()
        val linked = linked("shop")

        // Act
        val answer = readingOf(messageOf(linked.id, "T-1", server = "https://elsewhere.example.com"), linked.checkout)

        // Assert
        assertEquals(403, answer.status)
        assertEquals(0L, count("refusals"))
    }

    @Test
    fun `is of no use to a browser that is signed in and signs nothing`() {
        // Arrange
        shopWithATicket()
        val session = administrator()

        // Act
        val answer = sent("/api/ticket-readings", """{"message":"T-1","signature":"T-1"}""", session)

        // Assert
        assertEquals(403 to NOT_LINKED_SAID, reasonOf(answer))
    }
}
