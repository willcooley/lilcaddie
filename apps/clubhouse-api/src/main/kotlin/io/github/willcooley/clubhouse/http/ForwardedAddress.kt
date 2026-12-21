package io.github.willcooley.clubhouse.http

import io.github.willcooley.clubhouse.settings.settingOrNull
import jakarta.servlet.http.HttpServletRequest
import org.springframework.core.env.ConfigurableEnvironment
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Component
import java.net.InetAddress

private const val TRUSTED_PROXIES_SETTING = "clubhouse.trusted-proxies"
private const val TRUSTED_PROXIES_EXPECTED =
    "Set it to the IP addresses of the proxies in front of the server, separated by commas, such as 10.0.0.2,10.0.0.3; " +
        "or leave it empty."

/** Each proxy adds the address it was reached from to the end of this header, after what the request named already. */
private const val FORWARDED_FOR = "X-Forwarded-For"

/** What a request is answered whose address [ForwardedAddress] cannot give. */
val NO_CLIENT_ADDRESS =
    Refusal(HttpStatus.BAD_REQUEST, "The proxy this came through named no IP address as the one it came from.")

/**
 * The address a request comes from. Only a proxy named in the setting is believed about the client it forwards for:
 * anyone can write any address in the header. Done here, and not by the web server, so that every way into the
 * application, a test's included, takes the same address.
 */
@Component
class ForwardedAddress(
    environment: ConfigurableEnvironment,
) {
    private val trusted: Set<InetAddress> =
        settingOrNull(environment, TRUSTED_PROXIES_SETTING, String::class.java, TRUSTED_PROXIES_EXPECTED, ::proxiesIn).orEmpty()

    /**
     * The connection's address, or, where that is a trusted proxy, the address it names last, and so on back while each
     * is trusted. Null where a trusted proxy named something that is no IP address.
     */
    fun of(request: HttpServletRequest): String? {
        val named = request.getHeaders(FORWARDED_FOR).toList().flatMap { it.split(',') }.map(String::trim)
        var address = request.remoteAddr
        for (hop in named.asReversed()) {
            if (literalOf(address) !in trusted) return address
            address = literalOf(hop)?.hostAddress ?: return null
        }
        return address
    }
}

/** The addresses of the proxies `given` names, separated by commas; null where one of them is no IP address. */
private fun proxiesIn(given: String): Set<InetAddress>? =
    given
        .split(',')
        .map(String::trim)
        .filter(String::isNotEmpty)
        .map { literalOf(it) ?: return null }
        .toSet()

/** The IP address this text writes, looked up nowhere; null where it writes none. */
private fun literalOf(text: String): InetAddress? =
    try {
        InetAddress.ofLiteral(text)
    } catch (_: IllegalArgumentException) {
        null
    }
