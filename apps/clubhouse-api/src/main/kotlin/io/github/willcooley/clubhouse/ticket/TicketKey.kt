package io.github.willcooley.clubhouse.ticket

private const val KEY_START = "T-"

/** A whole number from 1 to 999,999,999 without a leading zero, in the digits 0 to 9: the form lilcaddie takes as a key. */
private val KEY = Regex("${Regex.escape(KEY_START)}([1-9][0-9]{0,8})")

/** The key of the ticket with this number: `T-12`. */
fun keyOf(number: Long): String = "$KEY_START$number"

/** The number of the ticket `text` is the key of; null where it is no key. */
fun numberIn(text: String): Long? =
    KEY
        .matchEntire(text)
        ?.groupValues
        ?.get(1)
        ?.toLong()
