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
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken
import org.springframework.security.core.Authentication
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.security.core.context.SecurityContextImpl
import org.springframework.security.web.authentication.logout.SecurityContextLogoutHandler
import org.springframework.security.web.authentication.session.ChangeSessionIdAuthenticationStrategy
import org.springframework.security.web.authentication.session.CompositeSessionAuthenticationStrategy
import org.springframework.security.web.context.HttpSessionSecurityContextRepository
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
)

/** What anyone is told of signing in here: the way, and who is signed in, if anyone. */
data class SessionView(
    val way: WayIn,
    val caller: CallerView?,
)

/** Opens a session for somebody who signed in, by whichever way. */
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
}

/** Says how people sign in here and who is signed in, exchanges a key for a session, and ends one. */
@RestController
@RequestMapping(SESSION)
@ConditionalOnWebApplication(type = ConditionalOnWebApplication.Type.SERVLET)
class SessionRoutes(
    private val json: JsonMapper,
    private val keyAuthentication: AuthenticationManager,
    private val sessions: OpenedSessions,
    companySignIn: CompanySignIn,
) {
    private val way = if (companySignIn.isSet) WayIn.COMPANY else WayIn.KEYS
    private val signOut = SecurityContextLogoutHandler()

    @GetMapping
    fun session(
        @AuthenticationPrincipal caller: Caller?,
    ): SessionView = SessionView(way, caller?.let { CallerView(it.role, it.name) })

    /** Where company sign-in is set, no key is anybody's: [keyAuthentication] refuses each. */
    @PostMapping(consumes = [MediaType.APPLICATION_JSON_VALUE])
    fun signIn(
        request: HttpServletRequest,
        response: HttpServletResponse,
    ): ResponseEntity<*> {
        val body = json.bodyOf(request, LONGEST_SIGN_IN) ?: return bodyTooLong(LONGEST_SIGN_IN).answer()
        val key =
            textIn(body, "key") ?: return Refusal(HttpStatus.BAD_REQUEST, "Send a JSON object whose \"key\" is a text.").answer()
        val signedIn = keyAuthentication.authenticate(UsernamePasswordAuthenticationToken.unauthenticated(null, key))
        sessions.open(signedIn, request, response)
        return ResponseEntity.ok(SignedIn((signedIn.principal as Caller).role))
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
