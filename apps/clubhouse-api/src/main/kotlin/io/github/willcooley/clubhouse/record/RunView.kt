package io.github.willcooley.clubhouse.record

import io.github.willcooley.clubhouse.json.textIn
import tools.jackson.databind.JsonNode

internal const val PHASE_ENTERED = "phase.entered"
private const val GATES_EVALUATED = "gates.evaluated"

/** A check that is not `required` only advises: its phase can pass without it. */
data class CheckView(
    val name: String,
    val passed: Boolean,
    val required: Boolean,
    /** False where the check could not be judged. */
    val evaluated: Boolean = true,
)

data class PhaseView(
    val name: String,
    val checks: List<CheckView>,
)

/**
 * The phases a run went through, in the order it first entered them, each with the checks of its latest judging.
 * What a payload holds is not part of the record's format, so an event without the fields read here shows nothing.
 */
fun runPhases(record: ReceivedRecord): List<PhaseView> {
    val phases = linkedMapOf<String, List<CheckView>>()
    for (event in record.events) {
        val phase = textIn(event.payload, "phase") ?: continue
        when (event.kind) {
            PHASE_ENTERED -> phases.putIfAbsent(phase, emptyList())
            GATES_EVALUATED -> phases[phase] = checksIn(event.payload)
        }
    }
    return phases.map { (name, checks) -> PhaseView(name, checks) }
}

private fun checksIn(payload: JsonNode): List<CheckView> =
    payload.path("results").mapNotNull { result ->
        val name = textIn(result, "gate")
        val passed = flagIn(result, "pass")
        // One that is not said to be advice is required: a real failure must not pass for advice.
        if (name == null || passed == null) {
            null
        } else {
            CheckView(name, passed, flagIn(result, "enforced") ?: true, flagIn(result, "evaluated") ?: true)
        }
    }

private fun flagIn(
    json: JsonNode,
    field: String,
): Boolean? = json.get(field)?.takeIf { it.isBoolean }?.booleanValue()
