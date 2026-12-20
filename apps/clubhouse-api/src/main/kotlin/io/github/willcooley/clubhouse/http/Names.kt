package io.github.willcooley.clubhouse.http

/** The longest name of a repository, or of a loop. */
const val LONGEST_NAME = 200

private val UNSEEN =
    setOf(
        Character.CONTROL,
        Character.FORMAT,
        Character.SURROGATE,
        Character.LINE_SEPARATOR,
        Character.PARAGRAPH_SEPARATOR,
    ).map { it.toInt() }

/** Whether a reader would not see the character: a control or format character, half a pair, or a separator of lines. */
fun isUnseen(codePoint: Int): Boolean = Character.getType(codePoint) in UNSEEN

/** Whether a text can stand in a list: not blank, not too long, and nothing in it that a reader would not see. */
fun isName(text: String): Boolean = text.isNotBlank() && text.length <= LONGEST_NAME && text.codePoints().noneMatch(::isUnseen)
