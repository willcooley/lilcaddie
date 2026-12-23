package io.github.willcooley.clubhouse.access

import io.github.willcooley.clubhouse.http.Refusal
import io.github.willcooley.clubhouse.time.STORAGE_SECONDS
import io.github.willcooley.clubhouse.time.instantOrNullIn
import io.github.willcooley.clubhouse.time.now
import io.github.willcooley.clubhouse.time.stored
import org.springframework.http.HttpStatus
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository
import org.springframework.transaction.annotation.Transactional
import java.sql.ResultSet
import java.sql.Types
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.util.Locale

/** A setup link of exactly this age still works. */
val SETUP_LINK_LIFE: Duration = Duration.ofHours(72)

private const val SECRET_BYTES = 32

private const val MOST_ACCOUNTS = 1_000

private val NO_SUCH_ACCOUNT = Refusal(HttpStatus.NOT_FOUND, "No account is held under this id.")

private val ADDRESS_TAKEN =
    Refusal(HttpStatus.CONFLICT, "An account has this email address already. No account was added.")

private val TOO_MANY_ACCOUNTS =
    Refusal(
        HttpStatus.CONFLICT,
        "The server keeps at most ${String.format(Locale.ROOT, "%,d", MOST_ACCOUNTS)} accounts, and has them. No account was added.",
    )

private val ACCOUNT_IS_OFF =
    Refusal(HttpStatus.CONFLICT, "This account is off. Switch it on first. No link was made.")

private val SIGN_IN_ENDED =
    Refusal(HttpStatus.UNAUTHORIZED, "Your sign-in has ended. Sign in again. Nothing was changed.")

/** What asking for a setup link gives. */
sealed interface SetupLinkAnswer

/** A setup link, new. Its secret is given here and nowhere else: only a hash of it is kept. */
class SetupLink(
    /** The id of its account. */
    val account: String,
    val secret: String,
    val expiresAt: Instant,
) : SetupLinkAnswer

/** Why no setup link was made. Nothing was changed. */
class NoSetupLink(
    val refusal: Refusal,
) : SetupLinkAnswer

/** An account as the list of them shows it. */
class ListedAccount(
    val id: String,
    val name: String,
    val email: String,
    val isOn: Boolean,
    val passwordSet: Boolean,
    val lastSignedInAt: Instant?,
)

/** Whom a setup link is for. */
class SetupLinkOwner(
    val name: String,
    val email: String,
)

/** An account that is on, as it was read to compare a password with. No data class: its text would show the hash. */
class KeptAccount(
    val id: String,
    val email: String,
    val name: String,
    /** Null until a password is set. */
    val passwordHash: String?,
    val signInsEnded: Int,
)

/** A sign-in with an account: it is good for as long as [AccountStore.isGood] says so of its `signInsEnded`. */
class AccountSignIn(
    val signedInAt: Instant,
    val signInsEnded: Int,
)

/**
 * The accounts. A change that was made has its row in the record of use, kept with it or not at all. One asked for by
 * somebody signed in with an account is refused where that sign-in has ended by the time it is written. Passwords come
 * here only as [PasswordHash] made them, which takes its time and must be done before, holding no connection: so what
 * depends on an account read earlier is written only where the account is still as it was read.
 */
@Repository
@Transactional(timeout = STORAGE_SECONDS)
class AccountStore(
    private val database: JdbcClient,
    private val useRecord: UseRecord,
    private val clock: Clock,
) {
    /** Adds an account that is on, with its first setup link. `email` is in lower case. */
    fun add(
        name: String,
        email: String,
        by: Caller,
    ): SetupLinkAnswer {
        lockAgainstChanges()
        if (hasEnded(by)) return NoSetupLink(SIGN_IN_ENDED)
        val isTaken =
            database
                .sql("select exists (select 1 from accounts where email = :email)")
                .param("email", email)
                .query(Boolean::class.java)
                .single()
        if (isTaken) return NoSetupLink(ADDRESS_TAKEN)
        val held = database.sql("select count(*) from accounts").query(Int::class.java).single()
        if (held >= MOST_ACCOUNTS) return NoSetupLink(TOO_MANY_ACCOUNTS)
        val now = clock.now()
        val link = newLink(randomText(), now)
        database
            .sql(
                """
                insert into accounts (id, email, name, is_on, sign_ins_ended, setup_hash, setup_made_at, setup_made_by, added_at)
                values (:id, :email, :name, true, 0, :setupHash, :now, :who, :now)
                """.trimIndent(),
            ).param("id", link.account)
            .param("email", email)
            .param("name", name)
            .param("setupHash", hashOfSecret(link.secret))
            .param("now", stored(now))
            .param("who", by.who)
            .update()
        useRecord.add(by.who, UseKind.ACCOUNT_ADDED, email)
        return link
    }

    /** Every account, by name and then by email address. There are at most [MOST_ACCOUNTS]. */
    @Transactional(readOnly = true, timeout = STORAGE_SECONDS)
    fun list(): List<ListedAccount> =
        database
            .sql(
                """
                select id, name, email, is_on, password_hash is not null as password_set, last_signed_in_at
                from accounts order by name, email limit :most
                """.trimIndent(),
            ).param("most", MOST_ACCOUNTS)
            .query { row, _ ->
                ListedAccount(
                    id = row.getString("id"),
                    name = row.getString("name"),
                    email = row.getString("email"),
                    isOn = row.getBoolean("is_on"),
                    passwordSet = row.getBoolean("password_set"),
                    lastSignedInAt = instantOrNullIn(row, "last_signed_in_at"),
                )
            }.list()

    /** Makes a setup link for an account that is on, in place of any it had. */
    fun makeSetupLink(
        account: String,
        by: Caller,
    ): SetupLinkAnswer {
        lockAgainstChanges()
        if (hasEnded(by)) return NoSetupLink(SIGN_IN_ENDED)
        val now = clock.now()
        val link = newLink(account, now)
        val email =
            database
                .sql(
                    """
                    update accounts set setup_hash = :setupHash, setup_made_at = :now, setup_made_by = :who
                    where id = :account and is_on
                    returning email
                    """.trimIndent(),
                ).param("setupHash", hashOfSecret(link.secret))
                .param("now", stored(now))
                .param("who", by.who)
                .param("account", account)
                .emailOrNull() ?: return NoSetupLink(if (holds(account)) ACCOUNT_IS_OFF else NO_SUCH_ACCOUNT)
        useRecord.add(by.who, UseKind.SETUP_LINK_MADE, email)
        return link
    }

    /** Whom the setup link with this secret is for; null where it cannot be used, whatever the cause. */
    @Transactional(readOnly = true, timeout = STORAGE_SECONDS)
    fun ownerOfSetupLink(secret: String): SetupLinkOwner? =
        database
            .sql("select name, email from accounts where $LINK_WORKS")
            .param("setupHash", hashOfSecret(secret))
            .param("oldest", stored(clock.now() - SETUP_LINK_LIFE))
            .query { row, _ -> SetupLinkOwner(row.getString("name"), row.getString("email")) }
            .optional()
            .orElse(null)

    /**
     * Uses the setup link with this secret to set its account's password, which ends the sign-ins made before. False,
     * with nothing changed, where the link cannot be used, whatever the cause.
     */
    fun setPassword(
        secret: String,
        passwordHash: String,
    ): Boolean {
        val email =
            database
                .sql(
                    """
                    update accounts set password_hash = :passwordHash, sign_ins_ended = sign_ins_ended + 1,
                      $NO_SETUP_LINK
                    where $LINK_WORKS
                    returning email
                    """.trimIndent(),
                ).param("passwordHash", passwordHash)
                .param("setupHash", hashOfSecret(secret))
                .param("oldest", stored(clock.now() - SETUP_LINK_LIFE))
                .emailOrNull() ?: return false
        useRecord.add(email, UseKind.PASSWORD_SET, email)
        return true
    }

    /**
     * Changes the password of `compared`, whose present one was found right, which ends the sign-ins made before and a
     * setup link that was not used. Gives how often they were ended by now, for the sign-in at hand to go on with. Null,
     * with nothing changed, where the account was switched off, given another password or had its sign-ins ended since
     * it was read.
     */
    fun changePassword(
        compared: KeptAccount,
        passwordHash: String,
    ): Int? {
        val signInsEnded =
            database
                .sql(
                    """
                    update accounts set password_hash = :passwordHash, sign_ins_ended = sign_ins_ended + 1,
                      $NO_SETUP_LINK
                    where $STILL_AS_COMPARED and sign_ins_ended = :signInsEnded
                    returning sign_ins_ended
                    """.trimIndent(),
                ).param("passwordHash", passwordHash)
                .param("signInsEnded", compared.signInsEnded)
                .signInsEndedOrNull(compared) ?: return null
        useRecord.add(compared.email, UseKind.PASSWORD_CHANGED, compared.email)
        return signInsEnded
    }

    /**
     * The account with this email address, given in lower case, to compare a password with; null where there is none
     * and where it is off.
     */
    @Transactional(readOnly = true, timeout = STORAGE_SECONDS)
    fun findByEmail(email: String): KeptAccount? =
        database.sql("$SELECT_KEPT where email = :email and is_on").param("email", email).keptOrNull()

    /** The account with this id, to compare a password with; null where there is none and where it is off. */
    @Transactional(readOnly = true, timeout = STORAGE_SECONDS)
    fun find(account: String): KeptAccount? =
        database.sql("$SELECT_KEPT where id = :account and is_on").param("account", account).keptOrNull()

    /**
     * Signs in, now, with `compared`, whose password was found right. Null, with nothing changed, where the account was
     * switched off or given another password since it was read.
     */
    fun signedIn(compared: KeptAccount): AccountSignIn? {
        val now = clock.now()
        val signInsEnded =
            database
                .sql("update accounts set last_signed_in_at = :now where $STILL_AS_COMPARED returning sign_ins_ended")
                .param("now", stored(now))
                .signInsEndedOrNull(compared) ?: return null
        useRecord.add(compared.email, UseKind.SIGNED_IN, "with an account")
        return AccountSignIn(now, signInsEnded)
    }

    /** Whether a sign-in with this account, made when its sign-ins had been ended this often, is still good. */
    @Transactional(readOnly = true, timeout = STORAGE_SECONDS)
    fun isGood(
        account: String,
        signInsEnded: Int,
    ): Boolean =
        database
            .sql("select exists (select 1 from accounts where id = :account and is_on and sign_ins_ended = :signInsEnded)")
            .param("account", account)
            .param("signInsEnded", signInsEnded)
            .query(Boolean::class.java)
            .single()

    /**
     * Ends the account's sign-ins and its setup link with it, and the unused setup links it made for others. Gives null
     * where the account is off now, and otherwise why not. Switching off one that is off changes nothing, and is
     * recorded as nothing.
     */
    fun switchOff(
        account: String,
        by: Caller,
    ): Refusal? =
        switch(
            """
            update accounts set is_on = false, sign_ins_ended = sign_ins_ended + 1, $NO_SETUP_LINK
            where id = :account and is_on
            returning email
            """.trimIndent(),
            account,
            UseKind.ACCOUNT_SWITCHED_OFF,
            by,
        ) { email ->
            database
                .sql("update accounts set $NO_SETUP_LINK where setup_made_by = :email")
                .param("email", email)
                .update()
        }

    /**
     * The account keeps the password it had. Gives null where it is on now, and otherwise why not. Switching on one that
     * is on changes nothing, and is recorded as nothing.
     */
    fun switchOn(
        account: String,
        by: Caller,
    ): Refusal? =
        switch(
            "update accounts set is_on = true where id = :account and not is_on returning email",
            account,
            UseKind.ACCOUNT_SWITCHED_ON,
            by,
        )

    /**
     * `change` gives the email address of the account it switched, and nothing where there was none to switch.
     * `afterwards` is given that address, in the same transaction, where one was switched.
     */
    private fun switch(
        change: String,
        account: String,
        kind: UseKind,
        by: Caller,
        afterwards: (String) -> Unit = {},
    ): Refusal? {
        lockAgainstChanges()
        if (hasEnded(by)) return SIGN_IN_ENDED
        val email =
            database.sql(change).param("account", account).emailOrNull()
                ?: return if (holds(account)) null else NO_SUCH_ACCOUNT
        afterwards(email)
        useRecord.add(by.who, kind, email)
        return null
    }

    /**
     * Held until the transaction ends, so that what is counted is still so when it writes, and that no two which
     * change several accounts each wait for the other. Reading goes on meanwhile.
     */
    private fun lockAgainstChanges() {
        database.sql("lock table accounts in share row exclusive mode").update()
    }

    /**
     * Whether the sign-in of the one who asks was ended since the request was let in, which may have been long ago where
     * its body came slowly. Asked under the lock, so that it holds until the change is written. A key's never ends so.
     */
    private fun hasEnded(by: Caller): Boolean = by.account?.let { !isGood(it.id, it.signInsEnded) } ?: false

    private fun holds(account: String): Boolean =
        database
            .sql("select exists (select 1 from accounts where id = :account)")
            .param("account", account)
            .query(Boolean::class.java)
            .single()
}

private const val SELECT_KEPT = "select id, email, name, password_hash, sign_ins_ended from accounts"

/** Holds of the account whose setup link has the hash `:setupHash`, where that link can be used. */
private const val LINK_WORKS = "setup_hash = :setupHash and setup_made_at >= :oldest and is_on"

/** Assignments that leave an account without a setup link. */
private const val NO_SETUP_LINK = "setup_hash = null, setup_made_at = null, setup_made_by = null"

/** Holds of the account that was compared, where it is on and has the same password still. */
private const val STILL_AS_COMPARED = "id = :account and is_on and password_hash = :comparedHash"

private fun newLink(
    account: String,
    madeAt: Instant,
) = SetupLink(account, randomText(SECRET_BYTES), madeAt + SETUP_LINK_LIFE)

private fun hashOfSecret(secret: String): String = sha256(secret.toByteArray())

private fun JdbcClient.StatementSpec.emailOrNull(): String? =
    query { row, _ -> row.getString("email") }.optional().orElse(null)

/** What a change that holds [STILL_AS_COMPARED] and returns `sign_ins_ended` gives; null where it changed nothing. */
private fun JdbcClient.StatementSpec.signInsEndedOrNull(compared: KeptAccount): Int? =
    param("account", compared.id)
        .param("comparedHash", compared.passwordHash, Types.VARCHAR)
        .query { row, _ -> row.getInt("sign_ins_ended") }
        .optional()
        .orElse(null)

private fun JdbcClient.StatementSpec.keptOrNull(): KeptAccount? = query { row, _ -> keptAccount(row) }.optional().orElse(null)

private fun keptAccount(row: ResultSet) =
    KeptAccount(
        id = row.getString("id"),
        email = row.getString("email"),
        name = row.getString("name"),
        passwordHash = row.getString("password_hash"),
        signInsEnded = row.getInt("sign_ins_ended"),
    )
