package io.github.willcooley.clubhouse.access

import com.fasterxml.jackson.annotation.JsonValue
import io.github.willcooley.clubhouse.settings.secretOrNull
import io.github.willcooley.clubhouse.settings.variableOf
import org.springframework.core.env.ConfigurableEnvironment
import java.security.MessageDigest

private const val SHORTEST_KEY = 32
private const val ADMINISTRATOR_KEY_SETTING = "clubhouse.administrator-key"
private const val READER_KEY_SETTING = "clubhouse.reader-key"
private val ADMINISTRATOR_KEY = variableOf(ADMINISTRATOR_KEY_SETTING)
private val READER_KEY = variableOf(READER_KEY_SETTING)

/** What a caller may do, by the name the page knows it under. */
enum class Role(
    @get:JsonValue val label: String,
) {
    ADMINISTRATOR("administrator"),
    READER("reader"),
    MEMBER("member"),
}

/** The two keys people sign in with, where company sign-in is not set. Only their digests are held. */
class AccessKeys(
    administrator: String?,
    reader: String?,
) {
    /** The keys exactly as they are written, a placeholder in one being part of the key. */
    constructor(environment: ConfigurableEnvironment) : this(
        secretOrNull(environment, ADMINISTRATOR_KEY_SETTING),
        secretOrNull(environment, READER_KEY_SETTING),
    )

    private val administrator = digestOf(longEnough(ADMINISTRATOR_KEY, administrator))
    private val reader = digestOf(longEnough(READER_KEY, reader))

    init {
        // A reader who held the administrator's key would sign in as the administrator.
        check(!MessageDigest.isEqual(this.administrator, this.reader)) {
            "$ADMINISTRATOR_KEY and $READER_KEY are the same. They must differ: set each to its own random key."
        }
    }

    fun roleOf(key: String): Role? {
        val asked = digestOf(key)
        // Both are always compared, and digests are of one length: the time taken tells nothing of either key.
        val isAdministrator = MessageDigest.isEqual(administrator, asked)
        val isReader = MessageDigest.isEqual(reader, asked)
        return when {
            isAdministrator -> Role.ADMINISTRATOR
            isReader -> Role.READER
            else -> null
        }
    }
}

/**
 * The keys of a server that signs people in by them, which is one where company sign-in is not set. Where they are
 * refused, the refusal names the other way of signing in too: such a server needs one of the two.
 */
fun keysAsTheWayIn(environment: ConfigurableEnvironment): AccessKeys =
    try {
        AccessKeys(environment)
    } catch (refused: IllegalStateException) {
        throw IllegalStateException("${refused.message} Or set company sign-in, in place of the keys: $COMPANY_SIGN_IN_SETTINGS.", refused)
    }

private fun longEnough(
    setting: String,
    key: String?,
): String {
    check(!key.isNullOrEmpty()) { "$setting is not set. Set it to a random key of at least $SHORTEST_KEY characters." }
    check(key.length >= SHORTEST_KEY) {
        "$setting is too short. Set it to a random key of at least $SHORTEST_KEY characters."
    }
    return key
}

private fun digestOf(key: String): ByteArray = MessageDigest.getInstance("SHA-256").digest(key.toByteArray())
