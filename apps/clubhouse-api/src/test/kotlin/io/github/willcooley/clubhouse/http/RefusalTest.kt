package io.github.willcooley.clubhouse.http

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.http.HttpStatus
import tools.jackson.databind.json.JsonMapper

class RefusalTest {
    private val mapper = JsonMapper.builder().build()

    @Test
    fun `answers with its status, and writes its reason and only the fields it has`() {
        // Arrange
        val refusals =
            listOf(
                Refusal(HttpStatus.NOT_FOUND, "No run is held under this id."),
                Refusal(HttpStatus.FORBIDDEN.value(), "This was signed for another server.", code = "wrong-address"),
                Refusal(HttpStatus.UNPROCESSABLE_CONTENT.value(), "Event 2 is out of order.", event = 2),
            )

        // Act
        val answers = refusals.map { it.answer() }

        // Assert
        assertEquals(listOf(404, 403, 422), answers.map { it.statusCode.value() })
        assertEquals(
            listOf(
                """{"reason":"No run is held under this id."}""",
                """{"reason":"This was signed for another server.","code":"wrong-address"}""",
                """{"reason":"Event 2 is out of order.","event":2}""",
            ).map(mapper::readTree),
            answers.map { mapper.readTree(mapper.writeValueAsString(it.body)) },
        )
    }
}
