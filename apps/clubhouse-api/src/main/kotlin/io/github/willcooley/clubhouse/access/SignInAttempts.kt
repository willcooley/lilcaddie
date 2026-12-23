package io.github.willcooley.clubhouse.access

import io.github.willcooley.clubhouse.http.ForwardedAddress
import io.github.willcooley.clubhouse.http.NO_CLIENT_ADDRESS
import io.github.willcooley.clubhouse.http.Refusal
import jakarta.servlet.http.HttpServletRequest
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.stereotype.Component
import java.net.Inet6Address
import java.net.InetAddress
import java.time.Clock

private const val WRONG_FOR_AN_EMAIL_ADDRESS = 10
private const val WRONG_FROM_A_NETWORK_ADDRESS = 30

/** Of an IPv6 address, what names the network: a customer is given at least one, with all the addresses in it. */
private const val BYTES_OF_AN_IPV6_NETWORK = 8

/** The answer to a request that is nobody's. It has no body, and so says nothing of why. */
val NOBODY_SIGNED_IN: ResponseEntity<*> = ResponseEntity.status(HttpStatus.UNAUTHORIZED).build<Any>()

/** What an attempt offers, with what the record of use says of a wrong one and what that is answered. */
enum class Offer(
    val why: String,
    val refused: ResponseEntity<*>,
) {
    KEY("a key that is not the server's", NOBODY_SIGNED_IN),
    PASSWORD("an email address and a password that sign nobody in", NOBODY_SIGNED_IN),
    SETUP_LINK(
        "a setup link that cannot be used",
        Refusal(HttpStatus.NOT_FOUND, "This link cannot be used. Ask an administrator for a new one.").answer(),
    ),
    PRESENT_PASSWORD(
        "a present password that is not right",
        Refusal(HttpStatus.FORBIDDEN, "The present password is not right. Nothing was changed.").answer(),
    ),
}

/** A limit on the wrong attempts for each name of one kind, which is called `kind` in the record of use. */
private class NamedLimit(
    kind: String,
    allowed: Int,
    clock: Clock,
) {
    val attempts = AttemptLimit(allowed, clock)
    val begins = "$allowed wrong attempts for this $kind: further ones are refused for ${WRONG_ATTEMPTS_COUNT_FOR.toMinutes()} minutes"
}

/** An attempt as one of the limits counts it. */
private class Counted(
    val limit: NamedLimit,
    val attempt: Attempt,
)

/**
 * What every attempt at a password, a key or a setup link passes through. Before anything is compared it is counted by
 * the network address it comes from, all of one IPv6 network of 64 bits as one, and one at a password by the email address too.
 */
@Component
class SignInAttempts(
    private val forwardedAddress: ForwardedAddress,
    private val useRecord: UseRecord,
    clock: Clock,
) {
    private val byNetworkAddress = NamedLimit("network address", WRONG_FROM_A_NETWORK_ADDRESS, clock)
    private val byEmailAddress = NamedLimit("email address", WRONG_FOR_AN_EMAIL_ADDRESS, clock)

    /**
     * What `compared` answers, or, where it gives null for a wrong attempt, the refusal of what was offered. Only a wrong
     * attempt stays counted, and is recorded as `who`'s. One held off by a limit, or left without a turn to hash, is
     * answered so. `email` is the address a password is for, in lower case.
     */
    fun answer(
        request: HttpServletRequest,
        offer: Offer,
        email: String? = null,
        who: String? = null,
        compared: () -> ResponseEntity<*>?,
    ): ResponseEntity<*> {
        val networkAddress = forwardedAddress.of(request) ?: return NO_CLIENT_ADDRESS.answer()
        // The network address first: one that is held off cannot make the other limit forget email addresses.
        val names = listOfNotNull(byNetworkAddress to networkOf(networkAddress), email?.let { byEmailAddress to it })
        val counted = mutableListOf<Counted>()
        try {
            for ((limit, name) in names) {
                when (val admission = limit.attempts.admit(name)) {
                    is HeldOff -> return tooManyTries(admission.minutes).answer()
                    is Attempt -> counted += Counted(limit, admission)
                }
            }
            compared()?.let { return it }
            keepAsWrong(counted, offer, who)
            return offer.refused
        } catch (_: NoTurnToHash) {
            return BUSY_WITH_SIGN_INS.answer()
        } finally {
            counted.forEach { it.limit.attempts.takeBack(it.attempt) }
        }
    }

    /** Records the attempt too, with a row for each limit it was the one to reach. */
    private fun keepAsWrong(
        counted: List<Counted>,
        offer: Offer,
        who: String?,
    ) {
        val reached = counted.filter { it.limit.attempts.wrong(it.attempt) }
        useRecord.add(who, UseKind.SIGN_IN_REFUSED, offer.why)
        reached.forEach { useRecord.add(who, UseKind.SIGN_IN_REFUSED, it.limit.begins) }
    }
}

/** What the attempts from this IP address are counted by: itself, or the network of an IPv6 address. */
private fun networkOf(address: String): String {
    // The name of this machine's interface may follow an IPv6 address, after a percent sign.
    val literal = InetAddress.ofLiteral(address.substringBefore('%'))
    if (literal !is Inet6Address) return literal.hostAddress
    return literal.address.copyOf(BYTES_OF_AN_IPV6_NETWORK).toHexString()
}

private fun tooManyTries(minutes: Int) =
    Refusal(
        HttpStatus.TOO_MANY_REQUESTS,
        "Too many wrong tries. Try again in $minutes ${if (minutes == 1) "minute" else "minutes"}.",
    )
