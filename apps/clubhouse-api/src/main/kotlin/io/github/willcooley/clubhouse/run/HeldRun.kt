package io.github.willcooley.clubhouse.run

import io.github.willcooley.clubhouse.time.instantIn
import java.sql.ResultSet
import java.time.Instant

/** A run as its latest record gives it, with the latest answer to whether that record agrees with itself. */
class HeldRun(
    val id: String,
    val loop: String,
    val state: String,
    val level: String,
    val mark: String,
    val receivedAt: Instant,
    val checkedAt: Instant,
)

/** A run in a list of runs across checkouts, with its checkout and that checkout's repository. */
class HeldRunOfCheckout(
    val checkout: String,
    val repository: String,
    val run: HeldRun,
)

/** What a statement selects to give a run, to be read by [heldRun]. It reads the run from a table, or what stands for one, named `runs`. */
const val RUN_COLUMNS = "runs.id, runs.loop, runs.state, runs.level, runs.mark, runs.received_at, runs.checked_at"

/**
 * What a statement selects to give a run with its checkout and repository, to be read by [heldRunOfCheckout]. It reads
 * the run from a table, or what stands for one, named `runs`, and its checkout from one named `checkouts`.
 */
const val RUN_OF_CHECKOUT_COLUMNS = "$RUN_COLUMNS, checkouts.id as checkout, checkouts.repository"

/** The run of a row that holds the [RUN_COLUMNS]. */
fun heldRun(row: ResultSet) =
    HeldRun(
        id = row.getString("id"),
        loop = row.getString("loop"),
        state = row.getString("state"),
        level = row.getString("level"),
        mark = row.getString("mark"),
        receivedAt = instantIn(row, "received_at"),
        checkedAt = instantIn(row, "checked_at"),
    )

/** The run of a row that holds the [RUN_OF_CHECKOUT_COLUMNS]. */
fun heldRunOfCheckout(row: ResultSet) = HeldRunOfCheckout(row.getString("checkout"), row.getString("repository"), heldRun(row))
