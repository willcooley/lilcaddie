package io.github.willcooley.clubhouse.record

import java.nio.file.Files
import java.nio.file.Path

/**
 * Run by [CheckingHeapTest] in a JVM of its own, whose heap is the one to be tried: takes up the part of the heap the
 * rest of the server has, then reads and checks the record in the file named first, sealed by the key named second, as
 * the route does. Prints the record's mark; ends with an error where the heap runs out.
 */
fun main(args: Array<String>) {
    val (file, key) = args
    val mark =
        withTheRestOfTheServer { heap ->
            val memory = RecordMemory(heap)
            memory.taking(Files.size(Path.of(file)), { Files.readAllBytes(Path.of(file)) }) { body ->
                checkRecord(readRecord(body), key)
            }
        }
    println(mark)
}
