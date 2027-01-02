package io.github.willcooley.clubhouse.document

import io.github.willcooley.clubhouse.checkout.lockLinked
import io.github.willcooley.clubhouse.record.RecordStore
import io.github.willcooley.clubhouse.time.STORAGE_SECONDS
import io.github.willcooley.clubhouse.time.instantIn
import io.github.willcooley.clubhouse.time.now
import io.github.willcooley.clubhouse.time.stored
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository
import org.springframework.transaction.annotation.Transactional
import tools.jackson.databind.json.JsonMapper
import tools.jackson.module.kotlin.readValue
import java.time.Clock
import java.time.Instant

/** What became of a set of documents that has the form of one. */
enum class SetKeeping { KEPT, NOT_LINKED, NO_SUCH_RUN, OVER_QUOTA }

class HeldDocument(
    val file: String,
    val bytes: Int,
)

/** The documents held of a run, without their texts. */
class HeldDocuments(
    /** Null where no set was received. */
    val receivedAt: Instant?,
    val documents: List<HeldDocument>,
    val leftOut: List<LeftOut>,
)

private class HeldSet(
    val receivedAt: Instant,
    val leftOut: String,
)

@Repository
@Transactional(timeout = STORAGE_SECONDS)
class DocumentStore(
    private val database: JdbcClient,
    private val clock: Clock,
    private val records: RecordStore,
    private val json: JsonMapper,
) {
    /**
     * Keeps a set of `bytes` as the documents of its run, in place of the one held. It counts against the quota the
     * checkout's records count against, for what it adds to the set it takes the place of.
     */
    fun keep(
        checkout: String,
        set: DocumentSet,
        bytes: Int,
    ): SetKeeping {
        if (!database.lockLinked(checkout)) return SetKeeping.NOT_LINKED
        if (!holdsRun(checkout, set.run)) return SetKeeping.NO_SUCH_RUN
        if (!countAgainstQuota(checkout, set.run, bytes)) return SetKeeping.OVER_QUOTA
        // Its documents go with it.
        database
            .sql("delete from document_sets where checkout_id = :checkout and run_id = :run")
            .param("checkout", checkout)
            .param("run", set.run)
            .update()
        database
            .sql(
                """
                insert into document_sets (checkout_id, run_id, received_at, bytes, left_out)
                values (:checkout, :run, :now, :bytes, cast(:leftOut as jsonb))
                """.trimIndent(),
            ).param("checkout", checkout)
            .param("run", set.run)
            .param("now", stored(clock.now()))
            .param("bytes", bytes)
            .param("leftOut", json.writeValueAsString(set.leftOut))
            .update()
        add(checkout, set.run, set.documents)
        return SetKeeping.KEPT
    }

    /** What is held of a run's documents; null where the checkout has no such run. */
    @Transactional(readOnly = true, timeout = STORAGE_SECONDS)
    fun listOf(
        checkout: String,
        run: String,
    ): HeldDocuments? {
        if (!holdsRun(checkout, run)) return null
        val set =
            database
                .sql("select received_at, left_out from document_sets where checkout_id = :checkout and run_id = :run")
                .param("checkout", checkout)
                .param("run", run)
                .query { row, _ -> HeldSet(instantIn(row, "received_at"), row.getString("left_out")) }
                .optional()
                .orElse(null) ?: return HeldDocuments(null, emptyList(), emptyList())
        val documents =
            database
                .sql("select file, bytes from run_documents where checkout_id = :checkout and run_id = :run order by position")
                .param("checkout", checkout)
                .param("run", run)
                .query { row, _ -> HeldDocument(row.getString("file"), row.getInt("bytes")) }
                .list()
        return HeldDocuments(set.receivedAt, documents, json.readValue<List<LeftOut>>(set.leftOut))
    }

    /** The text held of one file of a run; null where there is none. */
    @Transactional(readOnly = true, timeout = STORAGE_SECONDS)
    fun textOf(
        checkout: String,
        run: String,
        file: String,
    ): String? =
        database
            .sql("select body from run_documents where checkout_id = :checkout and run_id = :run and file = :file")
            .param("checkout", checkout)
            .param("run", run)
            .param("file", file)
            .query { row, _ -> row.getString("body") }
            .optional()
            .orElse(null)

    private fun holdsRun(
        checkout: String,
        run: String,
    ): Boolean =
        database
            .sql("select id from runs where checkout_id = :checkout and id = :run")
            .param("checkout", checkout)
            .param("run", run)
            .query { row, _ -> row.getString("id") }
            .optional()
            .isPresent

    /** False, changing nothing, where a set of `bytes` in place of the one held would take the checkout past its quota. */
    private fun countAgainstQuota(
        checkout: String,
        run: String,
        bytes: Int,
    ): Boolean =
        database
            .sql(
                """
                with replaced as (
                  select coalesce(sum(bytes), 0) as bytes from document_sets where checkout_id = :checkout and run_id = :run
                )
                update checkouts set stored_bytes = stored_bytes - replaced.bytes + :bytes
                from replaced
                where id = :checkout and stored_bytes - replaced.bytes + :bytes <= :quota
                """.trimIndent(),
            ).param("checkout", checkout)
            .param("run", run)
            .param("bytes", bytes)
            .param("quota", records.quota.toBytes())
            .update() == 1

    /** Adds them in one statement, each with its place in the list. */
    private fun add(
        checkout: String,
        run: String,
        documents: List<SentDocument>,
    ) {
        database
            .sql(
                """
                insert into run_documents (checkout_id, run_id, position, file, body, bytes)
                select :checkout, :run, sent.place - 1, sent.file, sent.body, sent.bytes
                from unnest(cast(:files as text[]), cast(:bodies as text[]), cast(:sizes as integer[]))
                  with ordinality as sent (file, body, bytes, place)
                """.trimIndent(),
            ).param("checkout", checkout)
            .param("run", run)
            .param("files", documents.map { it.file }.toTypedArray())
            .param("bodies", documents.map { it.text }.toTypedArray())
            .param("sizes", documents.map { it.bytes }.toTypedArray())
            .update()
    }
}
