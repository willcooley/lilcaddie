package io.github.willcooley.clubhouse.http

import io.github.willcooley.clubhouse.settings.setting
import org.springframework.core.env.ConfigurableEnvironment
import java.net.URI
import java.net.URISyntaxException

private const val ADDRESS_SETTING = "clubhouse.address"

private val DEFAULT_PORTS = mapOf("http" to 80, "https" to 443)

/**
 * The server's own address as its setting gives it, in its one form: the scheme and the host in lower case, the port
 * only where it is not the scheme's own, and nothing after. Refuses a setting that is no such address.
 */
fun serverAddressText(environment: ConfigurableEnvironment): String =
    setting(
        environment,
        ADDRESS_SETTING,
        String::class.java,
        "Set it to the address of a server: http:// or https://, the host, and the port where it has one, with nothing after: " +
            "https://clubhouse.example.com",
        ::addressIn,
    )

private fun addressIn(given: String): String? {
    val uri =
        try {
            URI(given)
        } catch (_: URISyntaxException) {
            return null
        }
    val scheme = uri.scheme?.lowercase() ?: return null
    val host = uri.host?.lowercase() ?: return null
    val defaultPort = DEFAULT_PORTS[scheme] ?: return null
    if (uri.rawPath !in setOf("", "/")) return null
    if (uri.rawUserInfo != null || uri.rawQuery != null || uri.rawFragment != null) return null
    val port = if (uri.port in setOf(-1, defaultPort)) "" else ":${uri.port}"
    return "$scheme://$host$port"
}
