package io.github.willcooley.clubhouse.install

import io.github.willcooley.clubhouse.testing.composeConfig
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import java.nio.file.Path

private const val TAG_SETTING = "CLUBHOUSE_IMAGE_TAG"

/**
 * The image the supplied compose file builds and starts the server from, as `docker compose config` reads it, which
 * starts nothing. Its tag is set by `CLUBHOUSE_IMAGE_TAG`, so that a second project of this file, as the install test
 * starts, builds an image of its own and leaves the tag of a running installation on the build it runs.
 */
class ImageTagTest {
    @TempDir lateinit var folder: Path

    /** The images the project's services run with these settings in the environment, the database's left out. */
    private fun serverImagesWith(vararg settings: Pair<String, String>): Set<String> =
        composeConfig(folder, "clubhouse-image-test", settings.toMap(), "--images")
            .lines()
            .map(String::trim)
            .filter { it.startsWith("clubhouse-api") }
            .toSet()

    @Test
    fun `builds and runs the server as the image of the tag set for it`() {
        // Arrange
        val settings = arrayOf(TAG_SETTING to "made-for-a-test")

        // Act
        val images = serverImagesWith(*settings)

        // Assert
        assertEquals(setOf("clubhouse-api:made-for-a-test"), images)
    }

    @Test
    fun `builds and runs the server as the image it has always had where no tag is set`() {
        // Arrange: the setting is not in the environment.

        // Act
        val images = serverImagesWith()

        // Assert
        assertEquals(setOf("clubhouse-api:local"), images)
    }
}
