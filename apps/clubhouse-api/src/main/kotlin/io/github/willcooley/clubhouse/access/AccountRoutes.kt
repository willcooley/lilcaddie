package io.github.willcooley.clubhouse.access

import io.github.willcooley.clubhouse.http.Refusal
import io.github.willcooley.clubhouse.http.answerTo
import io.github.willcooley.clubhouse.http.bodyOf
import io.github.willcooley.clubhouse.http.bodyTooLong
import io.github.willcooley.clubhouse.http.charactersOf
import io.github.willcooley.clubhouse.http.nameIn
import io.github.willcooley.clubhouse.json.textIn
import io.github.willcooley.clubhouse.time.WRITTEN_TIME
import jakarta.servlet.http.HttpServletRequest
import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication
import org.springframework.http.HttpStatus
import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import tools.jackson.databind.json.JsonMapper

const val ACCOUNTS = "/api/accounts"

/** In code points, as the storage counts them. */
private const val LONGEST_ACCOUNT_NAME = 100

private val NO_ACCOUNT_NAME =
    Refusal(HttpStatus.BAD_REQUEST, "A name has 1 to $LONGEST_ACCOUNT_NAME characters, and not spaces alone. No account was added.")

private val NO_ACCOUNT_ADDRESS =
    Refusal(HttpStatus.BAD_REQUEST, "That is not an email address of at most $LONGEST_ADDRESS characters. No account was added.")

private val ONES_OWN =
    Refusal(HttpStatus.CONFLICT, "You cannot switch off the account you are signed in with. Nothing was changed.")

/** An account as an administrator is shown it. */
data class AccountView(
    val id: String,
    val name: String,
    val email: String,
    val on: Boolean,
    val passwordSet: Boolean,
    val lastSignedInAt: String?,
    /** Whether it is the one the administrator is signed in with. */
    val own: Boolean,
)

data class AccountList(
    val accounts: List<AccountView>,
)

/** A new account, as the one who added it is told of it. */
data class AccountAdded(
    val id: String,
    val secret: String,
    val expiresAt: String,
)

/** A new setup link, as the one who made it is told of it. */
data class SetupLinkMade(
    val secret: String,
    val expiresAt: String,
)

/** The accounts, for an administrator: the access rules let nobody else reach these addresses. */
@RestController
@RequestMapping(ACCOUNTS)
@ConditionalOnWebApplication(type = ConditionalOnWebApplication.Type.SERVLET)
class AccountRoutes(
    private val accounts: AccountStore,
    private val json: JsonMapper,
) {
    @GetMapping
    fun list(
        @AuthenticationPrincipal caller: Caller,
    ): AccountList = AccountList(accounts.list().map { viewOf(it, caller) })

    @PostMapping(consumes = [MediaType.APPLICATION_JSON_VALUE])
    fun add(
        @AuthenticationPrincipal caller: Caller,
        request: HttpServletRequest,
    ): ResponseEntity<*> {
        val body = json.bodyOf(request) ?: return bodyTooLong().answer()
        val name = textIn(body, "name")?.let(::nameIn)?.takeIf(::isAccountName) ?: return NO_ACCOUNT_NAME.answer()
        val email = textIn(body, "email")?.let(::emailAddressIn) ?: return NO_ACCOUNT_ADDRESS.answer()
        return when (val answer = accounts.add(name, email, caller)) {
            is NoSetupLink -> answer.refusal.answer()
            is SetupLink -> ResponseEntity.ok(AccountAdded(answer.account, answer.secret, WRITTEN_TIME.format(answer.expiresAt)))
        }
    }

    @PostMapping("/{account}/setup-link")
    fun makeSetupLink(
        @AuthenticationPrincipal caller: Caller,
        @PathVariable account: String,
    ): ResponseEntity<*> =
        when (val answer = accounts.makeSetupLink(account, caller)) {
            is NoSetupLink -> answer.refusal.answer()
            is SetupLink -> ResponseEntity.ok(SetupLinkMade(answer.secret, WRITTEN_TIME.format(answer.expiresAt)))
        }

    @PostMapping("/{account}/off")
    fun switchOff(
        @AuthenticationPrincipal caller: Caller,
        @PathVariable account: String,
    ): ResponseEntity<*> = if (isOwn(account, caller)) ONES_OWN.answer() else answerTo(accounts.switchOff(account, caller))

    @PostMapping("/{account}/on")
    fun switchOn(
        @AuthenticationPrincipal caller: Caller,
        @PathVariable account: String,
    ): ResponseEntity<*> = answerTo(accounts.switchOn(account, caller))
}

private fun viewOf(
    account: ListedAccount,
    caller: Caller,
) = AccountView(
    id = account.id,
    name = account.name,
    email = account.email,
    on = account.isOn,
    passwordSet = account.passwordSet,
    lastSignedInAt = account.lastSignedInAt?.let(WRITTEN_TIME::format),
    own = isOwn(account.id, caller),
)

private fun isOwn(
    account: String,
    caller: Caller,
): Boolean = account == caller.account?.id

private fun isAccountName(name: String): Boolean = charactersOf(name) in 1..LONGEST_ACCOUNT_NAME
