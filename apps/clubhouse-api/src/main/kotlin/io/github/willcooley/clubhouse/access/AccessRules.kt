package io.github.willcooley.clubhouse.access

import io.github.willcooley.clubhouse.http.Refusal
import io.github.willcooley.clubhouse.time.now
import jakarta.servlet.DispatcherType
import jakarta.servlet.FilterChain
import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.core.env.ConfigurableEnvironment
import org.springframework.http.HttpMethod
import org.springframework.http.HttpStatus
import org.springframework.http.MediaType
import org.springframework.security.access.AccessDeniedException
import org.springframework.security.authentication.AuthenticationManager
import org.springframework.security.authentication.BadCredentialsException
import org.springframework.security.config.annotation.web.builders.HttpSecurity
import org.springframework.security.core.context.SecurityContextHolder
import org.springframework.security.web.SecurityFilterChain
import org.springframework.security.web.access.AccessDeniedHandler
import org.springframework.security.web.access.intercept.AuthorizationFilter
import org.springframework.security.web.authentication.HttpStatusEntryPoint
import org.springframework.security.web.context.SecurityContextHolderFilter
import org.springframework.security.web.csrf.CookieCsrfTokenRepository
import org.springframework.security.web.csrf.CsrfException
import org.springframework.security.web.csrf.CsrfToken
import org.springframework.security.web.csrf.CsrfTokenRepository
import org.springframework.security.web.csrf.CsrfTokenRequestAttributeHandler
import org.springframework.security.web.csrf.CsrfTokenRequestHandler
import org.springframework.security.web.csrf.XorCsrfTokenRequestAttributeHandler
import org.springframework.security.web.servlet.util.matcher.PathPatternRequestMatcher
import org.springframework.web.filter.OncePerRequestFilter
import tools.jackson.databind.json.JsonMapper
import java.time.Clock
import java.util.function.Supplier

/**
 * The request attribute holding the `ContentSecurityPolicyNonce` this request's policy names. Only
 * script and style elements that carry it run in the page.
 */
const val PAGE_NONCE = "clubhouse.pageNonce"

private val CONTENT_SECURITY_POLICY =
    listOf(
        "default-src 'none'",
        "script-src 'self' 'nonce-{nonce}'",
        "style-src 'self' 'nonce-{nonce}'",
        "img-src 'self'",
        "font-src 'self'",
        "connect-src 'self'",
        "base-uri 'self'",
        "form-action 'none'",
        "frame-ancestors 'none'",
        "require-trusted-types-for 'script'",
        // The page never writes markup from text, so no policy may be made that would let it.
        "trusted-types 'none'",
    ).joinToString("; ")

/** The page and its files hold no data, and have to be shown to sign in. */
private val PAGE =
    arrayOf(
        "/",
        "/index.html",
        "/favicon.ico",
        "/*.js",
        "/*.css",
        "/media/*",
        "/board",
        "/change-password",
        "/checkouts/**",
        "/needs-you",
        "/people",
        "/projects/**",
        "/repositories",
        "/runs",
        "/set-password",
        "/tickets/**",
    )

/** A checkout proves itself by what it signs, with no cookie another site could make a browser send. */
private val CALLED_BY_CHECKOUTS = arrayOf("/api/links", "/api/records", "/api/documents", "/api/ticket-readings")

private val READ =
    arrayOf(
        "/api/checkouts",
        "/api/checkouts/*/runs",
        "/api/checkouts/*/runs/*",
        "/api/checkouts/*/runs/*/documents",
        "/api/checkouts/*/runs/*/documents/text",
        "/api/runs",
    )

/** Projects, their repositories and their people are the administrator's to change. */
private val PROJECTS = arrayOf("/api/projects", "/api/projects/**")

/** A member reads projects too: which of them, the store decides for each caller. The reader key reads none. */
private val PROJECTS_READ = arrayOf("/api/projects", "/api/projects/*")

/** Every signed-in caller reads tickets, and what was done to one: which of them, the store decides for each caller. */
private val TICKETS_READ = arrayOf("/api/tickets", "/api/tickets/*", "/api/tickets/*/activity")

private const val TICKET_DELETION = "/api/tickets/*/deletion"

/** Whatever else is asked of tickets, the runs that can be added to one too, is for those who may change them. */
private val TICKETS = arrayOf("/api/tickets", "/api/tickets/**")

private val ALL_ACCOUNTS = arrayOf(ACCOUNTS, "$ACCOUNTS/**")

/** Whoever holds a setup link has no password yet to sign in with. */
private val SETUP_LINKS = arrayOf(OPEN_SETUP_LINK, SET_PASSWORD)

private val NOT_ALLOWED = Refusal(HttpStatus.FORBIDDEN, "You are signed in, but may not do this.")

private val NO_ACCOUNTS_HERE =
    Refusal(HttpStatus.NOT_FOUND, "This server has no accounts of its own: people sign in with their company account.")

/**
 * The page's own way with its token, as `csrf.spa()` sets it up: sent as the cookie's own text in a header, or masked
 * in a parameter. It differs in one thing: a sign-in begins on a navigation that needs no token, and its answer
 * carries none, so that the one cookie it sets is the sign-in's own.
 */
private class PageTokens : CsrfTokenRequestHandler {
    private val plain = CsrfTokenRequestAttributeHandler()

    /** Without a name to keep it under, the handler makes the token on each request, and so sends its cookie. */
    private val masked = XorCsrfTokenRequestAttributeHandler().apply { setCsrfRequestAttributeName(null) }
    private val beginsASignIn = PathPatternRequestMatcher.withDefaults().matcher(HttpMethod.GET, BEGIN_SIGN_IN)

    override fun handle(
        request: HttpServletRequest,
        response: HttpServletResponse,
        token: Supplier<CsrfToken>,
    ) {
        if (!beginsASignIn.matches(request)) masked.handle(request, response, token)
    }

    override fun resolveCsrfTokenValue(
        request: HttpServletRequest,
        token: CsrfToken,
    ): String? {
        val sentInAHeader = !request.getHeader(token.headerName).isNullOrBlank()
        return (if (sentInAHeader) plain else masked).resolveCsrfTokenValue(request, token)
    }
}

/**
 * Answers a request that is refused after the caller is known. One made without the page's token is answered as
 * nobody's: another site could have made the browser send it. Otherwise the caller is signed in and may not do what
 * was asked, which is recorded.
 */
private class NotAllowed(
    private val useRecord: UseRecord,
    private val json: JsonMapper,
) : AccessDeniedHandler {
    override fun handle(
        request: HttpServletRequest,
        response: HttpServletResponse,
        denied: AccessDeniedException,
    ) {
        val caller = SecurityContextHolder.getContext().authentication?.principal as? Caller
        if (caller == null || denied is CsrfException) {
            response.status = HttpServletResponse.SC_UNAUTHORIZED
            return
        }
        useRecord.add(caller.who, UseKind.REFUSED, "${request.method} ${request.requestURI}")
        json.answer(response, NOT_ALLOWED)
    }
}

/**
 * Answers, where company sign-in is set, that there are no accounts, at every address for them. It stands after the
 * check of who may call each, and before anything that would read an account or count an attempt.
 */
private class NoAccountsHere(
    private val json: JsonMapper,
) : OncePerRequestFilter() {
    private val addresses =
        listOf(*ALL_ACCOUNTS, *SETUP_LINKS, CHANGE_PASSWORD).map { PathPatternRequestMatcher.withDefaults().matcher(it) }

    override fun doFilterInternal(
        request: HttpServletRequest,
        response: HttpServletResponse,
        chain: FilterChain,
    ) {
        if (addresses.any { it.matches(request) }) json.answer(response, NO_ACCOUNTS_HERE) else chain.doFilter(request, response)
    }
}

private fun JsonMapper.answer(
    response: HttpServletResponse,
    refusal: Refusal,
) {
    response.status = refusal.status
    response.contentType = MediaType.APPLICATION_JSON_VALUE
    writeValue(response.outputStream, refusal)
}

/** Says who may call which address. One that is not named here is refused to everyone. */
@Configuration(proxyBeanMethods = false)
@ConditionalOnWebApplication(type = ConditionalOnWebApplication.Type.SERVLET)
class AccessRules {
    /**
     * Turns a key into the [Caller] it stands for, who is then the principal. Where company sign-in is set the keys
     * are not read, and no key is anybody's.
     */
    @Bean
    fun keyAuthentication(
        environment: ConfigurableEnvironment,
        companySignIn: CompanySignIn,
        clock: Clock,
    ): AuthenticationManager {
        val keys = if (companySignIn.isSet) null else keysAsTheWayIn(environment)
        return AuthenticationManager { asked ->
            val role =
                keys?.roleOf(asked.credentials.toString())
                    ?: throw BadCredentialsException("The key is neither the reader's nor the administrator's.")
            sessionOf(Caller(role, clock.now()))
        }
    }

    /** The page's script reads this cookie and repeats it in a header, which no other site can do. */
    @Bean
    fun csrfTokens(): CsrfTokenRepository =
        CookieCsrfTokenRepository.withHttpOnlyFalse().apply {
            setCookieCustomizer { it.secure(true).sameSite("Strict") }
        }

    @Bean
    fun accessFilters(
        http: HttpSecurity,
        csrfTokens: CsrfTokenRepository,
        companySignIn: CompanySignIn,
        accounts: AccountStore,
        useRecord: UseRecord,
        json: JsonMapper,
        clock: Clock,
    ): SecurityFilterChain {
        val signedIn = Role.entries.map { it.name }.toTypedArray()
        if (companySignIn.isSet) {
            http.oauth2Login(companySignIn::configure)
            http.addFilterAfter(NoAccountsHere(json), AuthorizationFilter::class.java)
        }
        return http
            .addFilterAfter(SignInAge(clock), SecurityContextHolderFilter::class.java)
            .addFilterAfter(AccountStanding(accounts), SignInAge::class.java)
            .authorizeHttpRequests {
                // The server's own answer to a failure, which would otherwise become a 401.
                it.dispatcherTypeMatchers(DispatcherType.ERROR).permitAll()
                it.requestMatchers(HttpMethod.GET, *PAGE).permitAll()
                it.requestMatchers(HttpMethod.POST, *CALLED_BY_CHECKOUTS).permitAll()
                it.requestMatchers(HttpMethod.GET, SESSION).permitAll()
                it.requestMatchers(HttpMethod.POST, SESSION).permitAll()
                it.requestMatchers(HttpMethod.DELETE, SESSION).hasAnyAuthority(*signedIn)
                it.requestMatchers(HttpMethod.POST, CHANGE_PASSWORD).hasAnyAuthority(*signedIn)
                it.requestMatchers(HttpMethod.POST, *SETUP_LINKS).permitAll()
                it.requestMatchers(*ALL_ACCOUNTS).hasAuthority(Role.ADMINISTRATOR.name)
                it.requestMatchers(HttpMethod.GET, *READ).hasAnyAuthority(*signedIn)
                it.requestMatchers(HttpMethod.POST, "/api/checkouts/*/runs/*/check").hasAnyAuthority(*signedIn)
                it
                    .requestMatchers(HttpMethod.POST, "/api/link-codes", "/api/checkouts/*/revocation")
                    .hasAuthority(Role.ADMINISTRATOR.name)
                it
                    .requestMatchers(HttpMethod.GET, *PROJECTS_READ)
                    .hasAnyAuthority(Role.ADMINISTRATOR.name, Role.MEMBER.name)
                it.requestMatchers(*PROJECTS).hasAuthority(Role.ADMINISTRATOR.name)
                it.requestMatchers(HttpMethod.GET, *TICKETS_READ).hasAnyAuthority(*signedIn)
                it.requestMatchers(HttpMethod.POST, TICKET_DELETION).hasAuthority(Role.ADMINISTRATOR.name)
                it.requestMatchers(*TICKETS).hasAnyAuthority(Role.ADMINISTRATOR.name, Role.MEMBER.name)
                it.anyRequest().denyAll()
            }.csrf {
                it
                    .csrfTokenRepository(csrfTokens)
                    .csrfTokenRequestHandler(PageTokens())
                    .ignoringRequestMatchers(*CALLED_BY_CHECKOUTS)
            }.exceptionHandling {
                it.authenticationEntryPoint(HttpStatusEntryPoint(HttpStatus.UNAUTHORIZED))
                it.accessDeniedHandler(NotAllowed(useRecord, json))
            }.headers { headers ->
                headers.contentSecurityPolicy {
                    it.policyDirectives(CONTENT_SECURITY_POLICY).nonceAttributeName(PAGE_NONCE)
                }
            }
            // Remembering a refused request would open a session for a caller who never signed in.
            .requestCache { it.disable() }
            .logout { it.disable() }
            .build()
    }
}
