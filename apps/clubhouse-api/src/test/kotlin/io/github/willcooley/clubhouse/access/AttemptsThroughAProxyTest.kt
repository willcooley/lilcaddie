package io.github.willcooley.clubhouse.access

import io.github.willcooley.clubhouse.testing.AccountServerTest
import io.github.willcooley.clubhouse.testing.READER
import io.github.willcooley.clubhouse.testing.WRONG_KEY
import io.github.willcooley.clubhouse.testing.reasonOf
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.http.MediaType
import org.springframework.mock.web.MockHttpServletResponse
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post

/** Attempts that come through a proxy the server trusts, at 127.0.0.1, which names whom it forwards each for. */
@SpringBootTest(properties = ["CLUBHOUSE_TRUSTED_PROXIES=127.0.0.1"])
class AttemptsThroughAProxyTest : AccountServerTest() {
    private fun keyFrom(
        client: String,
        key: String = WRONG_KEY,
    ): MockHttpServletResponse =
        call(
            post("/api/session")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""{"key":"$key"}""")
                .header("X-Forwarded-For", client),
        )

    @Test
    fun `counts two people behind a trusted proxy apart, so that 30 wrong attempts of one leave the other to sign in`() {
        // Arrange
        val wrong = List(30) { keyFrom("203.0.113.1").status }

        // Act
        val answers = listOf(keyFrom("203.0.113.1", READER), keyFrom("203.0.113.2", READER))

        // Assert
        assertEquals(List(30) { 401 }, wrong)
        assertEquals(listOf(429, 200), answers.map { it.status })
    }

    @Test
    fun `counts the addresses of one IPv6 network of 64 bits together, and those of the next one apart`() {
        // Arrange
        val wrong = (1..30).map { keyFrom("2001:db8:0:1::${it.toString(16)}").status }

        // Act
        val answers = listOf("2001:db8:0:1:ffff:ffff:ffff:ffff", "2001:db8:0:2::1").map { keyFrom(it, READER).status }

        // Assert
        assertEquals(List(30) { 401 }, wrong)
        assertEquals(listOf(429, 200), answers)
    }

    @Test
    fun `refuses an attempt whose trusted proxy names no address as the one it came from with 400`() {
        // Arrange
        val client = "not-an-address"

        // Act
        val answer = keyFrom(client, READER)

        // Assert
        assertEquals(400 to "The proxy this came through named no IP address as the one it came from.", reasonOf(answer))
    }

    @Test
    fun `remembers the attempts of 10,000 network addresses, and with one more forgets the one not heard of for longest`() {
        // Arrange
        val first = "203.0.113.1"
        val second = "203.0.113.2"
        repeat(30) { keyFrom(first) }
        repeat(30) { keyFrom(second) }
        repeat(9_999) { keyFrom("10.0.${it / 250}.${it % 250}") }

        // Act
        val answers = listOf(second, first).map { keyFrom(it).status }

        // Assert
        assertEquals(listOf(429, 401), answers)
    }

    @Test
    fun `counts an IPv4 address and the same one written as IPv6 together, and another written so apart`() {
        // Arrange
        val wrong = List(30) { keyFrom("203.0.113.1").status }

        // Act
        val answers = listOf("::ffff:203.0.113.1", "::ffff:203.0.113.2").map { keyFrom(it, READER).status }

        // Assert
        assertEquals(List(30) { 401 }, wrong)
        assertEquals(listOf(429, 200), answers)
    }

    @Test
    fun `counts an IPv4 address and the same one written as IPv6 together where no proxy stands between`() {
        // Arrange
        val wrong = List(30) { offeredKey(WRONG_KEY, from = "203.0.113.1").status }

        // Act
        val answers = listOf("::ffff:203.0.113.1", "::ffff:203.0.113.2").map { offeredKey(READER, from = it).status }

        // Assert
        assertEquals(List(30) { 401 }, wrong)
        assertEquals(listOf(429, 200), answers)
    }

    @Test
    fun `answers an attempt from an IPv6 address with the name of an interface after it as any other`() {
        // Arrange
        val address = "fe80::1%eth0"

        // Act
        val answers = listOf(WRONG_KEY, READER).map { offeredKey(it, from = address).status }

        // Assert
        assertEquals(listOf(401, 200), answers)
    }
}
