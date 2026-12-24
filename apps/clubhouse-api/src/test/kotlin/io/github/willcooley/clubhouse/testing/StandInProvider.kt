package io.github.willcooley.clubhouse.testing

import com.sun.net.httpserver.HttpExchange
import com.sun.net.httpserver.HttpServer
import tools.jackson.databind.json.JsonMapper
import java.math.BigInteger
import java.net.InetSocketAddress
import java.net.URLDecoder
import java.security.KeyPair
import java.security.KeyPairGenerator
import java.security.Signature
import java.security.interfaces.RSAPublicKey
import java.time.Instant
import java.util.Base64
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.atomic.AtomicInteger

const val CLIENT_ID = "clubhouse-$MADE_FOR_A_TEST"
const val CLIENT_SECRET = "client-secret-$MADE_FOR_A_TEST"

/** Who the stand-in provider says signed in. A `verified` of null leaves the claim out, as an `email` of null does. */
data class Person(
    val email: String?,
    val name: String = "Ada Example",
    val verified: Boolean? = true,
    val subject: String = "subject-of-$email",
)

/** What is wrong with the token the provider hands out, where a test wants one refused. */
enum class Flaw {
    NONE,
    SIGNED_BY_ANOTHER_KEY,
    FOR_ANOTHER_CLIENT,
    FROM_ANOTHER_ISSUER,
    EXPIRED,
    WITH_ANOTHER_NONCE,
}

private class Promised(
    val person: Person,
    val nonce: String,
    val flaw: Flaw,
)

/**
 * An identity provider of the tests' own, speaking as much OpenID Connect as a sign-in needs, on a port of this
 * machine. A test plays the person: it asks for a code, and the server under test exchanges it here.
 */
object StandInProvider {
    private val mapper = JsonMapper.builder().build()
    private val urlText = Base64.getUrlEncoder().withoutPadding()
    private val keys: KeyPair = rsaKeys()
    private val otherKeys: KeyPair = rsaKeys()
    private val promised = ConcurrentHashMap<String, Promised>()
    private val codes = AtomicInteger()
    private val misnamings = AtomicInteger()
    private val server: HttpServer = HttpServer.create(InetSocketAddress("localhost", 0), 0)

    /** The secrets the server under test gave with each code it exchanged. */
    val credentialsSeen: MutableList<String> = CopyOnWriteArrayList()

    val issuer: String

    init {
        issuer = "http://localhost:${server.address.port}"
        server.createContext("/.well-known/openid-configuration") { answer(it, configuration()) }
        server.createContext("/jwks") { answer(it, mapOf("keys" to listOf(publicKey()))) }
        server.createContext("/token") { exchange(it) }
        server.start()
    }

    val authorizeAddress: String get() = "$issuer/authorize"

    /** A code that, exchanged, gives a token saying [person] signed in to the request that carried [nonce]. */
    fun codeFor(
        person: Person,
        nonce: String,
        flaw: Flaw = Flaw.NONE,
    ): String = "code-${codes.incrementAndGet()}".also { promised[it] = Promised(person, nonce, flaw) }

    /**
     * The issuer of a provider set up wrongly, served here beside the right one: its configuration gives [address] for
     * [field], and is the right one's otherwise.
     */
    fun issuerNaming(
        field: String,
        address: String,
    ): String {
        val misnaming = "$issuer/misnaming-${misnamings.incrementAndGet()}"
        val path = misnaming.removePrefix(issuer)
        server.createContext("$path/.well-known/openid-configuration") {
            answer(it, configuration() + mapOf("issuer" to misnaming, field to address))
        }
        return misnaming
    }

    private fun configuration() =
        mapOf(
            "issuer" to issuer,
            "authorization_endpoint" to authorizeAddress,
            "token_endpoint" to "$issuer/token",
            "jwks_uri" to "$issuer/jwks",
            "response_types_supported" to listOf("code"),
            "subject_types_supported" to listOf("public"),
            "id_token_signing_alg_values_supported" to listOf("RS256"),
            "token_endpoint_auth_methods_supported" to listOf("client_secret_basic"),
            "scopes_supported" to listOf("openid", "email", "profile"),
        )

    private fun publicKey(): Map<String, String> {
        val public = keys.public as RSAPublicKey
        return mapOf(
            "kty" to "RSA",
            "kid" to "the-key",
            "use" to "sig",
            "alg" to "RS256",
            "n" to urlText.encodeToString(unsigned(public.modulus)),
            "e" to urlText.encodeToString(unsigned(public.publicExponent)),
        )
    }

    private fun exchange(asked: HttpExchange) {
        asked.requestHeaders.getFirst("Authorization")?.let(credentialsSeen::add)
        val form =
            asked.requestBody
                .readAllBytes()
                .decodeToString()
                .split("&")
                .map { it.split("=", limit = 2) }
                .associate { URLDecoder.decode(it[0], Charsets.UTF_8) to URLDecoder.decode(it.getOrElse(1) { "" }, Charsets.UTF_8) }
        // A code is good once, as a real provider's is.
        val promise = promised.remove(form["code"])
        if (promise == null) {
            answer(asked, mapOf("error" to "invalid_grant"), 400)
            return
        }
        answer(
            asked,
            mapOf("access_token" to "an-access-token", "token_type" to "Bearer", "expires_in" to 300, "id_token" to tokenOf(promise)),
        )
    }

    private fun tokenOf(promise: Promised): String {
        val now = Instant.now().epochSecond
        val issuedAt = if (promise.flaw == Flaw.EXPIRED) now - 7200 else now
        val claims =
            buildMap<String, Any> {
                put("iss", if (promise.flaw == Flaw.FROM_ANOTHER_ISSUER) "https://another-provider.example.com" else issuer)
                put("aud", if (promise.flaw == Flaw.FOR_ANOTHER_CLIENT) "another-client" else CLIENT_ID)
                put("sub", promise.person.subject)
                put("iat", issuedAt)
                put("exp", issuedAt + 300)
                put("nonce", if (promise.flaw == Flaw.WITH_ANOTHER_NONCE) "another-nonce" else promise.nonce)
                put("name", promise.person.name)
                promise.person.email?.let { put("email", it) }
                promise.person.verified?.let { put("email_verified", it) }
            }
        val header = mapOf("alg" to "RS256", "kid" to "the-key", "typ" to "JWT")
        val signed = "${part(header)}.${part(claims)}"
        val signer = if (promise.flaw == Flaw.SIGNED_BY_ANOTHER_KEY) otherKeys else keys
        val signature =
            Signature.getInstance("SHA256withRSA").run {
                initSign(signer.private)
                update(signed.toByteArray())
                sign()
            }
        return "$signed.${urlText.encodeToString(signature)}"
    }

    private fun part(value: Any): String = urlText.encodeToString(mapper.writeValueAsBytes(value))

    private fun answer(
        asked: HttpExchange,
        body: Any,
        status: Int = 200,
    ) {
        val bytes = mapper.writeValueAsBytes(body)
        asked.responseHeaders.add("Content-Type", "application/json")
        asked.sendResponseHeaders(status, bytes.size.toLong())
        asked.responseBody.use { it.write(bytes) }
    }
}

private fun rsaKeys(): KeyPair = KeyPairGenerator.getInstance("RSA").apply { initialize(2048) }.generateKeyPair()

/** The number's bytes without the sign byte a positive one may start with. */
private fun unsigned(number: BigInteger): ByteArray = number.toByteArray().let { if (it.size > 1 && it[0] == 0.toByte()) it.copyOfRange(1, it.size) else it }
