package io.github.willcooley.clubhouse.record

import io.github.willcooley.clubhouse.access.sha256
import io.github.willcooley.clubhouse.project.checkoutsSeenBy
import io.github.willcooley.clubhouse.run.HeldRun
import io.github.willcooley.clubhouse.run.HeldRunOfCheckout
import io.github.willcooley.clubhouse.run.RUN_COLUMNS
import io.github.willcooley.clubhouse.run.RUN_OF_CHECKOUT_COLUMNS
import io.github.willcooley.clubhouse.run.heldRun
import io.github.willcooley.clubhouse.run.heldRunOfCheckout
import io.github.willcooley.clubhouse.settings.setting
import io.github.willcooley.clubhouse.ticket.TicketStore
import io.github.willcooley.clubhouse.time.STORAGE_SECONDS
import io.github.willcooley.clubhouse.time.instantIn
import io.github.willcooley.clubhouse.time.now
import io.github.willcooley.clubhouse.time.stored
import io.github.willcooley.clubhouse.wait.WaitStore
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.core.env.ConfigurableEnvironment
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository
import org.springframework.transaction.annotation.Transactional
import org.springframework.util.unit.DataSize
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.OffsetDateTime

/** How many refusals of one checkout are kept, the latest of them. */
private const val REFUSALS_KEPT = 100

/** A checkout keeps at most one refusal of a code in this long: one sent again and again pushes out no other. */
private val ONE_OF_A_CODE: Duration = Duration.ofMinutes(1)

private const val CHECKOUT_QUOTA_SETTING = "clubhouse.checkout-quota"
private const val QUOTA_EXPECTED = "Set it to a size of 0 bytes or more, a number with a unit such as MB or GB."

/** What became of a record that agrees with itself. */
enum class Keeping { KEPT, DOES_NOT_CONTINUE, NOT_LINKED, OVER_QUOTA }

/** The latest record of a run, without its body. `size` is the body's, and 0 where the body is gone. */
class HeldRecord(
    val checkout: String,
    val key: String,
    val run: HeldRun,
    val digest: String,
    val size: Int,
)

/** Where a page of runs ended. */
class RunPlace(
    val receivedAt: Instant,
    val run: String,
)

/** Where a page of runs across checkouts ended: runs of two checkouts can be received at the same time. */
class RunEverywherePlace(
    val receivedAt: Instant,
    val checkout: String,
    val run: String,
)

class HeldRefusal(
    val at: Instant,
    val reason: String,
)

@Repository
@Transactional(timeout = STORAGE_SECONDS)
class RecordStore(
    private val database: JdbcClient,
    private val clock: Clock,
    /** The bytes of bodies each checkout may keep: those of the latest record of each of its runs. */
    val quota: DataSize,
    private val tickets: TicketStore,
    private val waits: WaitStore,
) {
    @Autowired
    constructor(
        database: JdbcClient,
        clock: Clock,
        environment: ConfigurableEnvironment,
        tickets: TicketStore,
        waits: WaitStore,
    ) : this(
        database,
        clock,
        setting(environment, CHECKOUT_QUOTA_SETTING, DataSize::class.java, QUOTA_EXPECTED) { it.takeUnless(DataSize::isNegative) },
        tickets,
        waits,
    )

    /**
     * Keeps a checked record where it continues the latest of its run, which it then is. One received before
     * changes nothing, unless it continues the latest: the same events can come at one level, then at the other.
     * Only the latest record of a run keeps its body; each earlier one keeps its digest, by which it is known again.
     * So a record counts against the [quota] for what its body adds to the one it takes the place of.
     *
     * The first record kept of a run puts the run on the ticket its start names, where that ticket takes it. No later
     * record does, so a run taken off a ticket stays off; and no record is refused for the ticket it names.
     *
     * A record that shows a wait for a person that the one held did not begins that wait, which is told later.
     */
    fun keep(
        sender: Sender,
        record: ReceivedRecord,
        mark: Mark,
        body: ByteArray,
    ): Keeping {
        val checkout = sender.checkout
        val run = record.run.id
        if (!lockLinked(checkout)) return Keeping.NOT_LINKED
        if (isLatest(checkout, run, sender.digest)) return Keeping.KEPT
        val held = eventsHeld(checkout, run)
        if (held != null && !continues(record, held)) {
            return if (holds(checkout, run, sender.digest)) Keeping.KEPT else Keeping.DOES_NOT_CONTINUE
        }
        val now = stored(clock.now())
        if (!countAgainstQuota(checkout, run, body.size, record.level, now)) return Keeping.OVER_QUOTA
        database
            .sql(
                """
                insert into runs
                  (checkout_id, id, loop, state, level, mark, received_at, checked_at, digest, events, events_digest)
                values (:checkout, :run, :loop, :state, :level, :mark, :now, :now, :digest, :events, :eventsDigest)
                on conflict (checkout_id, id) do update set
                  loop = excluded.loop, state = excluded.state, level = excluded.level, mark = excluded.mark,
                  received_at = excluded.received_at, checked_at = excluded.checked_at, digest = excluded.digest,
                  events = excluded.events, events_digest = excluded.events_digest
                """.trimIndent(),
            ).param("checkout", checkout)
            .param("run", run)
            .param("loop", record.run.loop)
            .param("state", record.run.status)
            .param("level", record.level.label)
            .param("mark", labelOf(mark))
            .param("now", now)
            .param("digest", sender.digest)
            .param("events", record.events.size)
            .param("eventsDigest", digestOf(record.events))
            .update()
        database
            .sql("update records set body = null where checkout_id = :checkout and run_id = :run and body is not null")
            .param("checkout", checkout)
            .param("run", run)
            .update()
        database
            .sql(
                """
                insert into records (checkout_id, run_id, digest, body, received_at)
                values (:checkout, :run, :digest, :body, :now)
                on conflict (checkout_id, run_id, digest) do update set body = excluded.body
                """.trimIndent(),
            ).param("checkout", checkout)
            .param("run", run)
            .param("digest", sender.digest)
            .param("body", body)
            .param("now", now)
            .update()
        if (held == null) addToNamedTicket(checkout, record)
        newWaitIn(record, held?.count ?: 0)?.let { waits.begin(checkout, run, it.event, it.phase) }
        return Keeping.KEPT
    }

    /**
     * Keeps why a record of a linked checkout was refused, unless one of the same code was kept in the last
     * [ONE_OF_A_CODE], and forgets all but the latest of that checkout.
     */
    fun refuse(
        checkout: String,
        reason: String,
        code: String?,
    ) {
        if (!lockLinked(checkout)) return
        val now = clock.now()
        database
            .sql(
                """
                insert into refusals (checkout_id, refused_at, reason, code)
                select :checkout, :now, :reason, :code
                where cast(:code as text) is null or not exists
                  (select 1 from refusals where checkout_id = :checkout and code = :code and refused_at > :since)
                """.trimIndent(),
            ).param("checkout", checkout)
            .param("now", stored(now))
            .param("reason", reason)
            .param("code", code)
            .param("since", stored(now - ONE_OF_A_CODE))
            .update()
        database
            .sql(
                """
                delete from refusals where checkout_id = :checkout and id <=
                  (select id from refusals where checkout_id = :checkout order by id desc offset :kept limit 1)
                """.trimIndent(),
            ).param("checkout", checkout)
            .param("kept", REFUSALS_KEPT)
            .update()
    }

    /** At most `rows` runs of a checkout, the one received last first, from the one after `after` on. */
    @Transactional(readOnly = true, timeout = STORAGE_SECONDS)
    fun runs(
        checkout: String,
        after: RunPlace?,
        rows: Int,
    ): List<HeldRun> {
        val order = "order by received_at desc, id desc limit :rows"
        val asked =
            if (after == null) {
                database.sql("$SELECT_RUNS where checkout_id = :checkout $order")
            } else {
                database
                    .sql("$SELECT_RUNS where checkout_id = :checkout and (received_at, id) < (:receivedAt, :run) $order")
                    .param("receivedAt", stored(after.receivedAt))
                    .param("run", after.run)
            }
        return asked
            .param("checkout", checkout)
            .param("rows", rows)
            .query { row, _ -> heldRun(row) }
            .list()
    }

    /**
     * At most `rows` runs of the checkouts the person with the email address `seenBy` sees, and of every checkout where
     * it is null: the one received last first, from the one after `after` on.
     */
    @Transactional(readOnly = true, timeout = STORAGE_SECONDS)
    fun runsEverywhere(
        seenBy: String?,
        after: RunEverywherePlace?,
        rows: Int,
    ): List<HeldRunOfCheckout> {
        val order = "order by runs.received_at desc, runs.checkout_id desc, runs.id desc limit :rows"
        val asked =
            if (after == null) {
                database.checkoutsSeenBy("$SELECT_RUNS_OF_CHECKOUTS where true", seenBy, order)
            } else {
                val afterPlace = "(runs.received_at, runs.checkout_id, runs.id) < (:receivedAt, :checkout, :run)"
                database
                    .checkoutsSeenBy("$SELECT_RUNS_OF_CHECKOUTS where $afterPlace", seenBy, order)
                    .param("receivedAt", stored(after.receivedAt))
                    .param("checkout", after.checkout)
                    .param("run", after.run)
            }
        return asked
            .param("rows", rows)
            .query { row, _ -> heldRunOfCheckout(row) }
            .list()
    }

    /** The refusals kept of a checkout, the latest first. */
    @Transactional(readOnly = true, timeout = STORAGE_SECONDS)
    fun refusals(checkout: String): List<HeldRefusal> =
        database
            .sql("select refused_at, reason from refusals where checkout_id = :checkout order by id desc limit :rows")
            .param("checkout", checkout)
            .param("rows", REFUSALS_KEPT)
            .query { row, _ -> HeldRefusal(instantIn(row, "refused_at"), row.getString("reason")) }
            .list()

    @Transactional(readOnly = true, timeout = STORAGE_SECONDS)
    fun find(
        checkout: String,
        run: String,
    ): HeldRecord? =
        database
            .sql(
                """
                select r.id, r.loop, r.state, r.level, r.mark, r.received_at, r.checked_at, r.digest, c.public_key,
                  coalesce(octet_length(b.body), 0) as size
                from runs r
                join checkouts c on c.id = r.checkout_id
                left join records b on b.checkout_id = r.checkout_id and b.run_id = r.id and b.digest = r.digest
                where r.checkout_id = :checkout and r.id = :run
                """.trimIndent(),
            ).param("checkout", checkout)
            .param("run", run)
            .query { row, _ ->
                HeldRecord(checkout, row.getString("public_key"), heldRun(row), row.getString("digest"), row.getInt("size"))
            }.optional()
            .orElse(null)

    /** The body as it is stored; null where it is gone, or became larger than it was when `held` was read. */
    @Transactional(readOnly = true, timeout = STORAGE_SECONDS)
    fun bodyOf(held: HeldRecord): ByteArray? =
        database
            .sql(
                """
                select body from records
                where checkout_id = :checkout and run_id = :run and digest = :digest and octet_length(body) <= :size
                """.trimIndent(),
            ).param("checkout", held.checkout)
            .param("run", held.run.id)
            .param("digest", held.digest)
            .param("size", held.size)
            .query { row, _ -> row.getBytes("body") }
            .optional()
            .orElse(null)

    /** Keeps the answer of a repeated check, unless a later record of the run came since `held` was read. */
    fun answer(
        held: HeldRecord,
        mark: String,
        checkedAt: Instant,
    ) {
        database
            .sql(
                """
                update runs set mark = :mark, checked_at = :checkedAt
                where checkout_id = :checkout and id = :run and digest = :digest
                """.trimIndent(),
            ).param("mark", mark)
            .param("checkedAt", stored(checkedAt))
            .param("checkout", held.checkout)
            .param("run", held.run.id)
            .param("digest", held.digest)
            .update()
    }

    /**
     * Counts a body of `bytes` against the checkout's quota in place of the one its run holds, and marks the checkout
     * as having sent at `level` at `now`. False, changing nothing, where that would take it past its quota.
     */
    private fun countAgainstQuota(
        checkout: String,
        run: String,
        bytes: Int,
        level: RecordLevel,
        now: OffsetDateTime,
    ): Boolean =
        database
            .sql(
                """
                with replaced as (
                  select coalesce(sum(octet_length(body)), 0) as bytes from records
                  where checkout_id = :checkout and run_id = :run and body is not null
                )
                update checkouts
                set stored_bytes = stored_bytes - replaced.bytes + :bytes, last_level = :level, last_record_at = :now
                from replaced
                where id = :checkout and stored_bytes - replaced.bytes + :bytes <= :quota
                """.trimIndent(),
            ).param("checkout", checkout)
            .param("run", run)
            .param("bytes", bytes)
            .param("level", level.label)
            .param("now", now)
            .param("quota", quota.toBytes())
            .update() == 1

    /**
     * Locks the checkout's row to the end of the transaction: two records of it, or a record and its revocation, come
     * one wholly after the other. False where the checkout is not linked.
     */
    private fun lockLinked(checkout: String): Boolean =
        database
            .sql("select id from checkouts where id = :checkout and revoked_at is null for no key update")
            .param("checkout", checkout)
            .query { row, _ -> row.getString("id") }
            .optional()
            .isPresent

    private fun isLatest(
        checkout: String,
        run: String,
        digest: String,
    ): Boolean =
        database
            .sql("select id from runs where checkout_id = :checkout and id = :run and digest = :digest")
            .param("checkout", checkout)
            .param("run", run)
            .param("digest", digest)
            .query { row, _ -> row.getString("id") }
            .optional()
            .isPresent

    private fun holds(
        checkout: String,
        run: String,
        digest: String,
    ): Boolean =
        database
            .sql("select digest from records where checkout_id = :checkout and run_id = :run and digest = :digest")
            .param("checkout", checkout)
            .param("run", run)
            .param("digest", digest)
            .query { row, _ -> row.getString("digest") }
            .optional()
            .isPresent

    /** The events of the record held of a run; null where none is held. */
    private fun eventsHeld(
        checkout: String,
        run: String,
    ): HeldEvents? =
        database
            .sql("select events, events_digest from runs where checkout_id = :checkout and id = :run")
            .param("checkout", checkout)
            .param("run", run)
            .query { row, _ -> HeldEvents(row.getInt("events"), row.getString("events_digest")) }
            .optional()
            .orElse(null)

    /** A ticket that does not take the run answers why, which changes nothing here: the record is kept all the same. */
    private fun addToNamedTicket(
        checkout: String,
        record: ReceivedRecord,
    ) {
        val named = ticketNamedBy(record) ?: return
        tickets.addNamed(named, checkout, record.run.id)
    }
}

/** How many events the record held of a run has, and their digest. */
private class HeldEvents(
    val count: Int,
    val digest: String,
)

/** Whether the record begins with the events of the one held, by number and hash. */
private fun continues(
    record: ReceivedRecord,
    held: HeldEvents,
): Boolean = held.count <= record.events.size && digestOf(record.events.take(held.count)) == held.digest

private const val SELECT_RUNS = "select $RUN_COLUMNS from runs"
private const val SELECT_RUNS_OF_CHECKOUTS =
    "select $RUN_OF_CHECKOUT_COLUMNS from runs join checkouts on checkouts.id = runs.checkout_id"

/** A hash is any text at `results`. With its length beside it, no two lists of events are digested alike. */
private fun digestOf(events: List<ReceivedEvent>): String =
    sha256(events.joinToString("") { "${it.seq}:${it.hash.length}:${it.hash}" }.toByteArray())
