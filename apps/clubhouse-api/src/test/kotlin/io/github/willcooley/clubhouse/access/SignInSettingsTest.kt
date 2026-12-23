package io.github.willcooley.clubhouse.access

import io.github.willcooley.clubhouse.ClubhouseApplication
import io.github.willcooley.clubhouse.testing.ADMINISTRATOR
import io.github.willcooley.clubhouse.testing.BEGIN_SIGN_IN
import io.github.willcooley.clubhouse.testing.CLIENT_ID
import io.github.willcooley.clubhouse.testing.CLIENT_SECRET
import io.github.willcooley.clubhouse.testing.READER
import io.github.willcooley.clubhouse.testing.StandInProvider
import io.github.willcooley.clubhouse.testing.migrate
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.ValueSource
import org.springframework.boot.builder.SpringApplicationBuilder
import org.springframework.boot.web.server.context.WebServerApplicationContext
import org.springframework.context.ConfigurableApplicationContext
import org.testcontainers.junit.jupiter.Container
import org.testcontainers.junit.jupiter.Testcontainers
import org.testcontainers.postgresql.PostgreSQLContainer
import java.net.ServerSocket
import java.net.URI
import java.net.URLDecoder
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.time.Duration

/** Words the refusal of an issuer's address says, and the failure to read a provider does not. */
private const val HTTPS_RULE = "It must begin with"

/** Which settings of signing in a server starts with, and which it refuses, naming what is missing. */
@Testcontainers
class SignInSettingsTest {
    @Container
    private val postgres = PostgreSQLContainer("postgres:18.7")

    private val keys = arrayOf("--CLUBHOUSE_ADMINISTRATOR_KEY=$ADMINISTRATOR", "--CLUBHOUSE_READER_KEY=$READER")

    private val company =
        mapOf(
            "CLUBHOUSE_SIGN_IN_ISSUER" to StandInProvider.issuer,
            "CLUBHOUSE_SIGN_IN_CLIENT_ID" to CLIENT_ID,
            "CLUBHOUSE_SIGN_IN_CLIENT_SECRET" to CLIENT_SECRET,
        )

    @BeforeEach
    fun migrated() {
        migrate(postgres)
    }

    private fun given(settings: Map<String, String>): Array<String> = settings.map { (name, value) -> "--$name=$value" }.toTypedArray()

    private fun start(vararg settings: String): ConfigurableApplicationContext =
        SpringApplicationBuilder(ClubhouseApplication::class.java).run(
            "--server.port=0",
            "--spring.datasource.url=${postgres.jdbcUrl}",
            "--spring.datasource.username=${postgres.username}",
            "--spring.datasource.password=${postgres.password}",
            *settings,
        )

    private fun messagesOf(refused: Throwable): List<String> = generateSequence(refused) { it.cause }.mapNotNull { it.message }.toList()

    /**
     * What the innermost refusal says before the words "not given": the settings it names as missing, then "is" for
     * one of them and "are" for more. Empty where no refusal has those words.
     */
    private fun beforeNotGiven(said: List<String>): String = said.lastOrNull { " not given" in it }.orEmpty().substringBefore(" not given")

    /** A port of this machine that nothing listens on: one the system gave, closed again. */
    private fun closedPort(): Int = ServerSocket(0).use { it.localPort }

    private fun portOf(server: ConfigurableApplicationContext): Int =
        checkNotNull((server as WebServerApplicationContext).webServer) { "The server has no web server." }.port

    private fun sessionOf(server: ConfigurableApplicationContext): String {
        val asked = HttpRequest.newBuilder(URI("http://localhost:${portOf(server)}/api/session")).build()
        return HttpClient.newHttpClient().use { it.send(asked, HttpResponse.BodyHandlers.ofString()).body() }
    }

    /** The address a sign-in begun at `server` asks the identity provider to send the person back to; empty where it asks for none. */
    private fun returnAddressOf(server: ConfigurableApplicationContext): String {
        val asked = HttpRequest.newBuilder(URI("http://localhost:${portOf(server)}$BEGIN_SIGN_IN")).build()
        val sentTo =
            HttpClient.newHttpClient().use { it.send(asked, HttpResponse.BodyHandlers.discarding()).headers().firstValue("Location").orElse("") }
        val given = sentTo.substringAfter("?", "").split("&").firstOrNull { it.startsWith("redirect_uri=") }.orEmpty()
        return URLDecoder.decode(given.substringAfter("="), Charsets.UTF_8)
    }

    @Test
    fun `starts with company sign-in and no keys`() {
        // Arrange
        val settings = given(company)

        // Act
        val server = start(*settings)

        // Assert
        server.use { assertEquals("""{"way":"company","caller":null}""", sessionOf(it)) }
    }

    @Test
    fun `starts with the keys and no company sign-in, the settings of it given empty as compose gives them`() {
        // Arrange
        val empty = given(company.mapValues { "" } + ("CLUBHOUSE_ADMINISTRATORS" to ""))

        // Act
        val server = start(*keys, *empty)

        // Assert
        server.use { assertEquals("""{"way":"keys","caller":null}""", sessionOf(it)) }
    }

    @Test
    fun `refuses to start with neither keys nor company sign-in, naming both ways`() {
        // Arrange
        val nothing = emptyArray<String>()

        // Act
        val refused = assertThrows<Exception> { start(*nothing).close() }

        // Assert
        val said = messagesOf(refused)
        assertEquals(true, said.any { "CLUBHOUSE_SIGN_IN_ISSUER" in it && "CLUBHOUSE_ADMINISTRATOR_KEY" in it }, said.joinToString("\n"))
    }

    @Test
    fun `refuses to start with company sign-in given in part, naming each setting that is missing`() {
        // Arrange
        val names = company.keys.toList()

        // Act
        val said = names.map { missing -> beforeNotGiven(messagesOf(assertThrows<Exception> { start(*keys, *given(company - missing)).close() })) }

        // Assert
        assertEquals(
            listOf(listOf("CLUBHOUSE_SIGN_IN_ISSUER"), listOf("CLUBHOUSE_SIGN_IN_CLIENT_ID"), listOf("CLUBHOUSE_SIGN_IN_CLIENT_SECRET")),
            said.map { part -> names.filter { it in part } },
            said.joinToString("\n"),
        )
        assertEquals(List(3) { "is" }, said.map { it.substringAfterLast(' ') }, said.joinToString("\n"))
    }

    @Test
    fun `refuses to start with one setting of company sign-in given alone, naming the two that are missing`() {
        // Arrange
        val names = company.keys.toList()

        // Act
        val said =
            names.map { only -> beforeNotGiven(messagesOf(assertThrows<Exception> { start(*keys, *given(company.filterKeys { it == only })).close() })) }

        // Assert
        assertEquals(
            listOf(
                listOf("CLUBHOUSE_SIGN_IN_CLIENT_ID", "CLUBHOUSE_SIGN_IN_CLIENT_SECRET"),
                listOf("CLUBHOUSE_SIGN_IN_ISSUER", "CLUBHOUSE_SIGN_IN_CLIENT_SECRET"),
                listOf("CLUBHOUSE_SIGN_IN_ISSUER", "CLUBHOUSE_SIGN_IN_CLIENT_ID"),
            ),
            said.map { part -> names.filter { it in part } },
            said.joinToString("\n"),
        )
        assertEquals(List(3) { "are" }, said.map { it.substringAfterLast(' ') }, said.joinToString("\n"))
    }

    @Test
    fun `refuses to start with an identity provider on another machine that is reached without https, saying so`() {
        // Arrange
        val unprotected = company + ("CLUBHOUSE_SIGN_IN_ISSUER" to "http://idp.example.com")

        // Act
        val refused = assertThrows<Exception> { start(*given(unprotected)).close() }

        // Assert
        val said = messagesOf(refused)
        assertEquals(true, said.any { "CLUBHOUSE_SIGN_IN_ISSUER" in it && "https" in it }, said.joinToString("\n"))
    }

    @ParameterizedTest
    @ValueSource(strings = ["http://localhost.example.com", "HTTP://idp.example.com"])
    fun `refuses to start with an identity provider reached without https whose name only begins like this machine's, or whose scheme is in capitals`(
        issuer: String,
    ) {
        // Arrange
        val unprotected = company + ("CLUBHOUSE_SIGN_IN_ISSUER" to issuer)

        // Act
        val refused = assertThrows<Exception> { start(*given(unprotected)).close() }

        // Assert
        val said = messagesOf(refused)
        assertEquals(true, said.any { "CLUBHOUSE_SIGN_IN_ISSUER" in it && "https" in it }, said.joinToString("\n"))
    }

    @ParameterizedTest
    @ValueSource(strings = ["http://127.0.0.1", "http://[::1]", "HTTP://127.0.0.1"])
    fun `takes an identity provider without https at a literal address of this machine, refusing to start only because nothing answers there`(
        machine: String,
    ) {
        // Arrange
        val nobodyThere = company + ("CLUBHOUSE_SIGN_IN_ISSUER" to "$machine:${closedPort()}")

        // Act
        val refused = assertThrows<Exception> { start(*given(nobodyThere)).close() }

        // Assert
        val said = messagesOf(refused)
        assertEquals(true, said.any { "CLUBHOUSE_SIGN_IN_ISSUER" in it && "could not be read" in it }, said.joinToString("\n"))
        assertEquals(emptyList<String>(), said.filter { HTTPS_RULE in it })
    }

    @ParameterizedTest
    @ValueSource(strings = ["authorization_endpoint", "token_endpoint", "jwks_uri"])
    fun `refuses to start where the identity provider's configuration gives an address on another machine without https, saying so`(
        field: String,
    ) {
        // Arrange
        val misnaming = company + ("CLUBHOUSE_SIGN_IN_ISSUER" to StandInProvider.issuerNaming(field, "http://idp.example.com/$field"))

        // Act
        val refused = assertThrows<Exception> { start(*given(misnaming)).close() }

        // Assert
        val said = messagesOf(refused)
        assertEquals(true, said.any { "CLUBHOUSE_SIGN_IN_ISSUER" in it && "https" in it }, said.joinToString("\n"))
    }

    @Test
    fun `refuses to start where the identity provider's configuration gives an address with https that names no host, saying it is no address`() {
        // Arrange
        val misnaming = company + ("CLUBHOUSE_SIGN_IN_ISSUER" to StandInProvider.issuerNaming("token_endpoint", "https://bad_host/token"))

        // Act
        val refused = assertThrows<Exception> { start(*given(misnaming)).close() }

        // Assert
        val said = messagesOf(refused)
        assertEquals(true, said.any { "CLUBHOUSE_SIGN_IN_ISSUER" in it && "is no address" in it }, said.joinToString("\n"))
    }

    @Test
    fun `ends an idle session no sooner than a sign-in lasts, 8 hours`() {
        // Arrange
        val settings = given(company)

        // Act
        val server = start(*settings)

        // Assert
        server.use {
            assertEquals(SIGN_IN_LIFE, it.environment.getProperty("server.servlet.session.timeout", Duration::class.java))
        }
    }

    @Test
    fun `refuses to start with an administrator's address that holds two at signs, naming the setting`() {
        // Arrange
        val administrators = company + ("CLUBHOUSE_ADMINISTRATORS" to "a@b@c")

        // Act
        val refused = assertThrows<Exception> { start(*given(administrators)).close() }

        // Assert
        val said = messagesOf(refused)
        assertEquals(true, said.any { "CLUBHOUSE_ADMINISTRATORS" in it }, said.joinToString("\n"))
    }

    @Test
    fun `sends people back to its address in its one form, however the address was written`() {
        // Arrange
        val settings = given(company + ("CLUBHOUSE_ADDRESS" to "https://Clubhouse.Example.com:443/"))

        // Act
        val server = start(*settings)

        // Assert
        server.use { assertEquals("https://clubhouse.example.com/login/oauth2/code/company", returnAddressOf(it)) }
    }

    @Test
    fun `refuses to start, without showing the client secret, where the identity provider cannot be read`() {
        // Arrange
        val elsewhere = company + ("CLUBHOUSE_SIGN_IN_ISSUER" to "${StandInProvider.issuer}/not-a-provider")

        // Act
        val refused = assertThrows<Exception> { start(*given(elsewhere)).close() }

        // Assert
        val said = messagesOf(refused)
        assertEquals(true, said.any { "CLUBHOUSE_SIGN_IN_ISSUER" in it }, said.joinToString("\n"))
        assertEquals(emptyList<String>(), said.filter { CLIENT_SECRET in it })
    }
}
