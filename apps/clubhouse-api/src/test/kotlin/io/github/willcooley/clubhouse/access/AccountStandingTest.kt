package io.github.willcooley.clubhouse.access

import io.github.willcooley.clubhouse.testing.ADA
import io.github.willcooley.clubhouse.testing.ANOTHER_PASSWORD
import io.github.willcooley.clubhouse.testing.A_PASSWORD
import io.github.willcooley.clubhouse.testing.AccountServerTest
import jakarta.servlet.FilterChain
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.mock.web.MockHttpServletRequest
import org.springframework.mock.web.MockHttpServletResponse
import org.springframework.security.core.Authentication
import org.springframework.security.core.context.SecurityContext
import org.springframework.security.core.context.SecurityContextHolder
import org.springframework.security.core.context.SecurityContextImpl
import org.springframework.security.web.context.HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get

/** The filter by itself, since no whole request can be stopped between reading its session and being judged. */
class AccountStandingTest : AccountServerTest() {
    @Autowired private lateinit var accounts: AccountStore

    @AfterEach
    fun forgetWhoIsSignedIn() {
        SecurityContextHolder.clearContext()
    }

    @Test
    fun `treats a request that began before its person changed their password as nobody's, and leaves them signed in`() {
        // Arrange
        account("Ada Example", ADA)
        val session = signedInWith(ADA)
        val readBefore = checkNotNull((session.getAttribute(SPRING_SECURITY_CONTEXT_KEY) as SecurityContext).authentication)
        val change = changed(session, present = A_PASSWORD, password = ANOTHER_PASSWORD).status
        val request = MockHttpServletRequest("GET", "/api/checkouts").also { it.setSession(session) }
        SecurityContextHolder.setContext(SecurityContextImpl(readBefore))
        val goneOnAs = mutableListOf<Authentication?>()
        val chain = FilterChain { _, _ -> goneOnAs += SecurityContextHolder.getContext().authentication }

        // Act
        AccountStanding(accounts).doFilter(request, MockHttpServletResponse(), chain)

        // Assert
        assertEquals(204, change)
        assertEquals(ADA, (readBefore.principal as Caller).email)
        assertEquals(listOf<Authentication?>(null), goneOnAs)
        assertEquals(false, session.isInvalid, "The session was ended.")
        assertEquals(200, call(get("/api/checkouts"), session).status)
    }

    @Test
    fun `ends the session where the request that began before its person changed their password is a sign-out, which goes on as nobody's`() {
        // Arrange
        account("Ada Example", ADA)
        val session = signedInWith(ADA)
        val readBefore = checkNotNull((session.getAttribute(SPRING_SECURITY_CONTEXT_KEY) as SecurityContext).authentication)
        val change = changed(session, present = A_PASSWORD, password = ANOTHER_PASSWORD).status
        val request = MockHttpServletRequest("DELETE", "/api/session").also { it.setSession(session) }
        SecurityContextHolder.setContext(SecurityContextImpl(readBefore))
        val goneOnAs = mutableListOf<Authentication?>()
        val chain = FilterChain { _, _ -> goneOnAs += SecurityContextHolder.getContext().authentication }

        // Act
        AccountStanding(accounts).doFilter(request, MockHttpServletResponse(), chain)

        // Assert
        assertEquals(204, change)
        assertEquals(listOf<Authentication?>(null), goneOnAs)
        assertEquals(true, session.isInvalid, "The session was left.")
    }

    @Test
    fun `leaves the session where the request that began before is another deletion, or another request to the address of a sign-out`() {
        // Arrange
        account("Ada Example", ADA)
        val session = signedInWith(ADA)
        val readBefore = checkNotNull((session.getAttribute(SPRING_SECURITY_CONTEXT_KEY) as SecurityContext).authentication)
        val change = changed(session, present = A_PASSWORD, password = ANOTHER_PASSWORD).status
        val requests = listOf("DELETE" to "/api/projects/p_1", "GET" to "/api/session", "POST" to "/api/session/password")
        val goneOnAs = mutableListOf<Authentication?>()
        val chain = FilterChain { _, _ -> goneOnAs += SecurityContextHolder.getContext().authentication }

        // Act
        requests.forEach { (method, path) ->
            SecurityContextHolder.setContext(SecurityContextImpl(readBefore))
            val request = MockHttpServletRequest(method, path).also { it.setSession(session) }
            AccountStanding(accounts).doFilter(request, MockHttpServletResponse(), chain)
        }

        // Assert
        assertEquals(204, change)
        assertEquals(listOf<Authentication?>(null, null, null), goneOnAs)
        assertEquals(false, session.isInvalid, "The session was ended.")
        assertEquals(200, call(get("/api/checkouts"), session).status)
    }

    @Test
    fun `answers 401 to signing out with a sign-in that was ended, and ends its session`() {
        // Arrange
        account("Ada Example", ADA)
        val ended = signedInWith(ADA)
        val change = changed(signedInWith(ADA), present = A_PASSWORD, password = ANOTHER_PASSWORD).status

        // Act
        val answer = call(delete("/api/session"), ended)

        // Assert
        assertEquals(204 to 401, change to answer.status)
        assertEquals(true, ended.isInvalid, "The session was left.")
    }
}
