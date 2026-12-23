package io.github.willcooley.clubhouse.testing

import org.junit.jupiter.api.BeforeEach
import org.springframework.http.MediaType
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.mock.web.MockHttpServletResponse
import org.springframework.mock.web.MockHttpSession
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MvcResult
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import java.time.Duration
import java.util.concurrent.Callable
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors

const val ADA = "ada@example.com"
const val BOB = "bob@example.com"

const val A_PASSWORD = "first-password-$MADE_FOR_A_TEST"
const val ANOTHER_PASSWORD = "second-password-$MADE_FOR_A_TEST"
const val WRONG_PASSWORD = "wrong-password-$MADE_FOR_A_TEST"

/** Of the length of a setup link's secret, and of no link the server ever made. */
val A_SECRET_NEVER_MADE = "never-made-".padEnd(43, 'n')

/** Of the length a key needs, and neither of the server's two. */
const val WRONG_KEY = "wrong-key-$MADE_FOR_A_TEST----------"

/** Where a request of these tests comes from, unless a test says otherwise. */
const val THIS_MACHINE = "127.0.0.1"

/** An account an administrator added, with the secret of the setup link shown for it. */
class Added(
    val id: String,
    val email: String,
    val secret: String,
)

/** The status of an answer and the reason it gives; null where it gives none. */
fun reasonOf(answer: MockHttpServletResponse): Pair<Int, String?> =
    answer.status to
        answer.contentAsString
            .takeIf { it.isNotEmpty() }
            ?.let { ServerTest.json(it).get("reason")?.stringValue() }

/** What each of [asked] gives, all let go at once, each on a thread of its own. */
fun <T> atOnce(asked: List<() -> T>): List<T> {
    val ready = CountDownLatch(asked.size)
    return Executors.newVirtualThreadPerTaskExecutor().use { threads ->
        asked
            .map { ask ->
                threads.submit(
                    Callable {
                        ready.countDown()
                        ready.await()
                        ask()
                    },
                )
            }.map { it.get() }
    }
}

/** The whole server without company sign-in, with [ADMINISTRATORS_AS_SET] as its list of administrators' addresses. */
abstract class AccountServerTest : ServerTest() {
    /**
     * A week for each test, on top of its day: these tests move the clock by days, and what one of them tried and
     * failed must not be counted against the next.
     */
    @BeforeEach
    fun leaveTheTestBeforeBehind() {
        clock.pass(Duration.ofDays(7 * weeksUsed++))
    }

    /** Sends [body] as JSON, or nothing where it is null, with the page's token and from the network address [from]. */
    fun performed(
        path: String,
        body: Map<String, Any?>?,
        session: MockHttpSession? = null,
        from: String = THIS_MACHINE,
    ): MvcResult {
        val request = post(path)
        body?.let { request.contentType(MediaType.APPLICATION_JSON).content(plainJson(it)) }
        session?.let { request.session(it) }
        request.with {
            it.remoteAddr = from
            it
        }
        return mvc.perform(request.with(csrf())).andReturn()
    }

    fun sent(
        path: String,
        body: Map<String, Any?>?,
        session: MockHttpSession? = null,
        from: String = THIS_MACHINE,
    ): MockHttpServletResponse = performed(path, body, session, from).response

    fun offered(
        email: String,
        password: String,
        from: String = THIS_MACHINE,
    ): MockHttpServletResponse = sent("/api/session", mapOf("email" to email, "password" to password), from = from)

    fun offeredKey(
        key: String,
        from: String = THIS_MACHINE,
    ): MockHttpServletResponse = sent("/api/session", mapOf("key" to key), from = from)

    fun opened(
        secret: String,
        from: String = THIS_MACHINE,
    ): MockHttpServletResponse = sent("/api/setup-links/opening", mapOf("secret" to secret), from = from)

    fun passwordGiven(
        secret: String,
        password: String,
        from: String = THIS_MACHINE,
    ): MockHttpServletResponse = sent("/api/setup-links/password", mapOf("secret" to secret, "password" to password), from = from)

    fun changed(
        session: MockHttpSession?,
        present: String,
        password: String,
    ): MockHttpServletResponse = sent("/api/session/password", mapOf("present" to present, "password" to password), session)

    /** An account added by [administrator], its password not set. */
    fun added(
        name: String,
        email: String,
        administrator: MockHttpSession = administrator(),
    ): Added {
        val answer = sent("/api/accounts", mapOf("name" to name, "email" to email), administrator)
        check(answer.status == 200) { "Adding the account answered ${answer.status}: ${answer.contentAsString}" }
        val made = json(answer.contentAsString)
        return Added(made.required("id").stringValue(), email, made.required("secret").stringValue())
    }

    /** An account whose password is set. */
    fun account(
        name: String,
        email: String,
        password: String = A_PASSWORD,
    ): Added {
        val added = added(name, email)
        val answer = passwordGiven(added.secret, password)
        check(answer.status == 204) { "Setting the password answered ${answer.status}: ${answer.contentAsString}" }
        return added
    }

    /** The secret of a new setup link an administrator makes for [account]. */
    fun newSecret(account: Added): String {
        val answer = sent("/api/accounts/${account.id}/setup-link", null, administrator())
        check(answer.status == 200) { "Making the setup link answered ${answer.status}: ${answer.contentAsString}" }
        return json(answer.contentAsString).required("secret").stringValue()
    }

    /** An administrator switches [account] `off` or `on`. */
    fun switched(
        account: Added,
        way: String,
    ) {
        val answer = sent("/api/accounts/${account.id}/$way", null, administrator())
        check(answer.status == 204) { "Switching the account $way answered ${answer.status}: ${answer.contentAsString}" }
    }

    fun signedInWith(
        email: String,
        password: String = A_PASSWORD,
    ): MockHttpSession {
        val result = performed("/api/session", mapOf("email" to email, "password" to password))
        check(result.response.status == 200) { "Signing in answered ${result.response.status}: ${result.response.contentAsString}" }
        return result.request.getSession(true) as MockHttpSession
    }

    /** Every account as the storage holds it, each with all its columns. */
    fun kept(): List<String> =
        database.sql("select row_to_json(accounts)::text from accounts order by email").query { row, _ -> row.getString(1).orEmpty() }.list()

    /** What the storage holds in [column] of the account with the address [email], as text; null where it holds nothing. */
    fun keptOf(
        email: String,
        column: String,
    ): String? =
        database
            .sql("select $column::text from accounts where email = :email")
            .param("email", email)
            .query { row, _ -> listOf(row.getString(1)) }
            .single()
            .single()

    /** The record of use, oldest first: who, kind and what of each row. */
    fun recorded(): List<List<String?>> =
        database.sql("select who, kind, what from use_record order by id").query { row, _ -> (1..3).map(row::getString) }.list()

    fun forgetUse() {
        database.sql("delete from use_record").update()
    }

    companion object {
        private var weeksUsed = 0L

        @JvmStatic
        @DynamicPropertySource
        fun administrators(registry: DynamicPropertyRegistry) {
            registry.add("CLUBHOUSE_ADMINISTRATORS") { ADMINISTRATORS_AS_SET }
        }
    }
}

/** Holds [number] accounts, `person1@example.com` and on, written straight into the storage: on, with no password. */
fun accountsIn(
    database: JdbcClient,
    number: Int,
) {
    database
        .sql(
            """
            insert into accounts
              (id, email, name, is_on, password_hash, sign_ins_ended, setup_hash, setup_made_at, added_at, last_signed_in_at)
            select 'a_' || n, 'person' || n || '@example.com', 'Person ' || n, true, null, 0, null, null, now(), null
            from generate_series(1, :number) n
            """.trimIndent(),
        ).param("number", number)
        .update()
}
