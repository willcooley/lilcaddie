package io.github.willcooley.clubhouse.wait

import io.github.willcooley.clubhouse.run.ESCALATED
import io.github.willcooley.clubhouse.time.STORAGE_SECONDS
import io.github.willcooley.clubhouse.time.now
import io.github.willcooley.clubhouse.time.stored
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.time.Duration
import java.time.Instant

/** How long after each try that was not taken a message is posted again. After the try that follows the last, it is given up. */
private val AGAIN_AFTER: List<Duration> = listOf(1L, 5L, 15L, 60L, 240L).map(Duration::ofMinutes)

private const val MOST_TICKETS = 5

private const val THIS_WAIT = "checkout_id = :checkout and run_id = :run and event = :event"

/** One wait of a run for a person: the event of its record that began it, by its number, tells it from the run's others. */
class Wait(
    val checkout: String,
    val run: String,
    val event: Long,
)

/** A wait whose message is due, with what the message names. `tickets` are the numbers of the first tickets the run is on. */
class DueWait(
    val wait: Wait,
    val tries: Int,
    val repository: String,
    val loop: String,
    val phase: String?,
    val tickets: List<Long>,
)

/** The waits that are still to be told. A server with no address to post to keeps none. */
@Repository
@Transactional(timeout = STORAGE_SECONDS)
class WaitStore(
    private val database: JdbcClient,
    private val clock: Clock,
    private val webhook: Webhook,
) {
    /** Keeps that a wait began, to be told now, in place of an earlier wait of the same run. */
    fun begin(
        checkout: String,
        run: String,
        event: Long,
        phase: String?,
    ) {
        if (webhook.host == null) return
        database
            .sql(
                """
                insert into waits_to_tell (checkout_id, run_id, event, phase, tries, due_at)
                values (:checkout, :run, :event, :phase, 0, :now)
                on conflict (checkout_id, run_id) do update set
                  event = excluded.event, phase = excluded.phase, tries = excluded.tries, due_at = excluded.due_at
                """.trimIndent(),
            ).param("checkout", checkout)
            .param("run", run)
            .param("event", event)
            // Written plainly here already: a payload can hold a text of any length, and characters the storage refuses.
            .param("phase", phase?.let(::plainName))
            .param("now", stored(clock.now()))
            .update()
    }

    /** The wait due first, or null where none is due. Forgets each due one that is over, or whose checkout was revoked. */
    fun due(): DueWait? {
        val now = stored(clock.now())
        val isAnyDue = database.sql("select exists (select 1 from waits_to_tell where due_at <= :now)").param("now", now)
        if (!isAnyDue.query(Boolean::class.java).single()) return null
        database
            .sql(
                """
                delete from waits_to_tell w using runs r, checkouts c
                where w.due_at <= :now and r.checkout_id = w.checkout_id and r.id = w.run_id and c.id = w.checkout_id
                  and (r.state <> :waiting or c.revoked_at is not null)
                """.trimIndent(),
            ).param("now", now)
            .param("waiting", ESCALATED)
            .update()
        return database
            .sql(
                """
                select w.checkout_id, w.run_id, w.event, w.phase, w.tries, r.loop, c.repository
                from waits_to_tell w
                join runs r on r.checkout_id = w.checkout_id and r.id = w.run_id
                join checkouts c on c.id = w.checkout_id
                where w.due_at <= :now
                order by w.due_at, w.checkout_id, w.run_id limit 1
                """.trimIndent(),
            ).param("now", now)
            .query { row, _ ->
                val wait = Wait(row.getString("checkout_id"), row.getString("run_id"), row.getLong("event"))
                DueWait(wait, row.getInt("tries"), row.getString("repository"), row.getString("loop"), row.getString("phase"), ticketsOf(wait))
            }.optional()
            .orElse(null)
    }

    /** Forgets a wait, told or not, unless a later one of its run took its place. */
    fun forget(wait: Wait) {
        database
            .sql("delete from waits_to_tell where $THIS_WAIT")
            .param("checkout", wait.checkout)
            .param("run", wait.run)
            .param("event", wait.event)
            .update()
    }

    /** Puts off a wait whose message was not taken, and gives when it is posted again; null where it is given up. */
    fun putOff(due: DueWait): Instant? {
        val after = AGAIN_AFTER.getOrNull(due.tries)
        if (after == null) {
            forget(due.wait)
            return null
        }
        val again = clock.now() + after
        database
            .sql("update waits_to_tell set tries = tries + 1, due_at = :again where $THIS_WAIT")
            .param("again", stored(again))
            .param("checkout", due.wait.checkout)
            .param("run", due.wait.run)
            .param("event", due.wait.event)
            .update()
        return again
    }

    /** Forgets every wait: none from before is told by a server that is given an address again later. */
    fun forgetAll() {
        database.sql("delete from waits_to_tell").update()
    }

    private fun ticketsOf(wait: Wait): List<Long> =
        database
            .sql(
                "select ticket_number from ticket_runs where checkout_id = :checkout and run_id = :run " +
                    "order by ticket_number limit :most",
            ).param("checkout", wait.checkout)
            .param("run", wait.run)
            .param("most", MOST_TICKETS)
            .query { row, _ -> row.getLong("ticket_number") }
            .list()
}
