package io.github.willcooley.clubhouse.testing

import jakarta.servlet.http.Cookie
import org.springframework.http.MediaType
import org.springframework.mock.web.MockHttpServletResponse
import org.springframework.mock.web.MockHttpSession
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MvcResult
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import tools.jackson.databind.JsonNode
import java.net.URI
import java.net.URLDecoder

/** Where the server sends a browser to begin a company sign-in, and where the identity provider sends it back. */
const val BEGIN_SIGN_IN = "/oauth2/authorization/company"
const val RETURN_OF_SIGN_IN = "/login/oauth2/code/company"

/** In the settings with other letter case and spaces around it, which must not matter. */
const val AN_ADMINISTRATOR = "admin@example.com"
const val ADMINISTRATORS_AS_SET = " Admin@Example.com , second-admin@example.com "

val ADMINISTRATOR_PERSON = Person(AN_ADMINISTRATOR, name = "Grace Example")

/**
 * What the server answered: its status and its body as JSON. It is not a member of [CompanyServerTest], so that a test
 * that reads an answer another way may keep its own `said`.
 */
fun said(answer: MockHttpServletResponse): Pair<Int, JsonNode> = answer.status to ServerTest.json(answer.contentAsString)

/** A sign-in the server began: what it asked the provider, and the cookies it gave the browser. */
class Begun(
    val location: String,
    val asked: Map<String, String>,
    val cookies: List<Cookie>,
) {
    val state: String get() = asked["state"].orEmpty()
    val nonce: String get() = asked["nonce"].orEmpty()
}

/** The whole server with company sign-in set, its identity provider being [StandInProvider]. */
abstract class CompanyServerTest : ServerTest() {
    fun begun(): Begun {
        val response = mvc.perform(get(BEGIN_SIGN_IN)).andReturn().response
        val location = response.getHeader("Location").orEmpty()
        val asked =
            URI(location)
                .rawQuery
                .orEmpty()
                .split("&")
                .filter { it.isNotEmpty() }
                .map { it.split("=", limit = 2) }
                .associate { URLDecoder.decode(it[0], Charsets.UTF_8) to URLDecoder.decode(it.getOrElse(1) { "" }, Charsets.UTF_8) }
        return Begun(location, asked, response.cookies.toList())
    }

    /** The browser coming back from the provider with [code], as the provider would send it. */
    fun returned(
        code: String,
        state: String,
        cookies: List<Cookie>,
    ): MvcResult {
        val request = get(RETURN_OF_SIGN_IN).param("code", code).param("state", state)
        if (cookies.isNotEmpty()) request.cookie(*cookies.toTypedArray())
        return mvc.perform(request).andReturn()
    }

    /** The whole trip for [person], and what the server answered the return with. */
    fun tripOf(
        person: Person,
        flaw: Flaw = Flaw.NONE,
    ): MvcResult {
        val begun = begun()
        return returned(StandInProvider.codeFor(person, begun.nonce, flaw), begun.state, begun.cookies)
    }

    fun signedInAs(person: Person): MockHttpSession {
        val result = tripOf(person)
        return result.request.getSession(true) as MockHttpSession
    }

    fun signedInAs(email: String): MockHttpSession = signedInAs(Person(email))

    override fun administrator(): MockHttpSession = signedInAs(ADMINISTRATOR_PERSON)

    fun sent(
        path: String,
        body: String,
        session: MockHttpSession?,
    ): MockHttpServletResponse = call(post(path).contentType(MediaType.APPLICATION_JSON).content(body), session)

    /** Makes a project as the administrator and gives its id. */
    fun project(
        name: String,
        repositories: List<String> = emptyList(),
        people: List<String> = emptyList(),
    ): String {
        val administrator = administrator()
        val made = sent("/api/projects", """{"name":"$name"}""", administrator)
        check(made.status == 200) { "Making the project $name answered ${made.status}: ${made.contentAsString}" }
        val id = json(made.contentAsString).required("id").stringValue()
        repositories.forEach { sent("/api/projects/$id/repositories", """{"name":"$it"}""", administrator) }
        people.forEach { sent("/api/projects/$id/people", """{"email":"$it"}""", administrator) }
        return id
    }

    /** How many rows [table] holds. */
    fun count(table: String): Long = database.sql("select count(*) from $table").query(Long::class.java).single()

    /** The list of projects holding [entries], each a project as JSON, in the order given. */
    fun projects(vararg entries: String): JsonNode = json(entries.joinToString(",", """{"projects":[""", "]}"))

    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun companySignIn(registry: DynamicPropertyRegistry) {
            registry.add("CLUBHOUSE_SIGN_IN_ISSUER") { StandInProvider.issuer }
            registry.add("CLUBHOUSE_SIGN_IN_CLIENT_ID") { CLIENT_ID }
            registry.add("CLUBHOUSE_SIGN_IN_CLIENT_SECRET") { CLIENT_SECRET }
            registry.add("CLUBHOUSE_ADMINISTRATORS") { ADMINISTRATORS_AS_SET }
        }
    }
}
