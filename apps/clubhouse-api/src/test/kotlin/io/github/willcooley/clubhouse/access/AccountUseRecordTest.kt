package io.github.willcooley.clubhouse.access

import io.github.willcooley.clubhouse.testing.ADA
import io.github.willcooley.clubhouse.testing.ANOTHER_PASSWORD
import io.github.willcooley.clubhouse.testing.AN_ADMINISTRATOR
import io.github.willcooley.clubhouse.testing.A_PASSWORD
import io.github.willcooley.clubhouse.testing.A_SECRET_NEVER_MADE
import io.github.willcooley.clubhouse.testing.AccountServerTest
import io.github.willcooley.clubhouse.testing.BOB
import io.github.willcooley.clubhouse.testing.WRONG_KEY
import io.github.willcooley.clubhouse.testing.WRONG_PASSWORD
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import java.time.Duration
import java.time.Instant

/** What the record of use gains from accounts: who signed in, which sign-ins were refused, and who changed whose account. */
class AccountUseRecordTest : AccountServerTest() {
    private fun times(): List<Instant> = database.sql("select happened_at from use_record order by id").query { row, _ -> row.getTimestamp(1).toInstant() }.list()

    private fun whoAndKind(): List<List<String?>> = recorded().map { it.take(2) }

    @Test
    fun `records who signed in with an account, and when, and keeps it as when they last signed in`() {
        // Arrange
        account("Ada Example", ADA)
        forgetUse()
        clock.pass(Duration.ofHours(1))

        // Act
        signedInWith("Ada@Example.com")

        // Assert
        assertEquals(listOf(listOf<String?>("ada@example.com", "signed-in")), whoAndKind())
        assertEquals(listOf(clock.instant()), times())
        val lastSignedInAt = database.sql("select last_signed_in_at from accounts").query { row, _ -> row.getTimestamp(1).toInstant() }.single()
        assertEquals(clock.instant(), lastSignedInAt)
    }

    @Test
    fun `records when and why a sign-in was refused, without the password or the email address that was given`() {
        // Arrange
        account("Ada Example", ADA)
        added("Bob Example", BOB)
        switched(account("Cy Example", "cy@example.com"), "off")
        val attempts = listOf("nobody@example.com" to A_PASSWORD, ADA to WRONG_PASSWORD, BOB to A_PASSWORD, "cy@example.com" to A_PASSWORD)
        forgetUse()
        clock.pass(Duration.ofHours(1))

        // Act
        val statuses = attempts.map { (email, password) -> offered(email, password).status } + offeredKey(WRONG_KEY).status

        // Assert
        assertEquals(List(5) { 401 }, statuses)
        assertEquals(List(5) { listOf(null, "sign-in-refused") }, whoAndKind())
        assertEquals(List(5) { clock.instant() }, times())
        val whys = recorded().map { it[2].orEmpty() }
        assertEquals(List(5) { true }, whys.map { it.isNotBlank() })
        assertEquals(emptyList<String>(), whys.filter { why -> listOf("@", "password-made", WRONG_KEY).any { it in why } })
    }

    @Test
    fun `records a wrong setup link as nobody's refused sign-in and a wrong present password as that person's, without what was given`() {
        // Arrange
        account("Ada Example", ADA)
        val ada = signedInWith(ADA)
        forgetUse()
        clock.pass(Duration.ofHours(1))

        // Act
        val answers =
            listOf(
                opened(A_SECRET_NEVER_MADE),
                passwordGiven(A_SECRET_NEVER_MADE, ANOTHER_PASSWORD),
                changed(ada, present = WRONG_PASSWORD, password = ANOTHER_PASSWORD),
            )

        // Assert
        assertEquals(listOf(404, 404, 403), answers.map { it.status })
        assertEquals(listOf(null, null, "ada@example.com").map { listOf(it, "sign-in-refused") }, whoAndKind())
        assertEquals(List(3) { clock.instant() }, times())
        val whys = recorded().map { it[2].orEmpty() }
        assertEquals(List(3) { true }, whys.map { it.isNotBlank() })
        assertEquals(emptyList<String>(), whys.filter { why -> listOf("@", "password-made", A_SECRET_NEVER_MADE).any { it in why } })
    }

    @Test
    fun `records one row where an email address begins to be refused, naming the limit and its 15 minutes, and none for the attempts after`() {
        // Arrange
        account("Ada Example", ADA)
        forgetUse()
        val wrong = List(10) { offered(ADA, WRONG_PASSWORD).status }
        val atTheTenth = recorded()

        // Act
        val refused = List(4) { offered(ADA, A_PASSWORD).status }

        // Assert
        assertEquals(List(10) { 401 } + List(4) { 429 }, wrong + refused)
        assertEquals(List(11) { listOf(null, "sign-in-refused") }, whoAndKind())
        assertEquals(atTheTenth, recorded())
        val begun = recorded().map { it[2].orEmpty() }.filter { "15 minutes" in it }
        assertEquals(listOf(true), begun.map { "email address" in it })
        assertEquals(emptyList<List<String?>>(), recorded().filter { "ada@" in it[2].orEmpty() })
    }

    @Test
    fun `records one row where a network address begins to be refused, naming the limit and its 15 minutes, and none for the attempts after`() {
        // Arrange
        val wrong = List(30) { offeredKey(WRONG_KEY).status }
        val atTheThirtieth = recorded()

        // Act
        val refused = List(4) { offeredKey(WRONG_KEY).status }

        // Assert
        assertEquals(List(30) { 401 } + List(4) { 429 }, wrong + refused)
        assertEquals(List(31) { listOf(null, "sign-in-refused") }, whoAndKind())
        assertEquals(atTheThirtieth, recorded())
        val begun = recorded().map { it[2].orEmpty() }.filter { "15 minutes" in it }
        assertEquals(listOf(true), begun.map { "network address" in it })
        assertEquals(emptyList<List<String?>>(), recorded().filter { "127.0.0.1" in it[2].orEmpty() })
    }

    @Test
    fun `records who added an account, and whose, and when - the administrator's key and a person who is one`() {
        // Arrange
        account("Grace Example", AN_ADMINISTRATOR)
        val grace = signedInWith(AN_ADMINISTRATOR)
        forgetUse()

        // Act
        added("Ada Example", ADA)
        added("Bob Example", BOB, grace)

        // Assert
        assertEquals(
            listOf(
                listOf<String?>("the administrator's key", "account-added"),
                listOf<String?>("admin@example.com", "account-added"),
            ),
            whoAndKind(),
        )
        assertEquals(listOf(true, true), recorded().zip(listOf(ADA, BOB)).map { (row, email) -> email in row[2].orEmpty() })
        assertEquals(List(2) { clock.instant() }, times())
    }

    @Test
    fun `records who made a setup link, set or changed a password and switched an account off and on, to whose account and when`() {
        // Arrange
        account("Grace Example", AN_ADMINISTRATOR)
        val grace = signedInWith(AN_ADMINISTRATOR)
        val ada = added("Ada Example", ADA)
        forgetUse()
        clock.pass(Duration.ofMinutes(5))

        // Act
        val made = sent("/api/accounts/${ada.id}/setup-link", null, grace)
        val set = passwordGiven(json(made.contentAsString).required("secret").stringValue(), A_PASSWORD)
        val changed = changed(signedInWith(ADA), present = A_PASSWORD, password = ANOTHER_PASSWORD)
        val switched = listOf("off", "on").map { sent("/api/accounts/${ada.id}/$it", null, grace) }

        // Assert
        assertEquals(listOf(200, 204, 204, 204, 204), (listOf(made, set, changed) + switched).map { it.status })
        assertEquals(
            listOf(
                listOf<String?>("admin@example.com", "setup-link-made"),
                listOf<String?>("ada@example.com", "password-set"),
                listOf<String?>("ada@example.com", "signed-in"),
                listOf<String?>("ada@example.com", "password-changed"),
                listOf<String?>("admin@example.com", "account-switched-off"),
                listOf<String?>("admin@example.com", "account-switched-on"),
            ),
            whoAndKind(),
        )
        assertEquals(List(5) { true }, recorded().filter { it[1] != "signed-in" }.map { "ada@example.com" in it[2].orEmpty() })
        assertEquals(List(6) { clock.instant() }, times())
    }
}
