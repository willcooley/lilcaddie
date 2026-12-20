package io.github.willcooley.clubhouse.install

import com.zaxxer.hikari.HikariDataSource
import io.github.willcooley.clubhouse.ClubhouseApplication
import io.github.willcooley.clubhouse.checkout.ServerAddress
import io.github.willcooley.clubhouse.record.RecordStore
import io.github.willcooley.clubhouse.record.UploadTimeout
import io.github.willcooley.clubhouse.testing.ADMINISTRATOR
import io.github.willcooley.clubhouse.testing.ANOTHER_READER
import io.github.willcooley.clubhouse.testing.MADE_FOR_A_TEST
import io.github.willcooley.clubhouse.testing.PART_OF_THE_KEY
import io.github.willcooley.clubhouse.testing.READER
import io.github.willcooley.clubhouse.testing.READER_WITH_AN_ESCAPED_PLACEHOLDER
import io.github.willcooley.clubhouse.testing.READER_WITH_A_PLACEHOLDER
import io.github.willcooley.clubhouse.testing.ServerJvm
import io.github.willcooley.clubhouse.testing.messagesOf
import io.github.willcooley.clubhouse.testing.migrate
import io.github.willcooley.clubhouse.testing.namingOf
import org.apache.coyote.http11.AbstractHttp11Protocol
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import org.junit.jupiter.api.extension.ExtendWith
import org.junit.jupiter.api.io.TempDir
import org.springframework.beans.factory.config.BeanPostProcessor
import org.springframework.boot.builder.SpringApplicationBuilder
import org.springframework.boot.test.system.CapturedOutput
import org.springframework.boot.test.system.OutputCaptureExtension
import org.springframework.boot.tomcat.TomcatWebServer
import org.springframework.boot.web.server.context.WebServerApplicationContext
import org.springframework.context.ApplicationContextInitializer
import org.springframework.context.ConfigurableApplicationContext
import org.springframework.util.unit.DataSize
import org.testcontainers.junit.jupiter.Container
import org.testcontainers.junit.jupiter.Testcontainers
import org.testcontainers.postgresql.PostgreSQLContainer
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.nio.file.Files
import java.nio.file.Path
import java.time.Duration
import java.util.Collections

/**
 * The optional settings as an administrator gives them. Compose passes a setting written empty in `.env`, as
 * `CLUBHOUSE_CHECKOUT_QUOTA=`, as an empty value: the server takes one given empty as not given, keeping the default
 * the README names, the database's address and user among them, and refuses one it cannot read by the environment
 * variable a person sets, the value as it was given and what it expects, never showing what another setting holds. A
 * setting is given here as an argument, which the server reads in place of the environment variable of the same name,
 * or, to a server started in a JVM of its own, in its environment. The database's user is `clubhouse`, the user the
 * server has where none is given.
 */
@Testcontainers
class EmptySettingsTest {
    @TempDir lateinit var folder: Path

    @Container
    private val postgres = PostgreSQLContainer("postgres:18.7").withUsername(DEFAULT_USER)

    /** The optional settings that have a default, each given empty. */
    private val givenEmpty =
        arrayOf("--CLUBHOUSE_CHECKOUT_QUOTA=", "--CLUBHOUSE_UPLOAD_IDLE_LIMIT=", "--CLUBHOUSE_LONGEST_UPLOAD=")

    private fun start(vararg more: String): ConfigurableApplicationContext = startedWith(*database(), *more)

    /** The server, with the two keys and these settings only: where the database is, among them, or not. */
    private fun startedWith(vararg settings: String): ConfigurableApplicationContext = startedWithReaderKey(READER, *settings)

    /** As [startedWith], with [reader] for the reader's key. */
    private fun startedWithReaderKey(
        reader: String,
        vararg settings: String,
    ): ConfigurableApplicationContext =
        SpringApplicationBuilder(ClubhouseApplication::class.java)
            .run(
                "--server.port=0",
                "--CLUBHOUSE_ADMINISTRATOR_KEY=$ADMINISTRATOR",
                "--CLUBHOUSE_READER_KEY=$reader",
                *settings,
            )

    /** The settings a server started in a JVM of its own needs, given in its environment. */
    private val needed = mapOf("CLUBHOUSE_ADMINISTRATOR_KEY" to ADMINISTRATOR, "CLUBHOUSE_READER_KEY" to READER)

    /** Where a server started in a JVM of its own finds the database. */
    private fun database(): Array<String> =
        arrayOf(
            "--spring.datasource.url=${postgres.jdbcUrl}",
            "--spring.datasource.username=${postgres.username}",
            "--spring.datasource.password=${postgres.password}",
        )

    /** The status of the answer to asking [path] of the server, unsigned. */
    private fun statusOf(
        server: ServerJvm,
        path: String,
    ): Int =
        HttpClient.newHttpClient().use {
            it.send(HttpRequest.newBuilder(URI("${server.address}$path")).build(), HttpResponse.BodyHandlers.discarding()).statusCode()
        }

    /**
     * The status of the answer to signing in with [key] to [server], started in this JVM, as the page signs in: with a
     * token against forged requests in a cookie and in a header.
     */
    private fun signingInWith(
        server: ConfigurableApplicationContext,
        key: String,
    ): Int {
        val port = checkNotNull((server as WebServerApplicationContext).webServer) { "The server has no web server." }.port
        return signingInWith("http://localhost:$port", key)
    }

    /** As [signingInWith] a server started in this JVM, to the server at [address], such as one in a JVM of its own. */
    private fun signingInWith(
        address: String,
        key: String,
    ): Int {
        val asJson = key.replace("\\", "\\\\").replace("\"", "\\\"")
        val signIn =
            HttpRequest
                .newBuilder(URI("$address/api/session"))
                .header("Content-Type", "application/json")
                .header("Cookie", "XSRF-TOKEN=$TOKEN_AGAINST_FORGERY")
                .header("X-XSRF-TOKEN", TOKEN_AGAINST_FORGERY)
                .POST(HttpRequest.BodyPublishers.ofString("""{"key":"$asJson"}"""))
                .build()
        return HttpClient.newHttpClient().use { it.send(signIn, HttpResponse.BodyHandlers.discarding()).statusCode() }
    }

    private fun migrated() {
        migrate(postgres)
    }

    private fun tables(): List<String> = rowsOf("select tablename from pg_tables where schemaname = 'public'")

    /** The first column of each row [query] gives, asked as the database's own user. */
    private fun rowsOf(query: String): List<String> =
        postgres.createConnection("").use { connection ->
            connection.createStatement().use { statement ->
                statement.executeQuery(query).use {
                    generateSequence { if (it.next()) it.getString(1) else null }.toList()
                }
            }
        }

    /** Makes [user] a user of the database, with the database's password, who may make tables. */
    private fun anotherUser(user: String) {
        postgres.createConnection("").use { connection ->
            connection.createStatement().use { statement ->
                statement.execute("create role \"$user\" login password '${postgres.password}'")
                statement.execute("grant usage, create on schema public to \"$user\"")
            }
        }
    }

    /**
     * The address of the database for which the server, started as [startedWith] starts it with these [settings], made
     * its pool of connections: read from the pool once the start has ended, whether or not a database answered there.
     */
    private fun databaseAddressOf(vararg settings: String): String {
        val pools = Collections.synchronizedList(mutableListOf<HikariDataSource>())
        val noting =
            ApplicationContextInitializer<ConfigurableApplicationContext> { context ->
                context.beanFactory.addBeanPostProcessor(
                    object : BeanPostProcessor {
                        override fun postProcessAfterInitialization(
                            bean: Any,
                            beanName: String,
                        ): Any {
                            if (bean is HikariDataSource) pools += bean
                            return bean
                        }
                    },
                )
            }
        val failed =
            try {
                SpringApplicationBuilder(ClubhouseApplication::class.java)
                    .initializers(noting)
                    .run("--CLUBHOUSE_ADMINISTRATOR_KEY=$ADMINISTRATOR", "--CLUBHOUSE_READER_KEY=$READER", *settings)
                    .close()
                null
            } catch (refused: Exception) {
                // Whether a database answers at that address is not what is asked: this machine may run one there or not.
                refused
            }
        return checkNotNull(pools.singleOrNull()?.jdbcUrl) {
            "The server made ${pools.size} pools of connections. ${failed?.let(::messagesOf).orEmpty()}"
        }
    }

    /** The quota, the idle limit Tomcat was given in milliseconds, and the longest upload, as the server took them. */
    private fun settingsOf(server: ConfigurableApplicationContext): Triple<DataSize, Int, Duration> {
        val tomcat = (server as WebServerApplicationContext).webServer as TomcatWebServer
        val protocol = tomcat.tomcat.connector.protocolHandler as AbstractHttp11Protocol<*>
        return Triple(
            server.getBean(RecordStore::class.java).quota,
            protocol.connectionUploadTimeout,
            server.getBean(UploadTimeout::class.java).longest,
        )
    }

    @Test
    fun `prepares the storage where the optional settings are given empty`() {
        // Arrange: the database is empty.

        // Act
        start("--clubhouse.migrate=true", "--spring.main.web-application-type=none", *givenEmpty).close()

        // Assert
        assertEquals(true, "records" in tables())
    }

    @Test
    fun `serves with the defaults where the optional settings are given empty`() {
        // Arrange
        migrated()

        // Act
        val server = start(*givenEmpty)

        // Assert
        server.use { assertEquals(Triple(DataSize.ofGigabytes(1), 10_000, Duration.ofSeconds(30)), settingsOf(it)) }
    }

    @Test
    fun `refuses to start with a quota that is no size, naming the setting, what was given and what it expects`() {
        // Arrange
        migrated()

        // Act
        val refused = assertThrows<Exception> { start("--CLUBHOUSE_CHECKOUT_QUOTA=lots").close() }

        // Assert
        val said = messagesOf(refused)
        val naming = said.filter { "CLUBHOUSE_CHECKOUT_QUOTA" in it }
        assertEquals(true, naming.any { "lots" in it && "MB or GB" in it }, said.joinToString("\n"))
    }

    @Test
    fun `refuses to start with a quota below nothing, naming the setting and the value as it was given`() {
        // Arrange
        migrated()

        // Act
        val refused = assertThrows<Exception> { start("--CLUBHOUSE_CHECKOUT_QUOTA=-1MB").close() }

        // Assert
        val said = messagesOf(refused)
        assertEquals(true, said.any { "CLUBHOUSE_CHECKOUT_QUOTA" in it && "-1MB" in it }, said.joinToString("\n"))
        assertEquals(emptyList<String>(), said.filter { "-1048576B" in it })
    }

    @Test
    fun `refuses to start with an idle limit shorter than lilcaddie waits, naming the setting and the value as it was given`() {
        // Arrange
        migrated()

        // Act
        val refused = assertThrows<Exception> { start("--CLUBHOUSE_UPLOAD_IDLE_LIMIT=1s").close() }

        // Assert
        val said = messagesOf(refused)
        val asGiven = Regex("""(^|\W)1s(\W|$)""")
        assertEquals(true, said.any { "CLUBHOUSE_UPLOAD_IDLE_LIMIT" in it && asGiven.containsMatchIn(it) }, said.joinToString("\n"))
        assertEquals(emptyList<String>(), said.filter { "PT1S" in it })
    }

    @Test
    fun `refuses to start with a quota that refers to itself, naming the setting, and does not overflow its stack`() {
        // Arrange
        migrated()

        // Act
        val refused = assertThrows<Exception> { start("--CLUBHOUSE_CHECKOUT_QUOTA=\${CLUBHOUSE_CHECKOUT_QUOTA}").close() }

        // Assert
        val chain = generateSequence<Throwable>(refused) { it.cause }.toList()
        assertEquals(emptyList<String>(), chain.filterIsInstance<StackOverflowError>().map { it.toString() })
        assertEquals(true, messagesOf(refused).any { "CLUBHOUSE_CHECKOUT_QUOTA" in it }, messagesOf(refused).joinToString("\n"))
    }

    @Test
    fun `refuses to start with a longest upload that refers to itself, naming the setting, and does not overflow its stack`() {
        // Arrange
        migrated()

        // Act
        val refused = assertThrows<Exception> { start("--CLUBHOUSE_LONGEST_UPLOAD=\${CLUBHOUSE_LONGEST_UPLOAD}").close() }

        // Assert
        val chain = generateSequence<Throwable>(refused) { it.cause }.toList()
        assertEquals(emptyList<String>(), chain.filterIsInstance<StackOverflowError>().map { it.toString() })
        assertEquals(true, messagesOf(refused).any { "CLUBHOUSE_LONGEST_UPLOAD" in it }, messagesOf(refused).joinToString("\n"))
    }

    @Test
    fun `serves at the address it has where none is given, where CLUBHOUSE_ADDRESS is given empty`() {
        // Arrange
        migrated()

        // Act
        val server = start("--CLUBHOUSE_ADDRESS=")

        // Assert
        server.use { assertEquals("http://localhost:8080", it.getBean(ServerAddress::class.java).text) }
    }

    @Test
    fun `refuses to start with an address that is no server's, naming the setting and both beginnings it takes`() {
        // Arrange
        migrated()

        // Act
        val refused = assertThrows<Exception> { start("--CLUBHOUSE_ADDRESS=clubhouse.example.com").close() }

        // Assert
        val said = messagesOf(refused)
        val naming = said.filter { "CLUBHOUSE_ADDRESS" in it }
        assertEquals(true, naming.any { "http://" in it && "https://" in it }, said.joinToString("\n"))
    }

    @Test
    fun `starts where the optional settings are given empty in its environment, as compose gives them`() {
        // Arrange
        migrated()
        val emptyInEnvironment = listOf("CLUBHOUSE_CHECKOUT_QUOTA", "CLUBHOUSE_UPLOAD_IDLE_LIMIT", "CLUBHOUSE_LONGEST_UPLOAD")
        val settings = needed + emptyInEnvironment.associateWith { "" }

        // Act
        val server = ServerJvm.started(folder, null, settings, arguments = database())

        // Assert
        server.use { assertEquals(401, statusOf(it, "/api/checkouts"), it.said()) }
    }

    @Test
    fun `serves the page from the folder it has where none is given, where CLUBHOUSE_PAGE is given empty in its environment`() {
        // Arrange
        migrated()
        val working = Files.createDirectories(folder.resolve("apps", "clubhouse-api"))
        val pages = Files.createDirectories(folder.resolve("apps", "clubhouse-web", "dist"))
        Files.writeString(pages.resolve("index.html"), "<p nonce=\"{{nonce}}\">The page in the folder it has by default</p>")

        // Act
        val server = ServerJvm.started(folder, null, needed + ("CLUBHOUSE_PAGE" to ""), working, *database())

        // Assert
        server.use {
            val asked = HttpRequest.newBuilder(URI("${it.address}/")).build()
            val page = HttpClient.newHttpClient().use { http -> http.send(asked, HttpResponse.BodyHandlers.ofString()) }
            assertEquals(200 to true, page.statusCode() to ("The page in the folder it has by default" in page.body()), it.said())
        }
    }

    @Test
    fun `refuses to start with a quota given as the reader's key, naming the setting and saying nothing of the key`() {
        // Arrange
        migrated()
        val settings = needed + ("CLUBHOUSE_CHECKOUT_QUOTA" to "\${CLUBHOUSE_READER_KEY}")

        // Act
        val said = ServerJvm.refused(folder, null, settings, arguments = database())

        // Assert
        assertEquals(true, namingOf("CLUBHOUSE_CHECKOUT_QUOTA").containsMatchIn(said), said)
        assertEquals(false, READER in said, "The server showed the reader's key.")
    }

    @Test
    fun `refuses to start with a quota whose placeholder names nothing given, naming the setting and what was given`() {
        // Arrange
        migrated()

        // Act
        val refused = assertThrows<Exception> { start("--CLUBHOUSE_CHECKOUT_QUOTA=\${NOPE}").close() }

        // Assert
        val said = messagesOf(refused)
        assertEquals(true, said.any { namingOf("CLUBHOUSE_CHECKOUT_QUOTA").containsMatchIn(it) && "NOPE" in it }, said.joinToString("\n"))
    }

    @Test
    fun `goes to the database at the address it has where none is given, where CLUBHOUSE_DATABASE_URL is given empty`() {
        // Arrange: whatever listens at that address, or nothing, the address is read from the server, not from a socket.
        val given = arrayOf("--CLUBHOUSE_DATABASE_URL=", "--spring.datasource.password=${postgres.password}", "--spring.main.web-application-type=none")

        // Act
        val address = databaseAddressOf(*given)

        // Assert
        assertEquals("jdbc:postgresql://$DEFAULT_HOST:$DEFAULT_PORT/$DEFAULT_DATABASE", address)
    }

    @Test
    fun `prepares the storage as the user it has where none is given, where CLUBHOUSE_DATABASE_USER is given empty`() {
        // Arrange: the database is empty, and its user is the one the server has by default.

        // Act
        startedWith(
            "--spring.datasource.url=${postgres.jdbcUrl}",
            "--CLUBHOUSE_DATABASE_USER=",
            "--spring.datasource.password=${postgres.password}",
            "--clubhouse.migrate=true",
            "--spring.main.web-application-type=none",
        ).close()

        // Assert
        assertEquals(true, "records" in tables())
    }

    @Test
    fun `prepares the storage as the user given in CLUBHOUSE_DATABASE_USER, where it is not the one it has by default`() {
        // Arrange: the database is empty, and has a user besides the one the server has by default.
        anotherUser(ANOTHER_USER)

        // Act
        startedWith(
            "--CLUBHOUSE_DATABASE_URL=${postgres.jdbcUrl}",
            "--CLUBHOUSE_DATABASE_USER=$ANOTHER_USER",
            "--CLUBHOUSE_DATABASE_PASSWORD=${postgres.password}",
            "--clubhouse.migrate=true",
            "--spring.main.web-application-type=none",
        ).close()

        // Assert
        assertEquals(listOf(ANOTHER_USER), rowsOf("select tableowner from pg_tables where tablename = 'records'"))
    }

    @Test
    fun `refuses to start with trusted proxies given as the reader's key, naming the setting and saying nothing of the key`() {
        // Arrange
        migrated()
        val settings = needed + ("CLUBHOUSE_TRUSTED_PROXIES" to "\${CLUBHOUSE_READER_KEY}")

        // Act
        val said = ServerJvm.refused(folder, null, settings, arguments = database())

        // Assert
        assertEquals(false, READER in said, "The server showed the reader's key.")
        assertEquals(true, namingOf("CLUBHOUSE_TRUSTED_PROXIES").containsMatchIn(said), said)
    }

    @Test
    fun `serves without its page where CLUBHOUSE_PAGE is given as the reader's key, saying nothing of the key`() {
        // Arrange
        migrated()
        val settings = needed + ("CLUBHOUSE_PAGE" to "\${CLUBHOUSE_READER_KEY}")

        // Act
        val server = ServerJvm.started(folder, null, settings, arguments = database())

        // Assert
        server.use {
            val said = it.said()
            assertEquals(false, READER in said, "The server showed the reader's key.")
            assertEquals(503, statusOf(it, "/"), said)
        }
    }

    @Test
    fun `warns that there is no built page in the folder it has where CLUBHOUSE_PAGE is not given, naming that folder`() {
        // Arrange
        migrated()
        val working = Files.createDirectories(folder.resolve("apps", "clubhouse-api"))
        val pages = folder.resolve("apps", "clubhouse-web", "dist").toAbsolutePath().normalize()

        // Act
        val server = ServerJvm.started(folder, null, needed, working, *database())

        // Assert
        server.use {
            val said = it.said()
            assertEquals(true, "There is no built page in $pages." in said, said)
            assertEquals(false, "\${CLUBHOUSE_PAGE" in said, said)
        }
    }

    @Test
    fun `warns that there is no built page in CLUBHOUSE_PAGE as written, where it is given as the reader's key`() {
        // Arrange
        migrated()
        val settings = needed + ("CLUBHOUSE_PAGE" to "\${CLUBHOUSE_READER_KEY}")

        // Act
        val server = ServerJvm.started(folder, null, settings, arguments = database())

        // Assert
        server.use {
            val said = it.said()
            assertEquals(true, "There is no built page in \${CLUBHOUSE_READER_KEY}." in said, said)
        }
    }

    @Test
    @ExtendWith(OutputCaptureExtension::class)
    fun `warns that there is no built page in the page's setting as written, where its default is the reader's key, saying nothing of the key`(
        output: CapturedOutput,
    ) {
        // Arrange
        migrated()
        val written = "\${CLUBHOUSE_PAGE:\${CLUBHOUSE_READER_KEY}}"

        // Act
        val server = start("--clubhouse.page=$written")

        // Assert
        server.use {
            assertEquals(true, "There is no built page in $written." in output.all, output.all)
            assertEquals(false, READER in output.all, "The server showed the reader's key.")
        }
    }

    @Test
    @ExtendWith(OutputCaptureExtension::class)
    fun `warns that there is no built page in the page's setting as written, where its default is the setting of the reader's key, saying nothing of the key`(
        output: CapturedOutput,
    ) {
        // Arrange
        migrated()
        val written = "\${CLUBHOUSE_PAGE:\${clubhouse.reader-key}}"

        // Act
        val server = start("--clubhouse.page=$written")

        // Assert
        server.use {
            assertEquals(true, "There is no built page in $written." in output.all, output.all)
            assertEquals(false, READER in output.all, "The server showed the reader's key.")
        }
    }

    /**
     * The reader's key may hold any character, and this one holds two that no path holds: `*`, which Windows forbids,
     * and the character 0, which every system forbids, and which no environment can hold, so the server is started in
     * this JVM, given it as an argument.
     */
    @Test
    @ExtendWith(OutputCaptureExtension::class)
    fun `refuses to start with CLUBHOUSE_PAGE given as a reader's key that is no path, naming the setting and saying nothing of the key`(
        output: CapturedOutput,
    ) {
        // Arrange
        migrated()

        // Act
        val refused =
            assertThrows<Exception> {
                startedWithReaderKey(NO_PATH_KEY, "--CLUBHOUSE_PAGE=\${CLUBHOUSE_READER_KEY}", *database()).close()
            }

        // Assert
        val said = messagesOf(refused)
        assertEquals(true, said.any { namingOf("CLUBHOUSE_PAGE").containsMatchIn(it) }, said.joinToString("\n"))
        assertEquals(
            listOf(false, false),
            listOf(said.joinToString("\n"), output.all).map { NO_PATH_KEY_TEXT in it || NO_PATH_KEY_START in it },
            "The server showed the reader's key.",
        )
    }

    /**
     * The reader's key holds a placeholder escaped as Spring escapes one, which Spring keeps as text: the quota given as
     * the key is no size, and is refused as that, by the setting as written, never by the placeholder the key holds.
     */
    @Test
    @ExtendWith(OutputCaptureExtension::class)
    fun `refuses to start with a quota given as a reader's key holding an escaped placeholder, naming the setting as written and saying nothing of the key`(
        output: CapturedOutput,
    ) {
        // Arrange
        migrated()

        // Act
        val refused =
            assertThrows<Exception> {
                startedWithReaderKey(READER_WITH_AN_ESCAPED_PLACEHOLDER, "--CLUBHOUSE_CHECKOUT_QUOTA=\${CLUBHOUSE_READER_KEY}", *database()).close()
            }

        // Assert
        val said = messagesOf(refused)
        val asWritten = "is \${CLUBHOUSE_READER_KEY}."
        assertEquals(
            true,
            said.any { namingOf("CLUBHOUSE_CHECKOUT_QUOTA").containsMatchIn(it) && asWritten in it && "MB or GB" in it },
            said.joinToString("\n"),
        )
        assertEquals(
            listOf(false, false),
            listOf(said.joinToString("\n"), output.all).map { PART_OF_THE_KEY in it || MADE_FOR_A_TEST in it },
            "The server showed part of the reader's key.",
        )
    }

    /**
     * The reader's key holds a placeholder, unescaped, that names no setting given: the key is still the text written,
     * and neither it nor the placeholder it holds is in the log.
     */
    @Test
    @ExtendWith(OutputCaptureExtension::class)
    fun `signs the reader in with a key holding a placeholder that names nothing given, as the key is written, saying nothing of the key`(
        output: CapturedOutput,
    ) {
        // Arrange
        migrated()
        val server = startedWithReaderKey(READER_WITH_A_PLACEHOLDER, *database())

        // Act
        val status = server.use { signingInWith(it, READER_WITH_A_PLACEHOLDER) }

        // Assert
        assertEquals(200, status)
        assertEquals(false, PART_OF_THE_KEY in output.all || MADE_FOR_A_TEST in output.all, "The server showed part of the reader's key.")
    }

    /** The reader's key holds a placeholder, unescaped, that names a setting given: the key is still the text written. */
    @Test
    fun `signs the reader in with a key holding a placeholder that names a setting given, as the key is written`() {
        // Arrange
        migrated()
        val server = startedWithReaderKey(READER_WITH_A_PLACEHOLDER, *database(), "--$PART_OF_THE_KEY=given-for-a-test")

        // Act
        val status = server.use { signingInWith(it, READER_WITH_A_PLACEHOLDER) }

        // Assert
        assertEquals(200, status)
    }

    /** The reader's key holds a placeholder escaped as Spring escapes one: the key is the text written, escape and all. */
    @Test
    fun `signs the reader in with a key holding an escaped placeholder, as the key is written`() {
        // Arrange
        migrated()
        val server = startedWithReaderKey(READER_WITH_AN_ESCAPED_PLACEHOLDER, *database())

        // Act
        val status = server.use { signingInWith(it, READER_WITH_AN_ESCAPED_PLACEHOLDER) }

        // Assert
        assertEquals(200, status)
    }

    /**
     * The reader's key is given as an argument shaped as the settings file's placeholder of its variable, with a
     * default, and the variable is not given: Spring would read the default, but only the settings file's own
     * `${CLUBHOUSE_READER_KEY:}` is read for the variable, so the key is the text written. The server runs in a JVM of
     * its own, whose environment holds no `CLUBHOUSE_READER_KEY`.
     */
    @Test
    fun `signs the reader in with a key given as an argument shaped as its variable's placeholder with a default, as the key is written, not as the default`() {
        // Arrange
        migrated()
        val written = "\${CLUBHOUSE_READER_KEY:$READER}"
        val onlyTheAdministrator = mapOf("CLUBHOUSE_ADMINISTRATOR_KEY" to ADMINISTRATOR)
        val server = ServerJvm.started(folder, null, onlyTheAdministrator, folder, *database(), "--clubhouse.reader-key=$written")

        // Act
        val statuses = server.use { listOf(written, READER).map { key -> signingInWith(it.address, key) } }

        // Assert
        assertEquals(listOf(200, 401), statuses, server.said())
    }

    /**
     * The reader's key is given both as its setting, as an argument, and as its variable, in the environment: Spring
     * Boot reads an argument first, and so does the server.
     */
    @Test
    fun `signs the reader in with the key given as its setting, not the one given as its variable, where both are given`() {
        // Arrange
        migrated()
        val bothKeys = mapOf("CLUBHOUSE_ADMINISTRATOR_KEY" to ADMINISTRATOR, "CLUBHOUSE_READER_KEY" to ANOTHER_READER)
        val server = ServerJvm.started(folder, null, bothKeys, folder, *database(), "--clubhouse.reader-key=$READER")

        // Act
        val statuses = server.use { listOf(READER, ANOTHER_READER).map { key -> signingInWith(it.address, key) } }

        // Assert
        assertEquals(listOf(200, 401), statuses, server.said())
    }

    /**
     * `CLUBHOUSE_PAGE` is given as an argument, which the server reaches through the settings file's placeholder for the
     * page: given in the environment, Spring Boot reads it as the page's setting itself.
     */
    @Test
    fun `serves the page from the folder CLUBHOUSE_PAGE names, where it holds an escaped placeholder, as Spring reads it`() {
        // Arrange
        migrated()
        val working = Files.createDirectories(folder.resolve("apps", "clubhouse-api"))
        val pages = Files.createDirectories(working.resolve("a\${b}c"))
        Files.writeString(pages.resolve("index.html"), "<p nonce=\"{{nonce}}\">The page in a folder named with a placeholder</p>")

        // Act
        val server = ServerJvm.started(folder, null, needed, working, *database(), "--CLUBHOUSE_PAGE=a\\\${b}c")

        // Assert
        server.use {
            val asked = HttpRequest.newBuilder(URI("${it.address}/")).build()
            val page = HttpClient.newHttpClient().use { http -> http.send(asked, HttpResponse.BodyHandlers.ofString()) }
            assertEquals(200 to true, page.statusCode() to ("The page in a folder named with a placeholder" in page.body()), it.said())
        }
    }

    private companion object {
        /** The token against forged requests the test signs in with, which holds no letters of a key. */
        const val TOKEN_AGAINST_FORGERY = "token-against-forgery"

        /** The letters of [NO_PATH_KEY], which nothing the server says may hold. */
        const val NO_PATH_KEY_TEXT = "made-for-a-test-of-the-page"

        /** The letters of [NO_PATH_KEY] before the character 0, which nothing the server says may hold either. */
        const val NO_PATH_KEY_START = "reader*key"

        /** A reader's key that is no path on any system: it holds `*` and the character 0. */
        const val NO_PATH_KEY = "$NO_PATH_KEY_START\u0000$NO_PATH_KEY_TEXT"

        /** The database's user, host, port and name where none is given, as the README names them. */
        const val DEFAULT_USER = "clubhouse"
        const val DEFAULT_HOST = "localhost"
        const val DEFAULT_PORT = 5432
        const val DEFAULT_DATABASE = "clubhouse"

        /** A user of the database who is not the one the server has by default. */
        const val ANOTHER_USER = "records_keeper"
    }
}
