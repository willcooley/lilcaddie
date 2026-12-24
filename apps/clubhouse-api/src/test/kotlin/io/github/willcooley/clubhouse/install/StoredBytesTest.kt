package io.github.willcooley.clubhouse.install

import org.flywaydb.core.Flyway
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.jdbc.datasource.DriverManagerDataSource
import org.testcontainers.junit.jupiter.Container
import org.testcontainers.junit.jupiter.Testcontainers
import org.testcontainers.postgresql.PostgreSQLContainer

private const val AT = "2026-03-01T11:00:00Z"

/** The bytes each checkout holds, as V3 counts them for a database that held records before it. */
@Testcontainers
class StoredBytesTest {
    @Container
    private val postgres = PostgreSQLContainer("postgres:18.7")

    private val database: JdbcClient by lazy {
        JdbcClient.create(DriverManagerDataSource(postgres.jdbcUrl, postgres.username, postgres.password))
    }

    private fun migrateTo(version: String) {
        Flyway
            .configure()
            .dataSource(postgres.jdbcUrl, postgres.username, postgres.password)
            .target(version)
            .load()
            .migrate()
    }

    private fun checkout(
        id: String,
        revoked: Boolean = false,
    ) {
        database
            .sql(
                """
                insert into checkouts (id, repository, public_key, revoked_at)
                values (:id, 'shop', :key, case when :revoked then cast(:at as timestamptz) end)
                """.trimIndent(),
            ).param("id", id)
            .param("key", "key-of-$id")
            .param("revoked", revoked)
            .param("at", AT)
            .update()
    }

    /** A run of the checkout whose records hold these bodies, by digest, as V1 kept them: the last is its latest. */
    private fun run(
        checkout: String,
        id: String,
        vararg bodies: Pair<String, String>,
    ) {
        database
            .sql(
                """
                insert into runs
                  (checkout_id, id, loop, state, level, mark, received_at, checked_at, digest, events, events_digest)
                values (:checkout, :id, 'ship', 'completed', 'full', 'verified', cast(:at as timestamptz),
                  cast(:at as timestamptz), :digest, 5, 'events')
                """.trimIndent(),
            ).param("checkout", checkout)
            .param("id", id)
            .param("at", AT)
            .param("digest", bodies.last().first)
            .update()
        for ((digest, body) in bodies) {
            database
                .sql(
                    """
                    insert into records (checkout_id, run_id, digest, body, received_at)
                    values (:checkout, :run, :digest, :body, cast(:at as timestamptz))
                    """.trimIndent(),
                ).param("checkout", checkout)
                .param("run", id)
                .param("digest", digest)
                .param("body", body.toByteArray(Charsets.UTF_8))
                .param("at", AT)
                .update()
        }
    }

    @Test
    fun `counts for each checkout the bytes of the body its runs hold, multi-byte text by its bytes, once migrated to V3`() {
        // Arrange
        migrateTo("1")
        checkout("c_several")
        // 7 bytes, then 8 bytes: only the second is held from V2 on.
        run("c_several", "r_1", "d_1a" to """{"n":1}""", "d_1b" to """{"n":12}""")
        // 9 bytes.
        run("c_several", "r_2", "d_2a" to """{"n":123}""")
        checkout("c_multibyte")
        // 12 characters in 13 bytes, then 15 characters in 20 bytes: three of 2 bytes, and one of 3.
        run("c_multibyte", "r_1", "d_a" to "{\"goal\":\"é\"}", "d_b" to "{\"goal\":\"ééé☕\"}")
        checkout("c_none")
        checkout("c_revoked", revoked = true)
        // 16 bytes.
        run("c_revoked", "r_1", "d_r" to """{"revoked":true}""")
        migrateTo("2")

        // Act
        migrateTo("3")

        // Assert
        val stored =
            database
                .sql("select id, stored_bytes from checkouts order by id")
                .query { row, _ -> row.getString("id") to row.getLong("stored_bytes") }
                .list()
        assertEquals(
            listOf("c_multibyte" to 20L, "c_none" to 0L, "c_revoked" to 16L, "c_several" to 17L),
            stored,
        )
    }
}
