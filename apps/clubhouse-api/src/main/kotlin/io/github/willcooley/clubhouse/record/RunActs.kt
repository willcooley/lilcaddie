package io.github.willcooley.clubhouse.record

import io.github.willcooley.clubhouse.json.textIn
import io.github.willcooley.clubhouse.time.parseWrittenTime
import tools.jackson.databind.JsonNode

private const val APPROVAL_GRANTED = "approval.granted"
private const val WAIVER_RECORDED = "waiver.recorded"
private const val WAITING = "waiting"

/** How each kind of event that is an act is named in the answer. */
private val ACTS =
    mapOf(
        APPROVAL_GRANTED to "approval",
        WAIVER_RECORDED to "waiver",
        "invariant.break-glass" to "break-glass",
        "invariant.accepted" to "change-let-through",
    )

/** How a waiver stands after each kind of event that settles it. */
private val SETTLINGS =
    mapOf(
        "waiver.confirmed" to "confirmed",
        "waiver.refused" to "refused",
        "waiver.revoked" to "revoked",
    )

/** The fields of an act that hold what somebody wrote, in the order they are given. */
private val WRITTEN_FIELDS = listOf("note", "reason", "rule", "file", "text", "path")

private const val MOST_ACTS = 200
private const val MOST_PATHS = 20
private const val LONGEST_TEXT = 2_000
private const val LONGEST_NAME = 300
private const val ELLIPSIS = "…"

/** The latest acts of a run, in the record's order, and how many the record holds in all. */
data class ActsView(
    val total: Int,
    val latest: List<ActView>,
)

/** One act. A field the record does not tell is null; `standing` and `settled` are a waiver's, `until` a break-glass's. */
data class ActView(
    val kind: String,
    val at: String?,
    val by: String?,
    val phase: String?,
    val check: String?,
    val standing: String?,
    val settled: List<SettlingView>,
    val until: String?,
    val texts: List<WrittenView>,
    val paths: PathsView?,
)

data class SettlingView(
    val standing: String,
    val at: String?,
    val by: String?,
)

/** What somebody wrote in the field `of`; `cut` where this is only its beginning. */
data class WrittenView(
    val of: String,
    val text: String,
    val cut: Boolean,
)

data class PathsView(
    val first: List<String>,
    val total: Int,
)

/** An act as its event tells it, and the phase the run was in. */
private class Happened(
    val event: ReceivedEvent,
    val phase: String?,
)

/**
 * The approvals, waivers and break-glasses of a run, and the protected changes let through. As with its phases, what
 * a payload lacks or holds in another kind is left out. A waiver a person recorded for every run is in no record.
 */
fun runActs(record: ReceivedRecord): ActsView {
    val acts = mutableListOf<Happened>()
    val settledById = mutableMapOf<String, MutableMap<String, SettlingView>>()
    var phase: String? = null
    for (event in record.events) {
        if (event.kind == PHASE_ENTERED) phase = nameIn(event.payload, "phase")
        if (event.kind in ACTS) acts += Happened(event, phase)
        val waiver = textIn(event.payload, "id") ?: continue
        if (event.kind == WAIVER_RECORDED) settledById.getOrPut(waiver, ::linkedMapOf)
        val standing = SETTLINGS[event.kind] ?: continue
        settledById[waiver]?.let { settled ->
            // Taken out first, so that the last one in is the latest.
            settled.remove(standing)
            settled[standing] = SettlingView(standing, timeIn(event.createdAt), writerOf(event))
        }
    }
    return ActsView(acts.size, acts.takeLast(MOST_ACTS).map { viewOf(it, settledById) })
}

private fun viewOf(
    act: Happened,
    settledById: Map<String, Map<String, SettlingView>>,
): ActView {
    val event = act.event
    val payload = event.payload
    val settled =
        if (event.kind == WAIVER_RECORDED) textIn(payload, "id")?.let { settledById.getValue(it).values.toList() } else null
    return ActView(
        kind = ACTS.getValue(event.kind),
        at = timeIn(event.createdAt),
        by = writerOf(event),
        phase = if (event.kind == APPROVAL_GRANTED) nameIn(payload, "phase") else act.phase,
        check = nameIn(payload, "gate"),
        standing = settled?.let { it.lastOrNull()?.standing ?: WAITING },
        settled = settled.orEmpty(),
        until = textIn(payload, "expiresAt")?.let(::timeIn),
        texts = WRITTEN_FIELDS.mapNotNull { field -> textIn(payload, field)?.let { writtenView(field, it) } },
        paths = pathsIn(payload),
    )
}

private fun writerOf(event: ReceivedEvent): String = nameIn(event.payload, "by") ?: shortened(event.actor)

private fun timeIn(text: String): String? = text.takeIf { parseWrittenTime(it) != null }

private fun nameIn(
    payload: JsonNode,
    field: String,
): String? = textIn(payload, field)?.let(::shortened)

/** The paths a break-glass names, or the files whose change was let through. */
private fun pathsIn(payload: JsonNode): PathsView? {
    val named = payload.get("paths")?.takeIf { it.isArray }?.mapNotNull { path -> path.takeIf { it.isString }?.stringValue() }
    val paths = named ?: payload.get("files")?.takeIf { it.isObject }?.propertyNames() ?: return null
    return PathsView(paths.take(MOST_PATHS).map(::shortened), paths.size)
}

private fun writtenView(
    field: String,
    text: String,
): WrittenView = WrittenView(field, beginningOf(text, LONGEST_TEXT), text.length > LONGEST_TEXT)

private fun shortened(name: String): String =
    if (name.length <= LONGEST_NAME) name else beginningOf(name, LONGEST_NAME - ELLIPSIS.length) + ELLIPSIS

/** At most this many characters of a text, never ending in half of a surrogate pair. */
private fun beginningOf(
    text: String,
    most: Int,
): String =
    when {
        text.length <= most -> text
        text[most - 1].isHighSurrogate() -> text.take(most - 1)
        else -> text.take(most)
    }
