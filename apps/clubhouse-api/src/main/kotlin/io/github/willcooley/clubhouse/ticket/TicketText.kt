package io.github.willcooley.clubhouse.ticket

import io.github.willcooley.clubhouse.http.LONGEST_NAME
import io.github.willcooley.clubhouse.http.charactersOf
import io.github.willcooley.clubhouse.http.isUnseen

/** The longest description of a ticket, in characters as the storage counts them: code points. */
const val LONGEST_DESCRIPTION = 10_000

/** What a description is laid out with: a line break, the carriage return some write before it, and a tab. */
private val LAYS_OUT = setOf('\n'.code, '\r'.code, '\t'.code)

/** A carriage return that is no part of a line break: it stands before no line feed. */
private val CARRIAGE_RETURN_ALONE = Regex("\r(?!\n)")

/** Whether a description cannot hold the character: a control character that lays nothing out, or half a pair, which the storage cannot hold. */
private fun isRefused(codePoint: Int): Boolean =
    when (Character.getType(codePoint).toByte()) {
        Character.CONTROL -> codePoint !in LAYS_OUT
        Character.SURROGATE -> true
        else -> false
    }

/**
 * The title `text` is, without the space separators around it: the space, the no-break space, the ideographic space
 * and the others Unicode calls `Zs`, none of which a reader sees at an end. Null where what is left is blank, longer
 * than [LONGEST_NAME] characters, or holds a character a reader would not see. Nothing else is taken away: a line
 * break, a tab or a separator of lines at an end is refused as one inside is.
 */
fun titleIn(text: String): String? =
    text.trim { it.category == CharCategory.SPACE_SEPARATOR }.takeIf { it.isNotBlank() && charactersOf(it) <= LONGEST_NAME && it.codePoints().noneMatch(::isUnseen) }

/**
 * The description `text` is, as it was written; null where it is longer than [LONGEST_DESCRIPTION] characters, or
 * holds a control character other than a line break or a tab, or half a surrogate pair. A carriage return is part of
 * a line break directly before a line feed, and nowhere else.
 */
fun descriptionIn(text: String): String? =
    text.takeIf {
        charactersOf(it) <= LONGEST_DESCRIPTION && it.codePoints().noneMatch(::isRefused) && !CARRIAGE_RETURN_ALONE.containsMatchIn(it)
    }
