package io.github.willcooley.clubhouse.testing

import io.github.willcooley.clubhouse.record.MAX_RECORD_BYTES

/** The most events a record may hold, as lilcaddie and the server both count them. */
const val MOST_EVENTS = 20_000

/**
 * The letters that make what [make] writes around them exactly [size] bytes long. [make] gives one more byte for each
 * letter more, as it does where they stand in a JSON text.
 */
fun paddingFor(
    size: Int,
    make: (String) -> String,
): String = "x".repeat(size - make("").toByteArray().size)

/** What [make] writes around the letters that make it exactly [size] bytes long. */
fun padded(
    size: Int,
    make: (String) -> String,
): ByteArray {
    val made = make(paddingFor(size, make)).toByteArray()
    check(made.size == size) { "The padding made ${made.size} bytes, not $size." }
    return made
}

/** A run that starts, enters a phase, passes one check, fails another and completes, for the reason given. */
fun eventsEndingFor(
    reason: String,
    runId: String = "r_1",
): List<MadeEvent> = eventsOfRun(runId).dropLast(1) + MadeEvent(5, "run.completed", mapOf("reason" to reason), runId = runId)

/**
 * What each phase of the largest record of the most events names as changed: so few that each phase has 29 marks of
 * JSON (`{[:,`) outside its texts as it stands in a record at `full`, the comma before it included.
 */
private val FEW_FILES_CHANGED = listOf("a.ts", "b.ts")

/**
 * What each phase of a record as dense as lilcaddie's own names as changed. Sealed at `full`, with the hashes of each
 * event, a record of [MOST_EVENTS] events that each name these has about one mark of JSON (`{[:,`) outside its texts in
 * 15 bytes (one in 14.7, some 940,000 in 13.9 MB): as dense as lilcaddie's own records, whose examples in
 * `packages/testing/records/records.json` have one in 16.5, and nearly four times as dense as the largest record of the
 * most events, which [largestRecord] pads to one in 58.
 */
private val MANY_FILES_CHANGED = List(20) { "src/core/a${10 + it}.ts" }

/**
 * A run of [MOST_EVENTS] events that completes for the reason given: a start, then phases entered, each naming the
 * files [changed]: by default [FEW_FILES_CHANGED].
 */
fun mostEventsEndingFor(
    reason: String,
    changed: List<String> = FEW_FILES_CHANGED,
): List<MadeEvent> =
    listOf(MadeEvent(1, "run.started", mapOf("loop" to "ship", "hash" to "abc", "goal" to "Ship it"))) +
        (2 until MOST_EVENTS).map { seq ->
            MadeEvent(seq, "phase.entered", mapOf("index" to seq, "phase" to "build", "tree" to mapOf("dirty" to changed, "head" to "abc")))
        } +
        MadeEvent(MOST_EVENTS, "run.completed", mapOf("reason" to reason))

/**
 * A record of exactly [MAX_RECORD_BYTES] of these events, sealed by [checkout], padded in the reason its run completes
 * for: by default the largest record of the most events, some 580,000 marks of JSON.
 */
fun largestRecord(
    checkout: TestCheckout,
    events: (String) -> List<MadeEvent> = ::mostEventsEndingFor,
): ByteArray = padded(MAX_RECORD_BYTES) { checkout.seal(madeRecord("full", events(it))) }

/**
 * A record of [MOST_EVENTS] events whose phases each name [MANY_FILES_CHANGED], sealed by [checkout]: as dense in marks
 * of JSON as lilcaddie's own records.
 */
fun denseRecord(checkout: TestCheckout): ByteArray =
    checkout.seal(madeRecord("full", mostEventsEndingFor("Done", MANY_FILES_CHANGED))).toByteArray()
