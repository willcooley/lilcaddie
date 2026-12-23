package io.github.willcooley.clubhouse.access

import io.github.willcooley.clubhouse.testing.ADMINISTRATOR
import io.github.willcooley.clubhouse.testing.READER
import io.github.willcooley.clubhouse.testing.ServerTest
import io.github.willcooley.clubhouse.testing.madeRecord
import io.github.willcooley.clubhouse.testing.seal
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.springframework.boot.test.system.CapturedOutput
import org.springframework.boot.test.system.OutputCaptureExtension
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post

@ExtendWith(OutputCaptureExtension::class)
class AccessTest : ServerTest() {
    @Test
    fun `refuses every list and record to a caller who did not sign in, showing nothing held`() {
        // Arrange
        val linked = linked("a-held-repository")
        send(linked, linked.checkout.seal(madeRecord("full")))
        val requests =
            listOf(
                get("/api/checkouts"),
                get("/api/checkouts/${linked.id}/runs"),
                get("/api/checkouts/${linked.id}/runs/r_1"),
                post("/api/checkouts/${linked.id}/runs/r_1/check"),
                get("/api/not-an-address"),
            )

        // Act
        val answers = requests.map { call(it) }

        // Assert
        assertEquals(List(5) { 401 }, answers.map { it.status })
        assertEquals(
            List(5) { false },
            answers.map { "a-held-repository" in it.contentAsString || "Ship it" in it.contentAsString },
        )
    }

    @Test
    fun `refuses a key that is neither, and writes no key to the log`(output: CapturedOutput) {
        // Arrange
        val wrong = "a-key-that-is-neither-of-the-two-keys"
        signedIn(ADMINISTRATOR)
        signedIn(READER)

        // Act
        val answer = call(post("/api/session").contentType(MediaType.APPLICATION_JSON).content("""{"key":"$wrong"}"""))

        // Assert
        assertEquals(401, answer.status)
        assertEquals(listOf(false, false, false), listOf(wrong, ADMINISTRATOR, READER).map { it in output.all })
    }

    @Test
    fun `refuses a change asked for without the page's own token`() {
        // Arrange
        val linked = linked()
        val request = post("/api/checkouts/${linked.id}/revocation").session(signedIn(ADMINISTRATOR))

        // Act
        val status = mvc.perform(request).andReturn().response.status

        // Assert
        assertEquals(401, status)
        assertEquals(200, send(linked, linked.checkout.seal(madeRecord("full"))).status)
    }

    @Test
    fun `lets no page run script that is not the server's own`() {
        // Arrange
        val request = get("/api/checkouts")

        // Act
        val answer = call(request)

        // Assert
        val policy = answer.getHeader("Content-Security-Policy").orEmpty().split(";").map(String::trim)
        assertEquals(true, "require-trusted-types-for 'script'" in policy)
        assertEquals(true, "trusted-types 'none'" in policy)
        assertEquals(true, "default-src 'none'" in policy)
        assertEquals(false, policy.any { it.startsWith("script-src") && "unsafe" in it })
    }

    @Test
    fun `refuses a sign-in it cannot read with a reason, in the shape every other route refuses with`() {
        // Arrange
        val bodies = listOf("""{"key":5}""", "x".repeat(4097))

        // Act
        val answers = bodies.map { call(post("/api/session").contentType(MediaType.APPLICATION_JSON).content(it)) }

        // Assert
        assertEquals(listOf(400, 413), answers.map { it.status })
        assertEquals(
            listOf("""{"reason":"Send a JSON object whose \"key\" is a text."}""", """{"reason":"Send at most 4096 bytes."}""").map(::json),
            answers.map { json(it.contentAsString) },
        )
    }

    @Test
    fun `ends the session on signing out, after which a list is refused to it`() {
        // Arrange
        val session = signedIn(READER)

        // Act
        val answer = call(delete("/api/session"), session)

        // Assert
        assertEquals(204, answer.status)
        assertEquals(401, call(get("/api/checkouts"), session).status)
    }
}
