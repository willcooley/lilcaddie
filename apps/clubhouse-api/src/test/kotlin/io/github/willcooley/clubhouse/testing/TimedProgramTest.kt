package io.github.willcooley.clubhouse.testing

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import org.opentest4j.AssertionFailedError
import java.time.Duration

/** Short, so that a program that hangs costs this suite seconds; the running-server test gives its script a minute. */
private val LIMIT: Duration = Duration.ofSeconds(2)

/** The limit, and the 5 seconds everything after it may take. */
private const val LONGEST_MILLISECONDS = 7_000L

private const val ONE_MIB = 1 shl 20

/** `node` running [code], as a program a test can watch. */
private fun node(code: String): List<String> = listOf("node", "-e", code)

/** Whether a process of this id is still running. */
private fun alive(pid: Long): Boolean = ProcessHandle.of(pid).map { it.isAlive }.orElse(false)

class TimedProgramTest {
    @Test
    fun `gives what a program printed when it ends with 0`() {
        // Arrange
        val program = node("process.stdout.write('done')")

        // Act
        val printed = runWithinLimit("The program", program, LIMIT, ONE_MIB)

        // Assert
        assertEquals("done", printed)
    }

    @Test
    fun `fails with the exit code and what was printed when a program ends with another code`() {
        // Arrange
        val program = node("process.stdout.write('broken'); process.exitCode = 3")

        // Act
        val refused = assertThrows<AssertionFailedError> { runWithinLimit("The program", program, LIMIT, ONE_MIB) }

        // Assert
        assertEquals("The program ended with 3. It printed: broken", refused.message)
    }

    @Test
    fun `fails within the limit and 5 seconds when a program hangs with its output open`() {
        // Arrange
        val program = node("process.stdout.write('started'); setInterval(() => {}, 1000)")
        val started = System.nanoTime()

        // Act
        assertThrows<AssertionFailedError> { runWithinLimit("The program", program, LIMIT, ONE_MIB) }

        // Assert
        val took = (System.nanoTime() - started) / 1_000_000
        assertEquals(true, took <= LONGEST_MILLISECONDS, "It took $took ms.")
    }

    @Test
    fun `says the program took more than the limit, and what it had printed`() {
        // Arrange
        val program = node("process.stdout.write('started'); setInterval(() => {}, 1000)")

        // Act
        val refused = assertThrows<AssertionFailedError> { runWithinLimit("The script", program, LIMIT, ONE_MIB) }

        // Assert
        assertEquals("The script took more than 2 seconds. It printed: started", refused.message)
    }

    @Test
    fun `leaves neither the program nor a process it started running once it took too long`() {
        // Arrange
        val program =
            node(
                """
                const child = require('node:child_process').spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], {stdio: 'ignore'});
                process.stdout.write(process.pid + ' ' + child.pid);
                setInterval(() => {}, 1000);
                """.trimIndent(),
            )

        // Act
        val refused = assertThrows<AssertionFailedError> { runWithinLimit("The program", program, LIMIT, ONE_MIB) }

        // Assert
        val pids = refused.message.orEmpty().substringAfter("It printed: ").split(" ").map { it.toLong() }
        assertEquals(listOf(false, false), pids.map(::alive))
    }

    @Test
    fun `keeps only the first MiB of what a program printed`() {
        // Arrange
        val program = node("process.stdout.write('x'.repeat(1048576 + 1))")

        // Act
        val printed = runWithinLimit("The program", program, LIMIT, ONE_MIB)

        // Assert
        assertEquals(ONE_MIB, printed.length)
    }

    @Test
    fun `gives the first MiB of a program that prints far more than any pipe holds, and then ends`() {
        // Arrange
        val program = node("process.stdout.write('x'.repeat(8 * 1048576))")

        // Act
        val printed = runWithinLimit("The program", program, LIMIT, ONE_MIB)

        // Assert
        assertEquals(ONE_MIB, printed.length)
    }

    @Test
    fun `keeps exactly the cap when a program prints exactly that much`() {
        // Arrange
        val program = node("process.stdout.write('x'.repeat(1048576))")

        // Act
        val printed = runWithinLimit("The program", program, LIMIT, ONE_MIB)

        // Assert
        assertEquals(ONE_MIB, printed.length)
    }

    @Test
    fun `fails within the limit and 5 seconds when a program prints more than the cap without ending`() {
        // Arrange
        val program = node("setInterval(() => process.stdout.write('x'.repeat(65536)), 1)")
        val started = System.nanoTime()

        // Act
        val refused = assertThrows<AssertionFailedError> { runWithinLimit("The program", program, LIMIT, ONE_MIB) }

        // Assert
        val took = (System.nanoTime() - started) / 1_000_000
        assertEquals(
            listOf(true, "The program took more than 2 seconds. It printed: ".length + ONE_MIB),
            listOf(took <= LONGEST_MILLISECONDS, refused.message.orEmpty().length),
            "It took $took ms.",
        )
    }
}
