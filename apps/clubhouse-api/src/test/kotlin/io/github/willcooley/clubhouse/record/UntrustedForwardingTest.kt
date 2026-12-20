package io.github.willcooley.clubhouse.record

import io.github.willcooley.clubhouse.testing.ServerTest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.web.server.LocalServerPort
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse

/**
 * Over a real port, from 127.0.0.1, which the server is not told to trust: the forwarded headers such a caller writes
 * change nothing the server takes from a request, neither the address it counts the caller by nor whether the request
 * came over HTTPS. The web server would take them itself, from an address of this machine or of a private
 * network, were it let read them: `server.forward-headers-strategy: none` holds this.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class UntrustedForwardingTest : ServerTest() {
    @LocalServerPort private var port = 0

    /** A request that proves nothing, over the port, saying it was forwarded for [client] from HTTPS elsewhere. */
    private fun forwardedFor(client: String): HttpResponse<String> {
        val request =
            HttpRequest
                .newBuilder(URI("http://127.0.0.1:$port/api/records"))
                .header("Content-Type", "application/json")
                .header("X-Forwarded-For", client)
                .header("X-Forwarded-Proto", "https")
                .header("X-Forwarded-Host", "clubhouse.example.net")
                .header("X-Forwarded-Port", "443")
                .POST(HttpRequest.BodyPublishers.ofString("{}"))
                .build()
        return HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).build().use {
            it.send(request, HttpResponse.BodyHandlers.ofString())
        }
    }

    @Test
    fun `counts a caller it does not trust by its own address over the port, whatever client it names`() {
        // Arrange
        val first = List(60) { forwardedFor("203.0.113.${it + 1}").statusCode() }

        // Act
        val answer = forwardedFor("203.0.113.100")

        // Assert
        assertEquals(List(60) { 403 }, first)
        assertEquals(429, answer.statusCode())
    }

    @Test
    fun `takes a request over plain HTTP as plain, though a caller it does not trust says it was forwarded from HTTPS`() {
        // Arrange: nothing but the server.

        // Act
        val answer = forwardedFor("203.0.113.1")

        // Assert
        val strictTransport = answer.headers().firstValue("Strict-Transport-Security").orElse(null)
        assertEquals(403 to null, answer.statusCode() to strictTransport)
    }
}
