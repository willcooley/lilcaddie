package io.github.willcooley.clubhouse.testing

import org.junit.jupiter.api.fail
import java.io.InputStream
import java.io.OutputStream
import java.time.Duration
import java.util.concurrent.TimeUnit
import java.util.concurrent.TimeoutException

/** The most that everything after a program's end may take together: ending what is left of it, and its last output. */
private val LONGEST_TO_STOP: Duration = Duration.ofSeconds(5)

/**
 * Runs [command], with no shell and its standard error merged into its output, and gives what it printed, as UTF-8.
 * Keeps at most [mostPrinted] bytes of that, and reads the rest to its end without keeping it. Fails, naming the
 * program [name], with what it printed, where it takes more than [limit] or ends with a code other than 0. Ends the
 * program and every process it started on every path, so that a call ends at most [limit] and [LONGEST_TO_STOP] after it began.
 */
fun runWithinLimit(
    name: String,
    command: List<String>,
    limit: Duration,
    mostPrinted: Int,
): String {
    require(limit.isPositive) { "The limit must be positive, and is $limit." }
    require(mostPrinted > 0) { "The most kept of what is printed must be positive, and is $mostPrinted." }
    val program = ProcessBuilder(command).redirectErrorStream(true).start()
    var deadline: Long? = null
    try {
        val output = Output(name, program.inputStream, mostPrinted)
        val ended = program.waitFor(limit.toNanos(), TimeUnit.NANOSECONDS)
        val stopBy = System.nanoTime() + LONGEST_TO_STOP.toNanos()
        deadline = stopBy
        if (!ended) {
            end(name, program, stopBy)
            fail("$name took more than ${limit.seconds} seconds. It printed: ${output.keptBy(stopBy)}")
        }
        val printed = output.keptBy(stopBy)
        if (program.exitValue() != 0) fail("$name ended with ${program.exitValue()}. It printed: $printed")
        return printed
    } finally {
        end(name, program, deadline ?: (System.nanoTime() + LONGEST_TO_STOP.toNanos()))
    }
}

/** The time left until [deadline], a time of [System.nanoTime], and none once it has passed. */
private fun left(deadline: Long): Duration = Duration.ofNanos((deadline - System.nanoTime()).coerceAtLeast(0))

/** Ends [program] and every process it started, waits until [deadline] for them to be gone, and fails where one is not. */
private fun end(
    name: String,
    program: Process,
    deadline: Long,
) {
    val processes = program.descendants().toList() + program.toHandle()
    processes.forEach { it.destroyForcibly() }
    val running =
        processes.filter {
            try {
                it.onExit().get(left(deadline).toNanos(), TimeUnit.NANOSECONDS)
                false
            } catch (_: TimeoutException) {
                true
            }
        }
    if (running.isNotEmpty()) {
        val pids = running.joinToString { it.pid().toString() }
        fail("$name left processes $pids running ${LONGEST_TO_STOP.seconds} seconds after it ended.")
    }
}

/**
 * What a program prints, read on a daemon thread of its own: the first [mostPrinted] bytes kept, and the rest read to
 * the end and dropped, so that a program printing more never waits on a full pipe.
 */
private class Output(
    private val name: String,
    printed: InputStream,
    mostPrinted: Int,
) {
    private var read: Result<ByteArray>? = null
    private val reader =
        Thread.ofPlatform().daemon().start {
            read =
                runCatching {
                    printed.readNBytes(mostPrinted).also { printed.transferTo(OutputStream.nullOutputStream()) }
                }
        }

    /** What was kept, once the reading has ended; fails where it has not ended by [deadline], or failed. */
    fun keptBy(deadline: Long): String {
        if (!reader.join(left(deadline))) {
            fail("The output of $name was still open ${LONGEST_TO_STOP.seconds} seconds after it ended.")
        }
        val kept = checkNotNull(read) { "The reading of what $name printed ended without a result." }
        return kept.getOrElse { fail("Reading what $name printed failed.", it) }.decodeToString()
    }
}
