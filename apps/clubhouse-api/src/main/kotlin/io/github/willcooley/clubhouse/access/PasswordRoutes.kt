package io.github.willcooley.clubhouse.access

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
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RestController
import tools.jackson.databind.json.JsonMapper

const val OPEN_SETUP_LINK = "/api/setup-links/opening"
const val SET_PASSWORD = "/api/setup-links/password"
const val CHANGE_PASSWORD = "$SESSION/password"

private val NO_SECRET = Refusal(HttpStatus.BAD_REQUEST, "Send a JSON object whose \"secret\" is a text.")

private val NO_SECRET_AND_PASSWORD =
    Refusal(HttpStatus.BAD_REQUEST, "Send a JSON object whose \"secret\" and \"password\" are texts. Nothing was changed.")

private val NO_PRESENT_AND_PASSWORD =
    Refusal(HttpStatus.BAD_REQUEST, "Send a JSON object whose \"present\" and \"password\" are texts. Nothing was changed.")

private val NO_ACCOUNT =
    Refusal(HttpStatus.FORBIDDEN, "You signed in with no account of this server's, so there is no password to change.")

/**
 * Opens a setup link and sets a password by it, for anyone who holds its secret, and changes the password of a person
 * signed in with an account. The secret comes in a body alone: an address may be logged on its way.
 */
@RestController
@ConditionalOnWebApplication(type = ConditionalOnWebApplication.Type.SERVLET)
class PasswordRoutes(
    private val json: JsonMapper,
    private val attempts: SignInAttempts,
    private val accounts: AccountStore,
    private val rules: PasswordRules,
    private val passwords: PasswordHash,
    private val sessions: OpenedSessions,
) {
    @PostMapping(OPEN_SETUP_LINK, consumes = [MediaType.APPLICATION_JSON_VALUE])
    fun openSetupLink(request: HttpServletRequest): ResponseEntity<*> {
        val body = json.bodyOf(request) ?: return bodyTooLong().answer()
        val secret = textIn(body, "secret") ?: return NO_SECRET.answer()
        return attempts.answer(request, Offer.SETUP_LINK) { accounts.ownerOfSetupLink(secret)?.let { ResponseEntity.ok(it) } }
    }

    @PostMapping(SET_PASSWORD, consumes = [MediaType.APPLICATION_JSON_VALUE])
    fun setPassword(request: HttpServletRequest): ResponseEntity<*> {
        val body = json.bodyOf(request) ?: return bodyTooLong().answer()
        val secret = textIn(body, "secret") ?: return NO_SECRET_AND_PASSWORD.answer()
        val password = textIn(body, "password") ?: return NO_SECRET_AND_PASSWORD.answer()
        return attempts.answer(request, Offer.SETUP_LINK) {
            val owner = accounts.ownerOfSetupLink(secret) ?: return@answer null
            rules.refusalOf(password, owner.email, owner.name)?.let { return@answer it.answer() }
            if (accounts.setPassword(secret, passwords.hashOf(password))) ResponseEntity.noContent().build<Any>() else null
        }
    }

    /** The session at hand goes on, as old as it is, unless it was signed out meanwhile; every other one of the account ends. */
    @PostMapping(CHANGE_PASSWORD, consumes = [MediaType.APPLICATION_JSON_VALUE])
    fun changePassword(
        @AuthenticationPrincipal caller: Caller,
        request: HttpServletRequest,
        response: HttpServletResponse,
    ): ResponseEntity<*> {
        val account = caller.account ?: return NO_ACCOUNT.answer()
        val body = json.bodyOf(request) ?: return bodyTooLong().answer()
        val present = textIn(body, "present") ?: return NO_PRESENT_AND_PASSWORD.answer()
        val password = textIn(body, "password") ?: return NO_PRESENT_AND_PASSWORD.answer()
        return attempts.answer(request, Offer.PRESENT_PASSWORD, caller.email, caller.who) {
            // Where the account's sign-ins were ended while this request was under way, it is nobody's by now.
            val kept =
                accounts.find(account.id)?.takeIf { it.signInsEnded == account.signInsEnded } ?: return@answer NOBODY_SIGNED_IN
            if (!passwords.matches(present, kept.passwordHash)) return@answer null
            rules.refusalOf(password, kept.email, kept.name)?.let { return@answer it.answer() }
            val signInsEnded = accounts.changePassword(kept, passwords.hashOf(password)) ?: return@answer NOBODY_SIGNED_IN
            sessions.renew(sessionOf(caller.copy(account = account.copy(signInsEnded = signInsEnded))), request, response)
            ResponseEntity.noContent().build<Any>()
        }
    }
}
