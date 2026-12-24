package io.github.willcooley.clubhouse.record

import io.github.willcooley.clubhouse.json.textIn
import io.github.willcooley.clubhouse.ticket.numberIn

private const val TICKET = "ticket"

/**
 * The number of the ticket a record's run names: the `ticket` its first `run.started` holds, where that is the text of
 * a key. Null where it names none; what a payload holds is not part of the record's format, so anything else there
 * names none either.
 */
fun ticketNamedBy(record: ReceivedRecord): Long? =
    record.events
        .firstOrNull { it.kind == RUN_STARTED }
        ?.let { textIn(it.payload, TICKET) }
        ?.let(::numberIn)
