package io.github.willcooley.clubhouse.access

import io.github.willcooley.clubhouse.testing.READER
import io.github.willcooley.clubhouse.testing.ServerTest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.web.server.LocalServerPort
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class SessionCookieTest : ServerTest() {
    @LocalServerPort private var port = 0

    @Test
    fun `keeps the session in a cookie script cannot read and no other site can send`() {
        // Arrange
        val client = HttpClient.newHttpClient()
        val list = HttpRequest.newBuilder(URI("http://localhost:$port/api/checkouts")).build()
        val token =
            client
                .send(list, HttpResponse.BodyHandlers.ofString())
                .headers()
                .allValues("Set-Cookie")
                .first { it.startsWith("XSRF-TOKEN=") }
                .substringAfter("=")
                .substringBefore(";")
        val signIn =
            HttpRequest
                .newBuilder(URI("http://localhost:$port/api/session"))
                .header("Content-Type", "application/json")
                .header("Cookie", "XSRF-TOKEN=$token")
                .header("X-XSRF-TOKEN", token)
                .POST(HttpRequest.BodyPublishers.ofString("""{"key":"$READER"}"""))
                .build()

        // Act
        val answer = client.send(signIn, HttpResponse.BodyHandlers.ofString())

        // Assert
        val cookie = answer.headers().allValues("Set-Cookie").first { "HttpOnly" in it }
        val attributes = cookie.split(";").map(String::trim).drop(1).filterNot { it.startsWith("Path") }
        assertEquals(200, answer.statusCode())
        assertEquals(setOf("HttpOnly", "Secure", "SameSite=Strict"), attributes.toSet())
    }
}
