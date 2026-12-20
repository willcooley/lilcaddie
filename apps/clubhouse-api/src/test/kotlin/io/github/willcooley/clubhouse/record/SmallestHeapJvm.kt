package io.github.willcooley.clubhouse.record

import io.github.willcooley.clubhouse.testing.jvmOfTests
import java.lang.ref.Reference
import java.nio.file.Path

/** Small enough that no piece takes a region of the collector to itself. */
private const val PIECE = 64 * 1024

/**
 * Runs the `main` of the file class named, one of these tests', in a JVM of its own whose heap is exactly
 * [SMALLEST_HEAP], with G1, as the measures were taken, with these arguments. The exit status and all it said, the
 * standard error included. Writes its file of arguments in [folder].
 */
fun inSmallestHeap(
    folder: Path,
    fileClass: String,
    vararg arguments: String,
): Pair<Int, String> {
    val process = jvmOfTests(folder, SMALLEST_HEAP, fileClass, *arguments).redirectErrorStream(true).start()
    val said = process.inputStream.readAllBytes().decodeToString().trim()
    return process.waitFor() to said
}

/**
 * Does `work`, given the heap this JVM has, with the part of it that [RecordMemory] leaves to the rest of the server,
 * one in [SERVER_SHARE], taken up as the rest of the server would.
 */
fun <T> withTheRestOfTheServer(work: (heap: Long) -> T): T {
    val heap = Runtime.getRuntime().maxMemory()
    val restOfServer = List((heap / SERVER_SHARE / PIECE).toInt()) { ByteArray(PIECE) }
    try {
        return work(heap)
    } finally {
        Reference.reachabilityFence(restOfServer)
    }
}
