package io.github.willcooley.clubhouse.http

import io.github.willcooley.clubhouse.json.objectIn
import jakarta.servlet.http.HttpServletRequest
import org.springframework.http.HttpStatus
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper

/** The longest body, in bytes, that a route reading a small JSON object takes. */
const val LONGEST_BODY = 8 * 1024

/**
 * The request's body as a JSON object, of which no more than [longest] bytes and one more are ever read. It is null
 * in JSON where the body is no object; no value at all where it is too long.
 */
fun JsonMapper.bodyOf(
    request: HttpServletRequest,
    longest: Int = LONGEST_BODY,
): JsonNode? {
    val bytes = request.inputStream.readNBytes(longest + 1)
    return if (bytes.size > longest) null else objectIn(bytes.decodeToString()) ?: nullNode()
}

/** What a route answers where [bodyOf] gives no value: the body is longer than the [longest] it takes. */
fun bodyTooLong(longest: Int = LONGEST_BODY): Refusal = Refusal(HttpStatus.CONTENT_TOO_LARGE, "Send at most $longest bytes.")
