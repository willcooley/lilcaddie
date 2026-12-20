package io.github.willcooley.clubhouse.access

import com.nimbusds.jose.jwk.source.JWKSourceBuilder
import com.nimbusds.jose.proc.SecurityContext
import com.nimbusds.jose.util.DefaultResourceRetriever
import io.github.willcooley.clubhouse.http.isUnseen
import io.github.willcooley.clubhouse.http.serverAddressText
import io.github.willcooley.clubhouse.settings.secretOrNull
import io.github.willcooley.clubhouse.settings.settingOrNull
import io.github.willcooley.clubhouse.settings.variableOf
import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication
import org.springframework.core.env.ConfigurableEnvironment
import org.springframework.http.HttpStatusCode
import org.springframework.http.client.ClientHttpRequestFactory
import org.springframework.http.client.JdkClientHttpRequestFactory
import org.springframework.http.converter.FormHttpMessageConverter
import org.springframework.security.config.ObjectPostProcessor
import org.springframework.security.config.annotation.web.builders.HttpSecurity
import org.springframework.security.config.annotation.web.configurers.oauth2.client.OAuth2LoginConfigurer
import org.springframework.security.core.Authentication
import org.springframework.security.oauth2.client.OAuth2AuthorizedClient
import org.springframework.security.oauth2.client.endpoint.OAuth2AccessTokenResponseClient
import org.springframework.security.oauth2.client.endpoint.OAuth2AuthorizationCodeGrantRequest
import org.springframework.security.oauth2.client.endpoint.RestClientAuthorizationCodeTokenResponseClient
import org.springframework.security.oauth2.client.http.OAuth2ErrorResponseErrorHandler
import org.springframework.security.oauth2.client.oidc.authentication.OidcAuthorizationCodeAuthenticationProvider
import org.springframework.security.oauth2.client.oidc.authentication.OidcIdTokenDecoderFactory
import org.springframework.security.oauth2.client.oidc.authentication.OidcIdTokenValidator
import org.springframework.security.oauth2.client.registration.ClientRegistration
import org.springframework.security.oauth2.client.registration.ClientRegistrations
import org.springframework.security.oauth2.client.registration.InMemoryClientRegistrationRepository
import org.springframework.security.oauth2.client.web.OAuth2AuthorizationRequestRedirectFilter
import org.springframework.security.oauth2.client.web.OAuth2AuthorizedClientRepository
import org.springframework.security.oauth2.core.ClientAuthenticationMethod
import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator
import org.springframework.security.oauth2.core.http.converter.OAuth2AccessTokenResponseHttpMessageConverter
import org.springframework.security.oauth2.core.oidc.IdTokenClaimNames
import org.springframework.security.oauth2.core.oidc.OidcIdToken
import org.springframework.security.oauth2.core.oidc.OidcScopes
import org.springframework.security.oauth2.core.oidc.StandardClaimNames
import org.springframework.security.oauth2.core.oidc.user.DefaultOidcUser
import org.springframework.security.oauth2.core.oidc.user.OidcUser
import org.springframework.security.oauth2.jwt.JwtDecoder
import org.springframework.security.oauth2.jwt.JwtTimestampValidator
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder
import org.springframework.security.web.context.NullSecurityContextRepository
import org.springframework.stereotype.Component
import org.springframework.web.client.RestClient
import org.springframework.web.util.UriComponentsBuilder
import tools.jackson.core.type.TypeReference
import tools.jackson.databind.json.JsonMapper
import java.net.InetAddress
import java.net.URI
import java.net.URISyntaxException
import java.net.http.HttpClient
import java.time.Clock
import java.time.Duration

/** The one identity provider a server takes, as the addresses of a sign-in name it. */
private const val REGISTRATION = "company"

/** Where a browser goes to begin a sign-in with a company account. */
const val BEGIN_SIGN_IN = "${OAuth2AuthorizationRequestRedirectFilter.DEFAULT_AUTHORIZATION_REQUEST_BASE_URI}/$REGISTRATION"

/** Where the page is, which shows who is signed in, or why nobody was. */
private const val PAGE_ADDRESS = "/"

/** What the page's address carries after a sign-in that was refused, before the word for why. */
private const val REFUSAL_MARK = "sign-in"

private const val ISSUER_SETTING = "clubhouse.sign-in.issuer"
private const val CLIENT_ID_SETTING = "clubhouse.sign-in.client-id"
private const val CLIENT_SECRET_SETTING = "clubhouse.sign-in.client-secret"
private const val ADMINISTRATORS_SETTING = "clubhouse.administrators"

private val ISSUER = variableOf(ISSUER_SETTING)

/** The settings that together set company sign-in, as a refusal names them. */
val COMPANY_SIGN_IN_SETTINGS =
    "$ISSUER, ${variableOf(CLIENT_ID_SETTING)} and ${variableOf(CLIENT_SECRET_SETTING)}"

/** What is said of an address the identity provider is reached at, after the words for which address. */
private const val PROTECTED_EXPECTED = "must begin with https:// unless the provider is on this machine"

private const val ISSUER_EXPECTED =
    "Set it to the issuer address of the organisation's identity provider, with no query after it. " +
        "It $PROTECTED_EXPECTED: https://accounts.example.com"

private const val CLIENT_ID_EXPECTED = "Set it to the client id the identity provider gave for this server."

private const val ADMINISTRATORS_EXPECTED =
    "Set it to the email addresses of the administrators, separated by commas, such as ada@example.com,grace@example.com; " +
        "or leave it empty."

/** How long the identity provider may take to be connected to, and then to answer, each time it is called. */
private val PROVIDER_ANSWERS_WITHIN: Duration = Duration.ofSeconds(5)

private const val CONFIGURATION_PATH = "/.well-known/openid-configuration"

/** Far more than any provider's configuration takes. */
private const val LONGEST_CONFIGURATION = 64 * 1024

private val CONFIGURATION = object : TypeReference<Map<String, Any>>() {}

/** The name every machine knows itself by. */
private const val THIS_MACHINE = "localhost"

private const val LONGEST_SUBJECT = 255
private const val LONGEST_NAME_OF_A_PERSON = 200

/** The zero-width non-joiner and joiner, which a reader does not see and some names are written with. */
private val JOINERS = setOf(0x200C, 0x200D)

/** What is said of an address the provider's configuration gives that names no host. */
private const val NO_ADDRESS = "is no address of a host"

/** Why a return from the identity provider signed nobody in: the word the page is told, and what the record of use says. */
private enum class RefusedSignIn(
    val word: String,
    val why: String,
) {
    NOT_CHECKED("refused", "the answer could not be checked"),
    NO_VERIFIED_EMAIL("no-verified-email", "no verified email address"),
}

/** The three settings of company sign-in, all given. */
private class Given(
    val issuer: String,
    val clientId: String,
    val clientSecret: String,
)

/** The identity provider as the server signs people in with it, and the limits it is asked for a token within. */
private class Provider(
    val registration: ClientRegistration,
    val calls: ClientHttpRequestFactory,
)

/**
 * Signing in through the organisation's identity provider, which is set where its three settings are all given. The
 * provider's own configuration is read from its issuer address when the server starts, which is refused where it
 * cannot be read: a server that started so could sign nobody in.
 */
@Component
@ConditionalOnWebApplication(type = ConditionalOnWebApplication.Type.SERVLET)
class CompanySignIn(
    environment: ConfigurableEnvironment,
    json: JsonMapper,
    private val people: People,
    private val useRecord: UseRecord,
    private val sessions: OpenedSessions,
    clock: Clock,
) {
    private val pending = PendingSignIns(clock)

    /** In lower case, as a person's address is compared. */
    private val administrators: Set<String> =
        settingOrNull(environment, ADMINISTRATORS_SETTING, String::class.java, ADMINISTRATORS_EXPECTED, ::addressesIn).orEmpty()

    private val provider: Provider? = givenIn(environment)?.let { providerOf(it, returnAddress(serverAddressText(environment)), json) }

    val isSet: Boolean get() = provider != null

    /**
     * Sets the trip to the identity provider and back. Spring Security checks what comes back: the state, the code's
     * exchange, and the identity token's signature, issuer, audience, expiry and nonce. Only the token is read for who
     * signed in, so the provider is asked nothing more, and nothing of its tokens is kept.
     */
    fun configure(login: OAuth2LoginConfigurer<HttpSecurity>) {
        val provider = checkNotNull(provider) { "Company sign-in is not set." }
        val decoder = idTokenDecoder(provider.registration)
        login
            .loginPage(PAGE_ADDRESS)
            .loginProcessingUrl("$RETURNS_OF_SIGN_INS/*")
            .clientRegistrationRepository(InMemoryClientRegistrationRepository(provider.registration))
            .authorizedClientRepository(NoTokensKept)
            // The filter would keep the provider's own answer as the session's principal, before it is read here.
            .securityContextRepository(NullSecurityContextRepository())
            .authorizationEndpoint { it.authorizationRequestRepository(pending) }
            .tokenEndpoint { it.accessTokenResponseClient(codeExchange(provider.calls)) }
            .userInfoEndpoint { it.oidcUserService { asked -> DefaultOidcUser(emptyList(), asked.idToken) } }
            .successHandler(::returned)
            .failureHandler { request, response, _ -> refuse(response, RefusedSignIn.NOT_CHECKED, recorded = pending.answersOne(request)) }
        login.addObjectPostProcessor(
            object : ObjectPostProcessor<OidcAuthorizationCodeAuthenticationProvider> {
                override fun <O : OidcAuthorizationCodeAuthenticationProvider> postProcess(checker: O): O =
                    checker.apply { setJwtDecoderFactory { decoder } }
            },
        )
    }

    /** A person came back with an answer that checked out: signs them in, unless what it says of them is refused. */
    private fun returned(
        request: HttpServletRequest,
        response: HttpServletResponse,
        answered: Authentication,
    ) {
        val token = (answered.principal as? OidcUser)?.idToken ?: return refuse(response, RefusedSignIn.NOT_CHECKED)
        val person = personIn(token) { return refuse(response, it) }
        val signedInAt = people.signedIn(person)
        val role = if (person.email in administrators) Role.ADMINISTRATOR else Role.MEMBER
        sessions.open(sessionOf(Caller(role, signedInAt, person.email, person.name)), request, response)
        response.sendRedirect(PAGE_ADDRESS)
    }

    /**
     * Signs nobody in. Neither the record of use nor the page is told anything of what the provider sent. A return is
     * [recorded] only where a sign-in this server began was taken for it, so once at most for each one begun: anyone
     * can send a return that answers none, or one without its code and state, as often as they like.
     */
    private fun refuse(
        response: HttpServletResponse,
        refusal: RefusedSignIn,
        recorded: Boolean = true,
    ) {
        if (recorded) useRecord.add(null, UseKind.SIGN_IN_REFUSED, refusal.why)
        response.sendRedirect("$PAGE_ADDRESS?$REFUSAL_MARK=${refusal.word}")
    }
}

/**
 * What the checked token says of the person, each text within what the storage keeps. A provider that names nobody
 * gives an empty name. Calls `refused` where a text is of another kind or length, the subject holds what a reader
 * would not see, or no address is said to be verified.
 */
private inline fun personIn(
    token: OidcIdToken,
    refused: (RefusedSignIn) -> Nothing,
): Person {
    val claims = token.claims
    val subject =
        (claims[IdTokenClaimNames.SUB] as? String)?.takeIf { it.length in 1..LONGEST_SUBJECT && it.codePoints().noneMatch(::isUnseen) }
            ?: refused(RefusedSignIn.NOT_CHECKED)
    val name =
        ((claims[StandardClaimNames.NAME] ?: "") as? String)
            ?.let(::nameIn)
            ?.takeIf { it.length <= LONGEST_NAME_OF_A_PERSON }
            ?: refused(RefusedSignIn.NOT_CHECKED)
    val email =
        when (val given = claims[StandardClaimNames.EMAIL]) {
            null -> refused(RefusedSignIn.NO_VERIFIED_EMAIL)
            is String -> addressIn(given, refused)
            else -> refused(RefusedSignIn.NOT_CHECKED)
        }
    if (token.emailVerified != true) refused(RefusedSignIn.NO_VERIFIED_EMAIL)
    return Person(subject, email, name)
}

/**
 * A person's name as it is kept: without what a reader would not see, and without the space and the [JOINERS] at its
 * ends, in whatever order they stand there. A joiner is kept only inside the name, where a script may be written with
 * it, and so are joiners that stand together there. Nobody is refused for what their name holds, and a name of
 * nothing a reader would see is empty.
 */
private fun nameIn(given: String): String =
    buildString { given.codePoints().filter { it in JOINERS || !isUnseen(it) }.forEach { appendCodePoint(it) } }
        .trim { it.isWhitespace() || it.code in JOINERS }

/**
 * The token's address in lower case. One too long to be kept is refused as the other texts are; one that is no address
 * is no verified one.
 */
private inline fun addressIn(
    given: String,
    refused: (RefusedSignIn) -> Nothing,
): String {
    val written = given.lowercase()
    if (written.length > LONGEST_ADDRESS) refused(RefusedSignIn.NOT_CHECKED)
    return emailAddressIn(written) ?: refused(RefusedSignIn.NO_VERIFIED_EMAIL)
}

/** Null where none of the three is given. Refuses some without the others, naming each that is missing. */
private fun givenIn(environment: ConfigurableEnvironment): Given? {
    val issuer = settingOrNull(environment, ISSUER_SETTING, String::class.java, ISSUER_EXPECTED, ::issuerIn)
    val clientId = settingOrNull(environment, CLIENT_ID_SETTING, String::class.java, CLIENT_ID_EXPECTED) { it }
    val clientSecret = secretOrNull(environment, CLIENT_SECRET_SETTING)
    if (issuer != null && clientId != null && clientSecret != null) return Given(issuer, clientId, clientSecret)
    val missing =
        mapOf(ISSUER_SETTING to issuer, CLIENT_ID_SETTING to clientId, CLIENT_SECRET_SETTING to clientSecret)
            .filterValues { it == null }
            .keys
            .map(::variableOf)
    check(missing.size == 3) {
        "Company sign-in is given in part: ${missing.joinToString(" and ")} ${if (missing.size == 1) "is" else "are"} not given. " +
            "Give all of $COMPANY_SIGN_IN_SETTINGS, or none of them."
    }
    return null
}

private fun issuerIn(given: String): String? {
    val uri = protectedAddressIn(given) ?: return null
    return given.takeIf { uri.rawUserInfo == null && uri.rawQuery == null && uri.rawFragment == null }
}

/**
 * The address `given` is, where what is sent to it is protected on the way: it is reached by https, or by http on
 * this machine. Null otherwise, and where it is no address of a host.
 */
private fun protectedAddressIn(given: String): URI? = addressOfHostIn(given)?.takeIf(::isProtected)

/** The address `given` is, or null where it is none or names no host that can be read. */
private fun addressOfHostIn(given: String): URI? =
    try {
        URI(given).takeIf { it.host != null }
    } catch (_: URISyntaxException) {
        null
    }

/** Whether what is sent to `address`, which names a host, is protected on the way. */
private fun isProtected(address: URI): Boolean =
    when (address.scheme?.lowercase()) {
        "https" -> true
        "http" -> isThisMachine(address.host)
        else -> false
    }

/** Whether `host`, as an address writes it, names this machine: by that name, or by a loopback address. No name is looked up. */
private fun isThisMachine(host: String): Boolean =
    host.equals(THIS_MACHINE, ignoreCase = true) ||
        try {
            InetAddress.ofLiteral(host.removeSurrounding("[", "]")).isLoopbackAddress
        } catch (_: IllegalArgumentException) {
            false
        }

private fun addressesIn(given: String): Set<String>? =
    given
        .split(',')
        .map(String::trim)
        .filter(String::isNotEmpty)
        .map { emailAddressIn(it) ?: return null }
        .toSet()

/** Where the identity provider sends a person back to: the address it is registered with there. */
private fun returnAddress(serverAddress: String): String = "$serverAddress$RETURNS_OF_SIGN_INS/$REGISTRATION"

private fun providerOf(
    given: Given,
    returnAddress: String,
    json: JsonMapper,
): Provider {
    val calls =
        JdkClientHttpRequestFactory(HttpClient.newBuilder().connectTimeout(PROVIDER_ANSWERS_WITHIN).build())
            .apply { setReadTimeout(PROVIDER_ANSWERS_WITHIN) }
    val registration =
        try {
            val configuration = configurationOf(given.issuer, calls, json)
            check(configuration["issuer"] == given.issuer) { "The configuration there names another issuer." }
            ClientRegistrations
                .fromOidcConfiguration(configuration)
                .registrationId(REGISTRATION)
                .clientId(given.clientId)
                .clientSecret(given.clientSecret)
                .clientAuthenticationMethod(ClientAuthenticationMethod.CLIENT_SECRET_BASIC)
                .scope(OidcScopes.OPENID, OidcScopes.EMAIL, OidcScopes.PROFILE)
                .redirectUri(returnAddress)
                .build()
        } catch (error: RuntimeException) {
            // Whatever went wrong, by the network, the answer or what it holds, the server cannot sign anyone in.
            throw IllegalStateException(
                "$ISSUER ($ISSUER_SETTING) is ${given.issuer}, and the identity provider's configuration could not be " +
                    "read from it. Check the address, and that this server reaches it and is answered within " +
                    "${PROVIDER_ANSWERS_WITHIN.toSeconds()} seconds. It said: ${error.message}",
                error,
            )
        }
    refuseUnprotected(registration, given.issuer)
    return Provider(registration, calls)
}

/**
 * Refuses a provider whose configuration gives an address that people, codes or keys would travel to unprotected, or
 * one that names no host, naming the address as the configuration does and saying which of the two it is.
 */
private fun refuseUnprotected(
    registration: ClientRegistration,
    issuer: String,
) {
    val details = registration.providerDetails
    val given: Map<String, String?> =
        mapOf(
            "authorization_endpoint" to details.authorizationUri,
            "token_endpoint" to details.tokenUri,
            "jwks_uri" to details.jwkSetUri,
        )
    given.forEach { (name, address) ->
        if (address == null) return@forEach
        val read = addressOfHostIn(address)
        check(read != null && isProtected(read)) {
            "$ISSUER ($ISSUER_SETTING) is $issuer, and the identity provider's configuration there gives $address as its " +
                "$name${if (read == null) ", which $NO_ADDRESS" else ""}. Each address it gives $PROTECTED_EXPECTED."
        }
    }
}

/** The provider's configuration as it publishes it under its issuer address, read up to [LONGEST_CONFIGURATION]. */
private fun configurationOf(
    issuer: String,
    calls: ClientHttpRequestFactory,
    json: JsonMapper,
): Map<String, Any> {
    val address = UriComponentsBuilder.fromUriString(issuer).path(CONFIGURATION_PATH).build().toUri()
    val body =
        RestClient.builder().requestFactory(calls).build().get().uri(address).exchange { _, answer ->
            check(answer.statusCode.is2xxSuccessful) { "It answered ${answer.statusCode.value()}." }
            answer.body.readNBytes(LONGEST_CONFIGURATION + 1)
        }
    check(body.size <= LONGEST_CONFIGURATION) { "Its configuration is longer than $LONGEST_CONFIGURATION bytes." }
    return json.readValue(body, CONFIGURATION)
}

/** Exchanges a code as Spring Security's own client does, within the limits of `calls`. */
private fun codeExchange(calls: ClientHttpRequestFactory): OAuth2AccessTokenResponseClient<OAuth2AuthorizationCodeGrantRequest> {
    val errors = OAuth2ErrorResponseErrorHandler()
    return RestClientAuthorizationCodeTokenResponseClient().apply {
        setRestClient(
            RestClient
                .builder()
                .requestFactory(calls)
                .configureMessageConverters {
                    it.addCustomConverter(FormHttpMessageConverter()).addCustomConverter(OAuth2AccessTokenResponseHttpMessageConverter())
                }.defaultStatusHandler(HttpStatusCode::isError) { asked, answer -> errors.handleError(asked.uri, asked.method, answer) }
                .build(),
        )
    }
}

/**
 * Checks an identity token as Spring Security's own decoder does, its signature against the provider's keys. Those
 * are fetched, and fetched again where a token names a key not among them, within [PROVIDER_ANSWERS_WITHIN].
 */
private fun idTokenDecoder(registration: ClientRegistration): JwtDecoder {
    val keysAt = URI(checkNotNull(registration.providerDetails.jwkSetUri) { "The identity provider names no keys." }).toURL()
    val within = PROVIDER_ANSWERS_WITHIN.toMillis().toInt()
    val keys =
        JWKSourceBuilder
            .create<SecurityContext>(keysAt, DefaultResourceRetriever(within, within, JWKSourceBuilder.DEFAULT_HTTP_SIZE_LIMIT))
            // Fetching ahead of need would keep a thread for it.
            .refreshAheadCache(false)
            .build()
    return NimbusJwtDecoder.withJwkSource(keys).build().apply {
        setJwtValidator(DelegatingOAuth2TokenValidator(JwtTimestampValidator(), OidcIdTokenValidator(registration)))
        setClaimSetConverter(OidcIdTokenDecoderFactory.createDefaultClaimTypeConverter())
    }
}

/** The provider is asked nothing after a sign-in, so none of its tokens is kept. */
private object NoTokensKept : OAuth2AuthorizedClientRepository {
    override fun <T : OAuth2AuthorizedClient> loadAuthorizedClient(
        registration: String,
        principal: Authentication,
        request: HttpServletRequest,
    ): T? = null

    override fun saveAuthorizedClient(
        client: OAuth2AuthorizedClient,
        principal: Authentication,
        request: HttpServletRequest,
        response: HttpServletResponse,
    ) = Unit

    override fun removeAuthorizedClient(
        registration: String,
        principal: Authentication,
        request: HttpServletRequest,
        response: HttpServletResponse,
    ) = Unit
}
