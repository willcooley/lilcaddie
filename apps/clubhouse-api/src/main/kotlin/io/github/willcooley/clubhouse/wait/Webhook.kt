package io.github.willcooley.clubhouse.wait

import io.github.willcooley.clubhouse.http.isThisMachine
import io.github.willcooley.clubhouse.settings.secretOrNull
import io.github.willcooley.clubhouse.settings.variableOf
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.core.env.ConfigurableEnvironment
import org.springframework.http.MediaType
import org.springframework.stereotype.Component
import tools.jackson.databind.json.JsonMapper
import java.net.URI
import java.net.URISyntaxException
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.time.Duration
import java.util.concurrent.ExecutionException
import java.util.concurrent.TimeUnit
import java.util.concurrent.TimeoutException

private const val WEBHOOK_SETTING = "clubhouse.webhook"
private const val LONGEST_ADDRESS = 2_048
private const val LARGEST_PORT = 65_535

/** How long the place may take for one message, from connecting to it to the end of its answer. */
private val ANSWERS_WITHIN: Duration = Duration.ofSeconds(10)

private val TAKEN = 200..299

private val mapper = JsonMapper.builder().build()

/**
 * The place this server tells of runs that wait for a person: the address of one incoming webhook, or none. Whoever
 * holds that address can post there, so nothing here says more of it than its [host].
 */
@Component
class Webhook(
    private val address: URI?,
) {
    /** Refuses a setting that is no address a message may be sent to, naming the setting and nothing of what was given. */
    @Autowired
    constructor(environment: ConfigurableEnvironment) : this(
        secretOrNull(environment, WEBHOOK_SETTING)?.let { given ->
            addressIn(given) ?: error(
                "${variableOf(WEBHOOK_SETTING)} ($WEBHOOK_SETTING) is not an address this server posts to. Set it to the address of an " +
                    "incoming webhook: one that begins with https://, or with http:// where it is on this machine, of at most " +
                    "$LONGEST_ADDRESS characters, with no name, password or # in it.",
            )
        },
    )

    /** The host of the address, with the port where it names one; null where the server has no address. */
    val host: String? = address?.rawAuthority

    private val client: HttpClient by lazy {
        HttpClient
            .newBuilder()
            .version(HttpClient.Version.HTTP_1_1)
            .connectTimeout(ANSWERS_WITHIN)
            .followRedirects(HttpClient.Redirect.NEVER)
            .build()
    }

    /** Posts a text to the address there is, and gives why it was not taken; null where it was. */
    fun post(text: String): String? {
        val body = mapper.writeValueAsString(mapOf("text" to text))
        val request =
            HttpRequest
                .newBuilder(checkNotNull(address) { "There is no address to post to." })
                .header("Content-Type", MediaType.APPLICATION_JSON_VALUE)
                .POST(HttpRequest.BodyPublishers.ofString(body))
                .build()
        // A limit of the request's own would end with the first bytes of the answer, and leave the rest without one.
        val answer = client.sendAsync(request, HttpResponse.BodyHandlers.discarding())
        return try {
            val status = answer.get(ANSWERS_WITHIN.toMillis(), TimeUnit.MILLISECONDS).statusCode()
            if (status in TAKEN) null else "it was answered with status $status"
        } catch (_: TimeoutException) {
            "it was not answered within ${ANSWERS_WITHIN.toSeconds()} seconds"
        } catch (failed: ExecutionException) {
            // Whatever its kind: a length that is no number fails with no IOException. And by its kind alone: a message
            // of the network's can hold what was asked for.
            "the connection failed, or its answer could not be read (${failed.cause?.javaClass?.simpleName})"
        } finally {
            answer.cancel(true)
        }
    }
}

/** The address a text gives, or null where it is none that a message may be sent to. */
private fun addressIn(given: String): URI? {
    if (given.length > LONGEST_ADDRESS) return null
    val address =
        try {
            URI(given)
        } catch (_: URISyntaxException) {
            return null
        }
    val host = address.host ?: return null
    val protected = address.scheme.equals("https", ignoreCase = true) || address.scheme.equals("http", ignoreCase = true) && isThisMachine(host)
    val portIsOne = address.port == -1 || address.port in 1..LARGEST_PORT
    return address.takeIf { protected && portIsOne && it.rawUserInfo == null && it.rawFragment == null }
}
