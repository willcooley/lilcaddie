package io.github.willcooley.clubhouse.install

import io.github.willcooley.clubhouse.ClubhouseApplication
import io.github.willcooley.clubhouse.testing.ADMINISTRATOR
import io.github.willcooley.clubhouse.testing.FIRST_RECEIVED
import io.github.willcooley.clubhouse.testing.HeldRunRow
import io.github.willcooley.clubhouse.testing.READER
import io.github.willcooley.clubhouse.testing.checkoutIn
import io.github.willcooley.clubhouse.testing.heldRunIn
import io.github.willcooley.clubhouse.testing.messagesOf
import io.github.willcooley.clubhouse.testing.projectIn
import org.flywaydb.core.Flyway
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import org.springframework.boot.builder.SpringApplicationBuilder
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.jdbc.datasource.DriverManagerDataSource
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

    @Test
    fun `adds the accounts to a storage in use, keeping what it holds and taking the new kinds of use`() {
        // Arrange
        val storage = Flyway.configure().dataSource(postgres.jdbcUrl, postgres.username, postgres.password)
        storage.target("4").load().migrate()
        val database = JdbcClient.create(DriverManagerDataSource(postgres.jdbcUrl, postgres.username, postgres.password))
        projectIn(database, "p_shop", "Shop", repositories = listOf("shop"), people = listOf("ada@example.com"))
        val add = "insert into use_record (happened_at, who, kind, what) values (now(), 'ada@example.com', :kind, '')"
        database.sql(add).param("kind", "signed-in").update()
        val held = listOf("projects", "project_repositories", "project_people", "use_record")
        val rows = { held.map { table -> database.sql("select row_to_json($table)::text from $table").query(String::class.java).list() } }
        val before = rows()

        // Act
        storage.target("latest").load().migrate()

        // Assert
        assertEquals(true, "accounts" in tables())
        assertEquals(before, rows())
        val kinds = listOf("account-added", "account-switched-on", "account-switched-off", "setup-link-made", "password-set", "password-changed")
        assertEquals(List(6) { 1 }, kinds.map { database.sql(add).param("kind", it).update() })
    }

    @Test
    fun `adds the tickets to a storage in use, keeping what it holds and taking the new kinds of use`() {
        // Arrange
        val storage = Flyway.configure().dataSource(postgres.jdbcUrl, postgres.username, postgres.password)
        storage.target("5").load().migrate()
        val database = JdbcClient.create(DriverManagerDataSource(postgres.jdbcUrl, postgres.username, postgres.password))
        projectIn(database, "p_shop", "Shop", repositories = listOf("shop"), people = listOf("ada@example.com"))
        val add = "insert into use_record (happened_at, who, kind, what) values (now(), 'ada@example.com', :kind, 'T-1')"
        database.sql(add).param("kind", "password-changed").update()
        val held = listOf("projects", "project_repositories", "project_people", "use_record")
        val rows = { held.map { table -> database.sql("select row_to_json($table)::text from $table").query(String::class.java).list() } }
        val before = rows()

        // Act
        storage.target("latest").load().migrate()

        // Assert
        assertEquals(listOf(true, true, true), listOf("tickets", "ticket_runs", "ticket_counter").map { it in tables() })
        assertEquals(before, rows())
        val kinds = listOf("ticket-made", "ticket-changed", "ticket-assigned", "ticket-deleted", "ticket-run-added", "ticket-run-removed")
        assertEquals(List(6) { 1 }, kinds.map { database.sql(add).param("kind", it).update() })
    }

    @Test
    fun `adds the documents of runs to a storage in use, empty, keeping the runs it holds and what each checkout stored`() {
        // Arrange
        val storage = Flyway.configure().dataSource(postgres.jdbcUrl, postgres.username, postgres.password)
        storage.target("8").load().migrate()
        val database = JdbcClient.create(DriverManagerDataSource(postgres.jdbcUrl, postgres.username, postgres.password))
        checkoutIn(database, "c_1", "shop")
        database.sql("update checkouts set stored_bytes = 1234").update()
        heldRunIn(database, HeldRunRow("c_1", "shop", "r_1", FIRST_RECEIVED))
        val held = {
            listOf("runs", "checkouts").flatMap { table ->
                database.sql("select row_to_json($table)::text from $table").query(String::class.java).list()
            }
        }
        val before = held()

        // Act
        storage.target("latest").load().migrate()

        // Assert
        assertEquals(2, before.size)
        assertEquals(before, held())
        val counts = listOf("document_sets", "run_documents").map { database.sql("select count(*) from $it").query(Long::class.java).single() }
        assertEquals(listOf(0L, 0L), counts)
    }

    @Test
    fun `adds the waits that are to be told to a storage in use, empty, keeping the runs it holds`() {
        // Arrange
        val storage = Flyway.configure().dataSource(postgres.jdbcUrl, postgres.username, postgres.password)
        storage.target("7").load().migrate()
        val database = JdbcClient.create(DriverManagerDataSource(postgres.jdbcUrl, postgres.username, postgres.password))
        checkoutIn(database, "c_1", "shop")
        heldRunIn(database, HeldRunRow("c_1", "shop", "r_1", FIRST_RECEIVED, state = "escalated"))
        val runs = { database.sql("select row_to_json(runs)::text from runs").query(String::class.java).list() }
        val before = runs()

        // Act
        storage.target("latest").load().migrate()

        // Assert
        assertEquals(1, before.size)
        assertEquals(before, runs())
        assertEquals(0L, database.sql("select count(*) from waits_to_tell").query(Long::class.java).single())
    }

    @Test
    fun `adds the index of what was done to tickets to a storage in use, keeping what the record of use holds`() {
        // Arrange
        val storage = Flyway.configure().dataSource(postgres.jdbcUrl, postgres.username, postgres.password)
        storage.target("6").load().migrate()
        val database = JdbcClient.create(DriverManagerDataSource(postgres.jdbcUrl, postgres.username, postgres.password))
        val add = "insert into use_record (happened_at, who, kind, what) values (now(), 'ada@example.com', :kind, :what)"
        listOf("ticket-made" to "T-1", "ticket-run-added" to "T-1, run r_1 of checkout c_1", "ticket-deleted" to "T-2", "signed-in" to "").forEach { (kind, what) ->
            database.sql(add).param("kind", kind).param("what", what).update()
        }
        val indexes = { database.sql("select indexname from pg_indexes where tablename = 'use_record'").query(String::class.java).list() }
        val rows = { database.sql("select row_to_json(use_record)::text from use_record order by id").query(String::class.java).list() }
        val before = rows()
        val indexesBefore = indexes()

        // Act
        storage.target("latest").load().migrate()

        // Assert
        assertEquals(false, "use_record_of_tickets" in indexesBefore)
        assertEquals(true, "use_record_of_tickets" in indexes())
        assertEquals(4, before.size)
        assertEquals(before, rows())
        assertEquals(1, database.sql(add).param("kind", "ticket-changed").param("what", "T-1").update())
    }
}
