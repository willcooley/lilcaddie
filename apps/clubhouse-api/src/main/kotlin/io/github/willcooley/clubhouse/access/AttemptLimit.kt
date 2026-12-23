package io.github.willcooley.clubhouse.access

import io.github.willcooley.clubhouse.http.LatestEntries
import java.time.Clock
import java.time.Duration

/** How long a wrong attempt counts, and how long attempts are refused after the one that reached the limit. */
val WRONG_ATTEMPTS_COUNT_FOR: Duration = Duration.ofMinutes(15)

private const val NAMES_REMEMBERED = 10_000
private val MINUTE = Duration.ofMinutes(1).toMillis()

/** Whether an attempt may be compared. */
sealed interface Admission

/** An attempt that may be compared, and is under way until [AttemptLimit.wrong] or [AttemptLimit.takeBack] is told of it. */
class Attempt(
    val name: String,
) : Admission

/** An attempt that may not be compared, and does not count. */
class HeldOff(
    /** After how many whole minutes to try again, rounded up. */
    val minutes: Int,
) : Admission

/** What is remembered of one name. Its two lists together never hold more than the limit allows. */
private class Tries {
    /** When each wrong attempt was found to be wrong, the latest at the end. */
    val wrong = ArrayDeque<Long>()
    val underWay = mutableListOf<Attempt>()
}

/**
 * Counts the wrong attempts made for each name, such as an email address or a network address, and holds off further
 * ones once `allowed` came within [WRONG_ATTEMPTS_COUNT_FOR]. An attempt is counted before it is compared, so that
 * those made at once cannot pass the limit together. With too many names to remember, the one not heard of for longest
 * is forgotten, held off or not, with its attempts under way. A name takes under 2 KB, even one of 254 characters
 * with 30 attempts, so all of them take under 20 MB.
 */
class AttemptLimit(
    private val allowed: Int,
    private val clock: Clock,
) {
    /** By name. */
    private val remembered = LatestEntries<Tries>(NAMES_REMEMBERED)

    /**
     * Counts one more attempt for this name, unless it is to be held off. Whoever is given an [Attempt] must tell
     * [wrong] or [takeBack] of it however the comparing ends: until then it takes up one of those allowed.
     */
    @Synchronized
    fun admit(name: String): Admission {
        val now = clock.millis()
        val tries = remembered[name] ?: Tries()
        remembered[name] = tries
        val left = refusedFor(tries, now)
        if (left > 0) return HeldOff(Math.ceilDiv(left, MINUTE).toInt())
        forgetOld(tries, now)
        if (tries.wrong.size + tries.underWay.size >= allowed) {
            // Those under way may all be wrong, and a refusal would then last this long from now.
            return HeldOff(WRONG_ATTEMPTS_COUNT_FOR.toMinutes().toInt())
        }
        return Attempt(name).also(tries.underWay::add)
    }

    /**
     * Keeps this attempt counted, as a wrong one. Gives whether it reached the limit, so that attempts for its name are
     * refused from now on: this is so for one attempt of each refusal. One that is no longer under way changes nothing.
     */
    @Synchronized
    fun wrong(attempt: Attempt): Boolean {
        val tries = remembered[attempt.name] ?: return false
        if (!tries.underWay.remove(attempt)) return false
        val now = clock.millis()
        forgetOld(tries, now)
        tries.wrong.add(now)
        return tries.wrong.size == allowed
    }

    /**
     * No longer counts this attempt, which was right or never compared, and forgets its name where nothing else is
     * counted for it. One no longer under way changes nothing.
     */
    @Synchronized
    fun takeBack(attempt: Attempt) {
        val tries = remembered[attempt.name] ?: return
        if (!tries.underWay.remove(attempt)) return
        forgetOld(tries, clock.millis())
        if (tries.underWay.isEmpty() && tries.wrong.isEmpty()) remembered.remove(attempt.name)
    }

    /** For how many milliseconds more attempts are refused; 0 or less where they are not. */
    private fun refusedFor(
        tries: Tries,
        now: Long,
    ): Long {
        if (tries.wrong.size < allowed) return 0
        val reached = tries.wrong.last()
        // A time still to come was counted before the clock was set back.
        return if (reached > now) 0 else reached + WRONG_ATTEMPTS_COUNT_FOR.toMillis() - now
    }

    private fun forgetOld(
        tries: Tries,
        now: Long,
    ) {
        tries.wrong.removeAll { it <= now - WRONG_ATTEMPTS_COUNT_FOR.toMillis() || it > now }
    }
}
