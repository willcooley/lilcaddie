package io.github.willcooley.clubhouse.wait

import io.github.willcooley.clubhouse.ClubhouseApplication
import io.github.willcooley.clubhouse.testing.ADMINISTRATOR
import io.github.willcooley.clubhouse.testing.COMES_TO_WAIT
import io.github.willcooley.clubhouse.testing.IS_JUDGED
import io.github.willcooley.clubhouse.testing.Linked
import io.github.willcooley.clubhouse.testing.MadeEvent
import io.github.willcooley.clubhouse.testing.READER
import io.github.willcooley.clubhouse.testing.SERVER
import io.github.willcooley.clubhouse.testing.StandInPlace
import io.github.willcooley.clubhouse.testing.StandingClock
import io.github.willcooley.clubhouse.testing.TestCheckout
import io.github.willcooley.clubhouse.testing.TestClock
import io.github.willcooley.clubhouse.testing.awaitThat
import io.github.willcooley.clubhouse.testing.eventsFrom
import io.github.willcooley.clubhouse.testing.linkedIn
import io.github.willcooley.clubhouse.testing.madeRecord
import io.github.willcooley.clubhouse.testing.migrated
import io.github.willcooley.clubhouse.testing.seal
import io.github.willcooley.clubhouse.testing.sendHeaders
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.boot.builder.SpringApplicationBuilder
import org.springframework.boot.web.server.context.WebServerApplicationContext
import org.springframework.context.ConfigurableApplicationContext
import org.testcontainers.junit.jupiter.Container
import org.testcontainers.junit.jupiter.Testcontainers
import org.testcontainers.postgresql.PostgreSQLContainer
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse

/** What a server that is started again knows of the waits from before, with an address to post to and without one. */
@Testcontainers
class WaitsAcrossStartsTest {
    @Container
    private val postgres = PostgreSQLContainer("postgres:18.7")

    /** The server over [postgres], whose clock stands at [TestClock.START], posting to [place]. */
    private fun startedWith(place: String): ConfigurableApplicationContext =
        SpringApplicationBuilder(ClubhouseApplication::class.java, StandingClock::class.java)
            .run(
                "--server.port=0",
                "--spring.datasource.url=${postgres.jdbcUrl}",
                "--spring.datasource.username=${postgres.username}",
                "--spring.datasource.password=${postgres.password}",
                "--CLUBHOUSE_ADDRESS=$SERVER",
                "--CLUBHOUSE_ADMINISTRATOR_KEY=$ADMINISTRATOR",
                "--CLUBHOUSE_READER_KEY=$READER",
                "--CLUBHOUSE_WEBHOOK=$place",
            )

    /** Sends the record of a run of [from] that waits, and gives the status it is answered with. */
    private fun sendWaiting(
        server: ConfigurableApplicationContext,
        from: Linked,
        events: List<MadeEvent> = eventsFrom(after = arrayOf(COMES_TO_WAIT)),
    ): Int {
        val port = checkNotNull((server as WebServerApplicationContext).webServer) { "The server has no web server." }.port
        val bytes = from.checkout.seal(madeRecord("results", events, "escalated")).toByteArray()
        val request = HttpRequest.newBuilder(URI("http://localhost:$port/api/records")).header("Content-Type", "application/json")
        sendHeaders(from.id, from.checkout, bytes, TestClock.START).forEach { (name, value) -> request.header(name, value) }
        return HttpClient.newHttpClient().use {
            it.send(request.POST(HttpRequest.BodyPublishers.ofByteArray(bytes)).build(), HttpResponse.BodyHandlers.discarding()).statusCode()
        }
    }

    /** Checkouts linked under these ids. */
    private fun linkedAs(vararg ids: String): List<Linked> {
        val database = migrated(postgres)
        return ids.map { id -> Linked(id, TestCheckout().also { linkedIn(database, id, it) }) }
    }

    private fun awaitPosts(
        from: Linked,
        count: Int,
    ) = awaitThat("message $count about ${from.id}") { StandInPlace.postedAbout(from).size >= count }

    @Test
    fun `posts after a new start the message of a wait that was not taken before the server was stopped`() {
        // Arrange
        val (linked) = linkedAs("c_stopped-while-it-posted")
        val opened = StandInPlace.keepWaiting(linked)
        startedWith(StandInPlace.address).use { server ->
            assertEquals(200, sendWaiting(server, linked))
            awaitPosts(linked, 1)
        }
        opened.countDown()
        StandInPlace.answerAbout(linked, 200)

        // Act
        startedWith(StandInPlace.address).use { awaitPosts(linked, 2) }

        // Assert
        assertEquals(2, StandInPlace.postedAbout(linked).size)
    }

    @Test
    fun `tells of no wait from before or during a time in which the address was given empty, once one is given again`() {
        // Arrange
        val (before, during, after) = linkedAs("c_waited-before", "c_waited-during", "c_waited-after")
        val opened = StandInPlace.keepWaiting(before)
        startedWith(StandInPlace.address).use { server ->
            assertEquals(200, sendWaiting(server, before))
            awaitPosts(before, 1)
        }
        opened.countDown()
        StandInPlace.answerAbout(before, 200)
        startedWith("").use { server -> assertEquals(200, sendWaiting(server, during)) }

        // Act
        val statuses =
            startedWith(StandInPlace.address).use { server ->
                val further = sendWaiting(server, during, eventsFrom(after = arrayOf(COMES_TO_WAIT, IS_JUDGED)))
                listOf(further, sendWaiting(server, after)).also { awaitPosts(after, 1) }
            }

        // Assert
        assertEquals(listOf(200, 200), statuses)
        assertEquals(listOf(1, 0, 1), listOf(before, during, after).map { StandInPlace.postedAbout(it).size })
    }
}
