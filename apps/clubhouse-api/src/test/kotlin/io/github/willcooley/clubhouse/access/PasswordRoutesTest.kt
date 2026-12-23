package io.github.willcooley.clubhouse.access

import io.github.willcooley.clubhouse.testing.ADA
import io.github.willcooley.clubhouse.testing.ANOTHER_PASSWORD
import io.github.willcooley.clubhouse.testing.A_PASSWORD
import io.github.willcooley.clubhouse.testing.AccountServerTest
import io.github.willcooley.clubhouse.testing.plainJson
import jakarta.servlet.http.Cookie
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.mock.web.MockHttpServletRequest
import org.springframework.mock.web.MockHttpServletResponse
import org.springframework.mock.web.MockHttpSession
import org.springframework.security.core.context.SecurityContext
import org.springframework.security.web.context.HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY

/** The route by itself, called for a person whose sign-in was ended after the filters had let their request through. */
class PasswordRoutesTest : AccountServerTest() {
    @Autowired private lateinit var routes: PasswordRoutes

    private fun callerOf(session: MockHttpSession): Caller =
        (session.getAttribute(SPRING_SECURITY_CONTEXT_KEY) as SecurityContext).authentication?.principal as Caller

    /** A request in [session] to change [A_PASSWORD] to [ANOTHER_PASSWORD]. */
    private fun changeIn(session: MockHttpSession): MockHttpServletRequest =
        MockHttpServletRequest("POST", "/api/session/password").also {
            it.setContent(plainJson(mapOf("present" to A_PASSWORD, "password" to ANOTHER_PASSWORD)).toByteArray())
            it.setSession(session)
            // As a browser names it: only a session named by its request is given another id.
            it.requestedSessionId = session.id
        }

    @Test
    fun `changes the password and opens no session where the person signed out while the change was under way`() {
        // Arrange
        account("Ada Example", ADA)
        val session = signedInWith(ADA)
        val caller = callerOf(session)
        val request = changeIn(session)
        val response = MockHttpServletResponse()
        session.invalidate()

        // Act
        val answer = routes.changePassword(caller, request, response)

        // Assert
        assertEquals(204, answer.statusCode.value())
        assertEquals(null, request.getSession(false), "A session was opened.")
        assertEquals(emptyList<Cookie>(), response.cookies.toList())
        assertEquals(listOf(401, 200), listOf(A_PASSWORD, ANOTHER_PASSWORD).map { offered(ADA, it).status })
    }

    @Test
    fun `leaves nobody signed in where the person signed out in the moment their session was renewed after the change`() {
        // Arrange
        account("Ada Example", ADA)
        val signedIn = signedInWith(ADA)
        val session =
            object : MockHttpSession() {
                override fun changeSessionId(): String = super.changeSessionId().also { invalidate() }
            }
        session.setAttribute(SPRING_SECURITY_CONTEXT_KEY, signedIn.getAttribute(SPRING_SECURITY_CONTEXT_KEY))
        val request = changeIn(session)

        // Act
        val answer = routes.changePassword(callerOf(signedIn), request, MockHttpServletResponse())

        // Assert
        assertEquals(204, answer.statusCode.value())
        assertEquals(true, session.isInvalid)
        assertEquals(null, request.getSession(false)?.getAttribute(SPRING_SECURITY_CONTEXT_KEY), "Somebody is signed in.")
        assertEquals(listOf(401, 200), listOf(A_PASSWORD, ANOTHER_PASSWORD).map { offered(ADA, it).status })
    }

    @Test
    fun `refuses a change with 401 where the person's sign-ins were ended while it was under way, changing and recording nothing`() {
        // Arrange
        val ada = account("Ada Example", ADA)
        val session = signedInWith(ADA)
        val caller = callerOf(session)
        switched(ada, "off")
        switched(ada, "on")
        val before = kept()
        forgetUse()

        // Act
        val answer = routes.changePassword(caller, changeIn(session), MockHttpServletResponse())

        // Assert
        assertEquals(401 to null, answer.statusCode.value() to answer.body)
        assertEquals(before, kept())
        assertEquals(emptyList<List<String?>>(), recorded())
        assertEquals(caller, callerOf(session))
    }
}
