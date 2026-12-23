package io.github.willcooley.clubhouse.testing

import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.net.Socket
import java.net.SocketException
import java.net.SocketTimeoutException
import java.time.Duration
import java.time.Instant

/** The two headers that sign a body of these bytes as sent by [from], as lilcaddie makes them. */
fun ServerTest.signedHeaders(
    from: Linked,
    signed: ByteArray,
    time: Instant = clock.instant(),
): Map<String, String> = sendHeaders(from.id, from.checkout, signed, time)

/** What the server did with an upload in the time a test waited. */
sealed interface Ending

/** It began an answer with this status. */
data class Answered(
    val status: Int,
) : Ending

/** It ended the connection without an answer. */
data object Closed : Ending

/** It did neither. */
data object StillOpen : Ending

/** A request to the records route over a socket of its own, whose body a test sends when it chooses. */
class RawUpload(
    port: Int,
    headers: Map<String, String>,
) : AutoCloseable {
    private val socket = Socket("localhost", port)
    private val input: InputStream = socket.getInputStream()

    init {
        val head =
            buildString {
                append("POST /api/records HTTP/1.1\r\n")
                append("Host: localhost:$port\r\n")
                append("Content-Type: application/json\r\n")
                append("Connection: close\r\n")
                headers.forEach { (name, value) -> append("$name: $value\r\n") }
                append("\r\n")
            }
        send(head.toByteArray())
    }

    fun send(bytes: ByteArray) {
        socket.getOutputStream().write(bytes)
        socket.getOutputStream().flush()
    }

    /** Waits at most [wait] for the server to begin an answer or end the connection. */
    fun endingWithin(wait: Duration): Ending {
        socket.soTimeout = wait.toMillis().toInt()
        val line =
            try {
                lineOrNull()
            } catch (_: SocketTimeoutException) {
                return StillOpen
            } catch (_: SocketException) {
                return Closed
            } ?: return Closed
        return Answered(line.split(" ")[1].toInt())
    }

    /** The rest of an answer [endingWithin] began: its body, as text. */
    fun body(): String {
        socket.soTimeout = BODY_WAIT_MILLIS
        val headers = generateSequence { lineOrNull()?.takeIf { it.isNotEmpty() } }.map { it.lowercase() }.toList()
        val rest = input.readAllBytes()
        return if ("transfer-encoding: chunked" in headers) unchunked(rest) else rest.decodeToString()
    }

    override fun close() = socket.close()

    private fun lineOrNull(): String? {
        val line = StringBuilder()
        while (true) {
            val byte = input.read()
            if (byte < 0) return if (line.isEmpty()) null else line.toString()
            if (byte == '\n'.code) return line.toString().trimEnd('\r')
            line.append(byte.toChar())
        }
    }

    companion object {
        private const val BODY_WAIT_MILLIS = 10_000
    }
}

/** A body sent in chunks of HTTP/1.1, each of the given bytes, with the chunk that ends it. */
fun chunked(vararg parts: ByteArray): ByteArray =
    ByteArrayOutputStream()
        .apply {
            parts.forEach {
                write("${Integer.toHexString(it.size)}\r\n".toByteArray())
                write(it)
                write("\r\n".toByteArray())
            }
            write("0\r\n\r\n".toByteArray())
        }.toByteArray()

private fun unchunked(bytes: ByteArray): String {
    val text = bytes.decodeToString()
    val body = StringBuilder()
    var at = 0
    while (true) {
        val lineEnd = text.indexOf("\r\n", at)
        val size = text.substring(at, lineEnd).substringBefore(';').trim().toInt(16)
        if (size == 0) return body.toString()
        body.append(text, lineEnd + 2, lineEnd + 2 + size)
        at = lineEnd + 2 + size + 2
    }
}
