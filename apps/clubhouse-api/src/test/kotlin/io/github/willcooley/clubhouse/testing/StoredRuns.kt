package io.github.willcooley.clubhouse.testing

import org.flywaydb.core.Flyway
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.jdbc.datasource.DriverManagerDataSource
import org.testcontainers.postgresql.PostgreSQLContainer

/** Prepares the storage of the database in [postgres], as the server's migration step does. */
fun migrate(postgres: PostgreSQLContainer) {
    Flyway.configure().dataSource(postgres.jdbcUrl, postgres.username, postgres.password).load().migrate()
}

/** The database in [postgres], its storage prepared as the server's migration step prepares it. */
fun migrated(postgres: PostgreSQLContainer): JdbcClient {
    migrate(postgres)
    return JdbcClient.create(DriverManagerDataSource(postgres.jdbcUrl, postgres.username, postgres.password))
}

/** Links [checkout] as [id], for the repository `shop`, holding nothing yet. */
fun linkedIn(
    database: JdbcClient,
    id: String,
    checkout: TestCheckout,
) {
    database
        .sql("insert into checkouts (id, repository, public_key, stored_bytes) values (:id, 'shop', :key, 0)")
        .param("id", id)
        .param("key", checkout.key)
        .update()
}

/**
 * Holds [body] as the record of run `r_1` of the checkout linked as [id]: a run of `ship` completed at `full`, marked
 * `verified`, received and checked at [FIRST_RECEIVED]. Its bytes are all the checkout has stored.
 */
fun holdingRun(
    database: JdbcClient,
    id: String,
    body: ByteArray,
) {
    database
        .sql("update checkouts set stored_bytes = :bytes where id = :id")
        .param("bytes", body.size)
        .param("id", id)
        .update()
    heldRunIn(
        database,
        HeldRunRow(checkout = id, repository = "shop", id = "r_1", receivedAt = FIRST_RECEIVED, checkedAt = FIRST_RECEIVED),
        digest = sha256(body),
    )
    database
        .sql(
            """
            insert into records (checkout_id, run_id, digest, body, received_at)
            values (:id, 'r_1', :digest, :body, cast(:at as timestamptz))
            """.trimIndent(),
        ).param("id", id)
        .param("digest", sha256(body))
        .param("body", body)
        .param("at", FIRST_RECEIVED.toString())
        .update()
}
