package io.github.willcooley.clubhouse.checkout

import io.github.willcooley.clubhouse.access.Caller
import io.github.willcooley.clubhouse.access.Role
import io.github.willcooley.clubhouse.access.isSignedBy
import io.github.willcooley.clubhouse.access.linkMessage
import io.github.willcooley.clubhouse.http.LONGEST_NAME
import io.github.willcooley.clubhouse.http.PAGE_SIZE
import io.github.willcooley.clubhouse.http.Refusal
import io.github.willcooley.clubhouse.http.bodyOf
import io.github.willcooley.clubhouse.http.bodyTooLong
import io.github.willcooley.clubhouse.http.isName
import io.github.willcooley.clubhouse.http.pageOf
import io.github.willcooley.clubhouse.http.serverAddressText
import io.github.willcooley.clubhouse.json.objectIn
import io.github.willcooley.clubhouse.json.textIn
import io.github.willcooley.clubhouse.time.WRITTEN_TIME
import jakarta.servlet.http.HttpServletRequest
import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication
import org.springframework.core.env.ConfigurableEnvironment
import org.springframework.http.HttpStatus
import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.stereotype.Component
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import tools.jackson.databind.json.JsonMapper
import java.util.Base64

/** No name holds a control character, so this one ends the repository's. */
private const val PLACE_SEPARATOR = "\n"

val NO_SUCH_CHECKOUT = Refusal(HttpStatus.NOT_FOUND, "No checkout is held under this id.")

val NO_SUCH_PAGE = Refusal(HttpStatus.BAD_REQUEST, "\"after\" is not what an earlier page gave as \"next\".")

private val CODE_NO_GOOD =
    Refusal(
        HttpStatus.FORBIDDEN,
        "This link code is unknown, was used, or is older than ${CODE_LIFE.toMinutes()} minutes. " +
            "Nothing was linked: ask for a new code.",
    )

private val NO_REPOSITORY =
    Refusal(
        HttpStatus.BAD_REQUEST,
        "Send a JSON object whose \"repository\" is a name of 1 to $LONGEST_NAME characters, none of them a control character.",
    )

private val NO_LINK_MESSAGE =
    Refusal(HttpStatus.BAD_REQUEST, "Send a JSON object with the \"message\" of linking and its \"signature\", both texts.")

private val NOT_SIGNED = Refusal(HttpStatus.FORBIDDEN, "The message of linking is not signed by the key it names.")

/** The server's own address, in the one form a signed message names a server by. */
@Component
class ServerAddress(
    environment: ConfigurableEnvironment,
) {
    val text: String = serverAddressText(environment)
}

/** A link code as the administrator is shown it. */
data class LinkCodeView(
    val code: String,
    val expiresAt: String,
)

data class CheckoutView(
    val id: String,
    val level: String?,
    val lastRecordAt: String?,
    val revoked: Boolean,
)

data class RepositoryView(
    val name: String,
    val checkouts: List<CheckoutView>,
)

data class CheckoutList(
    val role: Role,
    val repositories: List<RepositoryView>,
    val next: String?,
    /** How many projects name a member; null for a caller who sees every checkout, in a project or not. */
    val projects: Int?,
)

@RestController
@ConditionalOnWebApplication(type = ConditionalOnWebApplication.Type.SERVLET)
class CheckoutRoutes(
    private val store: CheckoutStore,
    private val address: ServerAddress,
    private val json: JsonMapper,
) {
    @PostMapping("/api/link-codes", consumes = [MediaType.APPLICATION_JSON_VALUE])
    fun makeCode(request: HttpServletRequest): ResponseEntity<*> {
        val body = json.bodyOf(request) ?: return bodyTooLong().answer()
        val repository = textIn(body, "repository")?.trim()?.takeIf(::isName) ?: return NO_REPOSITORY.answer()
        val made = store.makeCode(repository)
        return ResponseEntity.ok(LinkCodeView(made.code, WRITTEN_TIME.format(made.expiresAt)))
    }

    /** The code is used only once the message is known to be signed, for this server, by the key to be linked. */
    @PostMapping("/api/links")
    fun link(request: HttpServletRequest): ResponseEntity<*> {
        val body = json.bodyOf(request) ?: return bodyTooLong().answer()
        val message = textIn(body, "message") ?: return NO_LINK_MESSAGE.answer()
        val signature = textIn(body, "signature") ?: return NO_LINK_MESSAGE.answer()
        val said = json.objectIn(message)
        val server = textIn(said, "server") ?: return NO_LINK_MESSAGE.answer()
        val code = textIn(said, "code") ?: return NO_LINK_MESSAGE.answer()
        val key = textIn(said, "key") ?: return NO_LINK_MESSAGE.answer()
        if (message != linkMessage(server, code, key) || !isSignedBy(message, signature, key)) return NOT_SIGNED.answer()
        if (server != address.text) {
            val reason = "The message was signed for another server. This one is ${address.text}."
            return Refusal(HttpStatus.FORBIDDEN, reason).answer()
        }
        val linked = store.link(code, key) ?: return CODE_NO_GOOD.answer()
        return ResponseEntity.ok(linked)
    }

    @PostMapping("/api/checkouts/{checkout}/revocation")
    fun revoke(
        @PathVariable checkout: String,
    ): ResponseEntity<*> = if (store.revoke(checkout)) ResponseEntity.noContent().build<Any>() else NO_SUCH_CHECKOUT.answer()

    @GetMapping("/api/checkouts")
    fun list(
        @AuthenticationPrincipal caller: Caller,
        @RequestParam(required = false) after: String?,
    ): ResponseEntity<*> {
        val place = after?.let { placeIn(it) ?: return NO_SUCH_PAGE.answer() }
        val page = pageOf(store.list(place, PAGE_SIZE + 1, caller.seenBy), ::placeText)
        val repositories =
            page.rows
                .groupBy { it.repository }
                .map { (name, checkouts) -> RepositoryView(name, checkouts.map(::viewOf)) }
        return ResponseEntity.ok(CheckoutList(caller.role, repositories, page.next, caller.seenBy?.let(store::projectsOf)))
    }
}

private fun viewOf(checkout: HeldCheckout) =
    CheckoutView(checkout.id, checkout.lastLevel, checkout.lastRecordAt?.let(WRITTEN_TIME::format), checkout.revoked)

private fun placeText(checkout: HeldCheckout): String =
    Base64
        .getUrlEncoder()
        .withoutPadding()
        .encodeToString("${checkout.repository}$PLACE_SEPARATOR${checkout.id}".toByteArray())

private fun placeIn(text: String): CheckoutPlace? {
    val parts =
        try {
            Base64.getUrlDecoder().decode(text).decodeToString().split(PLACE_SEPARATOR)
        } catch (_: IllegalArgumentException) {
            return null
        }
    return if (parts.size == 2 && parts.all(::isName)) CheckoutPlace(parts.first(), parts.last()) else null
}
