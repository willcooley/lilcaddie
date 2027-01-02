package io.github.willcooley.clubhouse

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import java.nio.file.Files
import java.nio.file.Path
import kotlin.io.path.extension
import kotlin.io.path.name
import kotlin.io.path.readLines

/** Which folder of the server may use which: the helpers every folder uses live in folders that use none of them. */
class PackageImportsTest {
    private val main = Path.of("src", "main", "kotlin", "io", "github", "willcooley", "clubhouse")

    /** The Kotlin files of each of these folders that the main source tree holds, by folder. */
    private fun filesIn(folders: List<String>): Map<String, List<Path>> =
        folders.associateWith { folder ->
            val path = main.resolve(folder)
            if (!Files.isDirectory(path)) {
                emptyList()
            } else {
                Files.walk(path).use { paths -> paths.filter { it.extension == "kt" }.sorted().toList() }
            }
        }

    /** Each line, outside its own package's, that names one of these packages: `folder/File.kt: line`. */
    private fun namingsOf(
        files: Map<String, List<Path>>,
        packages: List<String>,
    ): List<String> {
        val named = Regex("""\bio\.github\.willcooley\.clubhouse\.(${packages.joinToString("|")})\b""")
        return files.flatMap { (folder, paths) ->
            paths.flatMap { path ->
                path
                    .readLines()
                    .filter { !it.startsWith("package ") && named.containsMatchIn(it) }
                    .map { "$folder/${path.name}: ${it.trim()}" }
            }
        }
    }

    @Test
    fun `access imports nothing of record or checkout`() {
        // Arrange
        val files = filesIn(listOf("access"))

        // Act
        val namings = namingsOf(files, listOf("record", "checkout"))

        // Assert
        assertEquals(true, files.getValue("access").isNotEmpty())
        assertEquals(emptyList<String>(), namings)
    }

    @Test
    fun `access imports nothing of project, and project nothing of record, checkout or install`() {
        // Arrange
        val files = filesIn(listOf("access", "project"))

        // Act
        val namings =
            namingsOf(files.filterKeys { it == "access" }, listOf("project")) +
                namingsOf(files.filterKeys { it == "project" }, listOf("record", "checkout", "install"))

        // Assert
        assertEquals(listOf(true, true), listOf("access", "project").map { files.getValue(it).isNotEmpty() })
        assertEquals(emptyList<String>(), namings)
    }

    @Test
    fun `json, http and time hold files, and import nothing of record, checkout or access`() {
        // Arrange
        val files = filesIn(listOf("json", "http", "time"))

        // Act
        val namings = namingsOf(files, listOf("record", "checkout", "access"))

        // Assert
        assertEquals(listOf("json", "http", "time"), files.filterValues { it.isNotEmpty() }.keys.toList())
        assertEquals(emptyList<String>(), namings)
    }

    @Test
    fun `run holds files, and imports nothing of record, checkout, project or access`() {
        // Arrange
        val files = filesIn(listOf("run"))

        // Act
        val namings = namingsOf(files, listOf("record", "checkout", "project", "access"))

        // Assert
        assertEquals(listOf("run"), files.filterValues { it.isNotEmpty() }.keys.toList())
        assertEquals(emptyList<String>(), namings)
    }

    @Test
    fun `ticket holds files, and imports nothing of record or install`() {
        // Arrange
        val files = filesIn(listOf("ticket"))

        // Act
        val namings = namingsOf(files, listOf("record", "install"))

        // Assert
        assertEquals(listOf("ticket"), files.filterValues { it.isNotEmpty() }.keys.toList())
        assertEquals(emptyList<String>(), namings)
    }

    @Test
    fun `wait holds files, and imports nothing of record or install`() {
        // Arrange
        val files = filesIn(listOf("wait"))

        // Act
        val namings = namingsOf(files, listOf("record", "install"))

        // Assert
        assertEquals(listOf("wait"), files.filterValues { it.isNotEmpty() }.keys.toList())
        assertEquals(emptyList<String>(), namings)
    }

    @Test
    fun `access, project, checkout and run hold files, and import nothing of ticket, which imports them`() {
        // Arrange
        val files = filesIn(listOf("access", "project", "checkout", "run"))

        // Act
        val namings = namingsOf(files, listOf("ticket"))

        // Assert
        assertEquals(listOf("access", "project", "checkout", "run"), files.filterValues { it.isNotEmpty() }.keys.toList())
        assertEquals(emptyList<String>(), namings)
    }

    @Test
    fun `document holds files, imports nothing of ticket, wait or install, and none of the folders it imports from imports it`() {
        // Arrange
        val files = filesIn(listOf("document", "access", "checkout", "http", "json", "record", "run", "time"))

        // Act
        val namings =
            namingsOf(files.filterKeys { it == "document" }, listOf("ticket", "wait", "install")) +
                namingsOf(files.filterKeys { it != "document" }, listOf("document"))

        // Assert
        assertEquals(files.keys.toList(), files.filterValues { it.isNotEmpty() }.keys.toList())
        assertEquals(emptyList<String>(), namings)
    }

    @Test
    fun `settings holds the reader of settings, and imports nothing of record, checkout or access`() {
        // Arrange
        val files = filesIn(listOf("settings"))

        // Act
        val namings = namingsOf(files, listOf("record", "checkout", "access"))

        // Assert
        assertEquals(true, "Settings.kt" in files.getValue("settings").map { it.name }, "${files.getValue("settings")}")
        assertEquals(emptyList<String>(), namings)
    }

    @Test
    fun `record and checkout import nothing of install, whose page and migration step are a product's`() {
        // Arrange
        val files = filesIn(listOf("record", "checkout"))

        // Act
        val namings = namingsOf(files, listOf("install"))

        // Assert
        assertEquals(listOf("record", "checkout"), files.filterValues { it.isNotEmpty() }.keys.toList())
        assertEquals(emptyList<String>(), namings)
    }

    @Test
    fun `json, http, time and settings hold files, and import nothing of install, whose page and migration step are a product's`() {
        // Arrange
        val files = filesIn(listOf("json", "http", "time", "settings"))

        // Act
        val namings = namingsOf(files, listOf("install"))

        // Assert
        assertEquals(listOf("json", "http", "time", "settings"), files.filterValues { it.isNotEmpty() }.keys.toList())
        assertEquals(emptyList<String>(), namings)
    }

    @Test
    fun `time holds the server's clock and the time a row is stored with, and nothing takes them from checkout`() {
        // Arrange
        val files = filesIn(listOf("access", "checkout", "http", "install", "json", "record", "time"))
        val declared = Regex("""^(?:const val (STORAGE_SECONDS)\b|fun Clock\.(now)\(|fun (stored)\(|class (ServerClock)\b)""")

        // Act
        val inTime = files.getValue("time").flatMap { it.readLines() }.mapNotNull { line -> declared.find(line)?.groupValues?.drop(1)?.first { it.isNotEmpty() } }

        // Assert
        assertEquals(files.keys.toList(), files.filterValues { it.isNotEmpty() }.keys.toList())
        assertEquals(listOf("STORAGE_SECONDS", "ServerClock", "now", "stored"), inTime.sorted())
        val fromCheckout = Regex("""\bio\.github\.willcooley\.clubhouse\.checkout\.(STORAGE_SECONDS|now|stored|ServerClock)\b""")
        assertEquals(emptyList<String>(), files.values.flatten().flatMap { it.readLines() }.filter { fromCheckout.containsMatchIn(it) })
    }
}
