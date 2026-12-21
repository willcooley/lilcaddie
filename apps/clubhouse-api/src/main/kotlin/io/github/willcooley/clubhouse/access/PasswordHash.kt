package io.github.willcooley.clubhouse.access

import org.springframework.security.crypto.password.Pbkdf2PasswordEncoder
import org.springframework.security.crypto.password.Pbkdf2PasswordEncoder.SecretKeyFactoryAlgorithm
import org.springframework.stereotype.Component
import java.time.Duration

private const val ROUNDS = 600_000
private const val SALT_BYTES = 16

/** Nothing secret of the server's own goes into a hash: were it lost, every password would be lost with it. */
private const val NO_PEPPER = ""

/** Stands before each kept hash and names how it was made, so that hashes made another way can stand beside it. */
private const val MADE_BY = "{pbkdf2-sha256-$ROUNDS}"

/** Spring's encoder returns false at once for an empty password; this stands in for one so that the work is done. */
private const val STAND_IN = "-"

private val LONGEST_WAIT: Duration = Duration.ofSeconds(5)

/** How many wait for a turn, beside those that hash. Each holds a thread of the server's. */
private const val MOST_WAITING = 50

/**
 * Makes and compares the slow, salted hashes kept of passwords. At most half the processors do so at once, so that
 * the server goes on answering everything else. Both functions wait up to [LONGEST_WAIT] for a turn, then throw
 * [NoTurnToHash]; where [MOST_WAITING] wait already, they throw it at once. Call neither within a transaction, or while
 * holding a connection to the database in another way: those who wait would keep the connections from everyone else.
 */
@Component
class PasswordHash {
    private val encoder =
        Pbkdf2PasswordEncoder(NO_PEPPER, SALT_BYTES, ROUNDS, SecretKeyFactoryAlgorithm.PBKDF2WithHmacSHA256)

    private val turns = Turns(maxOf(1, Runtime.getRuntime().availableProcessors() / 2), MOST_WAITING, LONGEST_WAIT)

    private val madeUp = hashOf(randomText())

    /** What to keep of `password`. */
    fun hashOf(password: String): String = turns.inTurn { MADE_BY + encoder.encode(composed(password)) }

    /**
     * Whether `kept` was made of `password`. Null, where there is no hash to compare with, and the empty password are
     * never a match, and take the same work, so that the time taken does not tell them apart.
     */
    fun matches(
        password: String,
        kept: String?,
    ): Boolean {
        val compared = kept ?: madeUp
        check(compared.startsWith(MADE_BY)) {
            "A kept password hash does not begin with $MADE_BY, so this version of the server cannot compare it. " +
                "Run the version that made it, or give the person a new setup link."
        }
        val text = composed(password).ifEmpty { STAND_IN }
        val same = turns.inTurn { encoder.matches(text, compared.removePrefix(MADE_BY)) }
        return same && kept != null && password.isNotEmpty()
    }
}
