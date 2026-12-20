package io.github.willcooley.clubhouse.checkout

import io.github.willcooley.clubhouse.access.randomText
import io.github.willcooley.clubhouse.access.sha256
import io.github.willcooley.clubhouse.project.checkoutsSeenBy
import io.github.willcooley.clubhouse.project.numberOfProjectsNaming
import io.github.willcooley.clubhouse.time.STORAGE_SECONDS
import io.github.willcooley.clubhouse.time.instantOrNullIn
import io.github.willcooley.clubhouse.time.now
import io.github.willcooley.clubhouse.time.stored
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository
import org.springframework.transaction.annotation.Transactional
import java.sql.ResultSet
import java.time.Clock
import java.time.Duration
import java.time.Instant

/** A code of exactly this age still links. */
val CODE_LIFE: Duration = Duration.ofMinutes(15)

/** A link code as it is shown, once, to the administrator who asked for it. */
class LinkCode(
    val code: String,
    val expiresAt: Instant,
)

/** What a checkout is told when it was linked. */
data class LinkedCheckout(
    val checkout: String,
    val repository: String,
)

class HeldCheckout(
    val id: String,
    val repository: String,
    val lastLevel: String?,
    val lastRecordAt: Instant?,
    val revoked: Boolean,
)

/** Where a page of checkouts ended. */
class CheckoutPlace(
    val repository: String,
    val id: String,
)

@Repository
@Transactional(timeout = STORAGE_SECONDS)
class CheckoutStore(
    private val database: JdbcClient,
    private val clock: Clock,
) {
    fun makeCode(repository: String): LinkCode {
        // The command that links takes a code beginning with "-" for an option.
        // 128 random bits in base64url: lilcaddie signs for no link code of another form.
        val code = generateSequence { randomText() }.first { !it.startsWith("-") }
        val madeAt = clock.now()
        database
            .sql("insert into link_codes (code_hash, repository, made_at) values (:hash, :repository, :madeAt)")
            .param("hash", sha256(code.toByteArray()))
            .param("repository", repository)
            .param("madeAt", stored(madeAt))
            .update()
        return LinkCode(code, madeAt + CODE_LIFE)
    }

    /** Uses `code` to link the checkout that holds `key`; null, with nothing changed, where the code is no good. */
    fun link(
        code: String,
        key: String,
    ): LinkedCheckout? {
        val now = clock.now()
        val repository =
            database
                .sql(
                    """
                    update link_codes set used_at = :now
                    where code_hash = :hash and used_at is null and made_at >= :oldest
                    returning repository
                    """.trimIndent(),
                ).param("now", stored(now))
                .param("hash", sha256(code.toByteArray()))
                .param("oldest", stored(now - CODE_LIFE))
                .query { row, _ -> row.getString("repository") }
                .optional()
                .orElse(null) ?: return null
        // A key that is known keeps its checkout, which a fresh code also links again after it was revoked.
        val checkout =
            database
                .sql(
                    """
                    insert into checkouts (id, repository, public_key) values (:id, :repository, :key)
                    on conflict (public_key) do update set repository = excluded.repository, revoked_at = null
                    returning id
                    """.trimIndent(),
                ).param("id", randomText())
                .param("repository", repository)
                .param("key", key)
                .query { row, _ -> row.getString("id") }
                .single()
        return LinkedCheckout(checkout, repository)
    }

    /** The key of a checkout that is linked; null where it is not known or was revoked. */
    @Transactional(readOnly = true, timeout = STORAGE_SECONDS)
    fun keyOf(checkout: String): String? =
        database
            .sql("select public_key from checkouts where id = :id and revoked_at is null")
            .param("id", checkout)
            .query { row, _ -> row.getString("public_key") }
            .optional()
            .orElse(null)

    /** False where no checkout has this id. One revoked before keeps the time of that. */
    fun revoke(checkout: String): Boolean =
        database
            .sql("update checkouts set revoked_at = coalesce(revoked_at, :now) where id = :id")
            .param("now", stored(clock.now()))
            .param("id", checkout)
            .update() == 1

    /**
     * The checkout as the person with the email address `seenBy` sees it: null where none has this id, and where its
     * repository is in no project that names them. Everyone's where `seenBy` is null.
     */
    @Transactional(readOnly = true, timeout = STORAGE_SECONDS)
    fun find(
        checkout: String,
        seenBy: String?,
    ): HeldCheckout? =
        database
            .checkoutsSeenBy("$SELECT_CHECKOUTS where id = :id", seenBy)
            .param("id", checkout)
            .query { row, _ -> heldCheckout(row) }
            .optional()
            .orElse(null)

    /**
     * At most `rows` checkouts, by repository, from the one after `after` on: those whose repository is in a project
     * that names the email address `seenBy`, and all of them where it is null.
     */
    @Transactional(readOnly = true, timeout = STORAGE_SECONDS)
    fun list(
        after: CheckoutPlace?,
        rows: Int,
        seenBy: String?,
    ): List<HeldCheckout> {
        val order = "order by repository, id limit :rows"
        val asked =
            if (after == null) {
                database.checkoutsSeenBy("$SELECT_CHECKOUTS where true", seenBy, order)
            } else {
                database
                    .checkoutsSeenBy("$SELECT_CHECKOUTS where (repository, id) > (:repository, :id)", seenBy, order)
                    .param("repository", after.repository)
                    .param("id", after.id)
            }
        return asked.param("rows", rows).query { row, _ -> heldCheckout(row) }.list()
    }

    /** How many projects name this email address. */
    @Transactional(readOnly = true, timeout = STORAGE_SECONDS)
    fun projectsOf(email: String): Int = database.numberOfProjectsNaming(email)
}

private const val SELECT_CHECKOUTS =
    "select id, repository, last_level, last_record_at, revoked_at is not null as revoked from checkouts"

private fun heldCheckout(row: ResultSet) =
    HeldCheckout(
        id = row.getString("id"),
        repository = row.getString("repository"),
        lastLevel = row.getString("last_level"),
        lastRecordAt = instantOrNullIn(row, "last_record_at"),
        revoked = row.getBoolean("revoked"),
    )
