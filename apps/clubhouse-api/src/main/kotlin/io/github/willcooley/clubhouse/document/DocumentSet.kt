package io.github.willcooley.clubhouse.document

import io.github.willcooley.clubhouse.http.charactersOf
import io.github.willcooley.clubhouse.http.isUnseen
import io.github.willcooley.clubhouse.json.NotCanonicalJson
import io.github.willcooley.clubhouse.json.readCanonicalJson
import io.github.willcooley.clubhouse.record.RecordRefused
import io.github.willcooley.clubhouse.record.refused
import org.springframework.http.HttpStatus
import tools.jackson.databind.JsonNode

private const val DOCUMENTS_FORMAT = "lilcaddie.documents/1"
const val MAX_SET_BYTES = 16 * 1024 * 1024
private const val MAX_DOCUMENTS = 80
private const val MAX_DOCUMENT_BYTES = 512 * 1024
private const val MAX_LEFT_OUT = 1_000
private const val LONGEST_FILE = 400

private val SET_FIELDS = setOf("format", "run", "documents", "leftOut")
private val DOCUMENT_FIELDS = setOf("file", "text")
private val LEFT_OUT_FIELDS = setOf("file", "why")

/** The form of a run's id, as lilcaddie gives one. */
private val RUN_ID_FORM = Regex("[A-Za-z0-9_-]{1,100}")
private val DRIVE = Regex("[A-Za-z]:.*")

/** Why lilcaddie left a document out of a set. */
private val WHYS = setOf("size", "not-text", "number", "gone", "name", "set-size")

/** A file of the repository as text. `bytes` are those of the text as UTF-8. */
class SentDocument(
    val file: String,
    val text: String,
    val bytes: Int,
)

/** A document that was not sent, by its name, and why. */
data class LeftOut(
    val file: String,
    val why: String,
)

/** The documents a checkout sent of one run, in its order. */
class DocumentSet(
    val run: String,
    val documents: List<SentDocument>,
    val leftOut: List<LeftOut>,
)

/** Reads a body as a set of documents, or throws [RecordRefused] with 400 or 413. */
fun readDocumentSet(body: ByteArray): DocumentSet {
    val set = jsonIn(body)
    hasExactly(set, "the set", SET_FIELDS)
    if (textIn(set, "format", "the set") != DOCUMENTS_FORMAT) throw notASet("its \"format\" is another")
    val run = textIn(set, "run", "the set")
    if (!RUN_ID_FORM.matches(run)) throw notASet("the id of its run is not one lilcaddie gives")
    val documents = itemsIn(set, "documents", MAX_DOCUMENTS).mapIndexed { index, document -> documentOf(document, index + 1) }
    if (documents.distinctBy { it.file }.size != documents.size) throw notASet("it holds a file twice")
    return DocumentSet(run, documents, itemsIn(set, "leftOut", MAX_LEFT_OUT).map(::leftOutOf))
}

private fun documentOf(
    json: JsonNode,
    number: Int,
): SentDocument {
    val where = "document $number"
    hasExactly(json, where, DOCUMENT_FIELDS)
    val file = nameIn(json, where)
    if (!isPathInside(file)) throw notASet("$where has a \"file\" that is not a path inside the repository")
    val text = textIn(json, "text", where)
    // The storage holds neither.
    if ('\u0000' in text || !isWhole(text)) throw notASet("$where has a \"text\" that holds a NUL character or half a character")
    val bytes = text.encodeToByteArray().size
    if (bytes > MAX_DOCUMENT_BYTES) throw tooLarge("$where has more than $MAX_DOCUMENT_BYTES bytes")
    return SentDocument(file, text, bytes)
}

private fun leftOutOf(json: JsonNode): LeftOut {
    val where = "a document left out"
    hasExactly(json, where, LEFT_OUT_FIELDS)
    val why = textIn(json, "why", where)
    if (why !in WHYS) throw notASet("$where has a \"why\" that is none of ${WHYS.joinToString()}")
    return LeftOut(nameIn(json, where), why)
}

/** The name of a file as a page can show it. Half a character is one a reader would not see. */
private fun nameIn(
    json: JsonNode,
    where: String,
): String {
    val file = textIn(json, "file", where)
    if (file.isEmpty() || charactersOf(file) > LONGEST_FILE || file.codePoints().anyMatch(::isUnseen)) {
        throw notASet("$where has a \"file\" that is empty, longer than $LONGEST_FILE characters or holds one that is not seen")
    }
    return file
}

private fun isPathInside(file: String): Boolean =
    '\\' !in file && !DRIVE.matches(file) && file.split('/').none { it.isEmpty() || it == ".." }

private fun isWhole(text: String): Boolean = text.codePoints().noneMatch { it in Char.MIN_SURROGATE.code..Char.MAX_SURROGATE.code }

private fun jsonIn(body: ByteArray): JsonNode =
    try {
        readCanonicalJson(body.decodeToString(throwOnInvalidSequence = true))
    } catch (_: CharacterCodingException) {
        throw notASet("it is not UTF-8")
    } catch (problem: NotCanonicalJson) {
        throw notASet("it ${problem.message}")
    }

private fun hasExactly(
    json: JsonNode,
    where: String,
    fields: Set<String>,
) {
    if (!json.isObject) throw notASet("$where is not an object")
    if (json.propertyNames().toSet() != fields) throw notASet("$where has other fields than ${fields.joinToString()}")
}

private fun textIn(
    json: JsonNode,
    field: String,
    where: String,
): String {
    val value = json.required(field)
    if (!value.isString) throw notASet("$where has a \"$field\" that is not a text")
    return value.stringValue()
}

private fun itemsIn(
    set: JsonNode,
    field: String,
    most: Int,
): List<JsonNode> {
    val items = set.required(field)
    if (!items.isArray) throw notASet("its \"$field\" is not a list")
    if (items.size() > most) throw tooLarge("its \"$field\" holds more than $most")
    return items.toList()
}

private fun tooLarge(problem: String) = refused(HttpStatus.CONTENT_TOO_LARGE, "Too large: $problem.")

private fun notASet(problem: String) =
    refused(HttpStatus.BAD_REQUEST, "That is not a set of documents in the format $DOCUMENTS_FORMAT: $problem.")
