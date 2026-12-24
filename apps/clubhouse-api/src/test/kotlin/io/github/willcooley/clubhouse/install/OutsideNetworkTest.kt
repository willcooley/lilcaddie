package io.github.willcooley.clubhouse.install

import io.github.willcooley.clubhouse.testing.composeConfig
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import tools.jackson.databind.json.JsonMapper
import java.nio.file.Path

private const val SUBNET_SETTING = "CLUBHOUSE_OUTSIDE_SUBNET"
private const val GATEWAY_SETTING = "CLUBHOUSE_OUTSIDE_GATEWAY"

/**
 * The `outside` network of the supplied compose file, as `docker compose config` reads it, which starts nothing. Its
 * subnet is set by `CLUBHOUSE_OUTSIDE_SUBNET` and its gateway by `CLUBHOUSE_OUTSIDE_GATEWAY`, so that a second project
 * of this file runs on one Docker beside the first, as the install test does beside a running installation.
 */
class OutsideNetworkTest {
    @TempDir lateinit var folder: Path

    /**
     * The subnet and the gateway of the `outside` network with these settings in the environment, and no others of the
     * network's. An empty file of settings stands for `.env`, so that an administrator's own is not read.
     */
    private fun outsideWith(vararg settings: Pair<String, String>): Pair<String?, String?> {
        val said = composeConfig(folder, "clubhouse-network-test", settings.toMap(), "--format", "json")
        val outside = JsonMapper.builder().build().readTree(said).get("networks")?.get("outside")
        val ipam = outside?.get("ipam")?.get("config")?.get(0)
        return ipam?.get("subnet")?.stringValue() to ipam?.get("gateway")?.stringValue()
    }

    @Test
    fun `gives the outside network the subnet and gateway set for it`() {
        // Arrange
        val settings = arrayOf(SUBNET_SETTING to "172.30.44.0/24", GATEWAY_SETTING to "172.30.44.1")

        // Act
        val outside = outsideWith(*settings)

        // Assert
        assertEquals("172.30.44.0/24" to "172.30.44.1", outside)
    }

    @Test
    fun `gives the outside network the subnet and gateway it has always had where neither is set`() {
        // Arrange: neither setting is in the environment.

        // Act
        val outside = outsideWith()

        // Assert
        assertEquals("172.30.42.0/24" to "172.30.42.1", outside)
    }
}
