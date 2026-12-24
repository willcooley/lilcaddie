package io.github.willcooley.clubhouse.record

import io.github.willcooley.clubhouse.testing.messagesOf
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import org.springframework.boot.WebApplicationType
import org.springframework.boot.builder.SpringApplicationBuilder
import org.springframework.context.ConfigurableApplicationContext

/** The settings of how long an upload may take, as the server binds them when it starts: lilcaddie waits 5 seconds. */
class UploadTimeoutTest {
    private fun start(idleLimit: String): ConfigurableApplicationContext =
        SpringApplicationBuilder(UploadTimeout::class.java)
            .web(WebApplicationType.NONE)
            .run("--clubhouse.upload-idle-limit=$idleLimit")

    @Test
    fun `refuses to start with an idle limit shorter than 5 seconds, naming the setting`() {
        // Arrange
        val idleLimit = "4999ms"

        // Act
        val refused = assertThrows<Exception> { start(idleLimit).close() }

        // Assert
        val said = messagesOf(refused)
        assertEquals(true, said.any { "clubhouse.upload-idle-limit" in it })
    }

    @Test
    fun `starts with an idle limit of 5 seconds`() {
        // Arrange
        val idleLimit = "5s"

        // Act
        val started = start(idleLimit)

        // Assert
        started.use { assertEquals(1, it.getBeansOfType(UploadTimeout::class.java).size) }
    }
}
