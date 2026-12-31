package io.github.willcooley.clubhouse.wait

import io.github.willcooley.clubhouse.testing.ADMINISTRATOR
import io.github.willcooley.clubhouse.testing.COMES_TO_WAIT
import io.github.willcooley.clubhouse.testing.GOES_ON
import io.github.willcooley.clubhouse.testing.IS_JUDGED
import io.github.willcooley.clubhouse.testing.Linked
import io.github.willcooley.clubhouse.testing.SERVER
import io.github.willcooley.clubhouse.testing.StandInPlace
import io.github.willcooley.clubhouse.testing.TellingServerTest
import io.github.willcooley.clubhouse.testing.eventsFrom
import io.github.willcooley.clubhouse.testing.projectIn
import io.github.willcooley.clubhouse.ticket.madeTicket
import io.github.willcooley.clubhouse.ticket.posted
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.boot.test.system.CapturedOutput
import java.time.Duration

/** What a server tells the place it was given the address of, and when: once each time a run comes to wait for a person. */
class ToldWaitsTest : TellingServerTest() {
    /** The one message about [from], as a text. */
    private fun messageAbout(from: Linked): String {
        awaitPosts(from, 1)
        return json(StandInPlace.postedAbout(from).first().body).required("text").stringValue()
    }

    @Test
    fun `posts a message naming the repository, the loop and the phase when a run comes to wait`() {
        // Arrange
        val linked = linked("the-shop")

        // Act
        val answer = sendRun(linked, eventsFrom(phase = "approval", loop = "release", after = arrayOf(COMES_TO_WAIT)))

        // Assert
        assertEquals(200, answer.status)
        val message = messageAbout(linked)
        assertEquals(listOf(true, true, true), listOf("the-shop", "release", "approval").map { it in message }, message)
    }

    @Test
    fun `gives the address of the run's page on this server`() {
        // Arrange
        val linked = linked()

        // Act
        comesToWait(linked)

        // Assert
        val addresses = Regex("""https?://\S+""").findAll(messageAbout(linked)).map { it.value }.toList()
        assertEquals(listOf("$SERVER/checkouts/${linked.id}/runs/r_1"), addresses)
    }

    @Test
    fun `sends the message as the one field of a JSON object, to the address it was given`() {
        // Arrange
        val linked = linked()

        // Act
        comesToWait(linked)

        // Assert
        awaitPosts(linked, 1)
        val posted = StandInPlace.postedAbout(linked).first()
        assertEquals(listOf("text"), json(posted.body).propertyNames().toList())
        assertEquals("application/json", posted.contentType)
        assertEquals("/hooks/${StandInPlace.SECRET}?token=${StandInPlace.SECRET}", posted.path)
    }

    @Test
    fun `names the keys of the first five tickets the run is on`() {
        // Arrange
        projectIn(database, "p_shop", "Shop", repositories = listOf("shop"))
        val linked = linked("shop")
        sendRun(linked, eventsFrom(), status = "active")
        val administrator = signedIn(ADMINISTRATOR)
        val added =
            (1..6).toList().reversed().map { "T-$it" }.also { keys -> keys.forEach { _ -> madeTicket("p_shop", "A door", administrator) } }.map { key ->
                posted("/api/tickets/$key/runs", mapOf("checkout" to linked.id, "run" to "r_1"), administrator).status
            }

        // Act
        comesToWait(linked)

        // Assert
        assertEquals(List(6) { 204 }, added)
        val keys = Regex("""T-\d+""").findAll(messageAbout(linked).replace(linked.id, "")).map { it.value }.toList()
        assertEquals(listOf("T-1", "T-2", "T-3", "T-4", "T-5"), keys)
    }

    @Test
    fun `leaves out the goal, the reason, who acted and the title of the ticket, at the level full too`() {
        // Arrange
        projectIn(database, "p_shop", "Shop", repositories = listOf("shop"))
        madeTicket("p_shop", "A private title", signedIn(ADMINISTRATOR), description = "A private description")
        val linked = linked("shop")
        val named = eventsFrom(after = arrayOf(COMES_TO_WAIT)).map { if (it.seq == 1) it.copy(payload = it.payload + ("ticket" to "T-1")) else it }

        // Act
        val answer = sendRun(linked, named, level = "full")

        // Assert
        assertEquals(200, answer.status)
        val message = messageAbout(linked)
        assertEquals(true, "T-1" in message, message)
        val written = listOf("Ship it", "A person decides", "cli:dev", "private")
        assertEquals(emptyList<String>(), written.filter { it in message })
    }

    @Test
    fun `writes a question mark for each character of a name that a chat could read as more than a letter`() {
        // Arrange
        val linked = linked("<!channel> shop/web_1.2-é")

        // Act
        val answer = sendRun(linked, eventsFrom(phase = "*b*\n[a](b)\u0000", loop = "@here `x`", after = arrayOf(COMES_TO_WAIT)))

        // Assert
        assertEquals(200, answer.status)
        val message = messageAbout(linked)
        val expected = listOf("??channel? shop/web_1.2-é", "?b???a??b??", "?here ?x?")
        assertEquals(listOf(true, true, true), expected.map { it in message }, message)
        assertEquals(emptyList<Char>(), message.filter { it in "<>!@*`[]\n\u0000" }.toList())
    }

    @Test
    fun `cuts a name of more than 100 characters to 100, and leaves one of 100 whole`() {
        // Arrange
        val linked = linked("s".repeat(100))

        // Act
        sendRun(linked, eventsFrom(phase = "\uD835\uDCC1".repeat(5_000), loop = "p".repeat(101), after = arrayOf(COMES_TO_WAIT)))

        // Assert
        val message = messageAbout(linked)
        val longest = listOf("s", "p", "\uD835\uDCC1").map { letter -> Regex("($letter)+").findAll(message).maxOf { it.value.length / letter.length } }
        assertEquals(listOf(100, 100, 100), longest)
    }

    @Test
    fun `posts nothing more for records kept or sent again during a wait that was told`() {
        // Arrange
        val linked = linked()
        comesToWait(linked)
        awaitPosts(linked, 1)
        val further = eventsFrom(after = arrayOf(COMES_TO_WAIT, IS_JUDGED))

        // Act
        val statuses =
            listOf(sendRun(linked, further), sendRun(linked, further), sendRun(linked, further, level = "full")).map { it.status }

        // Assert
        assertEquals(listOf(200, 200, 200), statuses)
        awaitAllThatIsDue()
        assertEquals(1, StandInPlace.postedAbout(linked).size)
    }

    @Test
    fun `posts a message for a second wait that came with no record since the first`() {
        // Arrange
        val linked = linked()
        comesToWait(linked)
        awaitPosts(linked, 1)

        // Act
        val answer = sendRun(linked, eventsFrom(after = arrayOf(COMES_TO_WAIT, GOES_ON, COMES_TO_WAIT)))

        // Assert
        assertEquals(200, answer.status)
        awaitPosts(linked, 2)
        awaitAllThatIsDue()
        assertEquals(2, StandInPlace.postedAbout(linked).size)
    }

    @Test
    fun `posts one message for a run whose first record shows that it waited before, and nothing for one that goes on`() {
        // Arrange
        val waiting = linked()
        val underWay = linked()

        // Act
        sendRun(waiting, eventsFrom(after = arrayOf(COMES_TO_WAIT, GOES_ON, COMES_TO_WAIT)))
        sendRun(underWay, eventsFrom(after = arrayOf(COMES_TO_WAIT, GOES_ON)), status = "active")

        // Assert
        awaitAllThatIsDue()
        assertEquals(listOf(1, 0), listOf(waiting, underWay).map { StandInPlace.postedAbout(it).size })
    }

    @Test
    fun `answers a checkout at once while the place keeps another message waiting`() {
        // Arrange
        val kept = linked()
        val opened = StandInPlace.keepWaiting(kept)
        comesToWait(kept)
        awaitPosts(kept, 1)
        val linked = linked()
        val began = System.nanoTime()

        // Act
        val answer = sendRun(linked, eventsFrom(after = arrayOf(COMES_TO_WAIT)))

        // Assert
        val took = Duration.ofNanos(System.nanoTime() - began)
        opened.countDown()
        assertEquals(200, answer.status)
        assertEquals(true, took < Duration.ofSeconds(5), "It took $took.")
        awaitPosts(linked, 1)
    }

    @Test
    fun `posts several messages that are due one after another, at least a second apart`() {
        // Arrange
        val linked = List(4) { linked() }

        // Act
        linked.forEach { comesToWait(it) }

        // Assert
        linked.forEach { awaitPosts(it, 1) }
        val times = linked.map { StandInPlace.postedAbout(it).single().at }.sorted()
        val apart = times.zipWithNext { first, second -> Duration.ofNanos(second - first) }
        assertEquals(emptyList<Duration>(), apart.filter { it < Duration.ofSeconds(1) })
    }

    @Test
    fun `goes on posting after a time in which the storage could not be read`(output: CapturedOutput) {
        // Arrange
        val linked = linked()
        database.sql("alter table waits_to_tell rename to waits_out_of_reach").update()
        Thread.sleep(5_000)
        database.sql("alter table waits_out_of_reach rename to waits_to_tell").update()

        // Act
        comesToWait(linked)

        // Assert
        awaitPosts(linked, 1)
        assertEquals(1, StandInPlace.postedAbout(linked).size)
        assertEquals(1, output.all.lines().count { "could not be told of" in it })
    }
}
