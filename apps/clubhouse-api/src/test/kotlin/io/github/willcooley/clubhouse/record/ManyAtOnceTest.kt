package io.github.willcooley.clubhouse.record

import io.github.willcooley.clubhouse.testing.ADMINISTRATOR
import io.github.willcooley.clubhouse.testing.Answered
import io.github.willcooley.clubhouse.testing.READER
import io.github.willcooley.clubhouse.testing.RawUpload
import io.github.willcooley.clubhouse.testing.SERVER
import io.github.willcooley.clubhouse.testing.ServerJvm
import io.github.willcooley.clubhouse.testing.TestCheckout
import io.github.willcooley.clubhouse.testing.denseRecord
import io.github.willcooley.clubhouse.testing.holdingRun
import io.github.willcooley.clubhouse.testing.largestRecord
import io.github.willcooley.clubhouse.testing.linkedIn
import io.github.willcooley.clubhouse.testing.migrated
import io.github.willcooley.clubhouse.testing.sendHeaders
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import org.springframework.jdbc.core.simple.JdbcClient
import org.testcontainers.junit.jupiter.Container
import org.testcontainers.junit.jupiter.Testcontainers
import org.testcontainers.postgresql.PostgreSQLContainer
import tools.jackson.core.JacksonException
import tools.jackson.databind.json.JsonMapper
import java.io.IOException
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.nio.file.Files
import java.nio.file.Path
import java.time.Duration
import java.time.Instant
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlin.concurrent.thread

/** Far longer than a request takes to be answered, put off or served, at the smallest heap. */
private val LONGEST_ANSWER: Duration = Duration.ofMinutes(2)

/** The heap the server's image gives it: `-Xmx1g`, in its Dockerfile. */
private const val IMAGE_HEAP = 1024L * 1024 * 1024

/**
 * How many checks of the largest records of the most events the room for records holds at once at [IMAGE_HEAP]: each
 * holds some 259 MB of its 859 MB, whether the record is opened or received.
 */
private const val CHECKS_AT_ONCE_AT_IMAGE_HEAP = 3

/** A slow sender sends a piece of this many bytes, then waits [BETWEEN_SLOW_PIECES]: the largest record in some 33 s. */
private const val SLOW_PIECE = 64 * 1024
private val BETWEEN_SLOW_PIECES: Duration = Duration.ofMillis(60)

/**
 * What a slow sender has sent before the test goes on: far more than the sockets between it and the server hold, so
 * that the server is reading the body, and holds its room for it, until the rest is sent.
 */
private const val SENT_BEFORE_GOING_ON = 4 * 1024 * 1024

/** Longer than a slow sender takes, so that the server does not put its upload off. */
private const val LONGEST_UPLOAD_OF_SLOW_SENDER = "2m"

/**
 * The length an upload that holds part of the room says it has: its read holds some 201 MB. [HOLDERS] of them hold
 * 603 MB of the 859 MB at [IMAGE_HEAP], leaving 256 MB: room for the reads of two records as dense as lilcaddie's own
 * ([denseRecord]), some 107 MB each, and for the check of one, some 177 MB, but not for that check beside the other's
 * read, 284 MB.
 */
private const val HELD_LENGTH = 26_000_000
private const val HOLDERS = 3

/** How long an upload that holds part of the room may send nothing, and may take: longer than the test. */
private const val LONGEST_HOLDING = "2m"

/**
 * Answers served together come within this many times as late as the first of them. One check of the largest record
 * of the most events took 1.6 to 1.7 s where it was measured at [IMAGE_HEAP] once the server had done one, and the
 * server's first 2.1 to 2.6 s; so where the server checks one at a time, the second answer comes about twice as late as
 * the first, and the third about three times, and never less than 1.8 and 2.5 times. Where it checks them together, the
 * second and third came within 1.05 times as late as the first. Half as long again is a bound that checks one at a time
 * cannot meet, and that checks together meet with room to spare. Each test of it opens a run alone first, so that the
 * first answer timed is not the server's first check.
 */
private const val TOGETHER_WITHIN = 1.5

/** What the answers said, and the errors the server met, for a failure to show. */
private const val SAID_SHOWN = 200
private const val SERVER_SAID_SHOWN = 3000

/**
 * Many of the largest records of the most events, opened or received at once by the whole server in a JVM of its own,
 * with G1, over a real port and a real PostgreSQL.
 *
 * At a heap of exactly [SMALLEST_HEAP], its room for records holds one check of them at a time; each request is
 * served, or put off with 503, which lilcaddie and the page ask again after; none runs the heap out and is answered
 * 500, and the server goes on answering. A body that waits for the room to check it still takes its bytes of the heap.
 * Where the server lets a body wait uncounted while others are read or loaded beside it, four at once run this heap
 * out: so four and eight are asked.
 *
 * At the heap its image gives it, [IMAGE_HEAP], the room holds [CHECKS_AT_ONCE_AT_IMAGE_HEAP] checks of them at once,
 * whether a run is opened or a record received: opening a run holds the larger of what loading its record and checking
 * it take, not what checking a body three times its size would. Those let in at once are served together, each with its
 * mark, as the times of their answers show ([TOGETHER_WITHIN]); those that wait behind them are served or put off. A
 * slow sender holds its share while it sends, and no more. Records as dense in marks of JSON as lilcaddie's own, whose
 * checks take more than their reads held, are each served, without waiting out the server's wait.
 */
@Testcontainers
class ManyAtOnceTest {
    @TempDir lateinit var folder: Path

    @Container
    private val postgres = PostgreSQLContainer("postgres:18.7")

    private val http: HttpClient = HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).build()

    private val mapper = JsonMapper.builder().build()

    @AfterEach
    fun closeTheClient() {
        http.close()
    }

    /** A checkout linked as `c_<at>`, holding nothing yet. */
    private fun linked(
        database: JdbcClient,
        at: Int,
    ): TestCheckout {
        val checkout = TestCheckout()
        linkedIn(database, "c_$at", checkout)
        return checkout
    }

    /** Checkouts `c_<from>` to `c_<from + count - 1>`, each holding the largest record of the most events as its run `r_1`. */
    private fun holdingLargest(
        database: JdbcClient,
        count: Int,
        from: Int = 0,
    ) {
        repeat(count) { at -> holdingRun(database, "c_${from + at}", largestRecord(linked(database, from + at))) }
    }

    /**
     * The sending of the largest record of the most events by each of `count` checkouts linked as `c_<from>` onwards,
     * signed now, as the server's clock is the real one. Each body is written to a file, from which it is sent as it is
     * read.
     */
    private fun sendingLargest(
        database: JdbcClient,
        count: Int,
        from: Int = 0,
    ): List<(String) -> HttpRequest> = sendingOf(database, count, from, ::largestRecord)

    /**
     * The sending of the record [made] by each of `count` checkouts linked as `c_<from>` onwards, as [sendingLargest]
     * sends it.
     */
    private fun sendingOf(
        database: JdbcClient,
        count: Int,
        from: Int,
        made: (TestCheckout) -> ByteArray,
    ): List<(String) -> HttpRequest> =
        List(count) { index ->
            val at = from + index
            val checkout = linked(database, at)
            val body = made(checkout)
            val file = Files.write(folder.resolve("record-$at.json"), body)
            val sending = { address: String ->
                val request =
                    HttpRequest
                        .newBuilder(URI("$address/api/records"))
                        .timeout(LONGEST_ANSWER)
                        .header("Content-Type", "application/json")
                        .POST(HttpRequest.BodyPublishers.ofFile(file))
                sendHeaders("c_$at", checkout, body, Instant.now()).forEach { (name, value) -> request.header(name, value) }
                request.build()
            }
            sending
        }

    /** The server at the smallest heap, over this database, with a reader and an administrator, and no page. */
    private fun serverInSmallestHeap(): ServerJvm = serverIn(SMALLEST_HEAP)

    /**
     * The server at a heap of [heap] bytes, over this database, with a reader and an administrator, no page, and these
     * [more] settings.
     */
    private fun serverIn(
        heap: Long,
        more: Map<String, String> = emptyMap(),
    ): ServerJvm =
        ServerJvm.started(
            folder,
            heap,
            mapOf(
                "CLUBHOUSE_ADDRESS" to SERVER,
                "CLUBHOUSE_ADMINISTRATOR_KEY" to ADMINISTRATOR,
                "CLUBHOUSE_READER_KEY" to READER,
                "CLUBHOUSE_PAGE" to folder.resolve("no-page").toString(),
            ) + more,
            arguments =
                arrayOf(
                    "--spring.datasource.url=${postgres.jdbcUrl}",
                    "--spring.datasource.username=${postgres.username}",
                    "--spring.datasource.password=${postgres.password}",
                ),
        )

    /** The session cookie of the reader, signed in. */
    private fun signedIn(server: ServerJvm): String {
        val request =
            HttpRequest
                .newBuilder(URI("${server.address}/api/session"))
                .timeout(LONGEST_ANSWER)
                .header("Content-Type", "application/json")
                .header("Cookie", "XSRF-TOKEN=made-for-a-test")
                .header("X-XSRF-TOKEN", "made-for-a-test")
                .POST(HttpRequest.BodyPublishers.ofString("""{"key":"$READER"}"""))
                .build()
        val answer = http.send(request, HttpResponse.BodyHandlers.ofString())
        check(answer.statusCode() == 200) { "Signing in answered ${answer.statusCode()}: ${answer.body()}" }
        return answer.headers().allValues("Set-Cookie").first { it.startsWith("JSESSIONID=") }.substringBefore(";")
    }

    /** A request that reads [path], as the reader. */
    private fun asReader(
        server: ServerJvm,
        cookie: String,
        path: String,
    ): HttpRequest = HttpRequest.newBuilder(URI("${server.address}$path")).timeout(LONGEST_ANSWER).header("Cookie", cookie).build()

    /** What reading [path] answered, as the reader. */
    private fun read(
        server: ServerJvm,
        cookie: String,
        path: String,
    ): HttpResponse<String> = http.send(asReader(server, cookie, path), HttpResponse.BodyHandlers.ofString())

    /**
     * The status and the body of the answer to each request, all made at once, each from a thread of its own; a status
     * of 0 where none came.
     */
    private fun askedAtOnce(requests: List<HttpRequest>): List<Pair<Int, String>> = askedAtOnceTimed(requests).map { it.answer }

    /** An answer, and how long after the requests were made it came. */
    private class Timed(
        val answer: Pair<Int, String>,
        val after: Duration,
    )

    /** As [askedAtOnce] asks, with how long after the requests were made each answer came. */
    private fun askedAtOnceTimed(requests: List<HttpRequest>): List<Timed> {
        val answers = arrayOfNulls<Timed>(requests.size)
        val go = CountDownLatch(1)
        var asked = 0L
        val asking =
            requests.mapIndexed { at, request ->
                thread {
                    go.await()
                    val answer =
                        try {
                            http.send(request, HttpResponse.BodyHandlers.ofString()).let { it.statusCode() to it.body() }
                        } catch (failed: IOException) {
                            0 to "No answer: $failed"
                        }
                    answers[at] = Timed(answer, Duration.ofNanos(System.nanoTime() - asked))
                }
            }
        asked = System.nanoTime()
        go.countDown()
        asking.forEach { it.join() }
        return answers.map { checkNotNull(it) { "A request ended without an answer." } }
    }

    /** Opens run `r_1` of checkout `c_<at>` alone, so that the checks a test times are not the server's first. */
    private fun openedAlone(
        server: ServerJvm,
        cookie: String,
        at: Int,
    ) {
        val opened = read(server, cookie, "/api/checkouts/c_$at/runs/r_1")
        check(opened.statusCode() == 200) { "Opening a run alone answered ${opened.statusCode()}: ${opened.body().take(SAID_SHOWN)}" }
    }

    /**
     * Whether the first [count] answers served with their marks came together: the last of them within [TOGETHER_WITHIN]
     * times as late as the first. False where fewer were served.
     */
    private fun servedTogether(
        answers: List<Timed>,
        count: Int,
    ): Boolean {
        val served = answers.filter { marked(it.answer) == 200 to "verified" }.map { it.after }.sorted()
        return served.size >= count && served[count - 1].toNanos() < served.first().toNanos() * TOGETHER_WITHIN
    }

    /** The status of each answer and when it came, in the order they came, for a failure to show. */
    private fun timesOf(answers: List<Timed>): String =
        answers.sortedBy { it.after }.joinToString(", ") { "${it.answer.first} after ${it.after.toMillis()} ms" }

    /** The status of an answer, and the mark it gives, where it gives one. */
    private fun marked(answer: Pair<Int, String>): Pair<Int, String?> {
        val mark =
            try {
                mapper.readTree(answer.second).get("mark")?.stringValue()
            } catch (_: JacksonException) {
                null
            }
        return answer.first to mark
    }

    /** The runs and the refusals checkout `c_<at>` holds, as the reader is shown them. */
    private fun heldBy(
        server: ServerJvm,
        cookie: String,
        at: Int,
    ): Pair<Int, Int> {
        val runs = mapper.readTree(read(server, cookie, "/api/checkouts/c_$at/runs").body())
        return runs.required("runs").size() to runs.required("refusals").size()
    }

    /** What the answers said, and the errors the server said it met, for a failure to show. */
    private fun said(
        answers: List<Pair<Int, String>>,
        server: ServerJvm,
    ): String {
        val errors = server.said().lines().filter { "Error" in it && !it.trimStart().startsWith("at ") }
        return answers.joinToString(" | ") { "${it.first} ${it.second.take(SAID_SHOWN)}" } +
            "\nThe server met:\n" + errors.joinToString("\n").takeLast(SERVER_SAID_SHOWN)
    }

    /**
     * Sends [body], the largest record of the most events, as the checkout linked as `c_<at>`, over a socket of its own,
     * from a thread of its own, a piece of [SLOW_PIECE] bytes at a time; returns once [SENT_BEFORE_GOING_ON] bytes are
     * sent. The sender stops where the server ends the connection.
     */
    private fun sendingSlowly(
        server: ServerJvm,
        at: Int,
        checkout: TestCheckout,
        body: ByteArray,
    ): SlowUpload {
        val upload = RawUpload(URI(server.address).port, sendHeaders("c_$at", checkout, body, Instant.now()) + ("Content-Length" to "${body.size}"))
        val begun = CountDownLatch(1)
        val sender =
            thread {
                try {
                    for (from in body.indices step SLOW_PIECE) {
                        upload.send(body.copyOfRange(from, minOf(from + SLOW_PIECE, body.size)))
                        if (from + SLOW_PIECE >= SENT_BEFORE_GOING_ON) begun.countDown()
                        Thread.sleep(BETWEEN_SLOW_PIECES)
                    }
                } catch (_: IOException) {
                    // The server ended the connection: what it answered, if anything, is the upload's ending.
                } finally {
                    begun.countDown()
                }
            }
        check(begun.await(LONGEST_ANSWER.toMillis(), TimeUnit.MILLISECONDS)) { "The slow sender did not begin." }
        return SlowUpload(upload, sender)
    }

    /** An upload sent slowly by [sender] over [upload]'s socket. */
    private class SlowUpload(
        private val upload: RawUpload,
        private val sender: Thread,
    ) {
        /** The status the server answered once the sender stopped, and the answer's body; 0 and nothing where none came. */
        fun answered(): Pair<Int, String> =
            upload.use {
                sender.join()
                when (val ending = it.endingWithin(LONGEST_ANSWER)) {
                    is Answered -> ending.status to it.body()
                    else -> 0 to "No answer: $ending"
                }
            }
    }

    @Test
    fun `opens four runs of the largest records of the most events at once at the smallest heap, each with its mark or put off`() {
        // Arrange
        holdingLargest(migrated(postgres), 4)
        serverInSmallestHeap().use { server ->
            val cookie = signedIn(server)
            val opening = List(4) { at -> asReader(server, cookie, "/api/checkouts/c_$at/runs/r_1") }

            // Act
            val answers = askedAtOnce(opening)

            // Assert
            val marked = answers.map(::marked)
            assertEquals(emptyList<Pair<Int, String?>>(), marked - setOf(200 to "verified", 503 to null), said(answers, server))
            assertEquals(true, 200 to "verified" in marked, said(answers, server))
            assertEquals(200, read(server, cookie, "/api/checkouts").statusCode(), said(answers, server))
        }
    }

    @Test
    fun `opens eight runs of the largest records of the most events at once at the smallest heap, each with its mark or put off`() {
        // Arrange
        holdingLargest(migrated(postgres), 8)
        serverInSmallestHeap().use { server ->
            val cookie = signedIn(server)
            val opening = List(8) { at -> asReader(server, cookie, "/api/checkouts/c_$at/runs/r_1") }

            // Act
            val answers = askedAtOnce(opening)

            // Assert
            val marked = answers.map(::marked)
            assertEquals(emptyList<Pair<Int, String?>>(), marked - setOf(200 to "verified", 503 to null), said(answers, server))
            assertEquals(true, 200 to "verified" in marked, said(answers, server))
            assertEquals(200, read(server, cookie, "/api/checkouts").statusCode(), said(answers, server))
        }
    }

    @Test
    fun `takes four of the largest records of the most events at once at the smallest heap, keeping those it marks and no others`() {
        // Arrange
        val sending = sendingLargest(migrated(postgres), 4)
        serverInSmallestHeap().use { server ->
            val cookie = signedIn(server)

            // Act
            val answers = askedAtOnce(sending.map { it(server.address) })

            // Assert
            val marked = answers.map(::marked)
            assertEquals(emptyList<Pair<Int, String?>>(), marked - setOf(200 to "verified", 503 to null), said(answers, server))
            assertEquals(true, 200 to "verified" in marked, said(answers, server))
            val kept = marked.map { (status) -> if (status == 200) 1 to 0 else 0 to 0 }
            assertEquals(kept, List(4) { heldBy(server, cookie, it) }, said(answers, server))
        }
    }

    @Test
    fun `takes eight of the largest records of the most events at once at the smallest heap, keeping those it marks and no others`() {
        // Arrange
        val sending = sendingLargest(migrated(postgres), 8)
        serverInSmallestHeap().use { server ->
            val cookie = signedIn(server)

            // Act
            val answers = askedAtOnce(sending.map { it(server.address) })

            // Assert
            val marked = answers.map(::marked)
            assertEquals(emptyList<Pair<Int, String?>>(), marked - setOf(200 to "verified", 503 to null), said(answers, server))
            assertEquals(true, 200 to "verified" in marked, said(answers, server))
            val kept = marked.map { (status) -> if (status == 200) 1 to 0 else 0 to 0 }
            assertEquals(kept, List(8) { heldBy(server, cookie, it) }, said(answers, server))
        }
    }

    @Test
    fun `opens two runs of the largest records of the most events at once at the image's heap of 1 GiB, each with its mark`() {
        // Arrange
        holdingLargest(migrated(postgres), 3)
        serverIn(IMAGE_HEAP).use { server ->
            val cookie = signedIn(server)
            openedAlone(server, cookie, 2)
            val opening = List(2) { at -> asReader(server, cookie, "/api/checkouts/c_$at/runs/r_1") }

            // Act
            val timed = askedAtOnceTimed(opening)

            // Assert
            val answers = timed.map { it.answer }
            assertEquals(List(2) { 200 to "verified" }, answers.map(::marked), said(answers, server))
            assertEquals(true, servedTogether(timed, 2), timesOf(timed))
        }
    }

    @Test
    fun `opens four runs of the largest records of the most events at once at the image's heap of 1 GiB, three at once with their marks`() {
        // Arrange
        holdingLargest(migrated(postgres), 5)
        serverIn(IMAGE_HEAP).use { server ->
            val cookie = signedIn(server)
            openedAlone(server, cookie, 4)
            val opening = List(4) { at -> asReader(server, cookie, "/api/checkouts/c_$at/runs/r_1") }

            // Act
            val timed = askedAtOnceTimed(opening)

            // Assert
            val answers = timed.map { it.answer }
            val marked = answers.map(::marked)
            assertEquals(emptyList<Pair<Int, String?>>(), marked - setOf(200 to "verified", 503 to null), said(answers, server))
            assertEquals(true, marked.count { it == 200 to "verified" } >= CHECKS_AT_ONCE_AT_IMAGE_HEAP, said(answers, server))
            assertEquals(true, servedTogether(timed, CHECKS_AT_ONCE_AT_IMAGE_HEAP), timesOf(timed))
            assertEquals(200, read(server, cookie, "/api/checkouts").statusCode(), said(answers, server))
        }
    }

    @Test
    fun `opens eight runs of the largest records of the most events at once at the image's heap of 1 GiB, three at once with their marks`() {
        // Arrange
        holdingLargest(migrated(postgres), 9)
        serverIn(IMAGE_HEAP).use { server ->
            val cookie = signedIn(server)
            openedAlone(server, cookie, 8)
            val opening = List(8) { at -> asReader(server, cookie, "/api/checkouts/c_$at/runs/r_1") }

            // Act
            val timed = askedAtOnceTimed(opening)

            // Assert
            val answers = timed.map { it.answer }
            val marked = answers.map(::marked)
            assertEquals(emptyList<Pair<Int, String?>>(), marked - setOf(200 to "verified", 503 to null), said(answers, server))
            assertEquals(true, marked.count { it == 200 to "verified" } >= CHECKS_AT_ONCE_AT_IMAGE_HEAP, said(answers, server))
            assertEquals(true, servedTogether(timed, CHECKS_AT_ONCE_AT_IMAGE_HEAP), timesOf(timed))
            assertEquals(200, read(server, cookie, "/api/checkouts").statusCode(), said(answers, server))
        }
    }

    @Test
    fun `opens four runs and takes four of the largest records at once at the image's heap of 1 GiB, three at once with their marks, keeping those it marks`() {
        // Arrange
        val database = migrated(postgres)
        holdingLargest(database, 4)
        val sending = sendingLargest(database, 4, from = 4)
        holdingLargest(database, 1, from = 8)
        serverIn(IMAGE_HEAP).use { server ->
            val cookie = signedIn(server)
            openedAlone(server, cookie, 8)
            val opening = List(4) { at -> asReader(server, cookie, "/api/checkouts/c_$at/runs/r_1") }

            // Act
            val timed = askedAtOnceTimed(opening + sending.map { it(server.address) })

            // Assert
            val answers = timed.map { it.answer }
            val marked = answers.map(::marked)
            assertEquals(emptyList<Pair<Int, String?>>(), marked - setOf(200 to "verified", 503 to null), said(answers, server))
            assertEquals(true, marked.count { it == 200 to "verified" } >= CHECKS_AT_ONCE_AT_IMAGE_HEAP, said(answers, server))
            assertEquals(true, servedTogether(timed, CHECKS_AT_ONCE_AT_IMAGE_HEAP), timesOf(timed))
            val kept = marked.drop(4).map { (status) -> if (status == 200) 1 to 0 else 0 to 0 }
            assertEquals(kept, List(4) { heldBy(server, cookie, 4 + it) }, said(answers, server))
        }
    }

    @Test
    fun `opens a run of the largest record of the most events at the image's heap of 1 GiB while the largest is sent slowly, each with its mark`() {
        // Arrange
        val database = migrated(postgres)
        holdingLargest(database, 1)
        val sender = linked(database, 1)
        val body = largestRecord(sender)
        serverIn(IMAGE_HEAP, mapOf("CLUBHOUSE_LONGEST_UPLOAD" to LONGEST_UPLOAD_OF_SLOW_SENDER)).use { server ->
            val cookie = signedIn(server)
            val slow = sendingSlowly(server, 1, sender, body)

            // Act
            val opened = read(server, cookie, "/api/checkouts/c_0/runs/r_1")

            // Assert
            val answers = listOf(opened.statusCode() to opened.body(), slow.answered())
            assertEquals(listOf(200 to "verified", 200 to "verified"), answers.map(::marked), said(answers, server))
            assertEquals(1 to 0, heldBy(server, cookie, 1), said(answers, server))
        }
    }

    @Test
    fun `opens two runs of the largest records of the most events at once at the image's heap of 1 GiB while the largest is sent slowly, each with its mark`() {
        // Arrange
        val database = migrated(postgres)
        holdingLargest(database, 2)
        val sender = linked(database, 2)
        val body = largestRecord(sender)
        serverIn(IMAGE_HEAP, mapOf("CLUBHOUSE_LONGEST_UPLOAD" to LONGEST_UPLOAD_OF_SLOW_SENDER)).use { server ->
            val cookie = signedIn(server)
            val slow = sendingSlowly(server, 2, sender, body)
            val opening = List(2) { at -> asReader(server, cookie, "/api/checkouts/c_$at/runs/r_1") }

            // Act
            val opened = askedAtOnce(opening)

            // Assert
            val answers = opened + slow.answered()
            assertEquals(List(3) { 200 to "verified" }, answers.map(::marked), said(answers, server))
            assertEquals(1 to 0, heldBy(server, cookie, 2), said(answers, server))
        }
    }

    /**
     * An upload of [body], signed now by [checkout], linked as `c_<at>`, over a socket of its own, of which only the first
     * [sent] bytes are sent: far more than the sockets hold, so that the server is reading it, and holds its read's part
     * of the room until the rest comes.
     */
    private fun begunUpload(
        server: ServerJvm,
        at: Int,
        checkout: TestCheckout,
        body: ByteArray,
        sent: Int,
    ): RawUpload {
        val upload = RawUpload(URI(server.address).port, sendHeaders("c_$at", checkout, body, Instant.now()) + ("Content-Length" to "${body.size}"))
        upload.send(body.copyOfRange(0, sent))
        return upload
    }

    /** Sends the rest of each body begun; the answer to each, and when it came, each waited for on a thread of its own. */
    private fun endedAtOnce(begun: List<Pair<RawUpload, ByteArray>>): List<Timed> {
        val answers = arrayOfNulls<Timed>(begun.size)
        val asked = System.nanoTime()
        begun.forEach { (upload, rest) -> upload.send(rest) }
        val waiting =
            begun.mapIndexed { at, (upload) ->
                thread {
                    val answer =
                        when (val ending = upload.endingWithin(LONGEST_ANSWER)) {
                            is Answered -> ending.status to upload.body()
                            else -> 0 to "No answer: $ending"
                        }
                    answers[at] = Timed(answer, Duration.ofNanos(System.nanoTime() - asked))
                }
            }
        waiting.forEach { it.join() }
        return answers.map { checkNotNull(it) { "An upload ended without an answer." } }
    }

    /**
     * Two records as dense in marks of JSON as lilcaddie's own, read at once at [IMAGE_HEAP] while [HOLDERS] uploads
     * hold most of the room. The check of each takes more of the room than its read held, some 177 MB to 107 MB, and
     * neither check fits beside the other's read: so each must let go of what its read held while it waits, and the
     * first is checked, then the second. Each body is sent but for its last byte before the test acts, so that both
     * are being read at once; the test then sends both last bytes. The second is answered after two checks; a check
     * is taken to last as long as the sending of one such record alone, timed first, and the server's wait is given
     * beside them for what sending the two at once costs more. Where a request kept what its read held while it
     * waited for the rest, neither could have the rest until one gave up: that one is put off after the server's wait.
     */
    @Test
    fun `takes two records as dense as lilcaddie's own read at once at the image's heap of 1 GiB while the room is nearly full, each with its mark, within the server's wait and two checks`() {
        // Arrange
        val database = migrated(postgres)
        val sending = sendingOf(database, 1, 0, ::denseRecord).single()
        val dense = List(2) { 1 + it }.map { at -> linked(database, at).let { Triple(at, it, denseRecord(it)) } }
        val holding = List(HOLDERS) { 3 + it }.map { at -> at to linked(database, at) }
        val limits = mapOf("CLUBHOUSE_UPLOAD_IDLE_LIMIT" to LONGEST_HOLDING, "CLUBHOUSE_LONGEST_UPLOAD" to LONGEST_HOLDING)
        serverIn(IMAGE_HEAP, limits).use { server ->
            val alone = askedAtOnceTimed(listOf(sending(server.address))).single()
            check(marked(alone.answer) == 200 to "verified") { "The record sent alone answered ${alone.answer.first}: ${alone.answer.second.take(SAID_SHOWN)}" }
            val uploads = mutableListOf<RawUpload>()
            try {
                holding.forEach { (at, checkout) -> uploads += begunUpload(server, at, checkout, ByteArray(HELD_LENGTH), SENT_BEFORE_GOING_ON) }
                val begun =
                    dense.map { (at, checkout, body) ->
                        begunUpload(server, at, checkout, body, body.size - 1).also { uploads += it } to body.copyOfRange(body.size - 1, body.size)
                    }

                // Act
                val timed = endedAtOnce(begun)

                // Assert
                val answers = timed.map { it.answer }
                assertEquals(List(2) { 200 to "verified" }, answers.map(::marked), said(answers, server))
                val within = LONGEST_WAIT + alone.after.multipliedBy(2)
                assertEquals(true, timed.all { it.after < within }, "Within $within: ${timesOf(timed)}")
            } finally {
                uploads.forEach { it.close() }
            }
        }
    }
}
