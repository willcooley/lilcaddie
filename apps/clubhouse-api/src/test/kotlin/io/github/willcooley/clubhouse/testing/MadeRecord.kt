package io.github.willcooley.clubhouse.testing

/** Canonical JSON for the plain values these tests use: no number but whole ones, no key that is a number, no control character but a line break and U+0000. */
fun plainJson(value: Any?): String =
    when (value) {
        null -> "null"
        is String -> "\"" + value.replace("\\", "\\\\").replace("\"", "\\\"").replace("\n", "\\n").replace("\u0000", "\\u0000") + "\""
        is Map<*, *> -> value.entries.sortedBy { "${it.key}" }.joinToString(",", "{", "}") { "${plainJson("${it.key}")}:${plainJson(it.value)}" }
        is List<*> -> value.joinToString(",", "[", "]") { plainJson(it) }
        else -> value.toString()
    }

data class MadeEvent(
    val seq: Int,
    val kind: String,
    val payload: Map<String, Any?>,
    val createdAt: String = "2026-03-01T10:00:00.000Z",
    val runId: String = "r_1",
    val actor: String = "cli:dev",
)

/** A run that starts, enters a phase, passes one check, fails another and completes. Number 3 belongs to another run. */
fun eventsOfRun(runId: String = "r_1"): List<MadeEvent> =
    listOf(
        MadeEvent(1, "run.started", mapOf("loop" to "ship", "hash" to "abc", "goal" to "Ship it"), runId = runId),
        MadeEvent(2, "phase.entered", mapOf("phase" to "build", "index" to 0), runId = runId),
        MadeEvent(
            4,
            "gates.evaluated",
            mapOf(
                "phase" to "build",
                "results" to
                    listOf(
                        mapOf("gate" to "command:test", "pass" to true),
                        mapOf("gate" to "evidence:built", "pass" to false),
                    ),
            ),
            runId = runId,
        ),
        MadeEvent(5, "run.completed", mapOf("reason" to "Done"), runId = runId),
    )

/** What a checkout builds, as maps a test can spoil before it is sealed. */
fun madeRecord(
    level: String,
    events: List<MadeEvent> = eventsOfRun(),
    status: String = "completed",
): Map<String, Any?> {
    val runId = events.first().runId
    var before = "0".repeat(64)
    var last = 0
    val made =
        events.map { event ->
            if (event.seq != last + 1 && last != 0) before = sha256("another run's event before ${event.seq}")
            val content =
                mapOf(
                    "seq" to event.seq,
                    "run_id" to event.runId,
                    "kind" to event.kind,
                    "actor" to event.actor,
                    "payload" to event.payload,
                    "created_at" to event.createdAt,
                )
            val hash = sha256("$before\n${plainJson(content)}")
            val whole =
                mapOf(
                    "seq" to event.seq,
                    "runId" to event.runId,
                    "kind" to event.kind,
                    "actor" to event.actor,
                    "createdAt" to event.createdAt,
                    "prevHash" to before,
                    "hash" to hash,
                    "payload" to if (level == "full") event.payload else event.payload - setOf("goal", "reason"),
                )
            before = hash
            last = event.seq
            if (level == "full") whole else whole + ("kept" to sha256(plainJson(whole)))
        }
    val withheld =
        events.zipWithNext().filter { (a, b) -> b.seq > a.seq + 1 }.map { (a, b) ->
            mapOf("from" to a.seq + 1, "to" to b.seq - 1)
        }
    val run =
        mapOf(
            "id" to runId,
            "loop" to "ship",
            "loopHash" to "abc",
            "status" to status,
            "startedAt" to "2026-03-01T10:00:00.000Z",
            "endedAt" to "2026-03-01T10:00:00.000Z",
        )
    return mapOf(
        "format" to "lilcaddie.record/1",
        "level" to level,
        "run" to if (level == "full") run + ("goal" to "Ship it") else run,
        "events" to made,
        "withheld" to withheld,
    )
}

fun TestCheckout.seal(record: Map<String, Any?>): String {
    val message = """{"digest":"${sha256(plainJson(record))}","type":"lilcaddie.record/1"}"""
    return plainJson(record + ("seal" to mapOf("key" to key, "value" to sign(message))))
}

private fun fieldsOf(value: Any?): Map<String, Any?> = (value as Map<*, *>).entries.associate { "${it.key}" to it.value }

fun eventsIn(record: Map<String, Any?>): List<Map<String, Any?>> = (record["events"] as List<*>).map(::fieldsOf)

fun runIn(record: Map<String, Any?>): Map<String, Any?> = fieldsOf(record["run"])
