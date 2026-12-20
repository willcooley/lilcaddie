package io.github.willcooley.clubhouse.access

import jakarta.servlet.http.Cookie
import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import org.springframework.security.oauth2.client.web.AuthorizationRequestRepository
import org.springframework.security.oauth2.core.endpoint.OAuth2AuthorizationRequest
import java.time.Clock
import java.time.Duration
import java.time.Instant

/** Where the identity provider sends a person back to, before the name of the registration. */
const val RETURNS_OF_SIGN_INS = "/login/oauth2/code"

private const val SIGN_INS_KEPT = 10_000

/** A sign-in begun exactly this long ago can still be returned to. */
private val KEPT_FOR: Duration = Duration.ofMinutes(5)

/** Longer than a sign-in is kept, so that a return that comes too late still names the sign-in it answers. */
private val COOKIE_KEPT_FOR: Duration = Duration.ofHours(1)

private const val HANDLE_COOKIE = "clubhouse-sign-in"
private const val HANDLE_BYTES = 32

/** A handle as it is written: its bytes in base64url, without padding. */
private const val HANDLE_LENGTH = (HANDLE_BYTES * 8 + 5) / 6

/** What a request carries once a sign-in was taken for it. */
private val TAKEN = "${PendingSignIns::class.java.name}.taken"

private class Pending(
    val asked: OAuth2AuthorizationRequest,
    val since: Instant,
)

/**
 * The sign-ins under way, between sending a person to the identity provider and their return. Each is found again by
 * a random handle in a cookie of its own, which the browser sends on the provider's return, where it does not send the
 * session's, and keeps for [COOKIE_KEPT_FOR] unless a return takes it sooner. With too many to keep, the one begun
 * longest ago is forgotten.
 */
class PendingSignIns(
    private val clock: Clock,
) : AuthorizationRequestRepository<OAuth2AuthorizationRequest> {
    /** By handle. The sign-in begun last is at the end. */
    private val pending =
        object : LinkedHashMap<String, Pending>() {
            override fun removeEldestEntry(eldest: Map.Entry<String, Pending>): Boolean = size > SIGN_INS_KEPT
        }

    @Synchronized
    override fun loadAuthorizationRequest(request: HttpServletRequest): OAuth2AuthorizationRequest? =
        handleIn(request)?.let { pending[it] }?.let(::stillKept)

    /** Keeps `asked` under a new handle, which the answer carries in its cookie. */
    @Synchronized
    override fun saveAuthorizationRequest(
        asked: OAuth2AuthorizationRequest,
        request: HttpServletRequest,
        response: HttpServletResponse,
    ) {
        val handle = randomText(HANDLE_BYTES)
        pending[handle] = Pending(asked, clock.instant())
        response.carry(handle, COOKIE_KEPT_FOR)
    }

    /**
     * The sign-in the request's cookie names, which is then forgotten, and the cookie with it: a return is taken once.
     * One kept past its time is forgotten too and not given, and the request still [answersOne].
     */
    @Synchronized
    override fun removeAuthorizationRequest(
        request: HttpServletRequest,
        response: HttpServletResponse,
    ): OAuth2AuthorizationRequest? {
        val handle = handleIn(request) ?: return null
        response.carry("", Duration.ZERO)
        val found = pending.remove(handle) ?: return null
        request.setAttribute(TAKEN, true)
        return stillKept(found)
    }

    /**
     * Whether a sign-in begun here was taken for this request, still kept or past its time. It is so for one request
     * of each sign-in begun, and never for one whose cookie names none.
     */
    fun answersOne(request: HttpServletRequest): Boolean = request.getAttribute(TAKEN) == true

    /** A time still to come was written before the clock was set back. */
    private fun stillKept(found: Pending): OAuth2AuthorizationRequest? {
        val age = Duration.between(found.since, clock.instant())
        return found.asked.takeUnless { age.isNegative || age > KEPT_FOR }
    }
}

/** The handle the request's cookie carries, where it is of a handle's length: anything else was not made here. */
private fun handleIn(request: HttpServletRequest): String? =
    request.cookies
        ?.firstOrNull { it.name == HANDLE_COOKIE }
        ?.value
        ?.takeIf { it.length == HANDLE_LENGTH }

/** Script cannot read it, and it goes only to the addresses a person returns to; `lax` lets it come from the provider. */
private fun HttpServletResponse.carry(
    handle: String,
    life: Duration,
) {
    val cookie = Cookie(HANDLE_COOKIE, handle)
    cookie.isHttpOnly = true
    cookie.secure = true
    cookie.path = RETURNS_OF_SIGN_INS
    cookie.maxAge = life.toSeconds().toInt()
    cookie.setAttribute("SameSite", "Lax")
    addCookie(cookie)
}
