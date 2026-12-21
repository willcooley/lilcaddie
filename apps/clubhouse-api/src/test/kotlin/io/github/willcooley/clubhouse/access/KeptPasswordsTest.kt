package io.github.willcooley.clubhouse.access

import io.github.willcooley.clubhouse.testing.ADA
import io.github.willcooley.clubhouse.testing.ANOTHER_PASSWORD
import io.github.willcooley.clubhouse.testing.A_PASSWORD
import io.github.willcooley.clubhouse.testing.AccountServerTest
import io.github.willcooley.clubhouse.testing.BOB
import io.github.willcooley.clubhouse.testing.MADE_FOR_A_TEST
import io.github.willcooley.clubhouse.testing.WRONG_PASSWORD
import jakarta.servlet.ServletException
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import org.junit.jupiter.api.extension.ExtendWith
import org.springframework.boot.test.system.CapturedOutput
import org.springframework.boot.test.system.OutputCaptureExtension
import org.springframework.http.MediaType
import org.springframework.mock.web.MockHttpServletResponse
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import java.time.Duration
import kotlin.math.abs
import kotlin.time.measureTimedValue

private const val ATTEMPTS_FOR_EACH_REASON = 50

/** The clock moves by this much before each round of four attempts, so that neither limit is reached: at most 6 rounds are within 15 minutes. */
private val BETWEEN_ROUNDS: Duration = Duration.ofMinutes(3)

/** What is kept of a password and of a setup link, and what an answer, its time or the log tells of them. */
@ExtendWith(OutputCaptureExtension::class)
class KeptPasswordsTest : AccountServerTest() {
    /** The middle one of an odd number of times, or the mean of the middle two, in milliseconds. */
    private fun middle(times: List<Double>): Double {
        val sorted = times.sorted()
        return (sorted[(sorted.size - 1) / 2] + sorted[sorted.size / 2]) / 2
    }

    /** The answer to an attempt, and how many milliseconds it took. */
    private fun timed(
        email: String,
        password: String,
    ): Pair<Int, Double> {
        val (answer, took) = measureTimedValue { offered(email, password) }
        return answer.status to took.inWholeMicroseconds / 1000.0
    }

    @Test
    fun `keeps of a password a hash salted by itself, never the password, and takes at least 100 milliseconds to compare one`() {
        // Arrange
        account("Ada Example", ADA)
        account("Bob Example", BOB)
        offered(ADA, A_PASSWORD)

        // Act
        val attempts = List(5) { timed(ADA, A_PASSWORD) }

        // Assert
        assertEquals(List(5) { 200 }, attempts.map { it.first })
        val middle = middle(attempts.map { it.second })
        assertEquals(true, middle >= 100, "The middle attempt took $middle ms.")
        val hashes = listOf(ADA, BOB).map { keptOf(it, "password_hash").orEmpty() }
        assertEquals(listOf(true, true), hashes.map { it.startsWith("{pbkdf2-sha256-600000}") })
        assertEquals(2, hashes.toSet().size)
        assertEquals(emptyList<String>(), kept().filter { A_PASSWORD in it })
    }

    @Test
    fun `keeps of a setup link's secret only a hash`() {
        // Arrange
        val ada = added("Ada Example", ADA)

        // Act
        val secret = newSecret(ada)

        // Assert
        val hash = keptOf(ADA, "setup_hash").orEmpty()
        assertEquals(true, hash.length >= 32, "The hash has ${hash.length} characters.")
        assertEquals(emptyList<String>(), kept().filter { secret in it || ada.secret in it })
        assertEquals(emptyList<List<String?>>(), recorded().filter { row -> row.any { secret in it.orEmpty() || ada.secret in it.orEmpty() } })
    }

    @Test
    fun `takes the same time within 50 milliseconds to refuse an address without an account, a wrong password, one never set and an account that is off`() {
        // Arrange
        account("Ada Example", ADA)
        added("Bob Example", BOB)
        switched(account("Cy Example", "cy@example.com"), "off")
        val reasons =
            mapOf(
                "no account" to ("nobody@example.com" to A_PASSWORD),
                "wrong password" to (ADA to WRONG_PASSWORD),
                "never set" to (BOB to A_PASSWORD),
                "off" to ("cy@example.com" to A_PASSWORD),
            )
        val rounds = { reasons.mapValues { (_, attempt) -> timed(attempt.first, attempt.second) } }
        rounds()

        // Act
        val answers =
            List(ATTEMPTS_FOR_EACH_REASON) {
                clock.pass(BETWEEN_ROUNDS)
                rounds()
            }

        // Assert
        assertEquals(setOf(401), answers.flatMap { round -> round.values.map { it.first } }.toSet())
        val middles = reasons.keys.associateWith { reason -> middle(answers.map { it.getValue(reason).second }) }
        assertEquals(true, abs(middles.values.max() - middles.values.min()) <= 50, "The middle times, in milliseconds: $middles")
    }

    @Test
    fun `signs nobody in with the right password where its hash is kept as made another way, changing and recording nothing`() {
        // Arrange
        account("Ada Example", ADA)
        val another = keptOf(ADA, "password_hash").orEmpty().replace("{pbkdf2-sha256-600000}", "{argon2id}")
        database.sql("update accounts set password_hash = :another").param("another", another).update()
        val before = kept()
        forgetUse()

        // Act
        val failure = assertThrows<ServletException> { offered(ADA, A_PASSWORD) }

        // Assert
        assertEquals(true, another.startsWith("{argon2id}"))
        assertEquals(
            "A kept password hash does not begin with {pbkdf2-sha256-600000}, so this version of the server cannot compare it. " +
                "Run the version that made it, or give the person a new setup link.",
            failure.cause?.message,
        )
        assertEquals(before, kept())
        assertEquals(emptyList<List<String?>>(), recorded())
    }

    /** Walks an account through all that can be done with it, keeping every answer but the two that show a setup link. */
    @Test
    fun `leaves passwords, their hashes and the secrets of setup links out of every answer, the log and the record of use`(output: CapturedOutput) {
        // Arrange
        val ada = added("Ada Example", ADA)
        val setupHashes = mutableListOf(keptOf(ADA, "setup_hash"))
        val hashes = mutableListOf<String?>()
        val answers = mutableListOf<MockHttpServletResponse>()

        // Act
        answers += opened(ada.secret)
        answers += passwordGiven(ada.secret, MADE_FOR_A_TEST.dropLast(1))
        answers += passwordGiven(ada.secret, A_PASSWORD)
        hashes += keptOf(ADA, "password_hash")
        answers += opened(ada.secret)
        answers += passwordGiven(ada.secret, ANOTHER_PASSWORD)
        answers += offered(ADA, WRONG_PASSWORD)
        answers += call(post("/api/session").contentType(MediaType.APPLICATION_JSON).content("""{"email":"$ADA","password":"$WRONG_PASSWORD""""))
        answers += offered(ADA, A_PASSWORD)
        val session = signedInWith(ADA)
        answers += call(get("/api/session"), session)
        answers += changed(session, present = WRONG_PASSWORD, password = ANOTHER_PASSWORD)
        answers += changed(session, present = A_PASSWORD, password = ANOTHER_PASSWORD)
        hashes += keptOf(ADA, "password_hash")
        val secret = newSecret(ada)
        setupHashes += keptOf(ADA, "setup_hash")
        answers += call(get("/api/accounts"), administrator())
        answers += sent("/api/accounts/${ada.id}/off", null, administrator())
        answers += offered(ADA, ANOTHER_PASSWORD)
        answers += sent("/api/accounts/${ada.id}/setup-link", null, administrator())
        answers += sent("/api/accounts/${ada.id}/on", null, administrator())

        // Assert
        assertEquals(
            listOf(200, 400, 204, 404, 404, 401, 400, 200, 200, 403, 204, 200, 204, 401, 409, 204),
            answers.map { it.status },
        )
        val hidden =
            mapOf(
                "a password" to listOf(A_PASSWORD, ANOTHER_PASSWORD, WRONG_PASSWORD),
                "a password's hash" to hashes.map { checkNotNull(it).substringAfter("}") },
                "a setup link's secret" to listOf(ada.secret, secret),
                "a setup link's hash" to setupHashes.map { checkNotNull(it) },
            )
        val places =
            mapOf(
                "an answer" to answers.joinToString("\n") { answer -> answer.contentAsString + answer.headerNames.map { answer.getHeaders(it) } },
                "the log" to output.all,
                "the record of use" to recorded().joinToString("\n"),
            )
        val shown = places.flatMap { (place, text) -> hidden.filterValues { it.any { part -> part in text } }.keys.map { "$place shows $it" } }
        assertEquals(emptyList<String>(), shown)
    }
}
