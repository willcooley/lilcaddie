package io.github.willcooley.clubhouse.checkout

import io.github.willcooley.clubhouse.testing.ADMINISTRATOR
import io.github.willcooley.clubhouse.testing.READER
import io.github.willcooley.clubhouse.testing.ServerTest
import io.github.willcooley.clubhouse.testing.TestCheckout
import io.github.willcooley.clubhouse.testing.madeRecord
import io.github.willcooley.clubhouse.testing.seal
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import java.time.Duration

class LinkingTest : ServerTest() {
    private fun repositories(): List<String> =
        read("/api/checkouts").required("repositories").toList().map { it.required("name").stringValue() }

    private fun askForCode(key: String?): Int {
        val request = post("/api/link-codes").contentType(MediaType.APPLICATION_JSON).content("""{"repository":"shop"}""")
        return call(request, key?.let(::signedIn)).status
    }

    @Test
    fun `lists a checkout linked with a valid code under its repository`() {
        // Arrange
        val code = linkCode("shop")

        // Act
        val answer = link(code, TestCheckout())

        // Assert
        assertEquals(200, answer.status)
        assertEquals("shop", json(answer.contentAsString).required("repository").stringValue())
        assertEquals(listOf("shop"), repositories())
    }

    @Test
    fun `refuses a code used before, linking nothing`() {
        // Arrange
        val code = linkCode()
        link(code, TestCheckout())

        // Act
        val answer = link(code, TestCheckout())

        // Assert
        assertEquals(403, answer.status)
        assertEquals(true, "ask for a new code" in answer.contentAsString)
        assertEquals(1, read("/api/checkouts").required("repositories")[0].required("checkouts").size())
    }

    @Test
    fun `refuses an unknown code, linking nothing`() {
        // Arrange
        val unknown = "A".repeat(22)

        // Act
        val answer = link(unknown, TestCheckout())

        // Assert
        assertEquals(403, answer.status)
        assertEquals(true, "ask for a new code" in answer.contentAsString)
        assertEquals(emptyList<String>(), repositories())
    }

    @Test
    fun `accepts a code 15 minutes old`() {
        // Arrange
        val code = linkCode()
        clock.pass(Duration.ofMinutes(15))

        // Act
        val answer = link(code, TestCheckout())

        // Assert
        assertEquals(200, answer.status)
    }

    @Test
    fun `refuses a code older than 15 minutes, linking nothing`() {
        // Arrange
        val code = linkCode()
        clock.pass(Duration.ofMinutes(15).plusMillis(1))

        // Act
        val answer = link(code, TestCheckout())

        // Assert
        assertEquals(403, answer.status)
        assertEquals(true, "ask for a new code" in answer.contentAsString)
        assertEquals(emptyList<String>(), repositories())
    }

    @Test
    fun `refuses a link signed for another server, leaving the code unused`() {
        // Arrange
        val code = linkCode()
        val checkout = TestCheckout()

        // Act
        val answer = link(code, checkout, server = "https://elsewhere.example.com")

        // Assert
        assertEquals(403, answer.status)
        assertEquals(200, link(code, checkout).status)
    }

    @Test
    fun `gives a key it knows the same checkout for a fresh code`() {
        // Arrange
        val checkout = TestCheckout()
        val first = json(link(linkCode(), checkout).contentAsString).required("checkout").stringValue()

        // Act
        val answer = link(linkCode(), checkout)

        // Assert
        assertEquals(first, json(answer.contentAsString).required("checkout").stringValue())
    }

    @Test
    fun `refuses a link code to a caller who is not the administrator`() {
        // Arrange
        val callers = listOf(null, READER)

        // Act
        val statuses = callers.map(::askForCode)

        // Assert
        assertEquals(listOf(401, 403), statuses)
        assertEquals(200, askForCode(ADMINISTRATOR))
    }

    @Test
    fun `refuses the records of a revoked checkout, keeping none`() {
        // Arrange
        val linked = linked()
        call(post("/api/checkouts/${linked.id}/revocation"), signedIn(ADMINISTRATOR))

        // Act
        val answer = send(linked, linked.checkout.seal(madeRecord("full")))

        // Assert
        assertEquals(403, answer.status)
        assertEquals(0, runsOf(linked).required("runs").size())
    }

    @Test
    fun `refuses to revoke for a caller who is not the administrator, leaving the checkout linked`() {
        // Arrange
        val linked = linked()
        val callers = listOf(null, signedIn(READER))

        // Act
        val statuses = callers.map { call(post("/api/checkouts/${linked.id}/revocation"), it).status }

        // Assert
        assertEquals(listOf(401, 403), statuses)
        assertEquals(200, send(linked, linked.checkout.seal(madeRecord("full"))).status)
    }

    @Test
    fun `creates no code for a caller who is not the administrator`() {
        // Arrange
        val callers = listOf(null, READER)

        // Act
        val statuses = callers.map(::askForCode)

        // Assert
        assertEquals(listOf(401, 403), statuses)
        assertEquals(0L, database.sql("select count(*) from link_codes").query(Long::class.java).single())
    }
}
