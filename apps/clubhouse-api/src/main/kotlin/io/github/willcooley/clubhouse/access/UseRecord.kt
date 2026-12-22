package io.github.willcooley.clubhouse.access

import io.github.willcooley.clubhouse.time.STORAGE_SECONDS
import io.github.willcooley.clubhouse.time.now
import io.github.willcooley.clubhouse.time.stored
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository
import org.springframework.transaction.annotation.Transactional
import java.sql.Types
import java.time.Clock

private const val LONGEST_WHAT = 500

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
}
