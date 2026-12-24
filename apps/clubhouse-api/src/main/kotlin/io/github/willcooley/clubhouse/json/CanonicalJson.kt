package io.github.willcooley.clubhouse.json

import tools.jackson.databind.JsonNode
import tools.jackson.databind.node.JsonNodeFactory
import java.math.BigDecimal
import java.math.MathContext
import java.util.HexFormat
import kotlin.math.abs

/** JavaScript lists the keys that are whole numbers up to this one first, in the order of the numbers. */
private const val LAST_INDEX = 4_294_967_294L
private const val LONGEST_INDEX = LAST_INDEX.toString().length

/** JavaScript writes a number without an exponent while its decimal point stands within these places of its first digit. */
private const val MOST_PLACES_BEFORE_POINT = 21
private const val LEAST_PLACES_BEFORE_POINT = -5

/** `Double.toString` writes at least two digits. Below this, one can be enough and differ: 5e-324 is 4.9E-324 there. */
private const val ONE_DIGIT_MAY_DIFFER_BELOW = 1e-321

/** How many values deep a text may go, the outermost being the first. */
private const val MAX_LEVELS = 64

/** The longest number in canonical JSON has 25 characters. */
private const val MAX_NUMBER_LENGTH = 32
private const val UNICODE_ESCAPE_DIGITS = 4
private const val HEXADECIMAL = 16

/** Copying a value drops such a key in JavaScript, so lilcaddie reads no text that holds one. */
private const val PROTOTYPE_KEY = "__proto__"

/** What canonical JSON writes after a backslash for these, and for nothing else but `u`. */
private val SHORT_ESCAPES =
    mapOf('"' to '"', '\\' to '\\', '\b' to 'b', '\t' to 't', '\n' to 'n', '\u000C' to 'f', '\r' to 'r')
private val ESCAPED_BY = SHORT_ESCAPES.entries.associate { (char, letter) -> letter to char }

private val ONE_DIGIT = MathContext(1)
private val SMALLEST_DOUBLE = BigDecimal(Double.MIN_VALUE).round(MathContext.DECIMAL64)
private val HEX = HexFormat.of()

/**
 * The text lilcaddie's `canonicalJson` gives this value, character for character: fingerprints and seals are made
 * over it. Numbers are doubles, as they are there, so one too large to be a double is refused.
 */
fun canonicalJson(value: JsonNode): String = StringBuilder().apply { appendValue(value) }.toString()

/** A text that is not canonical JSON as lilcaddie would read and write it. The message goes on from "it". */
class NotCanonicalJson(
    problem: String,
) : RuntimeException(problem)

/**
 * Reads a text that is the canonical form of what it holds, or throws [NotCanonicalJson]. Jackson is not asked: it
 * refuses a key with half a surrogate pair in it, which lilcaddie can write.
 */
fun readCanonicalJson(text: String): JsonNode {
    val value = CanonicalReader(text).read()
    // This refuses all that the reader lets pass: two equal keys, keys out of order, a number written otherwise.
    if (canonicalJson(value) != text) throw notCanonical()
    return value
}

private fun notCanonical() = NotCanonicalJson("is not canonical JSON, as lilcaddie writes it")

private class CanonicalReader(
    private val text: String,
) {
    private val nodes = JsonNodeFactory.instance
    private var at = 0

    fun read(): JsonNode {
        val value = value(1)
        if (at < text.length) throw notCanonical()
        return value
    }

    private fun value(level: Int): JsonNode {
        if (level > MAX_LEVELS) throw NotCanonicalJson("holds a value more than $MAX_LEVELS levels deep")
        return when {
            takes("{") -> members(level)
            takes("[") -> items(level)
            takes("\"") -> nodes.stringNode(restOfText())
            takes("true") -> nodes.booleanNode(true)
            takes("false") -> nodes.booleanNode(false)
            takes("null") -> nodes.nullNode()
            else -> number()
        }
    }

    private fun members(level: Int): JsonNode {
        val members = nodes.objectNode()
        if (takes("}")) return members
        do {
            expect("\"")
            val name = restOfText()
            if (name == PROTOTYPE_KEY) throw NotCanonicalJson("holds a \"$PROTOTYPE_KEY\" key")
            expect(":")
            members.set(name, value(level + 1))
        } while (takes(","))
        expect("}")
        return members
    }

    private fun items(level: Int): JsonNode {
        val items = nodes.arrayNode()
        if (takes("]")) return items
        do {
            items.add(value(level + 1))
        } while (takes(","))
        expect("]")
        return items
    }

    private fun number(): JsonNode {
        val start = at
        while (at < text.length && (text[at] in '0'..'9' || text[at] in "-+.e")) at++
        if (at - start > MAX_NUMBER_LENGTH) throw notCanonical()
        val written = text.substring(start, at)
        written.toLongOrNull()?.let { return nodes.numberNode(it) }
        val number = written.toDoubleOrNull() ?: throw notCanonical()
        if (!number.isFinite()) throw NotCanonicalJson("holds a number too large to be one")
        return nodes.numberNode(number)
    }

    private fun restOfText(): String {
        val read = StringBuilder()
        while (true) {
            val start = at
            while (at < text.length && text[at] != '"' && text[at] != '\\') at++
            read.append(text, start, at)
            if (takes("\"")) return read.toString()
            expect("\\")
            read.append(escaped())
        }
    }

    private fun escaped(): Char {
        if (!takes("u")) return text.getOrNull(at++)?.let(ESCAPED_BY::get) ?: throw notCanonical()
        val end = at + UNICODE_ESCAPE_DIGITS
        if (end > text.length) throw notCanonical()
        val code = text.substring(at, end).toIntOrNull(HEXADECIMAL) ?: throw notCanonical()
        at = end
        return code.toChar()
    }

    private fun takes(expected: String): Boolean {
        val found = text.startsWith(expected, at)
        if (found) at += expected.length
        return found
    }

    private fun expect(expected: String) {
        if (!takes(expected)) throw notCanonical()
    }
}

private fun StringBuilder.appendValue(value: JsonNode) {
    when {
        value.isObject -> appendObject(value)
        value.isArray -> appendArray(value)
        value.isString -> appendText(value.stringValue())
        value.isNumber -> append(numberText(value.numberValue().toDouble()))
        value.isBoolean -> append(value.booleanValue())
        value.isNull -> append("null")
        else -> throw IllegalArgumentException("A ${value.nodeType} has no canonical JSON form.")
    }
}

private fun StringBuilder.appendObject(value: JsonNode) {
    append('{')
    inOrder(value.propertyNames()).forEachIndexed { index, name ->
        if (index > 0) append(',')
        appendText(name)
        append(':')
        appendValue(value.required(name))
    }
    append('}')
}

private fun StringBuilder.appendArray(value: JsonNode) {
    append('[')
    value.forEachIndexed { index, item ->
        if (index > 0) append(',')
        appendValue(item)
    }
    append(']')
}

private fun inOrder(names: Collection<String>): List<String> {
    val (indexes, others) = names.partition(::isIndex)
    return indexes.sortedBy(String::toLong) + others.sorted()
}

private fun isIndex(name: String): Boolean =
    name.length in 1..LONGEST_INDEX &&
        name.all { it in '0'..'9' } &&
        (name == "0" || name.first() != '0') &&
        name.toLong() <= LAST_INDEX

private fun StringBuilder.appendText(text: String) {
    append('"')
    text.forEachIndexed { index, char ->
        val letter = SHORT_ESCAPES[char]
        when {
            letter != null -> append('\\').append(letter)
            char < ' ' || isLoneSurrogate(text, index) -> append("\\u").append(HEX.toHexDigits(char))
            else -> append(char)
        }
    }
    append('"')
}

private fun isLoneSurrogate(
    text: String,
    index: Int,
): Boolean {
    val char = text[index]
    return when {
        char.isHighSurrogate() -> text.getOrNull(index + 1)?.isLowSurrogate() != true
        char.isLowSurrogate() -> text.getOrNull(index - 1)?.isHighSurrogate() != true
        else -> false
    }
}

/** A number as JavaScript's `Number.prototype.toString` writes it. */
private fun numberText(number: Double): String {
    require(number.isFinite()) { "A number too large to be a double has no canonical JSON form." }
    // Minus zero included.
    if (number == 0.0) return "0"
    val shortest = shortestDecimal(abs(number)).stripTrailingZeros()
    val digits = shortest.unscaledValue().toString()
    val point = digits.length - shortest.scale()
    val sign = if (number < 0) "-" else ""
    return sign +
        when (point) {
            in digits.length..MOST_PLACES_BEFORE_POINT -> digits.padEnd(point, '0')
            in 1..MOST_PLACES_BEFORE_POINT -> "${digits.take(point)}.${digits.drop(point)}"
            in LEAST_PLACES_BEFORE_POINT..0 -> "0.${"0".repeat(-point)}$digits"
            else -> withExponent(digits, point - 1)
        }
}

private fun withExponent(
    digits: String,
    exponent: Int,
): String {
    val fraction = if (digits.length > 1) ".${digits.drop(1)}" else ""
    val sign = if (exponent < 0) "-" else "+"
    return "${digits.first()}${fraction}e$sign${abs(exponent)}"
}

/** The decimal with the fewest digits that is read back as this number, and the nearest to it of those. */
private fun shortestDecimal(number: Double): BigDecimal {
    if (number < ONE_DIGIT_MAY_DIFFER_BELOW) {
        // Doubles this small are the smallest one times their own bits. `BigDecimal(number)` would have 750 digits.
        val oneDigit = SMALLEST_DOUBLE.multiply(BigDecimal(number.toRawBits())).round(ONE_DIGIT)
        if (oneDigit.toDouble() == number) return oneDigit
    }
    return BigDecimal(number.toString())
}
