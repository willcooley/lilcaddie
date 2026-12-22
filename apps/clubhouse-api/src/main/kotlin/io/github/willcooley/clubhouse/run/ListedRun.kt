package io.github.willcooley.clubhouse.run

import com.fasterxml.jackson.annotation.JsonUnwrapped
import io.github.willcooley.clubhouse.time.WRITTEN_TIME

/** A run as a list of runs gives it. */
data class ListedRun(
    val id: String,
    val loop: String,
    val state: String,
    val mark: String,
    val receivedAt: String,
    val checkedAt: String,
)

/** A run in a list of runs across checkouts: its checkout and repository, and the fields of a checkout's run. */
data class ListedRunOfCheckout(
    val checkout: String,
    val repository: String,
    @get:JsonUnwrapped val run: ListedRun,
)

/** A run as a list of a checkout's runs gives it. */
fun listedRun(run: HeldRun) =
    ListedRun(
        id = run.id,
        loop = run.loop,
        state = run.state,
        mark = run.mark,
        receivedAt = WRITTEN_TIME.format(run.receivedAt),
        checkedAt = WRITTEN_TIME.format(run.checkedAt),
    )

/** A run as a list of runs across checkouts gives it. */
fun listedRunOfCheckout(held: HeldRunOfCheckout) = ListedRunOfCheckout(held.checkout, held.repository, listedRun(held.run))
