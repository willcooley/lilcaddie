package io.github.willcooley.clubhouse.access

const val LONGEST_ADDRESS = 254

/** One @ with text on both sides of it, and nowhere a space or a character a reader would not see. */
private val ADDRESS = Regex("""[^@\p{Z}\p{C}]+@[^@\p{Z}\p{C}]+""")

/** The email address `text` is, in lower case, as addresses are kept and compared; null where it is none. */
fun emailAddressIn(text: String): String? = text.lowercase().takeIf { it.length <= LONGEST_ADDRESS && ADDRESS.matches(it) }
