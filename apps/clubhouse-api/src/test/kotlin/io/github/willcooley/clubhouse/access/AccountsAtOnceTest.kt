package io.github.willcooley.clubhouse.access

import io.github.willcooley.clubhouse.testing.ADA
import io.github.willcooley.clubhouse.testing.ANOTHER_PASSWORD
import io.github.willcooley.clubhouse.testing.A_PASSWORD
import io.github.willcooley.clubhouse.testing.AccountServerTest
import io.github.willcooley.clubhouse.testing.WRONG_KEY
import io.github.willcooley.clubhouse.testing.WRONG_PASSWORD
import io.github.willcooley.clubhouse.testing.accountsIn
import io.github.willcooley.clubhouse.testing.atOnce
import io.github.willcooley.clubhouse.testing.reasonOf
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import java.time.Duration
import kotlin.time.measureTime

/** Far more than those who may wait bring with them, and than one waits for: which of the two is met depends on the machine. */
private val MORE_WORK_THAN_WAITS: Duration = Duration.ofSeconds(15)

/** Several requests about accounts under way in the same moment. */
class AccountsAtOnceTest : AccountServerTest() {
    @Test
    fun `lets one of two uses of a setup link at once set the password, and refuses the other with 404`() {
        // Arrange
        val ada = added("Ada Example", ADA)
        val passwords = listOf(A_PASSWORD, ANOTHER_PASSWORD)

        // Act
        val statuses = atOnce(passwords.map { password -> { passwordGiven(ada.secret, password).status } })

        // Assert
        assertEquals(listOf(204, 404), statuses.sorted())
        assertEquals(statuses.map { if (it == 204) 200 else 401 }, passwords.map { offered(ADA, it).status })
    }

    @Test
    fun `adds one account of 8 asked for with the same email address at once, and refuses the others with 409`() {
        // Arrange
        val administrator = administrator()
        val asked = List(8) { mapOf("name" to "Ada Example $it", "email" to ADA) }

        // Act
        val answers = atOnce(asked.map { body -> { sent("/api/accounts", body, administrator) } })

        // Assert
        assertEquals(listOf(200) + List(7) { 409 }, answers.map { it.status }.sorted())
        assertEquals(1, kept().size)
    }

    @Test
    fun `adds one account of 8 asked for at once where 999 exist, and refuses the others with 409`() {
        // Arrange
        accountsIn(database, 999)
        val administrator = administrator()
        val asked = List(8) { mapOf("name" to "Ada Example", "email" to "ada$it@example.com") }

        // Act
        val answers = atOnce(asked.map { body -> { sent("/api/accounts", body, administrator) } })

        // Assert
        assertEquals(listOf(200) + List(7) { 409 }, answers.map { it.status }.sorted())
        assertEquals(1_000, kept().size)
    }

    @Test
    fun `compares 30 of 40 wrong keys sent from one network address at once, and refuses the others with 429`() {
        // Arrange
        val attempts = List(40) { { offeredKey(WRONG_KEY).status } }

        // Act
        val statuses = atOnce(attempts)

        // Assert
        assertEquals(List(30) { 401 } + List(10) { 429 }, statuses.sorted())
    }

    @Test
    fun `compares 10 of 14 wrong passwords sent for one email address at once, and refuses the others with 429`() {
        // Arrange
        account("Ada Example", ADA)
        val attempts = List(14) { at -> { offered(ADA, WRONG_PASSWORD, from = "198.51.100.$at").status } }

        // Act
        val statuses = atOnce(attempts)

        // Assert
        assertEquals(List(10) { 401 } + List(4) { 429 }, statuses.sorted())
    }

    /**
     * How many attempts are 15 seconds' work for half the processors depends on the machine, so a few are timed first,
     * one by one. Each attempt is for an address, and from a network address, of its own, so that no limit is reached.
     */
    @Test
    fun `answers more attempts at once than can be compared or wait with 503, and the others as ever`() {
        // Arrange
        account("Ada Example", ADA)
        val oneTakes = List(5) { measureTime { offered(ADA, WRONG_PASSWORD) } }.min()
        val underWay = maxOf(1, Runtime.getRuntime().availableProcessors() / 2)
        val number = (underWay * (MORE_WORK_THAN_WAITS.toMillis() / oneTakes.inWholeMilliseconds.coerceAtLeast(1) + 1)).toInt()
        val attempts = List(number) { at -> { offered("person$at@example.com", WRONG_PASSWORD, from = "10.1.${at / 250}.${at % 250}") } }

        // Act
        val answers = atOnce(attempts).map(::reasonOf)

        // Assert
        val busy = 503 to "The server is busy with other sign-ins. Try again in a moment."
        assertEquals(setOf(401 to null, busy), answers.toSet())
    }
}
