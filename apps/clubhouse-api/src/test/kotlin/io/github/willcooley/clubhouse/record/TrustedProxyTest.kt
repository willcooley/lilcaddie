package io.github.willcooley.clubhouse.record

import io.github.willcooley.clubhouse.testing.ServerTest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.http.MediaType
import org.springframework.mock.web.MockHttpServletResponse
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post

/** A request comes from 127.0.0.1 unless a test says otherwise. Two proxies are trusted, that one among them. */
@SpringBootTest(properties = ["CLUBHOUSE_TRUSTED_PROXIES=192.0.2.10,127.0.0.1"])
class TrustedProxyTest : ServerTest() {
    /** The status of a request that proves nothing, from [address], naming [client] as the one it forwards for. */
    private fun unproven(
        client: String,
        address: String = "127.0.0.1",
    ): Int {
        val request =
            post("/api/records")
                .contentType(MediaType.APPLICATION_JSON)
                .header("X-Forwarded-For", client)
                .content("{}")
                .with {
                    it.remoteAddr = address
                    it
                }
        return mvc.perform(request).andReturn().response.status
    }

    /**
     * The answer to a request that proves nothing, from 127.0.0.1, a trusted proxy, with [forwarded] as the values of
     * its X-Forwarded-For headers, one header for each. Where the hops end with 192.0.2.10, it came through that one too.
     */
    private fun viaTrustedProxies(vararg forwarded: String): MockHttpServletResponse {
        val request =
            post("/api/records")
                .contentType(MediaType.APPLICATION_JSON)
                .header("X-Forwarded-For", *forwarded)
                .content("{}")
                .with {
                    it.remoteAddr = "127.0.0.1"
                    it
                }
        return mvc.perform(request).andReturn().response
    }

    @Test
    fun `counts each client a trusted proxy forwards for by itself, so that one over its limit leaves another its own`() {
        // Arrange
        val first = List(60) { unproven("203.0.113.1") }

        // Act
        val answers = listOf(unproven("203.0.113.1"), unproven("203.0.113.2"))

        // Assert
        assertEquals(List(60) { 403 }, first)
        assertEquals(listOf(429, 403), answers)
    }

    @Test
    fun `counts a request from an address it does not trust by that address, whatever client it names`() {
        // Arrange
        val first = List(60) { unproven("203.0.113.1", address = "198.51.100.7") }

        // Act
        val answer = unproven("203.0.113.2", address = "198.51.100.7")

        // Assert
        assertEquals(List(60) { 403 }, first)
        assertEquals(429, answer)
    }

    @Test
    fun `counts a client behind two trusted proxies by its own address, not by a first hop it wrote itself`() {
        // Arrange
        val first = List(60) { viaTrustedProxies("203.0.113.9, 203.0.113.1, 192.0.2.10").status }

        // Act
        val answers =
            listOf(
                viaTrustedProxies("203.0.113.8, 203.0.113.1, 192.0.2.10"),
                viaTrustedProxies("203.0.113.9, 203.0.113.2, 192.0.2.10"),
            )

        // Assert
        assertEquals(List(60) { 403 }, first)
        assertEquals(listOf(429, 403), answers.map { it.status })
    }

    @Test
    fun `reads the hops of two X-Forwarded-For headers as one list, the client counted by its own address`() {
        // Arrange
        val first = List(60) { viaTrustedProxies("203.0.113.9, 203.0.113.1", "192.0.2.10").status }

        // Act
        val answers =
            listOf(
                viaTrustedProxies("203.0.113.8", "203.0.113.1, 192.0.2.10"),
                viaTrustedProxies("203.0.113.9, 203.0.113.2", "192.0.2.10"),
            )

        // Assert
        assertEquals(List(60) { 403 }, first)
        assertEquals(listOf(429, 403), answers.map { it.status })
    }

    @Test
    fun `passes over a first hop the client wrote that is no address, counting it behind trusted proxies by its own`() {
        // Arrange
        val first = List(60) { viaTrustedProxies("not-an-address, 203.0.113.1, 192.0.2.10").status }

        // Act
        val answers =
            listOf(
                viaTrustedProxies("not-an-address, 203.0.113.1, 192.0.2.10"),
                viaTrustedProxies("not-an-address, 203.0.113.2, 192.0.2.10"),
            )

        // Assert
        assertEquals(List(60) { 403 }, first)
        assertEquals(listOf(429, 403), answers.map { it.status })
    }

    @Test
    fun `refuses with 400 a request whose trusted proxy names no address as the one it came from`() {
        // Arrange
        val forwarded = "203.0.113.1, not-an-address"

        // Act
        val answer = viaTrustedProxies(forwarded)

        // Assert
        assertEquals(
            400 to "The proxy this came through named no IP address as the one it came from.",
            answer.status to json(answer.contentAsString).required("reason").stringValue(),
        )
    }
}
