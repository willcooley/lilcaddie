package io.github.willcooley.clubhouse.testing

import com.sun.net.httpserver.HttpExchange
import com.sun.net.httpserver.HttpServer
import java.net.InetSocketAddress
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors

/** A message as it was posted: where, as what, and when, in nanoseconds of a clock that only goes forward. */
class Posted(
    val path: String,
    val contentType: String?,
    val body: String,
    val at: Long,
)

/**
 * The place a server posts its messages to: a server of the tests' own on a port of this machine, in place of a
 * team's chat. It takes every message, unless a test says otherwise of those about one checkout.
 */
object StandInPlace {
    /** What only whoever holds the address may know, in its path and in its query. */
    const val SECRET = "part-of-the-address-$MADE_FOR_A_TEST"

    private val server: HttpServer = HttpServer.create(InetSocketAddress("localhost", 0), 0)
    private val posts = CopyOnWriteArrayList<Posted>()
    private val answers = ConcurrentHashMap<String, (HttpExchange) -> Unit>()

    init {
        server.executor = Executors.newVirtualThreadPerTaskExecutor()
        server.createContext("/") { exchange ->
            val body = exchange.requestBody.readAllBytes().decodeToString()
            posts += Posted(exchange.requestURI.toString(), exchange.requestHeaders.getFirst("Content-Type"), body, System.nanoTime())
            val answer = answers.entries.find { it.key in body }?.value ?: { status(it, 200) }
            answer(exchange)
        }
        server.start()
    }

    val address: String get() = "http://localhost:${server.address.port}/hooks/$SECRET?token=$SECRET"

    /** Every message about a run of [from], the oldest first: it holds the address of the run's page, and so the checkout. */
    fun postedAbout(from: Linked): List<Posted> = posts.filter { from.id in it.body }

    /** Every request for a path that begins with [path], whatever it held. */
    fun askedFor(path: String): List<Posted> = posts.filter { it.path.startsWith(path) }

    /** Answers each message about [from] with [code] from now on. */
    fun answerAbout(
        from: Linked,
        code: Int,
    ) {
        answers[from.id] = { status(it, code) }
    }

    /** Sends whoever posts a message about [from] on to [path] here. */
    fun leadAwayAbout(
        from: Linked,
        path: String,
    ) {
        answers[from.id] = { exchange ->
            exchange.responseHeaders.add("Location", path)
            status(exchange, 307)
        }
    }

    /** Ends the connection of each message about [from] without an answer. */
    fun hangUpOn(from: Linked) {
        answers[from.id] = { it.close() }
    }

    /** Answers each message about [from] with a length that is no number, as something between that is broken could. */
    fun answerBrokenlyAbout(from: Linked) {
        answers[from.id] = { exchange ->
            exchange.responseHeaders.add("Content-Length", "many")
            exchange.sendResponseHeaders(200, 0)
            exchange.close()
        }
    }

    /** Answers no message about [from] until the latch that is given opens, and then takes it. */
    fun keepWaiting(from: Linked): CountDownLatch {
        val opened = CountDownLatch(1)
        answers[from.id] = { exchange ->
            opened.await()
            status(exchange, 200)
        }
        return opened
    }

    /** Takes each message about [from] from now on, [millis] milliseconds after it came. */
    fun takeAfter(
        from: Linked,
        millis: Long,
    ) {
        answers[from.id] = { exchange ->
            Thread.sleep(millis)
            status(exchange, 200)
        }
    }

    private fun status(
        exchange: HttpExchange,
        code: Int,
    ) {
        exchange.sendResponseHeaders(code, -1)
        exchange.close()
    }
}
