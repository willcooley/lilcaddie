package io.github.willcooley.clubhouse.access

import io.github.willcooley.clubhouse.testing.ADA
import io.github.willcooley.clubhouse.testing.ANOTHER_PASSWORD
import io.github.willcooley.clubhouse.testing.A_PASSWORD
import io.github.willcooley.clubhouse.testing.CompanyServerTest
import io.github.willcooley.clubhouse.testing.MADE_FOR_A_TEST
import io.github.willcooley.clubhouse.testing.WRONG_PASSWORD
import io.github.willcooley.clubhouse.testing.reasonOf
import io.github.willcooley.clubhouse.testing.sha256
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.http.MediaType
import org.springframework.mock.web.MockHttpServletResponse
import org.springframework.mock.web.MockHttpSession
import org.springframework.security.crypto.password.Pbkdf2PasswordEncoder
import org.springframework.security.crypto.password.Pbkdf2PasswordEncoder.SecretKeyFactoryAlgorithm.PBKDF2WithHmacSHA256
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post

/** The secret of the setup link of the account these tests hold, of the length of one. */
private val A_SECRET = "setup-link-$MADE_FOR_A_TEST".padEnd(43, '-')

private val NO_ACCOUNTS_HERE: Pair<Int, String?> =
    404 to "This server has no accounts of its own: people sign in with their company account."

/** A server where company sign-in is set, whose storage still holds an account, as from before it was set. */
class PasswordWithCompanySignInTest : CompanyServerTest() {
    /** Holds the account of [ADA], on, with [A_PASSWORD] and a setup link made now. */
    private fun holdAnAccount() {
        database
            .sql(
                """
                insert into accounts
                  (id, email, name, is_on, password_hash, sign_ins_ended, setup_hash, setup_made_at, setup_made_by, added_at)
                values
                  ('a_ada', :email, 'Ada Example', true, :hash, 0, :setup, cast(:now as timestamptz), 'the administrator''s key',
                    cast(:now as timestamptz))
                """.trimIndent(),
            ).param("email", ADA)
            .param("hash", "{pbkdf2-sha256-600000}" + Pbkdf2PasswordEncoder("", 16, 600_000, PBKDF2WithHmacSHA256).encode(A_PASSWORD))
            .param("setup", sha256(A_SECRET.toByteArray()))
            .param("now", clock.instant().toString())
            .update()
    }

    private fun kept(): List<String> =
        database.sql("select row_to_json(accounts)::text from accounts").query { row, _ -> row.getString(1).orEmpty() }.list()

    /** The record of use, oldest first: who and kind of each row. */
    private fun recorded(): List<List<String?>> =
        database.sql("select who, kind from use_record order by id").query { row, _ -> (1..2).map(row::getString) }.list()

    /** What [session] is answered at each address for accounts: to list, add, make a setup link, switch off and on. */
    private fun atTheAccounts(session: MockHttpSession?): List<MockHttpServletResponse> =
        listOf(
            call(get("/api/accounts"), session),
            sent("/api/accounts", """{"name":"Bob Example","email":"bob@example.com"}""", session),
        ) + listOf("setup-link", "off", "on").map { call(post("/api/accounts/a_ada/$it"), session) }

    private fun atTheSetupLinks(
        session: MockHttpSession?,
        secret: String = A_SECRET,
    ): List<MockHttpServletResponse> =
        listOf(
            sent("/api/setup-links/opening", """{"secret":"$secret"}""", session),
            sent("/api/setup-links/password", """{"secret":"$secret","password":"$ANOTHER_PASSWORD"}""", session),
        )

    private fun changing(
        session: MockHttpSession?,
        present: String = A_PASSWORD,
    ): MockHttpServletResponse = sent("/api/session/password", """{"present":"$present","password":"$ANOTHER_PASSWORD"}""", session)

    @Test
    fun `refuses the email address and password of an account with 401, signing nobody in`() {
        // Arrange
        holdAnAccount()
        val attempt = post("/api/session").contentType(MediaType.APPLICATION_JSON).content("""{"email":"$ADA","password":"$A_PASSWORD"}""")

        // Act
        val result = mvc.perform(attempt.with(csrf())).andReturn()

        // Assert
        assertEquals(401 to "", result.response.status to result.response.contentAsString)
        assertEquals(401, call(get("/api/checkouts"), result.request.getSession(true) as MockHttpSession).status)
    }

    @Test
    fun `answers an administrator 404 at each address for accounts, a member 403 and nobody 401, changing nothing`() {
        // Arrange
        holdAnAccount()
        val callers = listOf(administrator(), signedInAs(ADA), null)
        val before = kept()
        database.sql("delete from use_record").update()

        // Act
        val answers = callers.map { caller -> atTheAccounts(caller).map(::reasonOf) }

        // Assert
        val notAllowed = 403 to "You are signed in, but may not do this."
        assertEquals(listOf(List(5) { NO_ACCOUNTS_HERE }, List(5) { notAllowed }, List(5) { 401 to null }), answers)
        assertEquals(before, kept())
        assertEquals(List(5) { listOf<String?>("ada@example.com", "refused") }, recorded())
    }

    @Test
    fun `answers anyone 404 at the addresses for setup links, also for a link that would work without company sign-in, changing nothing`() {
        // Arrange
        holdAnAccount()
        val callers = listOf(null, signedInAs(ADA), administrator())
        val before = kept()
        database.sql("delete from use_record").update()

        // Act
        val answers = callers.flatMap { atTheSetupLinks(it) }

        // Assert
        assertEquals(List(6) { NO_ACCOUNTS_HERE }, answers.map(::reasonOf))
        assertEquals(before, kept())
        assertEquals(emptyList<List<String?>>(), recorded())
    }

    @Test
    fun `answers whoever is signed in 404 where they ask to change a password, and nobody 401, changing nothing`() {
        // Arrange
        holdAnAccount()
        val callers = listOf(signedInAs(ADA), administrator(), null)
        val before = kept()
        database.sql("delete from use_record").update()

        // Act
        val answers = callers.map { changing(it) }

        // Assert
        assertEquals(listOf(NO_ACCOUNTS_HERE, NO_ACCOUNTS_HERE, 401 to null), answers.map(::reasonOf))
        assertEquals(before, kept())
        assertEquals(emptyList<List<String?>>(), recorded())
    }

    @Test
    fun `counts no attempt at a setup link or a password - after 31 of each the next is answered 404 as before, and people sign in`() {
        // Arrange
        val ada = signedInAs(ADA)
        val first = List(31) { atTheSetupLinks(null, "never-made") + changing(ada, present = WRONG_PASSWORD) }.flatten()

        // Act
        val next = atTheSetupLinks(null) + changing(ada)

        // Assert
        assertEquals(List(93) { NO_ACCOUNTS_HERE }, first.map(::reasonOf))
        assertEquals(List(3) { NO_ACCOUNTS_HERE }, next.map(::reasonOf))
        assertEquals(200, call(get("/api/checkouts"), signedInAs(ADA)).status)
    }
}
