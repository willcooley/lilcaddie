package io.github.willcooley.clubhouse.testing

import java.io.IOException
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.nio.file.Files
import java.nio.file.NoSuchFileException
import java.nio.file.Path
import java.time.Duration
import java.util.concurrent.TimeUnit

/** The server's own `main`. */
private const val SERVER_MAIN = "io.github.willcooley.clubhouse.ClubhouseApplicationKt"

/** Far longer than the server takes to start, on a busy machine with a small heap. */
private val LONGEST_TO_START: Duration = Duration.ofMinutes(2)

private val BETWEEN_LOOKS: Duration = Duration.ofMillis(250)

/** What the server says of itself that the failure of a test shows. */
private const val SAID_SHOWN = 4000

/**
 * What the server says once its web server listens, naming the port it took: the whole line, so that a port is not
 * read from a line still being written.
 */
private val STARTED_ON_PORT = Regex("""Tomcat started on port (\d+) \(http\)""")

/**
 * A JVM of its own that runs the `main` of the class named, from these tests' class path, with G1, as the measures of
 * the heap were taken, and a heap of exactly [heap] bytes where one is given. Writes its file of arguments in [folder].
 */
fun jvmOfTests(
    folder: Path,
    heap: Long?,
    mainClass: String,
    vararg arguments: String,
): ProcessBuilder {
    // In a file of arguments, since the class path is longer than Windows lets a command be.
    val classPath = System.getProperty("java.class.path").replace("\\", "\\\\")
    val argumentsFile = Files.writeString(folder.resolve("arguments.txt"), "-cp \"$classPath\"\n")
    val java = Path.of(System.getProperty("java.home"), "bin", "java").toString()
    val heapSetting = listOfNotNull(heap?.let { "-Xmx$it" })
    return ProcessBuilder(listOf(java) + heapSetting + listOf("-XX:+UseG1GC", "@$argumentsFile", mainClass) + arguments)
}

/**
 * The whole server, started from these tests' class path in a JVM of its own and reached over a real port of
 * 127.0.0.1, as a person's server is: a request is served on a thread of the server's, not the test's. It takes a port
 * the system gives it, and is reached at the port it says it took, so that no other process can take that port first.
 */
class ServerJvm private constructor(
    private val process: Process,
    private val log: Path,
) : AutoCloseable {
    /** Where the server is reached, as `http://127.0.0.1:port`, at the port it said it took. */
    val address: String by lazy { "http://127.0.0.1:${portItTook()}" }

    /** All the server has said so far, its standard error included. */
    fun said(): String =
        try {
            Files.readString(log)
        } catch (_: NoSuchFileException) {
            ""
        }

    override fun close() {
        process.destroyForcibly().waitFor()
    }

    companion object {
        /**
         * The server started, once it answers on the port it says it took: its own environment holds no `CLUBHOUSE_`
         * setting but these, and it runs in [workingFolder], with a heap of [heap] bytes where one is given. Writes what
         * it says in [folder]. Fails, with what the server said, as soon as its process has ended, or where it does not
         * answer within two minutes.
         */
        fun started(
            folder: Path,
            heap: Long?,
            settings: Map<String, String>,
            workingFolder: Path = folder,
            vararg arguments: String,
        ): ServerJvm {
            val server = launched(folder, heap, settings, workingFolder, *arguments)
            try {
                server.waitUntilItAnswers()
            } catch (failed: IllegalStateException) {
                server.close()
                throw failed
            }
            return server
        }

        /**
         * All a server said that refused to start: started as [started] starts one, it must end within two minutes.
         * Fails, with what it said, where it goes on running.
         */
        fun refused(
            folder: Path,
            heap: Long?,
            settings: Map<String, String>,
            workingFolder: Path = folder,
            vararg arguments: String,
        ): String =
            launched(folder, heap, settings, workingFolder, *arguments).use { server ->
                check(server.process.waitFor(LONGEST_TO_START.toMillis(), TimeUnit.MILLISECONDS)) {
                    "The server did not end. It said:\n${server.said().takeLast(SAID_SHOWN)}"
                }
                server.said()
            }

        /** The server's JVM, begun as [started] says on a port the system gives it, not yet answering. */
        private fun launched(
            folder: Path,
            heap: Long?,
            settings: Map<String, String>,
            workingFolder: Path,
            vararg arguments: String,
        ): ServerJvm {
            val log = folder.resolve("server.log")
            val builder =
                jvmOfTests(folder, heap, SERVER_MAIN, "--server.port=0", *arguments)
                    .directory(workingFolder.toFile())
                    .redirectErrorStream(true)
                    .redirectOutput(log.toFile())
            builder.environment().keys.removeIf { it.startsWith("CLUBHOUSE_") }
            builder.environment() += settings
            return ServerJvm(builder.start(), log)
        }
    }

    /** Fails, with what the server said, where its process has ended. */
    private fun checkItRuns() {
        check(process.isAlive) { "The server ended, with ${process.exitValue()}. It said:\n${said().takeLast(SAID_SHOWN)}" }
    }

    /** The port the server says it took, once it says so; fails as soon as its process has ended, or after two minutes. */
    private fun portItTook(): Int {
        val until = System.nanoTime() + LONGEST_TO_START.toNanos()
        while (System.nanoTime() < until) {
            STARTED_ON_PORT.find(said())?.let { return it.groupValues[1].toInt() }
            checkItRuns()
            Thread.sleep(BETWEEN_LOOKS)
        }
        error("The server did not say it listens on a port. It said:\n${said().takeLast(SAID_SHOWN)}")
    }

    /**
     * Waits until the server answers at its address, checking before each try that its process still runs, and after
     * the answer that it was the server's: that the process had not ended.
     */
    private fun waitUntilItAnswers() {
        val until = System.nanoTime() + LONGEST_TO_START.toNanos()
        HttpClient.newHttpClient().use { http ->
            while (System.nanoTime() < until) {
                checkItRuns()
                val asked = HttpRequest.newBuilder(URI("$address/api/checkouts")).timeout(LONGEST_TO_START).build()
                try {
                    http.send(asked, HttpResponse.BodyHandlers.discarding())
                    checkItRuns()
                    return
                } catch (_: IOException) {
                    Thread.sleep(BETWEEN_LOOKS)
                }
            }
        }
        error("The server did not come to answer on its port. It said:\n${said().takeLast(SAID_SHOWN)}")
    }
}
