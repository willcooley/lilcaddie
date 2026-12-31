package io.github.willcooley.clubhouse.record

import io.github.willcooley.clubhouse.json.textIn
import io.github.willcooley.clubhouse.run.ESCALATED

/** The kind of the event by which a run comes to wait for a person. */
private const val COMES_TO_WAIT = "run.$ESCALATED"

/** A wait of a run for a person: the number of the event that began it, and the phase it is in, where the record names one. */
class RunWait(
    val event: Long,
    val phase: String?,
)

/**
 * The wait for a person a checked record shows its run in, where the event that began it is not among the first `held`,
 * which the server held before; null where the run does not wait, or that wait was known.
 */
fun newWaitIn(
    record: ReceivedRecord,
    held: Int,
): RunWait? {
    if (record.run.status != ESCALATED) return null
    val began = record.events.indexOfLast { it.kind == COMES_TO_WAIT }
    if (began < held) return null
    val entered = record.events.lastOrNull { it.kind == PHASE_ENTERED }
    return RunWait(record.events[began].seq, entered?.let { textIn(it.payload, "phase") })
}
