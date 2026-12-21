package io.github.willcooley.clubhouse.access

import com.fasterxml.jackson.annotation.JsonValue
import io.github.willcooley.clubhouse.http.Refusal
import io.github.willcooley.clubhouse.http.bodyOf
import io.github.willcooley.clubhouse.http.bodyTooLong
import io.github.willcooley.clubhouse.json.textIn
import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication
import org.springframework.http.HttpStatus
import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity
import org.springframework.security.authentication.AuthenticationManager
import org.springframework.security.authentication.BadCredentialsException
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken
import org.springframework.security.core.Authentication
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.security.core.context.SecurityContextImpl
import org.springframework.security.web.authentication.logout.SecurityContextLogoutHandler
import org.springframework.security.web.authentication.session.ChangeSessionIdAuthenticationStrategy
import org.springframework.security.web.authentication.session.CompositeSessionAuthenticationStrategy
import org.springframework.security.web.context.HttpSessionSecurityContextRepository
import org.springframework.security.web.context.HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY
import org.springframework.security.web.csrf.CsrfAuthenticationStrategy
import org.springframework.security.web.csrf.CsrfTokenRepository
import org.springframework.security.web.csrf.CsrfTokenRequestAttributeHandler
import org.springframework.stereotype.Component
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import tools.jackson.databind.json.JsonMapper

const val SESSION = "/api/session"

private const val LONGEST_SIGN_IN = 4 * 1024

private val NO_KEY = Refusal(HttpStatus.BAD_REQUEST, "Send a JSON object whose \"key\" is a text.")

private val NO_EMAIL_AND_PASSWORD =
    Refusal(HttpStatus.BAD_REQUEST, "Send a JSON object whose \"email\" and \"password\" are texts.")

/** What somebody who signed in is told. */
data class SignedIn(
    val role: Role,
)

/** The way of signing in a server offers, by the name the page knows it under. */
enum class WayIn(
    @get:JsonValue val label: String,
) {
    COMPANY("company"),
    KEYS("keys"),
}

/** Who a session belongs to, as the page shows them. A key has no name. */
data class CallerView(
    val role: Role,
    val name: String?,
    /** Whether they signed in with an account this server keeps, whose password they can change. */
    val account: Boolean,
)

/** What anyone is told of signing in here: the way, and who is signed in, if anyone. */
data class SessionView(
    val way: WayIn,
    val caller: CallerView?,
)

/** Opens a session for somebody who signed in, by whichever way, and renews one. */
@Component
@ConditionalOnWebApplication(type = ConditionalOnWebApplication.Type.SERVLET)
class OpenedSessions(
    csrfTokens: CsrfTokenRepository,
) {
    private val sessions = HttpSessionSecurityContextRepository()

    /** Neither a session id nor a page's token known before signing in is any use after it. */
    private val renewal =
        CompositeSessionAuthenticationStrategy(
            listOf(
                ChangeSessionIdAuthenticationStrategy(),
                CsrfAuthenticationStrategy(csrfTokens).apply { setRequestHandler(sendingTheTokenAtOnce()) },
            ),
        )

    fun open(
        signedIn: Authentication,
        request: HttpServletRequest,
        response: HttpServletResponse,
    ) {
        renewal.onAuthentication(signedIn, request, response)
        sessions.saveContext(SecurityContextImpl(signedIn), request, response)
    }

    /** Has the session of the request go on as `signedIn`'s. Where it has ended, by signing out, nobody is signed in. */
    fun renew(
        signedIn: Authentication,
        request: HttpServletRequest,
        response: HttpServletResponse,
    ) {
        val session = request.getSession(false) ?: return
        try {
            renewal.onAuthentication(signedIn, request, response)
            // Into this very session: the request would open another where this one ended just now.
            session.setAttribute(SPRING_SECURITY_CONTEXT_KEY, SecurityContextImpl(signedIn))
        } catch (_: IllegalStateException) {
            // What a session that has ended answers to both. It stays ended, which is what the person asked for.
        }
    }
}

/** Says how people sign in here and who is signed in, exchanges a key or a password for a session, and ends one. */
@RestController
@RequestMapping(SESSION)
@ConditionalOnWebApplication(type = ConditionalOnWebApplication.Type.SERVLET)
class SessionRoutes(
    private val json: JsonMapper,
    private val keyAuthentication: AuthenticationManager,
    private val sessions: OpenedSessions,
    private val attempts: SignInAttempts,
    private val accounts: AccountStore,
    private val passwords: PasswordHash,
    private val administrators: Administrators,
    companySignIn: CompanySignIn,
) {
    private val way = if (companySignIn.isSet) WayIn.COMPANY else WayIn.KEYS
    private val signOut = SecurityContextLogoutHandler()

    @GetMapping
    fun session(
        @AuthenticationPrincipal caller: Caller?,
    ): SessionView = SessionView(way, caller?.let { CallerView(it.role, it.name, it.account != null) })

    /** Takes a "key", or an "email" and a "password". */
    @PostMapping(consumes = [MediaType.APPLICATION_JSON_VALUE])
    fun signIn(
        request: HttpServletRequest,
        response: HttpServletResponse,
    ): ResponseEntity<*> {
        val body = json.bodyOf(request, LONGEST_SIGN_IN) ?: return bodyTooLong(LONGEST_SIGN_IN).answer()
        val key = textIn(body, "key")
        if (key != null) return answer(request, response, Offer.KEY) { signedInWith(key) }
        if (!body.has("email") && !body.has("password")) return NO_KEY.answer()
        val given = textIn(body, "email") ?: return NO_EMAIL_AND_PASSWORD.answer()
        val password = textIn(body, "password") ?: return NO_EMAIL_AND_PASSWORD.answer()
        val email = emailAddressIn(given)
        return answer(request, response, Offer.PASSWORD, email) { signedInWith(email, password) }
    }

    /** Opens the session `signedIn` gives. Where company sign-in is set, no key or password is anybody's, and none counts. */
    private fun answer(
        request: HttpServletRequest,
        response: HttpServletResponse,
        offer: Offer,
        email: String? = null,
        signedIn: () -> Authentication?,
    ): ResponseEntity<*> {
        if (way == WayIn.COMPANY) return NOBODY_SIGNED_IN
        return attempts.answer(request, offer, email) {
            signedIn()?.let {
                sessions.open(it, request, response)
                ResponseEntity.ok(SignedIn((it.principal as Caller).role))
            }
        }
    }

    private fun signedInWith(key: String): Authentication? =
        try {
            keyAuthentication.authenticate(UsernamePasswordAuthenticationToken.unauthenticated(null, key))
        } catch (_: BadCredentialsException) {
            null
        }

    /** Null where nobody is signed in, always after comparing a password: the time taken does not tell why. */
    private fun signedInWith(
        email: String?,
        password: String,
    ): Authentication? {
        val kept = email?.let(accounts::findByEmail)
        val isRight = passwords.matches(password, kept?.passwordHash)
        if (kept == null || !isRight) return null
        val signIn = accounts.signedIn(kept) ?: return null
        val account = CallerAccount(kept.id, signIn.signInsEnded)
        return sessionOf(Caller(administrators.roleOf(kept.email), signIn.signedInAt, kept.email, kept.name, account))
    }

    @DeleteMapping
    fun signOut(
        request: HttpServletRequest,
        response: HttpServletResponse,
        signedIn: Authentication,
    ): ResponseEntity<Void> {
        signOut.logout(request, response, signedIn)
        return ResponseEntity.noContent().build()
    }
}

/** Without a name to keep it under, the handler makes the token now and not when it is first read. */
private fun sendingTheTokenAtOnce() = CsrfTokenRequestAttributeHandler().apply { setCsrfRequestAttributeName(null) }
