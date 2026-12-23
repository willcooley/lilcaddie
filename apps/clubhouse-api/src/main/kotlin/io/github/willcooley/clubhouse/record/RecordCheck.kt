package io.github.willcooley.clubhouse.record

import io.github.willcooley.clubhouse.access.isSignedBy
import io.github.willcooley.clubhouse.access.sealMessage
import io.github.willcooley.clubhouse.access.sha256
import io.github.willcooley.clubhouse.json.canonicalJson
import io.github.willcooley.clubhouse.run.ACTIVE
import io.github.willcooley.clubhouse.run.RUN_STATES
import io.github.willcooley.clubhouse.time.parseWrittenTime
import org.springframework.http.HttpStatus
import tools.jackson.databind.node.ObjectNode
import java.time.Duration

/** The kind of the event a run's record starts with. */
internal const val RUN_STARTED = "run.started"

/** The state each kind of event leaves its run in. */
private val STATE_GIVEN =
    mapOf(RUN_STARTED to ACTIVE) + RUN_STATES.associateBy { "run.$it" }

/** What a record says of its run that the run's first event also records: the field of each, and what a reason calls it. */
private val STARTED_WITH =
    listOf(
        Triple("loop", "loop", "loop"),
        Triple("loopHash", "hash", "loop hash"),
        Triple("goal", "goal", "goal"),
    )

/** A run's start is read from the clock just before its first event is written. */
private val MAX_START_LEAD = Duration.ofSeconds(60)

/** A surrogate that is half of a pair does not match: the two are one character to a regular expression. */
private val LONE_SURROGATE = Regex("[\\uD800-\\uDFFF]")

/** What a record that holds is shown as. */
enum class Mark { VERIFIED, SIGNED }

/**
 * Decides whether a record agrees with itself and is sealed by the checkout whose key is `key`, or throws
 * [RecordRefused]. The events are looked at before the seal, so that a changed one is named.
 */
fun checkRecord(
    record: ReceivedRecord,
    key: String,
): Mark {
    checkEvents(record)
    checkRun(record)
    checkSeal(record, key)
    return when (record.level) {
        RecordLevel.FULL -> Mark.VERIFIED
        RecordLevel.RESULTS -> Mark.SIGNED
    }
}

private fun disagreement(
    event: ReceivedEvent,
    problem: String,
) = RecordRefused(HttpStatus.UNPROCESSABLE_CONTENT.value(), event.seq, "Event ${event.seq} $problem")

private fun checkEvents(record: ReceivedRecord) {
    var previous: ReceivedEvent? = null
    var named = 0
    for (event in record.events) {
        if (event.runId != record.run.id) throw disagreement(event, "belongs to another run.")
        if (previous != null) {
            if (event.seq <= previous.seq) throw disagreement(event, "is out of order.")
            if (event.seq > previous.seq + 1) {
                if (record.withheld.getOrNull(named) != Stretch(previous.seq + 1, event.seq - 1)) {
                    throw disagreement(event, "follows a break the record does not name as it is.")
                }
                named += 1
            } else if (event.prevHash != previous.hash) {
                throw disagreement(event, "does not follow the event before it.")
            }
        }
        if (!isAsRecorded(event)) {
            throw disagreement(event, "is not as it was recorded: its content was changed.")
        }
        previous = event
    }
    if (named < record.withheld.size) {
        throw disagreement(record.events.last(), "is the last, and the record names a break it does not have.")
    }
}

private fun isAsRecorded(event: ReceivedEvent): Boolean =
    when (event.kept) {
        null -> event.hash == ledgerHash(event)
        else -> event.kept == fingerprintOf(canonicalJson(without(event.json, "kept")))
    }

private fun ledgerHash(event: ReceivedEvent): String {
    val content =
        event.json
            .objectNode()
            .put("seq", event.seq)
            .put("run_id", event.runId)
            .put("kind", event.kind)
            .put("actor", event.actor)
            .put("created_at", event.createdAt)
            .set("payload", event.payload)
    // Node.js hashes half a surrogate pair as U+FFFD, where the JVM would as a question mark.
    val before = event.prevHash.replace(LONE_SURROGATE, "\uFFFD")
    return fingerprintOf("$before\n${canonicalJson(content)}")
}

private fun checkRun(record: ReceivedRecord) {
    val first = record.events.first()
    if (first.kind != RUN_STARTED) throw disagreement(first, "is the first, and starts no run.")
    val started = parseWrittenTime(record.run.startedAt)
    val recorded = parseWrittenTime(first.createdAt)
    if (started == null || recorded == null) {
        throw disagreement(first, "does not agree. A time of the start is not written as lilcaddie writes one.")
    }
    val run = record.json.required("run")
    // Compared as they arrived: a goal that is null is not one that is left out.
    STARTED_WITH.find { (said, written) -> run.get(said) != first.payload.get(written) }?.let { (_, _, name) ->
        throw disagreement(first, "does not agree. The run's $name is not the one the run was started with.")
    }
    if (Duration.between(started, recorded) !in Duration.ZERO..MAX_START_LEAD) {
        throw disagreement(first, "does not agree. The run's start time is not that of its first event.")
    }
    val last = record.events.last { it.kind in STATE_GIVEN }
    if (STATE_GIVEN[last.kind] != record.run.status) {
        throw disagreement(last, "does not give the state the record says the run is in.")
    }
}

private fun checkSeal(
    record: ReceivedRecord,
    key: String,
) {
    val seal = record.seal ?: throw sealRefused("The record has no seal.")
    val sealed = sealMessage(RECORD_FORMAT, fingerprintOf(canonicalJson(without(record.json, "seal"))))
    if (seal.key != key || !isSignedBy(sealed, seal.value, key)) {
        throw sealRefused("The seal is not the one the linked checkout makes over this record.")
    }
}

private fun sealRefused(reason: String) = RecordRefused(HttpStatus.FORBIDDEN.value(), null, reason)

/** A copy that shares its values, since the record is hashed again as a whole. */
private fun without(
    json: ObjectNode,
    field: String,
): ObjectNode = json.objectNode().apply { setAll(json) }.apply { remove(field) }

private fun fingerprintOf(text: String): String = sha256(text.toByteArray())
