package io.github.willcooley.clubhouse.access

import io.github.willcooley.clubhouse.testing.ADA
import io.github.willcooley.clubhouse.testing.ADMINISTRATOR
import io.github.willcooley.clubhouse.testing.ANOTHER_PASSWORD
import io.github.willcooley.clubhouse.testing.A_PASSWORD
import io.github.willcooley.clubhouse.testing.AccountServerTest
import io.github.willcooley.clubhouse.testing.MADE_FOR_A_TEST
import io.github.willcooley.clubhouse.testing.READER
import io.github.willcooley.clubhouse.testing.WRONG_PASSWORD
import io.github.willcooley.clubhouse.testing.plainJson
import io.github.willcooley.clubhouse.testing.reasonOf
import jakarta.servlet.http.Cookie
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Test
import org.springframework.http.MediaType
import org.springframework.mock.web.MockHttpServletResponse
import org.springframework.mock.web.MockHttpSession
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import java.time.Duration

/** The cookie the page reads its token from. */
private const val PAGE_TOKEN = "XSRF-TOKEN"

/** A person who is signed in with an account changing its password. */
class ChangingPasswordTest : AccountServerTest() {
    /** Sends [body] from a browser that holds the id of [session], and [token] as the page's. */
    private fun sentHolding(
        token: String,
        path: String,
        body: Map<String, Any?>,
        session: MockHttpSession,
    ): MockHttpServletResponse {
        val request = post(path).contentType(MediaType.APPLICATION_JSON).content(plainJson(body)).cookie(Cookie(PAGE_TOKEN, token))
        request.with {
            it.requestedSessionId = session.id
            it
        }
        return call(request, session)
    }

    /** The page's token a browser is given by this answer; null where it leaves the browser the one it had. */
    private fun tokenGivenBy(answer: MockHttpServletResponse): String? = answer.cookies.lastOrNull { it.name == PAGE_TOKEN }?.value

    @Test
    fun `accepts only the new password once a person changed theirs, and ends every sign-in of the account but the one at hand`() {
        // Arrange
        account("Ada Example", ADA)
        val session = signedInWith(ADA)
        val others = listOf(signedInWith(ADA), signedInWith(ADA))

        // Act
        val answer = changed(session, present = A_PASSWORD, password = ANOTHER_PASSWORD)

        // Assert
        assertEquals(204 to "", answer.status to answer.contentAsString)
        assertEquals(listOf(200, 401, 401), (listOf(session) + others).map { call(get("/api/checkouts"), it).status })
        assertEquals(listOf(401, 200), listOf(A_PASSWORD, ANOTHER_PASSWORD).map { offered(ADA, it).status })
    }

    @Test
    fun `refuses a change with 403 where the present password given is wrong, changing nothing and ending no sign-in`() {
        // Arrange
        account("Ada Example", ADA)
        val sessions = listOf(signedInWith(ADA), signedInWith(ADA))
        val before = kept()

        // Act
        val answer = changed(sessions[0], present = WRONG_PASSWORD, password = ANOTHER_PASSWORD)

        // Assert
        assertEquals(403 to "The present password is not right. Nothing was changed.", reasonOf(answer))
        assertEquals(before, kept())
        assertEquals(listOf(200, 200), sessions.map { call(get("/api/checkouts"), it).status })
    }

    @Test
    fun `refuses a new password a setup link would refuse with 400, naming the rule it breaks and changing nothing`() {
        // Arrange
        account("Ada Example", ADA)
        val session = signedInWith(ADA)
        val passwords = listOf(MADE_FOR_A_TEST.dropLast(1), MADE_FOR_A_TEST.padEnd(129, 'x'), "123456789012345", "ADA@example.com")
        val before = kept()

        // Act
        val answers = passwords.map { changed(session, present = A_PASSWORD, password = it) }

        // Assert
        assertEquals(
            listOf(
                400 to "A password has 15 to 128 characters. Nothing was changed.",
                400 to "A password has 15 to 128 characters. Nothing was changed.",
                400 to "This password is commonly used, so it is easy to guess. Choose another. Nothing was changed.",
                400 to "A password cannot be your email address or your name. Choose another. Nothing was changed.",
            ),
            answers.map(::reasonOf),
        )
        assertEquals(before, kept())
        assertEquals(200, call(get("/api/checkouts"), session).status)
    }

    @Test
    fun `refuses somebody signed in with a key with 403, and nobody with 401, changing nothing`() {
        // Arrange
        account("Ada Example", ADA)
        val callers = listOf(signedIn(READER), signedIn(ADMINISTRATOR), null)
        val before = kept()

        // Act
        val answers = callers.map { changed(it, present = A_PASSWORD, password = ANOTHER_PASSWORD) }

        // Assert
        val noAccount = 403 to "You signed in with no account of this server's, so there is no password to change."
        assertEquals(listOf(noAccount, noAccount, 401 to null), answers.map(::reasonOf))
        assertEquals(before, kept())
    }

    @Test
    fun `refuses a change after 10 wrong present passwords with 429, changing nothing and leaving the person signed in`() {
        // Arrange
        account("Ada Example", ADA)
        val session = signedInWith(ADA)
        val before = kept()
        val wrong = List(10) { changed(session, present = WRONG_PASSWORD, password = ANOTHER_PASSWORD).status }

        // Act
        val answer = changed(session, present = A_PASSWORD, password = ANOTHER_PASSWORD)

        // Assert
        assertEquals(List(10) { 403 }, wrong)
        assertEquals(429 to "Too many wrong tries. Try again in 15 minutes.", reasonOf(answer))
        assertEquals(before, kept())
        assertEquals(200, call(get("/api/checkouts"), session).status)
    }

    @Test
    fun `refuses a sign-in more than 8 hours old with 401, also where the password was changed with it meanwhile`() {
        // Arrange
        account("Ada Example", ADA)
        val session = signedInWith(ADA)
        clock.pass(Duration.ofHours(7))

        // Act
        val answer = changed(session, present = A_PASSWORD, password = ANOTHER_PASSWORD)

        // Assert
        assertEquals(204, answer.status)
        clock.pass(Duration.ofHours(1))
        assertEquals(200, call(get("/api/checkouts"), session).status)
        clock.pass(Duration.ofMillis(1))
        assertEquals(401, call(get("/api/checkouts"), session).status)
    }

    @Test
    fun `gives the session another id and the page another token when a person signs in with a password`() {
        // Arrange
        account("Ada Example", ADA)
        val session = MockHttpSession()
        val idBefore = session.id

        // Act
        val answer = sentHolding(MADE_FOR_A_TEST, "/api/session", mapOf("email" to ADA, "password" to A_PASSWORD), session)

        // Assert
        assertEquals(200, answer.status)
        assertNotEquals(idBefore, session.id)
        assertEquals(false, tokenGivenBy(answer) in listOf(null, "", MADE_FOR_A_TEST))
    }

    @Test
    fun `gives the session another id and the page another token when a person changes their password`() {
        // Arrange
        account("Ada Example", ADA)
        val session = signedInWith(ADA)
        val idBefore = session.id
        val body = mapOf("present" to A_PASSWORD, "password" to ANOTHER_PASSWORD)

        // Act
        val answer = sentHolding(MADE_FOR_A_TEST, "/api/session/password", body, session)

        // Assert
        assertEquals(204, answer.status)
        assertNotEquals(idBefore, session.id)
        assertEquals(false, tokenGivenBy(answer) in listOf(null, "", MADE_FOR_A_TEST))
        assertEquals(200, call(get("/api/checkouts"), session).status)
    }

    @Test
    fun `refuses a setup link made before the person changed their password with 404, and keeps nothing of it`() {
        // Arrange
        val ada = account("Ada Example", ADA)
        val session = signedInWith(ADA)
        val secret = newSecret(ada)

        // Act
        val answer = changed(session, present = A_PASSWORD, password = ANOTHER_PASSWORD)

        // Assert
        assertEquals(204, answer.status)
        val refused = 404 to "This link cannot be used. Ask an administrator for a new one."
        assertEquals(listOf(refused, refused), listOf(opened(secret), passwordGiven(secret, A_PASSWORD)).map(::reasonOf))
        assertEquals(listOf(null, null), listOf("setup_hash", "setup_made_at").map { keptOf(ADA, it) })
        assertEquals(200, offered(ADA, ANOTHER_PASSWORD).status)
    }
}
