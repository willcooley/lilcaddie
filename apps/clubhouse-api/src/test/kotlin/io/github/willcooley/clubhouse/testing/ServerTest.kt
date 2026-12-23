package io.github.willcooley.clubhouse.testing

import org.junit.jupiter.api.BeforeEach
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Import
import org.springframework.context.annotation.Primary
import org.springframework.http.MediaType
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.mock.web.MockHttpServletResponse
import org.springframework.mock.web.MockHttpSession
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.testcontainers.postgresql.PostgreSQLContainer
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper
import java.time.Duration
import java.time.Instant
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter

const val SERVER = "https://clubhouse.example.com"

/** Letters every key declared in this file holds besides [PART_OF_THE_KEY], which nothing the server says may hold either. */
const val MADE_FOR_A_TEST = "made-for-a-test"

const val ADMINISTRATOR = "administrator-key-$MADE_FOR_A_TEST"
const val READER = "reader-key-$MADE_FOR_A_TEST-------"

/** A reader's key of more than 32 characters that is not [READER], given in one place where [READER] is given in another. */
const val ANOTHER_READER = "another-reader-key-$MADE_FOR_A_TEST"

/**
 * The letters of the placeholder [READER_WITH_AN_ESCAPED_PLACEHOLDER] and [READER_WITH_A_PLACEHOLDER] hold, which
 * nothing the server says may hold.
 */
const val PART_OF_THE_KEY = "PART-OF-THE-KEY"

/**
 * A reader's key holding a placeholder escaped as Spring escapes one, `\${`, which Spring would keep as text, without
 * its escape. The server takes a key as it is written: this one, its escape and all.
 */
const val READER_WITH_AN_ESCAPED_PLACEHOLDER = "reader-key-$MADE_FOR_A_TEST-\\\${$PART_OF_THE_KEY}-end"

/**
 * A reader's key holding a placeholder, unescaped, that names [PART_OF_THE_KEY]. Whether or not a setting of that
 * name is given, the server takes the key as it is written, the placeholder as text. Another setting that refers to
 * the key is read as Spring reads it, and cannot be read where no setting of that name is given.
 */
const val READER_WITH_A_PLACEHOLDER = "reader-key-$MADE_FOR_A_TEST-\${$PART_OF_THE_KEY}-end"

private val AS_LILCADDIE_WRITES: DateTimeFormatter =
    DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'").withZone(ZoneOffset.UTC)

fun written(time: Instant): String = AS_LILCADDIE_WRITES.format(time)

@TestConfiguration(proxyBeanMethods = false)
class StandingClock {
    @Bean
    @Primary
    fun testClock(): TestClock = TestClock()
}

/** A checkout the server knows, with the id it was given. */
class Linked(
    val id: String,
    val checkout: TestCheckout,
)

/** The whole server over a real PostgreSQL, empty before each test. */
@SpringBootTest
@AutoConfigureMockMvc
@Import(StandingClock::class)
abstract class ServerTest {
    @Autowired lateinit var mvc: MockMvc

    @Autowired lateinit var clock: TestClock

    @Autowired lateinit var database: JdbcClient

    @BeforeEach
    fun emptyTheServer() {
        // A day for each test: what the one before sent does not count against its minute.
        clock.reset()
        clock.pass(Duration.ofDays(daysUsed++))
        val tables =
            database
                .sql("select tablename from pg_tables where schemaname = 'public' and tablename <> 'flyway_schema_history'")
                .query(String::class.java)
                .list()
        database.sql("truncate ${tables.joinToString { "\"$it\"" }} cascade").update()
    }

    fun call(
        request: MockHttpServletRequestBuilder,
        session: MockHttpSession? = null,
    ): MockHttpServletResponse {
        session?.let { request.session(it) }
        return mvc.perform(request.with(csrf())).andReturn().response
    }

    fun signedIn(key: String): MockHttpSession {
        val request = post("/api/session").contentType(MediaType.APPLICATION_JSON).content("""{"key":"$key"}""")
        val result = mvc.perform(request.with(csrf())).andReturn()
        check(result.response.status == 200) { "Signing in answered ${result.response.status}." }
        return result.request.getSession(true) as MockHttpSession
    }

    /** A session that may do everything: the key's, where the server takes keys. */
    open fun administrator(): MockHttpSession = signedIn(ADMINISTRATOR)

    fun linkCode(repository: String = "shop"): String {
        val request = post("/api/link-codes").contentType(MediaType.APPLICATION_JSON).content("""{"repository":"$repository"}""")
        return json(call(request, administrator()).contentAsString).required("code").stringValue()
    }

    fun link(
        code: String,
        checkout: TestCheckout,
        server: String = SERVER,
    ): MockHttpServletResponse {
        val message = """{"code":"$code","key":"${checkout.key}","server":"$server","type":"lilcaddie.link/1"}"""
        val body = plainJson(mapOf("message" to message, "signature" to checkout.sign(message)))
        return mvc.perform(post("/api/links").contentType(MediaType.APPLICATION_JSON).content(body)).andReturn().response
    }

    fun linked(repository: String = "shop"): Linked {
        val checkout = TestCheckout()
        val answer = link(linkCode(repository), checkout)
        return Linked(json(answer.contentAsString).required("checkout").stringValue(), checkout)
    }

    /** Sends [body] under a message that signs [signed], which is the body itself unless a test says otherwise. */
    fun send(
        from: Linked,
        body: String,
        signed: String = body,
        server: String = SERVER,
        time: Instant = clock.instant(),
    ): MockHttpServletResponse {
        val request = post("/api/records").contentType(MediaType.APPLICATION_JSON).content(body)
        sendHeaders(from.id, from.checkout, signed.toByteArray(), time, server).forEach { (name, value) -> request.header(name, value) }
        return mvc.perform(request).andReturn().response
    }

    fun read(
        path: String,
        key: String = READER,
    ): JsonNode = json(call(get(path), signedIn(key)).contentAsString)

    fun runsOf(linked: Linked): JsonNode = read("/api/checkouts/${linked.id}/runs")

    companion object {
        private val mapper = JsonMapper.builder().build()
        private var daysUsed = 0L

        fun json(text: String): JsonNode = mapper.readTree(text)

        private val postgres: PostgreSQLContainer by lazy {
            // Each configuration of the server a test class asks for stays open, with a pool of connections of its own.
            PostgreSQLContainer("postgres:18.7").withCommand("postgres", "-c", "fsync=off", "-c", "max_connections=300").also {
                it.start()
                migrate(it)
            }
        }

        @JvmStatic
        @DynamicPropertySource
        fun settings(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { postgres.jdbcUrl }
            registry.add("spring.datasource.username") { postgres.username }
            registry.add("spring.datasource.password") { postgres.password }
            registry.add("CLUBHOUSE_ADDRESS") { SERVER }
            registry.add("CLUBHOUSE_ADMINISTRATOR_KEY") { ADMINISTRATOR }
            registry.add("CLUBHOUSE_READER_KEY") { READER }
        }
    }
}
