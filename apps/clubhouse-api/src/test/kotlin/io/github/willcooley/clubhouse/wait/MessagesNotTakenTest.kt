package io.github.willcooley.clubhouse.wait

import io.github.willcooley.clubhouse.testing.ADMINISTRATOR
import io.github.willcooley.clubhouse.testing.COMES_TO_WAIT
import io.github.willcooley.clubhouse.testing.GOES_ON
import io.github.willcooley.clubhouse.testing.StandInPlace
import io.github.willcooley.clubhouse.testing.TellingServerTest
import io.github.willcooley.clubhouse.testing.awaitThat
import io.github.willcooley.clubhouse.testing.eventsFrom
import io.github.willcooley.clubhouse.testing.written
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.boot.test.system.CapturedOutput
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import java.time.Duration

private val A_MINUTE: Duration = Duration.ofMinutes(1)

/** What becomes of a message the place does not take: it is posted again for a while, and the log says why. */
class MessagesNotTakenTest : TellingServerTest() {
    @Test
    fun `posts a message again after 1, 5, 15, 60 and 240 minutes, not sooner, and gives it up after the sixth try`(output: CapturedOutput) {
        // Arrange
        val linked = linked()
        StandInPlace.answerAbout(linked, 500)
        comesToWait(linked)
        awaitNotTaken(linked, output, 1)
        val triesBefore = mutableListOf<Int>()

        // Act
        listOf(1L, 5L, 15L, 60L, 240L).forEachIndexed { index, minutes ->
            clock.pass(Duration.ofMinutes(minutes) - Duration.ofSeconds(1))
            awaitAllThatIsDue()
            triesBefore += StandInPlace.postedAbout(linked).size
            clock.pass(Duration.ofSeconds(1))
            awaitNotTaken(linked, output, index + 2)
        }
        clock.pass(Duration.ofDays(30))
        awaitAllThatIsDue()

        // Assert
        assertEquals(listOf(1, 2, 3, 4, 5), triesBefore)
        assertEquals(6, StandInPlace.postedAbout(linked).size)
        assertEquals(listOf(false, false, false, false, false, true), linesAbout(linked, output).map { "given up" in it })
    }

    @Test
    fun `posts a message no more once it was taken`(output: CapturedOutput) {
        // Arrange
        val linked = linked()
        StandInPlace.answerAbout(linked, 429)
        comesToWait(linked)
        awaitNotTaken(linked, output, 1)
        StandInPlace.answerAbout(linked, 299)

        // Act
        clock.pass(A_MINUTE)
        awaitPosts(linked, 2)
        clock.pass(Duration.ofDays(1))
        awaitAllThatIsDue()

        // Assert
        assertEquals(2, StandInPlace.postedAbout(linked).size)
        assertEquals(1, linesAbout(linked, output).size)
    }

    @Test
    fun `says in the log which run it was about, why it was not taken and when it is tried again, and nothing of the address but its host`(output: CapturedOutput) {
        // Arrange
        val linked = linked()
        StandInPlace.answerAbout(linked, 503)

        // Act
        comesToWait(linked)

        // Assert
        awaitNotTaken(linked, output, 1)
        val line = linesAbout(linked, output).single()
        assertEquals(listOf(true, true, true), listOf("r_1", "503", written(clock.instant() + A_MINUTE)).map { it in line }, line)
        assertEquals(false, StandInPlace.SECRET in output.all)
    }

    @Test
    fun `takes a connection that ends without an answer for a message not taken, showing nothing of the address`(output: CapturedOutput) {
        // Arrange
        val linked = linked()
        StandInPlace.hangUpOn(linked)

        // Act
        comesToWait(linked)

        // Assert
        awaitNotTaken(linked, output, 1)
        assertEquals(true, written(clock.instant() + A_MINUTE) in linesAbout(linked, output).single())
        assertEquals(false, StandInPlace.SECRET in output.all)
    }

    @Test
    fun `counts a message as not taken where the answer cannot be read, and goes on to the next`(output: CapturedOutput) {
        // Arrange
        val linked = linked()
        StandInPlace.answerBrokenlyAbout(linked)

        // Act
        comesToWait(linked)

        // Assert
        awaitNotTaken(linked, output, 1)
        val again = written(clock.instant() + A_MINUTE)
        awaitAllThatIsDue()
        assertEquals(true, again in linesAbout(linked, output).single())
        assertEquals(1, StandInPlace.postedAbout(linked).size)
    }

    @Test
    fun `counts a message as not taken where the place does not answer, and goes on to the next`(output: CapturedOutput) {
        // Arrange
        val linked = linked()
        val opened = StandInPlace.keepWaiting(linked)

        // Act
        comesToWait(linked)

        // Assert: the place still says nothing when the server gives up on it.
        awaitNotTaken(linked, output, 1)
        val again = written(clock.instant() + A_MINUTE)
        awaitAllThatIsDue()
        opened.countDown()
        assertEquals(true, again in linesAbout(linked, output).single())
        assertEquals(1, StandInPlace.postedAbout(linked).size)
    }

    @Test
    fun `counts a message as taken where the place answers after 8 seconds`(output: CapturedOutput) {
        // Arrange
        val linked = linked()
        StandInPlace.takeAfter(linked, 8_000)

        // Act
        comesToWait(linked)

        // Assert
        awaitAllThatIsDue()
        clock.pass(A_MINUTE)
        awaitAllThatIsDue()
        assertEquals(1, StandInPlace.postedAbout(linked).size)
        assertEquals(emptyList<String>(), linesAbout(linked, output))
    }

    @Test
    fun `counts a redirect as not taken, and posts nothing to where it leads`(output: CapturedOutput) {
        // Arrange
        val linked = linked()
        StandInPlace.leadAwayAbout(linked, "/elsewhere")

        // Act
        comesToWait(linked)

        // Assert
        awaitNotTaken(linked, output, 1)
        assertEquals(true, "307" in linesAbout(linked, output).single())
        assertEquals(0, StandInPlace.askedFor("/elsewhere").size)
    }

    @Test
    fun `does not post again about a wait that is over`(output: CapturedOutput) {
        // Arrange
        val linked = linked()
        StandInPlace.answerAbout(linked, 500)
        comesToWait(linked)
        awaitNotTaken(linked, output, 1)
        val answer = sendRun(linked, eventsFrom(after = arrayOf(COMES_TO_WAIT, GOES_ON)), status = "active")

        // Act
        clock.pass(A_MINUTE)
        awaitAllThatIsDue()

        // Assert
        assertEquals(200, answer.status)
        assertEquals(1, StandInPlace.postedAbout(linked).size)
    }

    @Test
    fun `does not post again about a run of a checkout that was revoked`(output: CapturedOutput) {
        // Arrange
        val linked = linked()
        StandInPlace.answerAbout(linked, 500)
        comesToWait(linked)
        awaitNotTaken(linked, output, 1)
        val answer = call(post("/api/checkouts/${linked.id}/revocation"), signedIn(ADMINISTRATOR))

        // Act
        clock.pass(A_MINUTE)
        awaitAllThatIsDue()

        // Assert
        assertEquals(2, answer.status / 100)
        assertEquals(1, StandInPlace.postedAbout(linked).size)
    }

    @Test
    fun `begins the tries of a second wait anew, whatever became of the first`(output: CapturedOutput) {
        // Arrange
        val linked = linked()
        val opened = StandInPlace.keepWaiting(linked)
        comesToWait(linked)
        awaitPosts(linked, 1)

        // Act: the second wait comes while the message of the first is being posted.
        val answer = sendRun(linked, eventsFrom(after = arrayOf(COMES_TO_WAIT, GOES_ON, COMES_TO_WAIT)))
        opened.countDown()

        // Assert
        assertEquals(200, answer.status)
        awaitThat("the message of the second wait") { StandInPlace.postedAbout(linked).size == 2 }
        awaitAllThatIsDue()
        assertEquals(2, StandInPlace.postedAbout(linked).size)
    }
}
