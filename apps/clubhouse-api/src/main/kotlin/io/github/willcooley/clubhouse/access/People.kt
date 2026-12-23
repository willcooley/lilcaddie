package io.github.willcooley.clubhouse.access

import io.github.willcooley.clubhouse.time.STORAGE_SECONDS
import io.github.willcooley.clubhouse.time.now
import io.github.willcooley.clubhouse.time.stored
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.time.Instant

/** A person as the identity provider names them, each text within what the storage keeps, the address in lower case. */
class Person(
    val subject: String,
    val email: String,
    val name: String,
)

/** Who has signed in with a company account: what the sign-in itself gives, and when. */
@Repository
@Transactional(timeout = STORAGE_SECONDS)
class People(
    private val database: JdbcClient,
    private val useRecord: UseRecord,
    private val clock: Clock,
) {
    /**
     * Keeps `person` as signed in now, and gives that time. A subject seen before keeps its row and its first time:
     * two sign-ins of one person at once leave one row. The record of use gains its row with it, or neither is kept.
     */
    fun signedIn(person: Person): Instant {
        val now = clock.now()
        database
            .sql(
                """
                insert into people (subject, email, name, first_signed_in_at, last_signed_in_at)
                values (:subject, :email, :name, :now, :now)
                on conflict (subject) do update
                set email = excluded.email, name = excluded.name, last_signed_in_at = excluded.last_signed_in_at
                """.trimIndent(),
            ).param("subject", person.subject)
            .param("email", person.email)
            .param("name", person.name)
            .param("now", stored(now))
            .update()
        useRecord.add(person.email, UseKind.SIGNED_IN, "")
        return now
    }
}
