package io.github.willcooley.clubhouse.install

import io.github.willcooley.clubhouse.ClubhouseApplication
import io.github.willcooley.clubhouse.testing.ADMINISTRATOR
import io.github.willcooley.clubhouse.testing.READER
import io.github.willcooley.clubhouse.testing.messagesOf
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import org.springframework.boot.builder.SpringApplicationBuilder
import org.testcontainers.junit.jupiter.Container
import org.testcontainers.junit.jupiter.Testcontainers
import org.testcontainers.postgresql.PostgreSQLContainer

@Testcontainers
class SchemaTest {
    @Container
    private val postgres = PostgreSQLContainer("postgres:18.7")

    private fun start(vararg more: String) {
        SpringApplicationBuilder(ClubhouseApplication::class.java)
            .run(
                "--server.port=0",
                "--spring.datasource.url=${postgres.jdbcUrl}",
                "--spring.datasource.username=${postgres.username}",
                "--spring.datasource.password=${postgres.password}",
                "--CLUBHOUSE_ADMINISTRATOR_KEY=$ADMINISTRATOR",
                "--CLUBHOUSE_READER_KEY=$READER",
                *more,
            ).close()
    }

    private fun tables(): List<String> =
        postgres.createConnection("").use { connection ->
            connection.createStatement().use { statement ->
                statement.executeQuery("select tablename from pg_tables where schemaname = 'public'").use {
                    generateSequence { if (it.next()) it.getString(1) else null }.toList()
                }
            }
        }

    @Test
    fun `refuses to serve where the storage was not prepared, changing nothing`() {
        // Arrange: the database is empty.

        // Act
        val refused = assertThrows<Exception> { start() }

        // Assert
        val said = messagesOf(refused)
        assertEquals(true, said.any { "migrate" in it })
        assertEquals(emptyList<String>(), tables())
    }

    @Test
    fun `prepares the storage where it is started to migrate, and serves after it`() {
        // Arrange
        start("--clubhouse.migrate=true", "--spring.main.web-application-type=none")

        // Act
        start()

        // Assert
        assertEquals(true, "records" in tables())
    }
}
