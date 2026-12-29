package io.github.willcooley.clubhouse.record

import io.github.willcooley.clubhouse.access.sha256
import io.github.willcooley.clubhouse.run.HeldRun
import io.github.willcooley.clubhouse.run.NOT_VERIFIED
import io.github.willcooley.clubhouse.time.now
import org.springframework.stereotype.Component
import java.time.Clock
import java.time.Instant

/** The database's driver holds a body as hexadecimal text while it makes the bytes of it. */
private const val HEAP_TO_LOAD_A_BYTE = 3L

/** A mark as it is stored and shown. */
fun labelOf(mark: Mark): String = mark.name.lowercase()

/** A held run with the answer just given. Where its record can no longer be read it has no goal, no phases and null for acts. */
class CheckedRun(
    val run: HeldRun,
    val mark: String,
    val checkedAt: Instant,
    val goal: String?,
    val phases: List<PhaseView>,
    val acts: ActsView?,
)

/** Checks a held record again, from nothing but what is stored. */
@Component
class RepeatCheck(
    private val store: RecordStore,
    private val memory: RecordMemory,
    private val clock: Clock,
) {
    /** The run with the new answer, which is kept in place of the earlier one; null where no such run is held. */
    fun check(
        checkout: String,
        run: String,
    ): CheckedRun? {
        val held = store.find(checkout, run) ?: return null
        val checked =
            if (held.size > MAX_RECORD_BYTES) {
                checked(held, null)
            } else {
                memory.taking(held.size.toLong(), HEAP_TO_LOAD_A_BYTE * held.size, { store.bodyOf(held) }) { body ->
                    checked(held, body)
                }
            }
        store.answer(held, checked.mark, checked.checkedAt)
        return checked
    }

    private fun checked(
        held: HeldRecord,
        body: ByteArray?,
    ): CheckedRun {
        val record = body?.let(::readable)
        val isTheOneReceived = body != null && sha256(body) == held.digest && record?.run?.id == held.run.id
        return CheckedRun(
            run = held.run,
            mark = if (record != null && isTheOneReceived) markOf(record, held.key) else NOT_VERIFIED,
            checkedAt = clock.now(),
            goal = record?.run?.goal,
            phases = record?.let(::runPhases).orEmpty(),
            acts = record?.let(::runActs),
        )
    }
}

/** A body that is no record any more is an answer here, and not a failure: it does not agree with itself. */
private fun readable(body: ByteArray): ReceivedRecord? =
    try {
        readRecord(body)
    } catch (_: RecordRefused) {
        null
    }

private fun markOf(
    record: ReceivedRecord,
    key: String,
): String =
    try {
        labelOf(checkRecord(record, key))
    } catch (_: RecordRefused) {
        NOT_VERIFIED
    }
