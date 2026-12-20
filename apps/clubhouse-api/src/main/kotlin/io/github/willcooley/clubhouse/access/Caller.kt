package io.github.willcooley.clubhouse.access

import org.springframework.security.authentication.UsernamePasswordAuthenticationToken
import org.springframework.security.core.Authentication
import org.springframework.security.core.authority.SimpleGrantedAuthority
import java.io.Serializable
import java.time.Instant

/**
 * Who a session belongs to, as its principal: what they may do and when they signed in, and for a person who signed in
 * with a company account their email address, in lower case, and their name. A key's session names nobody.
 */
data class Caller(
    val role: Role,
    val signedInAt: Instant,
    val email: String? = null,
    val name: String? = null,
) : Serializable {
    init {
        require(role != Role.MEMBER || email != null) { "A member is a person, who has an email address." }
    }

    /** The email address lookups are limited to: a member's; null for an administrator or a key, who see everything. */
    val seenBy: String? get() = if (role == Role.MEMBER) email else null

    /** Who this is in the record of use: the email address, or "the reader's key" / "the administrator's key". */
    val who: String get() = email ?: "the ${role.label}'s key"
}

/** What a session holds once `caller` signed in, by whichever way. */
fun sessionOf(caller: Caller): Authentication =
    UsernamePasswordAuthenticationToken.authenticated(caller, null, listOf(SimpleGrantedAuthority(caller.role.name)))
