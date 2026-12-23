package io.github.willcooley.clubhouse.record

import io.github.willcooley.clubhouse.json.NotCanonicalJson
import io.github.willcooley.clubhouse.json.readCanonicalJson
import org.springframework.http.HttpStatus
import tools.jackson.databind.JsonNode
import tools.jackson.databind.node.ObjectNode

const val RECORD_FORMAT = "lilcaddie.record/1"
const val MAX_RECORD_BYTES = 32 * 1024 * 1024
private const val MAX_RECORD_EVENTS = 20_000
private const val LARGEST_WHOLE_NUMBER = 9_007_199_254_740_991L

private val RUN_FIELDS = setOf("id", "loop", "loopHash", "status", "startedAt", "endedAt")
private val EVENT_FIELDS = setOf("seq", "runId", "kind", "actor", "payload", "createdAt", "prevHash", "hash")
private val RECORD_FIELDS = setOf("format", "level", "run", "events", "withheld")

/** Why a record is refused: the status to answer with and, where an event is the reason, its ledger number. */
class RecordRefused(
    val status: Int,
    val event: Long?,
    reason: String,
) : RuntimeException(reason)

enum class RecordLevel(
    val label: String,
) {
    FULL("full"),
    RESULTS("results"),
}

/** What a record says of its run. `goal` is null at `results`, and where the run has none. */
class ReceivedRun(
    val id: String,
    val loop: String,
    val loopHash: String,
    val status: String,
    val goal: String?,
    val startedAt: String,
    val endedAt: String?,
)

/** An event of a record. `kept` is there at `results` only, and `json` is the whole event as it arrived. */
class ReceivedEvent(
    val seq: Long,
    val runId: String?,
    val kind: String,
    val actor: String,
    val payload: JsonNode,
    val createdAt: String,
    val prevHash: String,
    val hash: String,
    val kept: String?,
    val json: ObjectNode,
)

/** A stretch of ledger numbers, both ends in it. */
data class Stretch(
    val from: Long,
    val to: Long,
)

class Seal(
    val key: String,
    val value: String,
)

/** A text that has the form of a record. Nothing here says that it agrees with itself: [checkRecord] does. */
class ReceivedRecord(
    val level: RecordLevel,
    val run: ReceivedRun,
    val events: List<ReceivedEvent>,
    val withheld: List<Stretch>,
    val seal: Seal?,
    val json: ObjectNode,
)

/** Reads a body as a record, or throws [RecordRefused] with 400 or 413. */
fun readRecord(bytes: ByteArray): ReceivedRecord {
    if (bytes.size > MAX_RECORD_BYTES) throw tooLarge("it is larger than $MAX_RECORD_BYTES bytes")
    val record = recordOf(jsonIn(bytes))
    if (record.events.size > MAX_RECORD_EVENTS) throw tooLarge("it holds more than $MAX_RECORD_EVENTS events")
    return record
}

private fun tooLarge(problem: String) = RecordRefused(HttpStatus.CONTENT_TOO_LARGE.value(), null, "Too large: $problem.")

private fun notARecord(problem: String) =
    RecordRefused(HttpStatus.BAD_REQUEST.value(), null, "That is not a record in the format $RECORD_FORMAT: $problem.")

private fun jsonIn(bytes: ByteArray): JsonNode =
    try {
        readCanonicalJson(bytes.decodeToString(throwOnInvalidSequence = true))
    } catch (_: CharacterCodingException) {
        throw notARecord("it is not UTF-8")
    } catch (problem: NotCanonicalJson) {
        throw notARecord("it ${problem.message}")
    }

private fun recordOf(json: JsonNode): ReceivedRecord {
    val record = objectOf(json, "the record", RECORD_FIELDS, optional = setOf("seal"))
    if (textIn(record, "format", "the record") != RECORD_FORMAT) throw notARecord("its \"format\" is another")
    val named = textIn(record, "level", "the record")
    val level =
        RecordLevel.entries.find { it.label == named }
            ?: throw notARecord("its \"level\" is none of ${RecordLevel.entries.joinToString { it.label }}")
    val events = itemsIn(record, "events").mapIndexed { index, event -> eventOf(event, level, "event ${index + 1} of the list") }
    if (events.isEmpty()) throw notARecord("it has no events")
    return ReceivedRecord(
        level,
        runOf(record.required("run"), level),
        events,
        itemsIn(record, "withheld").map(::stretchOf),
        record.get("seal")?.let(::sealOf),
        record,
    )
}

private fun runOf(
    json: JsonNode,
    level: RecordLevel,
): ReceivedRun {
    val where = "its run"
    val run = objectOf(json, where, if (level == RecordLevel.FULL) RUN_FIELDS + "goal" else RUN_FIELDS)
    return ReceivedRun(
        id = textIn(run, "id", where),
        loop = textIn(run, "loop", where),
        loopHash = textIn(run, "loopHash", where),
        status = textIn(run, "status", where),
        goal = if (level == RecordLevel.FULL) textOrNullIn(run, "goal", where) else null,
        startedAt = textIn(run, "startedAt", where),
        endedAt = textOrNullIn(run, "endedAt", where),
    )
}

private fun eventOf(
    json: JsonNode,
    level: RecordLevel,
    where: String,
): ReceivedEvent {
    val event = objectOf(json, where, if (level == RecordLevel.RESULTS) EVENT_FIELDS + "kept" else EVENT_FIELDS)
    val payload = event.required("payload")
    if (!payload.isObject) throw notARecord("$where has a \"payload\" that is not an object")
    return ReceivedEvent(
        seq = ledgerNumberIn(event, "seq", where),
        runId = textOrNullIn(event, "runId", where),
        kind = textIn(event, "kind", where),
        actor = anyTextIn(event, "actor", where),
        payload = payload,
        createdAt = textIn(event, "createdAt", where),
        prevHash = textIn(event, "prevHash", where),
        hash = textIn(event, "hash", where),
        kept = if (level == RecordLevel.RESULTS) textIn(event, "kept", where) else null,
        json = event,
    )
}

private fun stretchOf(json: JsonNode): Stretch {
    val where = "a stretch in \"withheld\""
    val stretch = objectOf(json, where, setOf("from", "to"))
    return Stretch(ledgerNumberIn(stretch, "from", where), ledgerNumberIn(stretch, "to", where))
}

private fun sealOf(json: JsonNode): Seal {
    val where = "its seal"
    val seal = objectOf(json, where, setOf("key", "value"))
    return Seal(textIn(seal, "key", where), textIn(seal, "value", where))
}

/** The value as an object with every one of `needed` and nothing else but `optional`. */
private fun objectOf(
    json: JsonNode,
    where: String,
    needed: Set<String>,
    optional: Set<String> = emptySet(),
): ObjectNode {
    if (json !is ObjectNode) throw notARecord("$where is not an object")
    needed.find { !json.has(it) }?.let { throw notARecord("$where has no \"$it\"") }
    if (json.propertyNames().any { it !in needed && it !in optional }) {
        throw notARecord("$where has a field that level or format does not name")
    }
    return json
}

private fun itemsIn(
    record: ObjectNode,
    field: String,
): List<JsonNode> {
    val items = record.required(field)
    if (!items.isArray) throw notARecord("its \"$field\" is not a list")
    return items.toList()
}

private fun anyTextIn(
    json: ObjectNode,
    field: String,
    where: String,
): String {
    val value = json.required(field)
    if (!value.isString) throw notARecord("$where has a \"$field\" that is not a text")
    return value.stringValue()
}

private fun textIn(
    json: ObjectNode,
    field: String,
    where: String,
): String = anyTextIn(json, field, where).ifEmpty { throw notARecord("$where has an empty \"$field\"") }

private fun textOrNullIn(
    json: ObjectNode,
    field: String,
    where: String,
): String? = if (json.required(field).isNull) null else anyTextIn(json, field, where)

private fun ledgerNumberIn(
    json: ObjectNode,
    field: String,
    where: String,
): Long {
    val value = json.required(field)
    if (!value.isIntegralNumber || !value.canConvertToLong() || value.longValue() !in 1..LARGEST_WHOLE_NUMBER) {
        throw notARecord("$where has a \"$field\" that is not a whole number from 1 to $LARGEST_WHOLE_NUMBER")
    }
    return value.longValue()
}
