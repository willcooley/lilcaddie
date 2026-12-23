package io.github.willcooley.clubhouse.record

import io.github.willcooley.clubhouse.access.isSignedBy
import io.github.willcooley.clubhouse.json.canonicalJson
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper
import java.nio.file.Path

/** Reads the files lilcaddie's own tests read, so the two sides cannot come to disagree. */
class SharedExamplesTest {
    private val mapper = JsonMapper.builder().build()

    private fun examples(name: String): List<JsonNode> =
        mapper.readTree(Path.of("../../packages/testing/records", name).toFile()).toList()

    private fun textOf(
        node: JsonNode,
        field: String,
    ): String = node.required(field).stringValue()

    @Test
    fun `gives each value the canonical form lilcaddie gives it`() {
        // Arrange
        val shared = examples("canonical.json")

        // Act
        val written = shared.map { canonicalJson(mapper.readTree(textOf(it, "json"))) }

        // Assert
        assertEquals(shared.map { textOf(it, "canonical") }, written)
        assertEquals(true, shared.size >= 20)
    }

    @Test
    fun `answers each record as lilcaddie does`() {
        // Arrange
        val shared = examples("records.json")

        // Act
        val answers =
            shared.map {
                try {
                    val mark = checkRecord(readRecord(textOf(it, "text").toByteArray()), textOf(it, "key"))
                    """{"mark":"${mark.name.lowercase()}","ok":true}"""
                } catch (refused: RecordRefused) {
                    """{"event":${refused.event},"ok":false,"status":${refused.status}}"""
                }
            }

        // Assert
        assertEquals(shared.map { canonicalJson(it.required("answer")) }, answers)
    }

    @Test
    fun `accepts each message lilcaddie signed`() {
        // Arrange
        val shared = examples("messages.json")

        // Act
        val answers = shared.map { isSignedBy(textOf(it, "message"), textOf(it, "signature"), textOf(it, "key")) }

        // Assert
        assertEquals(shared.map { it.required("holds").booleanValue() }, answers)
        assertEquals(setOf(true, false), answers.toSet())
    }
}
