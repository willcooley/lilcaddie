package io.github.willcooley.clubhouse.testing

import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.web.server.LocalServerPort
import tools.jackson.databind.JsonNode
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.time.Duration

/** The longest a request to the running server, or its connection, may take in a test. */
private val TIME_LIMIT: Duration = Duration.ofSeconds(30)

/**
 * The cookies one caller holds, kept by hand: the server's are `Secure`, so no cookie handler sends them back over
 * the plain HTTP of a test.
 */
class SocketCaller {
    private val cookies = linkedMapOf<String, String>()

    fun keep(answer: HttpResponse<*>) {
        answer.headers().allValues("Set-Cookie").forEach { line ->
            val (name, value) = line.substringBefore(";").split("=", limit = 2)
            if (value.isEmpty()) cookies.remove(name) else cookies[name] = value
        }
    }

    fun carry(request: HttpRequest.Builder): HttpRequest.Builder {
        if (cookies.isNotEmpty()) request.header("Cookie", cookies.entries.joinToString("; ") { "${it.key}=${it.value}" })
        cookies["XSRF-TOKEN"]?.let { request.header("X-XSRF-TOKEN", it) }
        return request
    }
}

/**
 * The whole server listening on a port of its own, as a checkout or a browser meets it, over [ServerTest]'s PostgreSQL.
 *
 * Its tests speak to it only over the socket, never through [ServerTest]'s MockMvc: the `csrf()` that MockMvc's calls
 * carry puts a store of tokens kept in the session into the one security filter both share, after which the port no
 * longer sends the token's cookie, and nobody signs in there.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
abstract class RunningServerTest : ServerTest() {
    @LocalServerPort private var port = 0

    val address: String get() = "http://localhost:$port"

    private val client: HttpClient =
        HttpClient
            .newBuilder()
            .version(HttpClient.Version.HTTP_1_1)
            .connectTimeout(TIME_LIMIT)
            .build()

    fun exchange(
        caller: SocketCaller,
        path: String,
        build: (HttpRequest.Builder) -> HttpRequest.Builder = { it },
    ): HttpResponse<String> {
        val request = caller.carry(build(HttpRequest.newBuilder(URI("$address$path")).timeout(TIME_LIMIT)))
        return client.send(request.build(), HttpResponse.BodyHandlers.ofString()).also(caller::keep)
    }

    /** A caller holding the token the server asks of every change made in a session, and no session. */
    fun signedOut(): SocketCaller = SocketCaller().also { exchange(it, "/api/checkouts") }

    fun signedInOverSocket(key: String): SocketCaller {
        val caller = signedOut()
        val answer = exchange(caller, "/api/session") { it.header("Content-Type", "application/json").POST(body("""{"key":"$key"}""")) }
        check(answer.statusCode() == 200) { "Signing in answered ${answer.statusCode()}." }
        exchange(caller, "/api/checkouts")
        return caller
    }

    fun askForCodeOverSocket(caller: SocketCaller): HttpResponse<String> =
        exchange(caller, "/api/link-codes") { it.header("Content-Type", "application/json").POST(body("""{"repository":"shop"}""")) }

    fun linkCodeOverSocket(): String = json(askForCodeOverSocket(signedInOverSocket(ADMINISTRATOR)).body()).required("code").stringValue()

    fun linkedOverSocket(): Linked {
        val checkout = TestCheckout()
        val message = """{"code":"${linkCodeOverSocket()}","key":"${checkout.key}","server":"$SERVER","type":"lilcaddie.link/1"}"""
        val linking = plainJson(mapOf("message" to message, "signature" to checkout.sign(message)))
        val answer = exchange(SocketCaller(), "/api/links") { it.header("Content-Type", "application/json").POST(body(linking)) }
        return Linked(json(answer.body()).required("checkout").stringValue(), checkout)
    }

    fun sendOverSocket(
        from: Linked,
        record: String,
    ): HttpResponse<String> {
        val bytes = record.toByteArray()
        return exchange(SocketCaller(), "/api/records") { request ->
            sendHeaders(from.id, from.checkout, bytes, clock.instant()).forEach { (name, value) -> request.header(name, value) }
            request.header("Content-Type", "application/json").POST(HttpRequest.BodyPublishers.ofByteArray(bytes))
        }
    }

    fun readOverSocket(path: String): JsonNode = json(exchange(signedInOverSocket(READER), path).body())

    private fun body(text: String): HttpRequest.BodyPublisher = HttpRequest.BodyPublishers.ofString(text)
}
