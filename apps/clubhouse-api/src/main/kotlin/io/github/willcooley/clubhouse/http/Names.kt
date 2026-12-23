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

/** The zero-width non-joiner and joiner, which a reader does not see and some names are written with. */
private val JOINERS = setOf(0x200C, 0x200D)

/** Whether a reader would not see the character: a control or format character, half a pair, or a separator of lines. */
fun isUnseen(codePoint: Int): Boolean = Character.getType(codePoint) in UNSEEN

/** A text counted in characters as the storage counts them: code points. */
fun charactersOf(text: String): Int = text.codePointCount(0, text.length)

/** Whether a text can stand in a list: not blank, not too long, and nothing in it that a reader would not see. */
fun isName(text: String): Boolean = text.isNotBlank() && text.length <= LONGEST_NAME && text.codePoints().noneMatch(::isUnseen)

/**
 * A person's name as it is kept: without what a reader would not see, and without the space and the [JOINERS] at its
 * ends, in whatever order they stand there. A joiner is kept only inside the name, where a script may be written with
 * it, and so are joiners that stand together there. Nobody is refused for what their name holds, and a name of
 * nothing a reader would see is empty.
 */
fun nameIn(given: String): String =
    buildString { given.codePoints().filter { it in JOINERS || !isUnseen(it) }.forEach { appendCodePoint(it) } }
        .trim { it.isWhitespace() || it.code in JOINERS }
