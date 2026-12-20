package io.github.willcooley.clubhouse.json

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import tools.jackson.databind.json.JsonMapper

class JsonFieldsTest {
    private val mapper = JsonMapper.builder().build()

    @Test
    fun `reads an object, and nothing of a text that is not one`() {
        // Arrange
        val texts = listOf("""{"a":"b"}""", "[1]", "\"text\"", "{", "")

        // Act
        val read = texts.map { mapper.objectIn(it)?.toString() }

        // Assert
        assertEquals(listOf("""{"a":"b"}""", null, null, null, null), read)
    }

    @Test
    fun `gives a field that is a text, and nothing of one that is not`() {
        // Arrange
        val said = mapper.readTree("""{"text":"shop","number":5,"none":null,"list":["shop"]}""")

        // Act
        val read = listOf("text", "number", "none", "list", "missing").map { textIn(said, it) } + textIn(null, "text")

        // Assert
        assertEquals(listOf("shop", null, null, null, null, null), read)
    }
}
