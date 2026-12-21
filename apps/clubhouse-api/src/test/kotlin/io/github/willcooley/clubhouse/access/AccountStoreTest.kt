package io.github.willcooley.clubhouse.access

import io.github.willcooley.clubhouse.testing.ADA
import io.github.willcooley.clubhouse.testing.ANOTHER_PASSWORD
import io.github.willcooley.clubhouse.testing.AN_ADMINISTRATOR
import io.github.willcooley.clubhouse.testing.A_PASSWORD
import io.github.willcooley.clubhouse.testing.AccountServerTest
import io.github.willcooley.clubhouse.testing.Added
import io.github.willcooley.clubhouse.testing.BOB
import io.github.willcooley.clubhouse.testing.MADE_FOR_A_TEST
import io.github.willcooley.clubhouse.testing.atOnce
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired

private const val A_THIRD_PASSWORD = "third-password-$MADE_FOR_A_TEST"

/** The second of the addresses in the server's list of administrators. */
private const val ANOTHER_ADMINISTRATOR = "second-admin@example.com"

/** What is written for an account read earlier, where the account was changed while its password was compared. */
class AccountStoreTest : AccountServerTest() {
    @Autowired private lateinit var accounts: AccountStore

    @Autowired private lateinit var passwords: PasswordHash

    /** Ada's account as it was read to compare a password with, before [change] was made to it. */
    private fun readBefore(change: (Added) -> Unit): KeptAccount {
        val ada = account("Ada Example", ADA)
        val read = checkNotNull(accounts.findByEmail(ADA)) { "The account is not there to be read." }
        change(ada)
        return read
    }

    /** An administrator signed in with the account with this address, whose sign-in is good until the account's are ended. */
    private fun administratorOf(email: String): Caller {
        val account = checkNotNull(accounts.findByEmail(email)) { "The account is not there to be read." }
        return Caller(Role.ADMINISTRATOR, clock.instant(), email, account.name, CallerAccount(account.id, account.signInsEnded))
    }

    private fun setByALink(account: Added) {
        val answer = passwordGiven(newSecret(account), ANOTHER_PASSWORD)
        check(answer.status == 204) { "Setting the password answered ${answer.status}." }
    }

    private fun changedByThePerson(account: Added) {
        val answer = changed(signedInWith(account.email), present = A_PASSWORD, password = ANOTHER_PASSWORD)
        check(answer.status == 204) { "Changing the password answered ${answer.status}." }
    }

    private fun switchedOffAndOn(account: Added) {
        switched(account, "off")
        switched(account, "on")
    }

    @Test
    fun `signs nobody in with an account switched off since it was read, changing and recording nothing`() {
        // Arrange
        val read = readBefore { switched(it, "off") }
        val before = kept()
        forgetUse()

        // Act
        val signIn = accounts.signedIn(read)

        // Assert
        assertEquals(null, signIn)
        assertEquals(before to emptyList<List<String?>>(), kept() to recorded())
    }

    @Test
    fun `signs nobody in with an account whose password was set by a link since it was read, changing and recording nothing`() {
        // Arrange
        val read = readBefore(::setByALink)
        val before = kept()
        forgetUse()

        // Act
        val signIn = accounts.signedIn(read)

        // Assert
        assertEquals(null, signIn)
        assertEquals(before to emptyList<List<String?>>(), kept() to recorded())
    }

    /** The account is on again, with the password that was compared: the sign-in is as good as one begun now. */
    @Test
    fun `signs in with an account switched off and on again since it was read, by a sign-in that is good from now on`() {
        // Arrange
        val read = readBefore(::switchedOffAndOn)

        // Act
        val signIn = accounts.signedIn(read)

        // Assert
        assertEquals(1 to 2, read.signInsEnded to signIn?.signInsEnded)
        assertEquals(listOf(false, true), listOf(1, 2).map { accounts.isGood(read.id, it) })
    }

    @Test
    fun `changes no password of an account switched off since it was read, recording nothing`() {
        // Arrange
        val read = readBefore { switched(it, "off") }
        val hash = passwords.hashOf(A_THIRD_PASSWORD)
        val before = kept()
        forgetUse()

        // Act
        val signInsEnded = accounts.changePassword(read, hash)

        // Assert
        assertEquals(null, signInsEnded)
        assertEquals(before to emptyList<List<String?>>(), kept() to recorded())
    }

    @Test
    fun `changes no password that was set by a link since the account was read, recording nothing`() {
        // Arrange
        val read = readBefore(::setByALink)
        val hash = passwords.hashOf(A_THIRD_PASSWORD)
        val before = kept()
        forgetUse()

        // Act
        val signInsEnded = accounts.changePassword(read, hash)

        // Assert
        assertEquals(null, signInsEnded)
        assertEquals(before to emptyList<List<String?>>(), kept() to recorded())
    }

    @Test
    fun `changes no password of an account switched off and on again since it was read, recording nothing`() {
        // Arrange
        val read = readBefore(::switchedOffAndOn)
        val hash = passwords.hashOf(A_THIRD_PASSWORD)
        val before = kept()
        forgetUse()

        // Act
        val signInsEnded = accounts.changePassword(read, hash)

        // Assert
        assertEquals(null, signInsEnded)
        assertEquals(before to emptyList<List<String?>>(), kept() to recorded())
    }

    @Test
    fun `refuses every change to an account with 401 asked for by an administrator who was switched off meanwhile, changing nothing`() {
        // Arrange
        val grace = added("Grace Example", AN_ADMINISTRATOR)
        val ada = added("Ada Example", ADA)
        val bob = added("Bob Example", BOB)
        switched(bob, "off")
        val asking = administratorOf(AN_ADMINISTRATOR)
        switched(grace, "off")
        val before = kept()
        forgetUse()

        // Act
        val refusals =
            listOf(
                (accounts.add("Cy Example", "cy@example.com", asking) as? NoSetupLink)?.refusal,
                (accounts.makeSetupLink(ada.id, asking) as? NoSetupLink)?.refusal,
                accounts.switchOff(ada.id, asking),
                accounts.switchOn(bob.id, asking),
                accounts.switchOn(grace.id, asking),
            )

        // Assert
        assertEquals(List(5) { 401 }, refusals.map { it?.status })
        assertEquals(before to emptyList<List<String?>>(), kept() to recorded())
    }

    @Test
    fun `refuses a setup link with 401 to an administrator who was switched off and on again meanwhile`() {
        // Arrange
        val grace = added("Grace Example", AN_ADMINISTRATOR)
        val ada = added("Ada Example", ADA)
        val asking = administratorOf(AN_ADMINISTRATOR)
        switchedOffAndOn(grace)

        // Act
        val answer = accounts.makeSetupLink(ada.id, asking)

        // Assert
        assertEquals(401, (answer as? NoSetupLink)?.refusal?.status)
    }

    /** Many rounds, since only some of them have both under way in the same moment. */
    @Test
    fun `switches off both of two administrators at once who made setup links for each other`() {
        // Arrange
        val key = Caller(Role.ADMINISTRATOR, clock.instant())
        val both = listOf(added("Grace Example", AN_ADMINISTRATOR), added("Second Example", ANOTHER_ADMINISTRATOR))

        // Act
        val answers =
            List(50) {
                both.forEach { accounts.switchOn(it.id, key) }
                accounts.makeSetupLink(both[1].id, administratorOf(both[0].email))
                accounts.makeSetupLink(both[0].id, administratorOf(both[1].email))
                atOnce(both.map { one -> { runCatching { accounts.switchOff(one.id, key) } } })
            }

        // Assert
        assertEquals(List(50) { List(2) { Result.success(null) } }, answers)
        assertEquals(listOf("false", "false"), both.map { keptOf(it.email, "is_on") })
    }

    @Test
    fun `changes no password that was changed since the account was read, recording nothing`() {
        // Arrange
        val read = readBefore(::changedByThePerson)
        val hash = passwords.hashOf(A_THIRD_PASSWORD)
        val before = kept()
        forgetUse()

        // Act
        val signInsEnded = accounts.changePassword(read, hash)

        // Assert
        assertEquals(null, signInsEnded)
        assertEquals(before to emptyList<List<String?>>(), kept() to recorded())
    }
}
