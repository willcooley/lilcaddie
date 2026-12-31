package io.github.willcooley.clubhouse.wait

import io.github.willcooley.clubhouse.ClubhouseApplication
import io.github.willcooley.clubhouse.testing.ADMINISTRATOR
import io.github.willcooley.clubhouse.testing.READER
import io.github.willcooley.clubhouse.testing.composeConfig
import io.github.willcooley.clubhouse.testing.messagesOf
import io.github.willcooley.clubhouse.testing.migrate
import io.github.willcooley.clubhouse.testing.namingOf
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import org.junit.jupiter.api.extension.ExtendWith
import org.junit.jupiter.api.io.TempDir
import org.springframework.boot.builder.SpringApplicationBuilder
import org.springframework.boot.test.system.CapturedOutput
import org.springframework.boot.test.system.OutputCaptureExtension
import org.springframework.context.ConfigurableApplicationContext
import org.testcontainers.postgresql.PostgreSQLContainer
import tools.jackson.databind.json.JsonMapper
import java.nio.file.Path

private const val WEBHOOK = "CLUBHOUSE_WEBHOOK"

/** A part of an address, which nothing the server says may hold. */
private const val HIDDEN = "hidden-part"

/** No database answers here: a setting that is refused is refused before one is asked for. */
private const val NO_DATABASE = "jdbc:postgresql://localhost:1/none"

/** The address a server is given to post to: which it takes, how it refuses the rest, and what it says of it. */
@ExtendWith(OutputCaptureExtension::class)
class WebhookSettingTest {
    @TempDir lateinit var folder: Path

    private fun start(
        address: String,
        database: String,
        vararg more: String,
    ): ConfigurableApplicationContext =
        SpringApplicationBuilder(ClubhouseApplication::class.java)
            .run(
                "--server.port=0",
                "--spring.datasource.url=$database",
                "--CLUBHOUSE_ADMINISTRATOR_KEY=$ADMINISTRATOR",
                "--CLUBHOUSE_READER_KEY=$READER",
                "--$WEBHOOK=$address",
                *more,
            )

    /** An `https://` address of [length] characters. */
    private fun addressOf(length: Int): String = "https://hooks.example.com/$HIDDEN/".let { it + "a".repeat(length - it.length) }

    @Test
    fun `refuses to start with an address it does not take, naming the setting and showing nothing of the address`(output: CapturedOutput) {
        // Arrange
        val addresses =
            listOf(
                "http://hooks.example.com/$HIDDEN",
                "http://192.168.1.7/$HIDDEN",
                "ftp://hooks.example.com/$HIDDEN",
                "hooks.example.com/$HIDDEN",
                "https:///$HIDDEN",
                "https://hooks.example.com/$HIDDEN with a space",
                "https://$HIDDEN@hooks.example.com/",
                "https://hooks.example.com/#$HIDDEN",
                "https://hooks.example.com:0/$HIDDEN",
                "https://hooks.example.com:65536/$HIDDEN",
                addressOf(2_049),
            )

        // Act
        val refusals = addresses.map { address -> messagesOf(assertThrows<Exception> { start(address, NO_DATABASE).close() }) }

        // Assert
        val notNamed = addresses.filterIndexed { index, _ -> refusals[index].none { namingOf(WEBHOOK).containsMatchIn(it) && "https://" in it } }
        assertEquals(emptyList<String>(), notNamed)
        assertEquals(emptyList<String>(), refusals.flatten().filter { HIDDEN in it })
        assertEquals(false, HIDDEN in output.all)
    }

    @Test
    fun `starts with an https address of 2,048 characters or an http address on this machine, saying which host it posts to`(output: CapturedOutput) {
        // Arrange
        val addresses = listOf(addressOf(2_048), "http://localhost:9/$HIDDEN", "http://127.0.0.1:9/$HIDDEN?key=$HIDDEN")

        // Act
        PostgreSQLContainer("postgres:18.7").use { postgres ->
            postgres.start()
            migrate(postgres)
            addresses.forEach { address ->
                start(
                    address,
                    postgres.jdbcUrl,
                    "--spring.datasource.username=${postgres.username}",
                    "--spring.datasource.password=${postgres.password}",
                ).close()
            }
        }

        // Assert
        val said = output.all.lines()
        val saying = listOf("hooks.example.com", "localhost:9", "127.0.0.1:9").map { host -> said.count { host in it && "essage" in it } }
        assertEquals(listOf(1, 1, 1), saying)
        assertEquals(false, HIDDEN in output.all)
    }

    @Test
    fun `is given the server by the compose file from the same variable, and empty where it is not set`() {
        // Arrange
        val address = "https://hooks.example.com/$HIDDEN"

        // Act
        val given =
            listOf(mapOf(WEBHOOK to address), emptyMap()).map { settings ->
                val said = composeConfig(folder, "clubhouse-webhook-test", settings, "--format", "json")
                val environment = JsonMapper.builder().build().readTree(said).required("services").required("server").required("environment")
                environment.get(WEBHOOK)?.stringValue()
            }

        // Assert
        assertEquals(listOf<String?>(address, ""), given)
    }
}
