package io.github.willcooley.clubhouse.install

import io.github.willcooley.clubhouse.testing.ADMINISTRATOR
import io.github.willcooley.clubhouse.testing.READER
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.util.concurrent.TimeUnit

/** The project this test starts, and the tag of the image it builds: neither is a running installation's. */
private const val PROJECT = "clubhouse-install-test"
private const val IMAGE = "clubhouse-api:install-test"

/** The tag an installation's image has where none is set, which this test leaves on the build it was on. */
private const val INSTALLATION_IMAGE = "clubhouse-api:local"

/** The containers an administrator is given, started as the README says. */
class InstallTest {
    private val address = "http://localhost:18080"

    /** The command, of the project's compose file with the test's settings in its environment. */
    private fun composing(vararg arguments: String): ProcessBuilder {
        val command = listOf("docker", "compose", "--project-name", PROJECT, "--file", "compose.yaml") + arguments
        val builder = ProcessBuilder(command)
        builder.environment() +=
            mapOf(
                "CLUBHOUSE_ADDRESS" to address,
                "CLUBHOUSE_PORT" to "18080",
                "CLUBHOUSE_ADMINISTRATOR_KEY" to ADMINISTRATOR,
                "CLUBHOUSE_READER_KEY" to READER,
                "CLUBHOUSE_DATABASE_PASSWORD" to "made-for-a-test",
                "CLUBHOUSE_IMAGE_TAG" to IMAGE.substringAfter(":"),
                // Not the subnet an installation is given by default, so that this runs beside one.
                "CLUBHOUSE_OUTSIDE_SUBNET" to "172.30.43.0/24",
                "CLUBHOUSE_OUTSIDE_GATEWAY" to "172.30.43.1",
            )
        return builder
    }

    private fun compose(vararg arguments: String): Int {
        val process = composing(*arguments).inheritIO().start()
        check(process.waitFor(15, TimeUnit.MINUTES)) { "docker compose did not end within 15 minutes." }
        return process.exitValue()
    }

    /** What a command said on its standard output, once it ended within a minute; its errors go to the test's. */
    private fun saidBy(builder: ProcessBuilder): String {
        val process = builder.redirectError(ProcessBuilder.Redirect.INHERIT).start()
        val said = process.inputStream.readAllBytes().decodeToString().trim()
        check(process.waitFor(1, TimeUnit.MINUTES)) { "${builder.command().take(3)} did not end within a minute." }
        return said
    }

    /** The id of the image the tag names, or nothing where there is none. */
    private fun imageOf(tag: String): String = saidBy(ProcessBuilder("docker", "image", "ls", "--quiet", "--no-trunc", tag))

    /** The image each of the project's containers was started from, by service, the database's left out. */
    private fun serviceImages(): Map<String, String> =
        saidBy(composing("ps", "--all", "--format", "{{.Service}} {{.Image}}"))
            .lines()
            .map { it.trim().split(" ") }
            .filter { it.size == 2 && it[0] != "database" }
            .associate { (service, image) -> service to image }

    private fun page(): HttpResponse<String> =
        HttpClient.newHttpClient().use {
            it.send(HttpRequest.newBuilder(URI("$address/")).build(), HttpResponse.BodyHandlers.ofString())
        }

    private fun nonceOf(page: HttpResponse<String>): String {
        val policy = page.headers().firstValue("Content-Security-Policy").orElse("")
        return Regex("'nonce-([^']+)'").find(policy)?.groupValues?.get(1) ?: "no nonce"
    }

    /** The subnet Docker gave the project's `outside` network. */
    private fun outsideSubnet(): String {
        val subnets = "{{range .IPAM.Config}}{{.Subnet}}{{end}}"
        val command = listOf("docker", "network", "inspect", "${PROJECT}_outside", "--format", subnets)
        val process = ProcessBuilder(command).redirectError(ProcessBuilder.Redirect.INHERIT).start()
        val said = process.inputStream.readAllBytes().decodeToString().trim()
        check(process.waitFor(1, TimeUnit.MINUTES)) { "docker network inspect did not end within a minute." }
        return said
    }

    @AfterEach
    fun removeTheContainersAndTheImage() {
        compose("down", "--volumes")
        saidBy(ProcessBuilder("docker", "image", "rm", "--force", IMAGE))
    }

    @Test
    fun `serves the page, its storage prepared, once the supplied containers are started`() {
        // Arrange: nothing but Docker; the project would build no image under an installation's tag.
        val images = saidBy(composing("config", "--images")).lines().map(String::trim)
        check(INSTALLATION_IMAGE !in images && IMAGE in images) {
            "The compose file names the images $images, not $IMAGE alone, and starting it would build $INSTALLATION_IMAGE."
        }
        val installation = imageOf(INSTALLATION_IMAGE)

        // Act
        val exit = compose("up", "--build", "--wait", "--detach")

        // Assert
        assertEquals(0, exit)
        assertEquals(mapOf("migration" to IMAGE, "server" to IMAGE), serviceImages())
        assertEquals(installation, imageOf(INSTALLATION_IMAGE))
        val pages = List(2) { page() }
        val nonces = pages.map(::nonceOf)
        assertEquals(listOf(200, 200), pages.map { it.statusCode() })
        assertEquals(listOf(true, true), pages.map { "<div id=\"app\">" in it.body() })
        assertEquals(listOf(true, true), pages.zip(nonces).map { (page, nonce) -> nonce in page.body() })
        assertEquals(2, nonces.toSet().size)
        assertEquals("172.30.43.0/24", outsideSubnet())
    }
}
