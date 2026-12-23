package io.github.willcooley.clubhouse.record

import io.github.willcooley.clubhouse.testing.ADMINISTRATOR
import io.github.willcooley.clubhouse.testing.Answered
import io.github.willcooley.clubhouse.testing.Ending
import io.github.willcooley.clubhouse.testing.Linked
import io.github.willcooley.clubhouse.testing.RawUpload
import io.github.willcooley.clubhouse.testing.ServerTest
import io.github.willcooley.clubhouse.testing.StillOpen
import io.github.willcooley.clubhouse.testing.chunked
import io.github.willcooley.clubhouse.testing.madeRecord
import io.github.willcooley.clubhouse.testing.seal
import io.github.willcooley.clubhouse.testing.signedHeaders
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.web.server.LocalServerPort
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import java.time.Duration

/** Over a real port, so that a body can arrive slowly, in chunks, or not yet. An upload may wait 20 seconds for a byte. */
@SpringBootTest(
    webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
    properties = ["clubhouse.upload-idle-limit=20s", "clubhouse.longest-upload=4s"],
)
class UploadsTest : ServerTest() {
    @LocalServerPort private var port = 0

    private fun held(linked: Linked): Int = runsOf(linked).required("runs").size()

    private fun reasonsKept(linked: Linked): List<String> =
        runsOf(linked).required("refusals").toList().map { it.required("reason").stringValue() }

    private fun upload(
        from: Linked,
        body: ByteArray,
    ) = RawUpload(port, signedHeaders(from, body) + ("Content-Length" to "${body.size}"))

    /** Sends the body a byte every half second, at most 20 of them, until the server answers or ends the upload. */
    private fun trickled(
        upload: RawUpload,
        body: ByteArray,
    ): Ending {
        for (byte in body.take(20)) {
            upload.send(byteArrayOf(byte))
            val ending = upload.endingWithin(Duration.ofMillis(500))
            if (ending != StillOpen) return ending
        }
        return StillOpen
    }

    @Test
    fun `takes at most two records of one checkout at once, while it still takes another checkout's`() {
        // Arrange
        val one = linked("one")
        val two = linked("two")
        val body = one.checkout.seal(madeRecord("full"))
        val bytes = body.toByteArray()
        val open = List(2) { upload(one, bytes).also { it.send(bytes.copyOf(bytes.size / 2)) } }
        try {
            val waiting = open.map { it.endingWithin(Duration.ofSeconds(1)) }

            // Act
            val third = send(one, body)

            // Assert
            assertEquals(listOf(StillOpen, StillOpen), waiting)
            assertEquals(429 to "too-many-at-once", third.status to json(third.contentAsString).get("code")?.stringValue())
            assertEquals(200, send(two, two.checkout.seal(madeRecord("full"))).status)
            assertEquals(emptyList<String>(), reasonsKept(one))
        } finally {
            open.forEach(RawUpload::close)
        }
    }

    @Test
    fun `puts off with 503 an upload that takes longer than the longest upload, keeping nothing`() {
        // Arrange
        val linked = linked()
        val body = linked.checkout.seal(madeRecord("full")).toByteArray()
        val upload = upload(linked, body)

        // Act
        val ending = upload.use { trickled(it, body) }

        // Assert
        assertEquals(Answered(503), ending)
        assertEquals(0 to emptyList<String>(), held(linked) to reasonsKept(linked))
    }

    @Test
    fun `refuses a body sent in chunks that is longer than its sender signed, keeping the refusal`() {
        // Arrange
        val linked = linked()
        val signed = linked.checkout.seal(madeRecord("full")).toByteArray()
        val upload = RawUpload(port, signedHeaders(linked, signed) + ("Transfer-Encoding" to "chunked"))
        val half = signed.size / 2

        // Act
        val ending =
            upload.use {
                it.send(chunked(signed.copyOfRange(0, half), signed.copyOfRange(half, signed.size), " ".toByteArray()))
                it.endingWithin(Duration.ofSeconds(10))
            }

        // Assert
        assertEquals(Answered(403), ending)
        assertEquals(0 to listOf("The body is longer than its sender signed."), held(linked) to reasonsKept(linked))
    }

    @Test
    fun `refuses a record whose checkout is revoked while it arrives, keeping nothing`() {
        // Arrange
        val linked = linked()
        val body = linked.checkout.seal(madeRecord("full")).toByteArray()
        val half = body.size / 2
        val upload = upload(linked, body)
        upload.send(body.copyOfRange(0, half))
        val waiting = upload.endingWithin(Duration.ofSeconds(1))
        call(post("/api/checkouts/${linked.id}/revocation"), signedIn(ADMINISTRATOR))

        // Act
        val answer =
            upload.use {
                it.send(body.copyOfRange(half, body.size))
                it.endingWithin(Duration.ofSeconds(10)) to it.body()
            }

        // Assert
        assertEquals(StillOpen, waiting)
        assertEquals(Answered(403) to NOT_LINKED.reason, answer.first to json(answer.second).required("reason").stringValue())
        assertEquals(0 to emptyList<String>(), held(linked) to reasonsKept(linked))
    }
}
