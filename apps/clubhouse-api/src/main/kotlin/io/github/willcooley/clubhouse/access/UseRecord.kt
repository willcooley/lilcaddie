package io.github.willcooley.clubhouse.access

import io.github.willcooley.clubhouse.time.STORAGE_SECONDS
import io.github.willcooley.clubhouse.time.instantIn
import io.github.willcooley.clubhouse.time.now
import io.github.willcooley.clubhouse.time.stored
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository
import org.springframework.transaction.annotation.Transactional
import java.sql.Types
import java.time.Clock
import java.time.Instant

private const val LONGEST_WHAT = 500

/** The rows about one ticket that are read at most, the newest. */
private const val MOST_ROWS_OF_A_TICKET = 100

/** What stands in a `what` between the key of a ticket and what more the row says of it. */
const val AFTER_THE_KEY = ", "

/** What a row of the record of use is about, by the text the storage knows it under. */
enum class UseKind(
    val text: String,
) {
    SIGNED_IN("signed-in"),
    SIGN_IN_REFUSED("sign-in-refused"),
    PROJECT_MADE("project-made"),
    REPOSITORY_ADDED("repository-added"),
    REPOSITORY_REMOVED("repository-removed"),
    PERSON_ADDED("person-added"),
    PERSON_REMOVED("person-removed"),
    REFUSED("refused"),
    ACCOUNT_ADDED("account-added"),
    ACCOUNT_SWITCHED_ON("account-switched-on"),
    ACCOUNT_SWITCHED_OFF("account-switched-off"),
    SETUP_LINK_MADE("setup-link-made"),
    PASSWORD_SET("password-set"),
    PASSWORD_CHANGED("password-changed"),
    TICKET_MADE("ticket-made"),
    TICKET_CHANGED("ticket-changed"),
    TICKET_ASSIGNED("ticket-assigned"),
    TICKET_DELETED("ticket-deleted"),
    TICKET_RUN_ADDED("ticket-run-added"),
    TICKET_RUN_REMOVED("ticket-run-removed"),
}

/**
 * The kinds of the rows read of a ticket, written as the storage's index `use_record_of_tickets` names them: a row of
 * another kind is not in that index. That a ticket was deleted is not among them: nothing is read of one that is gone.
 */
private val OF_A_TICKET =
    listOf(UseKind.TICKET_MADE, UseKind.TICKET_CHANGED, UseKind.TICKET_ASSIGNED, UseKind.TICKET_RUN_ADDED, UseKind.TICKET_RUN_REMOVED)
        .joinToString(", ") { "'${it.text}'" }

/** A row of the record of use as it is read back: `who` is null where it names nobody. */
class UsedRow(
    val at: Instant,
    val who: String?,
    val kind: String,
    val what: String,
)

/** The record of use: who signed in, who was refused, and who changed which project, account or ticket. Rows are only ever added. */
@Repository
@Transactional(timeout = STORAGE_SECONDS)
class UseRecord(
    private val database: JdbcClient,
    private val clock: Clock,
) {
    /**
     * Adds one row, now: `who` as [Caller.who] names them, or null where nobody is known. Only the start of a `what`
     * longer than the storage keeps is recorded. Within a transaction of the caller's, the row is kept only if that is.
     */
    fun add(
        who: String?,
        kind: UseKind,
        what: String,
    ) {
        database
            .sql("insert into use_record (happened_at, who, kind, what) values (:happenedAt, :who, :kind, :what)")
            .param("happenedAt", stored(clock.now()))
            .param("who", who, Types.VARCHAR)
            .param("kind", kind.text)
            .param("what", what.take(LONGEST_WHAT))
            .update()
    }

    /**
     * The rows about the ticket with the key `key`, the newest first, and of those the [MOST_ROWS_OF_A_TICKET] newest:
     * each whose `what` is the key, or begins with the key and [AFTER_THE_KEY], so that `T-1` is given nothing of
     * `T-12`. Whether the caller may read the ticket is not decided here.
     */
    @Transactional(readOnly = true, timeout = STORAGE_SECONDS)
    fun ofTicket(key: String): List<UsedRow> =
        database
            .sql(
                """
                select happened_at, who, kind, what from use_record
                where kind in ($OF_A_TICKET)
                  and (what collate "C" = :key or starts_with(what collate "C", :start))
                order by id desc limit :most
                """.trimIndent(),
            ).param("key", key)
            .param("start", key + AFTER_THE_KEY)
            .param("most", MOST_ROWS_OF_A_TICKET)
            .query { row, _ -> UsedRow(instantIn(row, "happened_at"), row.getString("who"), row.getString("kind"), row.getString("what")) }
            .list()
}
