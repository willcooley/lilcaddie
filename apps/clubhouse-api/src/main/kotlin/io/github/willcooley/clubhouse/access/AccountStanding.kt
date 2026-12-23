package io.github.willcooley.clubhouse.access

import jakarta.servlet.FilterChain
import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import org.springframework.http.HttpMethod
import org.springframework.security.core.context.SecurityContextHolder
import org.springframework.security.web.authentication.logout.SecurityContextLogoutHandler
import org.springframework.security.web.servlet.util.matcher.PathPatternRequestMatcher
import org.springframework.web.filter.OncePerRequestFilter

/**
 * Lets a request go on as nobody's where its account was switched off, or had its sign-ins ended, since its session was
 * read or opened. Its session is ended only where it asks to sign out: otherwise another request may be renewing it, as
 * a change of password does. Nothing is looked up for a session of a key or a company account.
 */
class AccountStanding(
    private val accounts: AccountStore,
) : OncePerRequestFilter() {
    private val asksToSignOut = PathPatternRequestMatcher.withDefaults().matcher(HttpMethod.DELETE, SESSION)
    private val signOut = SecurityContextLogoutHandler()

    override fun doFilterInternal(
        request: HttpServletRequest,
        response: HttpServletResponse,
        chain: FilterChain,
    ) {
        val signedIn = SecurityContextHolder.getContext().authentication
        val account = (signedIn?.principal as? Caller)?.account
        if (account != null && !accounts.isGood(account.id, account.signInsEnded)) {
            if (asksToSignOut.matches(request)) signOut.logout(request, response, signedIn)
            // Cleared, and not emptied: the context itself is the one the session holds.
            SecurityContextHolder.clearContext()
        }
        chain.doFilter(request, response)
    }
}
