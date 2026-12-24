package io.github.willcooley.clubhouse.access

import java.security.SecureRandom
import java.util.Base64

/** 128 random bits: an id or a code nobody can guess. */
private const val RANDOM_BYTES = 16

private val RANDOM = SecureRandom()

/** This many random bytes in base64url, without padding. */
fun randomText(bytes: Int = RANDOM_BYTES): String = Base64.getUrlEncoder().withoutPadding().encodeToString(ByteArray(bytes).also(RANDOM::nextBytes))
