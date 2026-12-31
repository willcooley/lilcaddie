package io.github.willcooley.clubhouse.wait

import io.github.willcooley.clubhouse.ticket.keyOf

private const val LONGEST_NAME = 100L

/** What a name may hold besides letters and digits. No chat reads any of these as a call to people, or as a link's mark. */
private const val PLAIN_MARKS = " ._/-"

/** A name as a message writes it: its first 100 characters, with a question mark for each that is not plain. */
fun plainName(name: String): String =
    buildString {
        name.codePoints().limit(LONGEST_NAME).forEach { appendCodePoint(if (isPlain(it)) it else '?'.code) }
    }

private fun isPlain(codePoint: Int): Boolean = Character.isLetterOrDigit(codePoint) || PLAIN_MARKS.any { it.code == codePoint }

/**
 * The message of a wait: names, keys of tickets and the address of the run's page on the server at `server`. It holds
 * nothing that somebody wrote, since whoever reads it may not be one the project is open to.
 */
fun messageOf(
    due: DueWait,
    server: String,
): String {
    val phase = due.phase?.let { " in its phase \"${plainName(it)}\"" }.orEmpty()
    val tickets = if (due.tickets.isEmpty()) "" else ", for ${due.tickets.joinToString { keyOf(it) }}"
    val page = "$server/checkouts/${due.wait.checkout}/runs/${due.wait.run}"
    return "A run of \"${plainName(due.loop)}\" in \"${plainName(due.repository)}\" waits for a person$phase$tickets. $page"
}
