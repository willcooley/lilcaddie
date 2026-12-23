package io.github.willcooley.clubhouse.access

import io.github.willcooley.clubhouse.testing.ADA
import io.github.willcooley.clubhouse.testing.ADMINISTRATOR
import io.github.willcooley.clubhouse.testing.ANOTHER_PASSWORD
import io.github.willcooley.clubhouse.testing.A_PASSWORD
import io.github.willcooley.clubhouse.testing.A_SECRET_NEVER_MADE
import io.github.willcooley.clubhouse.testing.AccountServerTest
import io.github.willcooley.clubhouse.testing.BOB
import io.github.willcooley.clubhouse.testing.READER
import io.github.willcooley.clubhouse.testing.WRONG_KEY
import io.github.willcooley.clubhouse.testing.WRONG_PASSWORD
import io.github.willcooley.clubhouse.testing.reasonOf
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.http.MediaType
import org.springframework.mock.web.MockHttpServletResponse
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import java.time.Duration

private const val IN_15_MINUTES = "Too many wrong tries. Try again in 15 minutes."
private const val IN_14_MINUTES = "Too many wrong tries. Try again in 14 minutes."
private const val IN_1_MINUTE = "Too many wrong tries. Try again in 1 minute."

/** A network address besides this machine's, from which nothing wrong was tried. */
private const val ELSEWHERE = "198.51.100.7"

private val QUARTER: Duration = Duration.ofMinutes(15)

/** How wrong passwords, keys and setup links are slowed: by the email address they are for, and by where they come from. */
class WrongAttemptsTest : AccountServerTest() {
    /** What [ask] gives at each of [times] after now. */
    private fun <T> at(
        times: List<Duration>,
        ask: () -> T,
    ): List<T> {
        var passed = Duration.ZERO
        return times.map {
            clock.pass(it - passed)
            passed = it
            ask()
        }
    }

    @Test
    fun `refuses an email address its right password after 10 wrong ones until 15 minutes after the tenth, saying in how many minutes to try again`() {
        // Arrange
        account("Ada Example", ADA)
        val first = offered(ADA, WRONG_PASSWORD).status
        clock.pass(Duration.ofMinutes(14))
        val others = List(9) { offered(listOf(ADA, "ADA@Example.com")[it % 2], WRONG_PASSWORD).status }
        val times = listOf(Duration.ZERO, Duration.ofMinutes(5), QUARTER.minusMillis(1), QUARTER)

        // Act
        val answers = at(times) { offered(ADA, A_PASSWORD) }

        // Assert
        assertEquals(List(10) { 401 }, listOf(first) + others)
        assertEquals(
            listOf(429 to IN_15_MINUTES, 429 to "Too many wrong tries. Try again in 10 minutes.", 429 to IN_1_MINUTE),
            answers.take(3).map(::reasonOf),
        )
        assertEquals(200, answers[3].status)
    }

    @Test
    fun `goes on taking an email address where the tenth wrong password came more than 15 minutes after the first`() {
        // Arrange
        account("Ada Example", ADA)
        val first = offered(ADA, WRONG_PASSWORD).status
        clock.pass(QUARTER.plusMillis(1))
        val others = List(9) { offered(ADA, WRONG_PASSWORD).status }

        // Act
        val answer = offered(ADA, A_PASSWORD)

        // Assert
        assertEquals(List(10) { 401 }, listOf(first) + others)
        assertEquals(200, answer.status)
    }

    @Test
    fun `counts no right password as a wrong one, and forgets no wrong one for a right one`() {
        // Arrange
        account("Ada Example", ADA)
        val nine = List(9) { offered(ADA, WRONG_PASSWORD).status }

        // Act
        val answers = listOf(A_PASSWORD, A_PASSWORD, WRONG_PASSWORD, A_PASSWORD).map { offered(ADA, it) }

        // Assert
        assertEquals(List(9) { 401 }, nine)
        assertEquals(listOf(200, 200, 401, 429), answers.map { it.status })
    }

    @Test
    fun `refuses an email address that has no account after 10 attempts exactly as one that has`() {
        // Arrange
        account("Ada Example", ADA)
        val addresses = listOf(ADA, "nobody@example.com")
        val tens = addresses.map { email -> List(10) { offered(email, WRONG_PASSWORD).status } }

        // Act
        val answers = addresses.map { offered(it, WRONG_PASSWORD) }

        // Assert
        assertEquals(List(2) { List(10) { 401 } }, tens)
        assertEquals(List(2) { 429 to IN_15_MINUTES }, answers.map(::reasonOf))
        assertEquals(answers[0].contentAsString, answers[1].contentAsString)
        assertEquals(answers[0].headerNames.sorted(), answers[1].headerNames.sorted())
    }

    @Test
    fun `leaves people who are signed in as they are while attempts for their email address are refused, and lets another person sign in`() {
        // Arrange
        account("Ada Example", ADA)
        account("Bob Example", BOB)
        val ada = signedInWith(ADA)
        repeat(10) { offered(ADA, WRONG_PASSWORD) }

        // Act
        val refused = offered(ADA, A_PASSWORD).status

        // Assert
        assertEquals(429, refused)
        assertEquals(listOf(200, 200), listOf("/api/checkouts", "/api/projects").map { call(get(it), ada).status })
        assertEquals(200, offered(BOB, A_PASSWORD).status)
    }

    @Test
    fun `refuses every kind of attempt from a network address after 30 wrong passwords, keys and setup links, changing nothing and leaving who is signed in`() {
        // Arrange
        account("Ada Example", ADA)
        val ada = signedInWith(ADA)
        val bob = added("Bob Example", BOB)
        val before = kept()
        val wrong =
            listOf(offered(ADA, WRONG_PASSWORD), offered("nobody@example.com", WRONG_PASSWORD)) +
                List(14) { offeredKey(WRONG_KEY) } +
                List(12) { opened(A_SECRET_NEVER_MADE) } +
                List(2) { passwordGiven(A_SECRET_NEVER_MADE, A_PASSWORD) }

        // Act
        val answers =
            listOf(
                offered(ADA, A_PASSWORD),
                offeredKey(READER),
                offeredKey(WRONG_KEY),
                opened(bob.secret),
                passwordGiven(bob.secret, A_PASSWORD),
                changed(ada, present = A_PASSWORD, password = ANOTHER_PASSWORD),
            )

        // Assert
        assertEquals(List(16) { 401 } + List(14) { 404 }, wrong.map { it.status })
        assertEquals(List(6) { 429 to IN_15_MINUTES }, answers.map(::reasonOf))
        assertEquals(before, kept())
        assertEquals(200, call(get("/api/checkouts"), ada).status)
        assertEquals(listOf(401, 200), listOf(WRONG_KEY, READER).map { offeredKey(it, from = ELSEWHERE).status })
    }

    @Test
    fun `refuses a network address until 15 minutes after its thirtieth wrong attempt, saying the whole minutes left, rounded up`() {
        // Arrange
        val first = offeredKey(WRONG_KEY).status
        clock.pass(Duration.ofMinutes(14))
        val others = List(29) { offeredKey(WRONG_KEY).status }
        val times =
            listOf(
                Duration.ZERO,
                Duration.ofSeconds(59),
                Duration.ofMinutes(1),
                Duration.ofMinutes(14).minusMillis(1),
                Duration.ofMinutes(14),
                QUARTER.minusMillis(1),
                QUARTER,
            )

        // Act
        val answers = at(times) { offeredKey(ADMINISTRATOR) }

        // Assert
        assertEquals(List(30) { 401 }, listOf(first) + others)
        assertEquals(
            listOf(
                429 to IN_15_MINUTES,
                429 to IN_15_MINUTES,
                429 to IN_14_MINUTES,
                429 to "Too many wrong tries. Try again in 2 minutes.",
                429 to IN_1_MINUTE,
                429 to IN_1_MINUTE,
            ),
            answers.take(6).map(::reasonOf),
        )
        assertEquals(200, answers[6].status)
    }

    @Test
    fun `goes on taking a network address where its thirtieth wrong attempt came more than 15 minutes after the first`() {
        // Arrange
        val first = offeredKey(WRONG_KEY).status
        clock.pass(QUARTER.plusMillis(1))
        val others = List(29) { offeredKey(WRONG_KEY).status }

        // Act
        val answers = List(2) { offeredKey(WRONG_KEY).status }

        // Assert
        assertEquals(List(30) { 401 }, listOf(first) + others)
        assertEquals(listOf(401, 429), answers)
    }

    @Test
    fun `counts no right key against a network address, and forgets no wrong attempt for one`() {
        // Arrange
        val wrong = List(29) { offeredKey(WRONG_KEY).status }

        // Act
        val answers = (List(5) { READER } + WRONG_KEY + READER).map { offeredKey(it).status }

        // Assert
        assertEquals(List(29) { 401 }, wrong)
        assertEquals(List(5) { 200 } + 401 + 429, answers)
    }

    @Test
    fun `counts attempts from a network address it does not trust as a proxy by that address, whomever they say they are for`() {
        // Arrange
        fun forwarded(client: String): MockHttpServletResponse =
            call(
                post("/api/session")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("""{"key":"$WRONG_KEY"}""")
                    .header("X-Forwarded-For", client),
            )
        val wrong = List(30) { forwarded("203.0.113.$it").status }

        // Act
        val answer = forwarded("203.0.113.200")

        // Assert
        assertEquals(List(30) { 401 }, wrong)
        assertEquals(429, answer.status)
    }
}
