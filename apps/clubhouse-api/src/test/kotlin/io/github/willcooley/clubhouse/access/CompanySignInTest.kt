package io.github.willcooley.clubhouse.access

import io.github.willcooley.clubhouse.testing.ADMINISTRATOR
import io.github.willcooley.clubhouse.testing.ADMINISTRATOR_PERSON
import io.github.willcooley.clubhouse.testing.CLIENT_ID
import io.github.willcooley.clubhouse.testing.CLIENT_SECRET
import io.github.willcooley.clubhouse.testing.CompanyServerTest
import io.github.willcooley.clubhouse.testing.Flaw
import io.github.willcooley.clubhouse.testing.Person
import io.github.willcooley.clubhouse.testing.READER
import io.github.willcooley.clubhouse.testing.StandInProvider
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.EnumSource
import org.springframework.http.MediaType
import org.springframework.mock.web.MockHttpSession
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf
import org.springframework.test.web.servlet.MvcResult
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import java.time.Duration
import java.util.Base64

private val ADA = Person("ada@example.com", name = "Ada Example")

class CompanySignInTest : CompanyServerTest() {
    private fun sessionOf(result: MvcResult): MockHttpSession = result.request.getSession(true) as MockHttpSession

    private fun sentTo(result: MvcResult): String? = result.response.getHeader("Location")

    private fun callerOf(session: MockHttpSession?): String = json(call(get("/api/session"), session).contentAsString).toString()

    private fun peopleKept(): Long = database.sql("select count(*) from people").query(Long::class.java).single()

    private fun namesKept(): List<String?> = database.sql("select name from people").query(String::class.java).list()

    private fun recorded(): List<List<String?>> =
        database.sql("select who, kind, what from use_record order by id").query { row, _ -> (1..3).map(row::getString) }.list()

    @Test
    fun `says to anyone that the way of signing in is the company's, and that nobody is signed in`() {
        // Arrange
        val nobody = null

        // Act
        val answer = call(get("/api/session"), nobody)

        // Assert
        assertEquals(200, answer.status)
        assertEquals("""{"way":"company","caller":null}""", json(answer.contentAsString).toString())
    }

    @Test
    fun `sends a person who begins a sign-in to the identity provider, asking for who they are`() {
        // Arrange
        val provider = StandInProvider.authorizeAddress

        // Act
        val begun = begun()

        // Assert
        assertEquals(provider, begun.location.substringBefore("?"))
        assertEquals(
            listOf("code", CLIENT_ID, "openid email profile"),
            listOf("response_type", "client_id", "scope").map { begun.asked[it] },
        )
        assertEquals(listOf(true, true), listOf(begun.state, begun.nonce).map { it.length >= 32 })
    }

    @Test
    fun `asks the identity provider to send the person back to the server's own address`() {
        // Arrange
        val address = "https://clubhouse.example.com/login/oauth2/code/company"

        // Act
        val begun = begun()

        // Assert
        assertEquals(address, begun.asked["redirect_uri"])
    }

    @Test
    fun `gives the browser a cookie for the return only, that script cannot read and that is sent on the provider's return`() {
        // Arrange
        val wanted = listOf(true, true, "Lax", "/login/oauth2/code", 3600)

        // Act
        val cookies = begun().cookies

        // Assert
        assertEquals(1, cookies.size)
        assertEquals(wanted, cookies.map { listOf(it.isHttpOnly, it.secure, it.getAttribute("SameSite"), it.path, it.maxAge) }.single())
    }

    @Test
    fun `signs in the person the identity provider returns, as a member, by their name`() {
        // Arrange
        val begun = begun()
        val code = StandInProvider.codeFor(ADA, begun.nonce)

        // Act
        val result = returned(code, begun.state, begun.cookies)

        // Assert
        assertEquals(listOf<Any?>(302, "/"), listOf(result.response.status, sentTo(result)))
        assertEquals("""{"way":"company","caller":{"role":"member","name":"Ada Example","account":false}}""", callerOf(sessionOf(result)))
    }

    @Test
    fun `treats a person whose address is in the administrators' list as an administrator, whatever its letter case`() {
        // Arrange
        val shouting = ADMINISTRATOR_PERSON.copy(email = "ADMIN@example.COM")

        // Act
        val session = signedInAs(shouting)

        // Assert
        assertEquals("""{"way":"company","caller":{"role":"administrator","name":"Grace Example","account":false}}""", callerOf(session))
    }

    @Test
    fun `treats a person whose address only begins like an administrator's as a member`() {
        // Arrange
        val nearly = Person("admin@example.com.attacker.example", name = "Mallory")

        // Act
        val session = signedInAs(nearly)

        // Assert
        assertEquals("""{"way":"company","caller":{"role":"member","name":"Mallory","account":false}}""", callerOf(session))
    }

    @Test
    fun `gives the identity provider its secret when it exchanges the code, and never the browser`() {
        // Arrange
        val begun = begun()
        val idAndSecret = "Basic " + Base64.getEncoder().encodeToString("$CLIENT_ID:$CLIENT_SECRET".toByteArray())
        StandInProvider.credentialsSeen.clear()

        // Act
        val result = returned(StandInProvider.codeFor(ADA, begun.nonce), begun.state, begun.cookies)

        // Assert
        assertEquals(listOf(idAndSecret), StandInProvider.credentialsSeen.toList())
        assertEquals(false, "client-secret" in begun.location || "client-secret" in sentTo(result).orEmpty())
    }

    @ParameterizedTest
    @EnumSource(Flaw::class, names = ["NONE"], mode = EnumSource.Mode.EXCLUDE)
    fun `signs nobody in where the provider's token cannot be shown to be its own answer to this request`(flaw: Flaw) {
        // Arrange
        val begun = begun()
        val code = StandInProvider.codeFor(ADA, begun.nonce, flaw)

        // Act
        val result = returned(code, begun.state, begun.cookies)

        // Assert
        assertEquals(listOf<Any?>(302, "/?sign-in=refused"), listOf(result.response.status, sentTo(result)))
        assertEquals(401, call(get("/api/checkouts"), sessionOf(result)).status)
        assertEquals(0L, peopleKept())
    }

    @Test
    fun `signs nobody in where the return carries another state than the request it answers`() {
        // Arrange
        val begun = begun()
        val code = StandInProvider.codeFor(ADA, begun.nonce)

        // Act
        val result = returned(code, "a-state-the-server-never-made", begun.cookies)

        // Assert
        assertEquals("/?sign-in=refused", sentTo(result))
        assertEquals(401, call(get("/api/checkouts"), sessionOf(result)).status)
    }

    @Test
    fun `signs nobody in where the return comes without the cookie of the sign-in it answers`() {
        // Arrange
        val begun = begun()
        val code = StandInProvider.codeFor(ADA, begun.nonce)

        // Act
        val result = returned(code, begun.state, emptyList())

        // Assert
        assertEquals("/?sign-in=refused", sentTo(result))
        assertEquals(401, call(get("/api/checkouts"), sessionOf(result)).status)
    }

    @Test
    fun `takes the return of one sign-in once only`() {
        // Arrange
        val begun = begun()
        returned(StandInProvider.codeFor(ADA, begun.nonce), begun.state, begun.cookies)
        val again = StandInProvider.codeFor(ADA, begun.nonce)

        // Act
        val result = returned(again, begun.state, begun.cookies)

        // Assert
        assertEquals("/?sign-in=refused", sentTo(result))
        assertEquals(401, call(get("/api/checkouts"), sessionOf(result)).status)
    }

    @Test
    fun `still takes the return of a sign-in begun exactly 5 minutes before`() {
        // Arrange
        val begun = begun()
        val code = StandInProvider.codeFor(ADA, begun.nonce)
        clock.pass(Duration.ofMinutes(5))

        // Act
        val result = returned(code, begun.state, begun.cookies)

        // Assert
        assertEquals(listOf<Any?>(302, "/"), listOf(result.response.status, sentTo(result)))
        assertEquals("""{"way":"company","caller":{"role":"member","name":"Ada Example","account":false}}""", callerOf(sessionOf(result)))
    }

    @Test
    fun `signs nobody in on the return of a sign-in begun more than 5 minutes before, recording that it was refused`() {
        // Arrange
        val begun = begun()
        val code = StandInProvider.codeFor(ADA, begun.nonce)
        clock.pass(Duration.ofMinutes(5).plusSeconds(1))

        // Act
        val result = returned(code, begun.state, begun.cookies)

        // Assert
        assertEquals(listOf<Any?>(302, "/?sign-in=refused"), listOf(result.response.status, sentTo(result)))
        assertEquals(401, call(get("/api/checkouts"), sessionOf(result)).status)
        assertEquals(0L, peopleKept())
        assertEquals(listOf(listOf<String?>(null, "sign-in-refused", "the answer could not be checked")), recorded())
    }

    @Test
    fun `keeps two sign-ins under way apart, and completes both`() {
        // Arrange
        val bob = Person("bob@example.com", name = "Bob Example")
        val under = listOf(begun(), begun())
        val codes = listOf(StandInProvider.codeFor(ADA, under[0].nonce), StandInProvider.codeFor(bob, under[1].nonce))

        // Act
        val results = under.mapIndexed { at, begun -> returned(codes[at], begun.state, begun.cookies) }

        // Assert
        assertEquals(listOf<String?>("/", "/"), results.map(::sentTo))
        assertEquals(
            listOf(
                """{"way":"company","caller":{"role":"member","name":"Ada Example","account":false}}""",
                """{"way":"company","caller":{"role":"member","name":"Bob Example","account":false}}""",
            ),
            results.map { callerOf(sessionOf(it)) },
        )
    }

    @Test
    fun `signs nobody in where the email address the provider calls verified is not an address`() {
        // Arrange
        val noAddress = ADA.copy(email = "abc")

        // Act
        val result = tripOf(noAddress)

        // Assert
        assertEquals("/?sign-in=no-verified-email", sentTo(result))
        assertEquals(401, call(get("/api/checkouts"), sessionOf(result)).status)
        assertEquals(0L, peopleKept())
        assertEquals(listOf(listOf<String?>(null, "sign-in-refused", "no verified email address")), recorded())
    }

    @Test
    fun `signs nobody in where the provider does not say the email address is verified`() {
        // Arrange
        val people = listOf(ADA.copy(verified = false), ADA.copy(verified = null), ADA.copy(email = null, subject = "no-address"))

        // Act
        val results = people.map { tripOf(it) }

        // Assert
        assertEquals(List(3) { "/?sign-in=no-verified-email" }, results.map(::sentTo))
        assertEquals(List(3) { 401 }, results.map { call(get("/api/checkouts"), sessionOf(it)).status })
        assertEquals(0L, peopleKept())
    }

    @Test
    fun `refuses a signed-out person's sign-in every later request`() {
        // Arrange
        val session = signedInAs(ADA)

        // Act
        val answer = call(delete("/api/session"), session)

        // Assert
        assertEquals(204, answer.status)
        assertEquals(listOf(401, 401), listOf("/api/checkouts", "/api/projects").map { call(get(it), session).status })
    }

    @Test
    fun `still takes a sign-in that is exactly 8 hours old`() {
        // Arrange
        val session = signedInAs(ADA)
        clock.pass(Duration.ofHours(8))

        // Act
        val answer = call(get("/api/checkouts"), session)

        // Assert
        assertEquals(200, answer.status)
    }

    @Test
    fun `refuses a sign-in that is more than 8 hours old, and goes on refusing it`() {
        // Arrange
        val session = signedInAs(ADA)
        val fresh = call(get("/api/checkouts"), session).status
        clock.pass(Duration.ofHours(8).plusSeconds(1))

        // Act
        val answer = call(get("/api/checkouts"), session)

        // Assert
        assertEquals(200 to 401, fresh to answer.status)
        clock.pass(Duration.ofHours(-1))
        assertEquals(401, call(get("/api/checkouts"), session).status)
    }

    @Test
    fun `refuses the reader's key and the administrator's key, signing nobody in`() {
        // Arrange
        val keys = listOf(READER, ADMINISTRATOR)

        // Act
        val answers =
            keys.map { mvc.perform(post("/api/session").contentType(MediaType.APPLICATION_JSON).content("""{"key":"$it"}""").with(csrf())).andReturn() }

        // Assert
        assertEquals(listOf(401, 401), answers.map { it.response.status })
        assertEquals(listOf(401, 401), answers.map { call(get("/api/checkouts"), sessionOf(it)).status })
    }

    @Test
    fun `keeps of a person only what the sign-in gives and when they signed in`() {
        // Arrange
        val columns = "select column_name from information_schema.columns where table_name = 'people' order by column_name"

        // Act
        signedInAs(ADA.copy(email = "Ada@Example.com"))

        // Assert
        assertEquals(
            listOf("email", "first_signed_in_at", "last_signed_in_at", "name", "subject"),
            database.sql(columns).query(String::class.java).list(),
        )
        assertEquals(
            listOf("subject-of-ada@example.com", "ada@example.com", "Ada Example"),
            database.sql("select subject, email, name from people").query { row, _ -> (1..3).map(row::getString) }.single(),
        )
        assertEquals(
            listOf(clock.instant(), clock.instant()),
            database
                .sql("select first_signed_in_at, last_signed_in_at from people")
                .query { row, _ -> (1..2).map { row.getTimestamp(it).toInstant() } }
                .single(),
        )
    }

    @Test
    fun `keeps one row for a person who signs in again, with the time of the latest`() {
        // Arrange
        signedInAs(ADA)
        val first = clock.instant()
        clock.pass(Duration.ofMinutes(5))

        // Act
        signedInAs(ADA.copy(name = "Ada B. Example"))

        // Assert
        assertEquals(
            listOf<Any>("Ada B. Example", first, first.plus(Duration.ofMinutes(5))),
            database
                .sql("select name, first_signed_in_at, last_signed_in_at from people")
                .query { row, _ -> listOf(row.getString(1), row.getTimestamp(2).toInstant(), row.getTimestamp(3).toInstant()) }
                .single(),
        )
    }

    @Test
    fun `refuses a token whose name is longer than 200 characters`() {
        // Arrange
        val long = ADA.copy(name = "a".repeat(201))

        // Act
        val result = tripOf(long)

        // Assert
        assertEquals("/?sign-in=refused", sentTo(result))
        assertEquals(0L, peopleKept())
    }

    @Test
    fun `signs in a person whose name holds a control character and a direction mark, keeping the name without them`() {
        // Arrange
        val ringing = ADA.copy(name = "Ada\u0007 Lovelace\u202e")

        // Act
        val result = tripOf(ringing)

        // Assert
        assertEquals("/", sentTo(result))
        assertEquals(listOf("Ada Lovelace"), namesKept())
        assertEquals("""{"way":"company","caller":{"role":"member","name":"Ada Lovelace","account":false}}""", callerOf(sessionOf(result)))
    }

    @Test
    fun `signs in a person whose name holds a zero-width non-joiner and a zero-width joiner, keeping the name as it was given`() {
        // Arrange
        val name = "علی\u200cرضا Lovel\u200dace"
        val joined = ADA.copy(name = name)

        // Act
        val result = tripOf(joined)

        // Assert
        assertEquals("/", sentTo(result))
        assertEquals(listOf(name), namesKept())
        assertEquals("""{"way":"company","caller":{"role":"member","name":"$name","account":false}}""", callerOf(sessionOf(result)))
    }

    @Test
    fun `signs in a person whose name is one space, keeping it as the name of a person the provider does not name`() {
        // Arrange
        val blank = ADA.copy(name = " ")

        // Act
        val result = tripOf(blank)

        // Assert
        assertEquals("/", sentTo(result))
        assertEquals(listOf(""), namesKept())
        assertEquals("""{"way":"company","caller":{"role":"member","name":"","account":false}}""", callerOf(sessionOf(result)))
    }

    @Test
    fun `signs in a person whose name is 200 letters and a control character, keeping the 200 letters`() {
        // Arrange
        val ringing = ADA.copy(name = "a".repeat(200) + "\u0007")

        // Act
        val result = tripOf(ringing)

        // Assert
        assertEquals("/", sentTo(result))
        assertEquals(listOf("a".repeat(200)), namesKept())
    }

    @Test
    fun `signs in a person whose name is joiners alone, keeping it as the name of a person the provider does not name`() {
        // Arrange
        val unseen = ADA.copy(name = "\u200c\u200d")

        // Act
        val result = tripOf(unseen)

        // Assert
        assertEquals("/", sentTo(result))
        assertEquals(listOf(""), namesKept())
        assertEquals("""{"way":"company","caller":{"role":"member","name":"","account":false}}""", callerOf(sessionOf(result)))
    }

    @Test
    fun `signs in a person whose name has a joiner at each end, keeping the name without them`() {
        // Arrange
        val wrapped = ADA.copy(name = "\u200cAda\u200d")

        // Act
        val result = tripOf(wrapped)

        // Assert
        assertEquals("/", sentTo(result))
        assertEquals(listOf("Ada"), namesKept())
        assertEquals("""{"way":"company","caller":{"role":"member","name":"Ada","account":false}}""", callerOf(sessionOf(result)))
    }

    @Test
    fun `signs in a person whose name has spaces and joiners mixed at each end, keeping the name without any of them`() {
        // Arrange
        val wrapped = ADA.copy(name = " \u200c Ada \u200d ")

        // Act
        val result = tripOf(wrapped)

        // Assert
        assertEquals("/", sentTo(result))
        assertEquals(listOf("Ada"), namesKept())
        assertEquals("""{"way":"company","caller":{"role":"member","name":"Ada","account":false}}""", callerOf(sessionOf(result)))
    }

    @Test
    fun `refuses a token whose subject holds a control character`() {
        // Arrange
        val ringing = ADA.copy(subject = "abc\u0007def")

        // Act
        val result = tripOf(ringing)

        // Assert
        assertEquals("/?sign-in=refused", sentTo(result))
        assertEquals(401, call(get("/api/checkouts"), sessionOf(result)).status)
        assertEquals(0L, peopleKept())
        assertEquals(listOf(listOf<String?>(null, "sign-in-refused", "the answer could not be checked")), recorded())
    }

    @Test
    fun `signs nobody in where the verified email address holds a character a reader would not see`() {
        // Arrange
        val unseen = ADA.copy(email = "ada\u200b@example.com", subject = "an-unseen-character")

        // Act
        val result = tripOf(unseen)

        // Assert
        assertEquals("/?sign-in=no-verified-email", sentTo(result))
        assertEquals(401, call(get("/api/checkouts"), sessionOf(result)).status)
        assertEquals(0L, peopleKept())
        assertEquals(listOf(listOf<String?>(null, "sign-in-refused", "no verified email address")), recorded())
    }

    @Test
    fun `refuses a token whose email address is 255 characters`() {
        // Arrange
        val long = ADA.copy(email = "a".repeat(243) + "@example.com", subject = "a-long-address")

        // Act
        val result = tripOf(long)

        // Assert
        assertEquals(255, long.email.orEmpty().length)
        assertEquals("/?sign-in=refused", sentTo(result))
        assertEquals(0L, peopleKept())
    }

    @Test
    fun `takes a token whose email address is exactly 254 characters`() {
        // Arrange
        val longest = ADA.copy(email = "a".repeat(242) + "@example.com", subject = "the-longest-address")

        // Act
        val result = tripOf(longest)

        // Assert
        assertEquals(254, longest.email.orEmpty().length)
        assertEquals("/", sentTo(result))
        assertEquals(1L, peopleKept())
    }

    @Test
    fun `refuses a token whose subject is 256 characters`() {
        // Arrange
        val long = ADA.copy(subject = "s".repeat(256))

        // Act
        val result = tripOf(long)

        // Assert
        assertEquals("/?sign-in=refused", sentTo(result))
        assertEquals(0L, peopleKept())
    }

    @Test
    fun `takes a token whose subject is exactly 255 characters`() {
        // Arrange
        val longest = ADA.copy(subject = "s".repeat(255))

        // Act
        val result = tripOf(longest)

        // Assert
        assertEquals("/", sentTo(result))
        assertEquals(1L, peopleKept())
    }

    @Test
    fun `takes a token whose name is exactly 200 characters`() {
        // Arrange
        val longest = ADA.copy(name = "a".repeat(200))

        // Act
        val result = tripOf(longest)

        // Assert
        assertEquals("/", sentTo(result))
        assertEquals(1L, peopleKept())
    }
}
