package io.github.willcooley.clubhouse.access

import jakarta.servlet.FilterChain
import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import org.springframework.security.core.context.SecurityContextHolder
import org.springframework.security.web.authentication.logout.SecurityContextLogoutHandler
import org.springframework.web.filter.OncePerRequestFilter
import java.time.Clock
import java.time.Duration

/** A sign-in of exactly this age is still taken. */
val SIGN_IN_LIFE: Duration = Duration.ofHours(8)

/**
 * Ends a session whose caller signed in longer ago than [SIGN_IN_LIFE], by whichever way. The request then goes on as
 * nobody's, so every address that needs a caller answers it 401, and so do the session's later requests, whatever the
 * clock says by then.
 */
class SignInAge(
    private val clock: Clock,
) : OncePerRequestFilter() {
    private val signOut = SecurityContextLogoutHandler()

    override fun doFilterInternal(
        request: HttpServletRequest,
        response: HttpServletResponse,
        chain: FilterChain,
    ) {
        val signedIn = SecurityContextHolder.getContext().authentication
        val caller = signedIn?.principal as? Caller
        if (caller != null && clock.instant() > caller.signedInAt + SIGN_IN_LIFE) signOut.logout(request, response, signedIn)
        chain.doFilter(request, response)
    }
}
