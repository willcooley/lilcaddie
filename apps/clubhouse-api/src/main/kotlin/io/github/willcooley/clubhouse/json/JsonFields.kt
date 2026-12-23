package io.github.willcooley.clubhouse.json

import tools.jackson.core.JacksonException
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper

/** The parser's own complaint is dropped: it quotes the text. */
fun JsonMapper.objectIn(text: String): JsonNode? =
    try {
        readTree(text).takeIf { it.isObject }
    } catch (_: JacksonException) {
        null
    }

fun textIn(
    json: JsonNode?,
    field: String,
): String? = json?.get(field)?.takeIf { it.isString }?.stringValue()
