package io.github.willcooley.clubhouse.access

import io.github.willcooley.clubhouse.testing.ADA
import io.github.willcooley.clubhouse.testing.ANOTHER_PASSWORD
import io.github.willcooley.clubhouse.testing.A_PASSWORD
import io.github.willcooley.clubhouse.testing.AN_ADMINISTRATOR
import io.github.willcooley.clubhouse.testing.A_SECRET_NEVER_MADE
import io.github.willcooley.clubhouse.testing.AccountServerTest
import io.github.willcooley.clubhouse.testing.BOB
import io.github.willcooley.clubhouse.testing.MADE_FOR_A_TEST
import io.github.willcooley.clubhouse.testing.reasonOf
import io.github.willcooley.clubhouse.testing.written
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import java.time.Duration

/** A letter outside Unicode's basic plane: one character, which a Kotlin text holds as two. */
private const val WIDE_LETTER = "\uD835\uDC9C"

private const val CANNOT_BE_USED = "This link cannot be used. Ask an administrator for a new one."
private const val WRONG_LENGTH = "A password has 15 to 128 characters. Nothing was changed."
private const val COMMON = "This password is commonly used, so it is easy to guess. Choose another. Nothing was changed."
private const val WHO_THEY_ARE = "A password cannot be your email address or your name. Choose another. Nothing was changed."

/** Setting a password through a setup link: which links work, which passwords are taken, and what it ends. */
class SetupLinksTest : AccountServerTest() {
    @Test
    fun `gives the name and email address of a setup link's account, as often as the link is opened`() {
        // Arrange
        val ada = added("Ada Example", ADA)

        // Act
        val answers = List(2) { opened(ada.secret) }

        // Assert
        val expected = 200 to json("""{"name":"Ada Example","email":"ada@example.com"}""")
        assertEquals(listOf(expected, expected), answers.map { it.status to json(it.contentAsString) })
    }

    @Test
    fun `accepts a password of exactly 15 characters and one of exactly 128 for the account from then on`() {
        // Arrange
        val passwords = mapOf(ADA to MADE_FOR_A_TEST, BOB to MADE_FOR_A_TEST.padEnd(128, 'x'))
        val secrets = passwords.keys.associateWith { added("Somebody", it).secret }

        // Act
        val answers = passwords.map { (email, password) -> passwordGiven(secrets.getValue(email), password) }

        // Assert
        assertEquals(listOf(15, 128), passwords.values.map { it.length })
        assertEquals(listOf(204 to "", 204 to ""), answers.map { it.status to it.contentAsString })
        assertEquals(listOf(200, 200), passwords.map { (email, password) -> offered(email, password).status })
        assertEquals(401, offered(BOB, passwords.getValue(BOB).dropLast(1)).status)
    }

    @Test
    fun `refuses a password of 14 characters and one of 129 with 400, changing nothing and leaving the link to be used`() {
        // Arrange
        val ada = added("Ada Example", ADA)
        val passwords = listOf(MADE_FOR_A_TEST.dropLast(1), MADE_FOR_A_TEST.padEnd(129, 'x'))
        val before = kept()
        forgetUse()

        // Act
        val answers = passwords.map { passwordGiven(ada.secret, it) }

        // Assert
        assertEquals(listOf(14, 129), passwords.map { it.length })
        assertEquals(List(2) { 400 to WRONG_LENGTH }, answers.map(::reasonOf))
        assertEquals(before, kept())
        assertEquals(emptyList<List<String?>>(), recorded())
        assertEquals(204, passwordGiven(ada.secret, A_PASSWORD).status)
    }

    @Test
    fun `takes passwords of 15 and 128 letters outside the basic plane, each held as two units, and refuses 14 and 129`() {
        // Arrange
        val ada = added("Ada Example", ADA)
        val bob = added("Bob Example", BOB)

        // Act
        val answers =
            listOf(ada to 14, ada to 129, ada to 15, bob to 128).map { (account, letters) ->
                passwordGiven(account.secret, WIDE_LETTER.repeat(letters)).status
            }

        // Assert
        assertEquals(listOf(400, 400, 204, 204), answers)
        assertEquals(200, offered(BOB, WIDE_LETTER.repeat(128)).status)
    }

    @Test
    fun `counts and compares a password in Unicode's composed form, whichever form it was typed in`() {
        // Arrange
        val ada = added("Ada Example", ADA)
        val fourteenLettersInTwentyEight = "e\u0301".repeat(14)
        val accented = "e\u0301-$A_PASSWORD"

        // Act
        val answers = listOf(fourteenLettersInTwentyEight, accented).map { passwordGiven(ada.secret, it).status }

        // Assert
        assertEquals(listOf(400, 204), answers)
        assertEquals(200, offered(ADA, "\u00e9-$A_PASSWORD").status)
    }

    @Test
    fun `refuses a commonly used password with 400, in whatever case its letters are written, changing nothing`() {
        // Arrange
        val ada = added("Ada Example", ADA)
        val common = listOf("123456789012345", "passwordpassword", "PasswordPassword", "qwertyuiopasdfghjklzxcvbnm")
        val before = kept()

        // Act
        val answers = common.map { passwordGiven(ada.secret, it) }

        // Assert
        assertEquals(List(4) { 400 to COMMON }, answers.map(::reasonOf))
        assertEquals(before, kept())
    }

    @Test
    fun `refuses the account's email address and its name as a password with 400, in whatever case the letters are written, changing nothing`() {
        // Arrange
        val ada = added("Ada Example Lovelace", ADA)
        val before = kept()

        // Act
        val answers = listOf(ADA, "ADA@Example.com", "Ada Example Lovelace", "ada example LOVELACE").map { passwordGiven(ada.secret, it) }

        // Assert
        assertEquals(List(4) { 400 to WHO_THEY_ARE }, answers.map(::reasonOf))
        assertEquals(before, kept())
    }

    @Test
    fun `refuses a setup link that was used, was replaced, is older than 72 hours or never existed with 404 in the same words, changing nothing`() {
        // Arrange
        val old = added("Old Example", "old@example.com").secret
        clock.pass(Duration.ofHours(72).plusMillis(1))
        val used = account("Ada Example", ADA).secret
        val bob = added("Bob Example", BOB)
        newSecret(bob)
        val secrets = listOf(used, bob.secret, old, A_SECRET_NEVER_MADE)
        val before = kept()

        // Act
        val answers = secrets.map { opened(it) } + secrets.map { passwordGiven(it, ANOTHER_PASSWORD) }

        // Assert
        assertEquals(List(8) { 404 to CANNOT_BE_USED }, answers.map(::reasonOf))
        assertEquals(1, answers.map { it.headerNames.sorted() }.toSet().size)
        assertEquals(before, kept())
    }

    @Test
    fun `still takes a setup link that is exactly 72 hours old`() {
        // Arrange
        val ada = added("Ada Example", ADA)
        clock.pass(Duration.ofHours(72))

        // Act
        val answers = listOf(opened(ada.secret), passwordGiven(ada.secret, A_PASSWORD))

        // Assert
        assertEquals(listOf(200, 204), answers.map { it.status })
    }

    @Test
    fun `gives a new setup link for an account that is on, and refuses every earlier one of that account`() {
        // Arrange
        val ada = added("Ada Example", ADA)
        val second = newSecret(ada)
        clock.pass(Duration.ofHours(1))

        // Act
        val answer = sent("/api/accounts/${ada.id}/setup-link", null, administrator())

        // Assert
        assertEquals(200, answer.status)
        val made = json(answer.contentAsString)
        val third = made.required("secret").stringValue()
        assertEquals(json("""{"secret":"$third","expiresAt":"${written(clock.instant() + Duration.ofHours(72))}"}"""), made)
        assertEquals(true, Regex("[A-Za-z0-9_-]{43}").matches(third))
        assertEquals(listOf(404, 404, 200), listOf(ada.secret, second, third).map { opened(it).status })
    }

    @Test
    fun `refuses to make a setup link for an account that is off with 409, making none, until it is on again`() {
        // Arrange
        val ada = added("Ada Example", ADA)
        switched(ada, "off")
        val before = kept()

        // Act
        val answer = sent("/api/accounts/${ada.id}/setup-link", null, administrator())

        // Assert
        assertEquals(409 to "This account is off. Switch it on first. No link was made.", reasonOf(answer))
        assertEquals(before, kept())
        switched(ada, "on")
        assertEquals(200, opened(newSecret(ada)).status)
    }

    @Test
    fun `refuses a setup link made before its account was switched off, while it is off and once it is on again`() {
        // Arrange
        val ada = added("Ada Example", ADA)
        switched(ada, "off")
        val whileOff = listOf(opened(ada.secret), passwordGiven(ada.secret, A_PASSWORD))
        switched(ada, "on")

        // Act
        val onAgain = listOf(opened(ada.secret), passwordGiven(ada.secret, A_PASSWORD))

        // Assert
        assertEquals(List(4) { 404 to CANNOT_BE_USED }, (whileOff + onAgain).map(::reasonOf))
        assertEquals(null, keptOf(ADA, "password_hash"))
    }

    @Test
    fun `refuses the unused setup links an administrator made for others once that administrator is switched off, and leaves those of others`() {
        // Arrange
        val grace = account("Grace Example", AN_ADMINISTRATOR)
        val madeByGrace = signedInWith(AN_ADMINISTRATOR)
        val withTheAccount = added("Ada Example", ADA, madeByGrace).secret
        val bob = added("Bob Example", BOB)
        val answer = sent("/api/accounts/${bob.id}/setup-link", null, madeByGrace)
        val madeLater = json(answer.contentAsString).required("secret").stringValue()
        val byTheKey = added("Cy Example", "cy@example.com").secret
        switched(grace, "off")

        // Act
        val answers = listOf(withTheAccount, madeLater, byTheKey).map { passwordGiven(it, A_PASSWORD) }

        // Assert
        assertEquals(listOf(404 to CANNOT_BE_USED, 404 to CANNOT_BE_USED, 204 to null), answers.map(::reasonOf))
        assertEquals(listOf(null, null), listOf(ADA, BOB).map { keptOf(it, "password_hash") })
    }

    @Test
    fun `leaves a setup link that replaced one of an administrator's own once that administrator is switched off`() {
        // Arrange
        val grace = account("Grace Example", AN_ADMINISTRATOR)
        val ada = added("Ada Example", ADA, signedInWith(AN_ADMINISTRATOR))
        val replaced = newSecret(ada)
        switched(grace, "off")

        // Act
        val answer = passwordGiven(replaced, A_PASSWORD)

        // Assert
        assertEquals(204, answer.status)
    }

    @Test
    fun `ends every sign-in made before when a password is set through a setup link, and takes only the new password from then on`() {
        // Arrange
        val ada = account("Ada Example", ADA)
        val sessions = listOf(signedInWith(ADA), signedInWith(ADA))
        val secret = newSecret(ada)
        val before = sessions.map { call(get("/api/checkouts"), it).status } + offered(ADA, A_PASSWORD).status

        // Act
        val answer = passwordGiven(secret, ANOTHER_PASSWORD)

        // Assert
        assertEquals(listOf(200, 200, 200), before)
        assertEquals(204, answer.status)
        assertEquals(listOf(401, 401), sessions.map { call(get("/api/checkouts"), it).status })
        assertEquals(listOf(401, 200), listOf(A_PASSWORD, ANOTHER_PASSWORD).map { offered(ADA, it).status })
    }
}
