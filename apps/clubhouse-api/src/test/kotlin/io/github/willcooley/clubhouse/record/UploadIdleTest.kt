package io.github.willcooley.clubhouse.record

import io.github.willcooley.clubhouse.testing.Answered
import io.github.willcooley.clubhouse.testing.Closed
import io.github.willcooley.clubhouse.testing.RawUpload
import io.github.willcooley.clubhouse.testing.ServerTest
import io.github.willcooley.clubhouse.testing.StillOpen
import io.github.willcooley.clubhouse.testing.madeRecord
import io.github.willcooley.clubhouse.testing.seal
import io.github.willcooley.clubhouse.testing.signedHeaders
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.web.server.LocalServerPort
import java.time.Duration

/** Over a real port, so that a body can stop part of the way. */
@SpringBootTest(
    webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
    properties = ["clubhouse.upload-idle-limit=5s"],
)
class UploadIdleTest : ServerTest() {
    @LocalServerPort private var port = 0

    @Test
    fun `ends an upload that stopped for longer than the idle limit, answering no success and keeping nothing`() {
        // Arrange
        val linked = linked()
        val body = linked.checkout.seal(madeRecord("full")).toByteArray()
        val upload = RawUpload(port, signedHeaders(linked, body) + ("Content-Length" to "${body.size}"))
        upload.send(body.copyOf(body.size / 2))
        val waiting = upload.endingWithin(Duration.ofSeconds(1))

        // Act
        val ending = upload.use { it.endingWithin(Duration.ofSeconds(10)) }

        // Assert
        assertEquals(StillOpen, waiting)
        assertEquals(true, ending == Closed || (ending is Answered && ending.status >= 400), "The upload ended as $ending.")
        assertEquals(0, runsOf(linked).required("runs").size())
    }
}
