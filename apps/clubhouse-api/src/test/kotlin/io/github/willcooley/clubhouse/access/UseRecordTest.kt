package io.github.willcooley.clubhouse.access

import io.github.willcooley.clubhouse.testing.CompanyServerTest
import io.github.willcooley.clubhouse.testing.Flaw
import io.github.willcooley.clubhouse.testing.Person
import io.github.willcooley.clubhouse.testing.RETURN_OF_SIGN_IN
import io.github.willcooley.clubhouse.testing.StandInProvider
import jakarta.servlet.http.Cookie
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.http.MediaType
import org.springframework.mock.web.MockHttpSession
import org.springframework.test.web.servlet.MvcResult
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post

private val ADA = Person("ada@example.com", name = "Ada Example")

class UseRecordTest : CompanyServerTest() {
    private fun rows(): List<List<String?>> =
        database.sql("select who, kind, what from use_record order by id").query { row, _ -> (1..3).map(row::getString) }.list()

    private fun times() = database.sql("select happened_at from use_record").query { row, _ -> row.getTimestamp(1).toInstant() }.list()

    /** Whether the one who made the request of `result` can then read the checkouts, as only someone signed in can. */
    private fun statusAfter(result: MvcResult): Int = call(get("/api/checkouts"), result.request.getSession(true) as MockHttpSession).status

    @Test
    fun `records who signed in, and when`() {
        // Arrange
        val person = ADA.copy(email = "Ada@Example.com")

        // Act
        signedInAs(person)

        // Assert
        assertEquals(listOf(listOf<String?>("ada@example.com", "signed-in", "")), rows())
        assertEquals(listOf(clock.instant()), times())
    }

    @Test
    fun `records that a sign-in was refused and why, with nothing of the provider's answer`() {
        // Arrange
        val begun = begun()
        val code = StandInProvider.codeFor(ADA, begun.nonce, Flaw.SIGNED_BY_ANOTHER_KEY)

        // Act
        returned(code, begun.state, begun.cookies)

        // Assert
        assertEquals(listOf(listOf<String?>(null, "sign-in-refused", "the answer could not be checked")), rows())
        assertEquals(listOf(clock.instant()), times())
    }

    @Test
    fun `records a sign-in refused for want of a verified email address, without the address`() {
        // Arrange
        val unverified = ADA.copy(verified = false)

        // Act
        tripOf(unverified)

        // Assert
        assertEquals(listOf(listOf<String?>(null, "sign-in-refused", "no verified email address")), rows())
    }

    @Test
    fun `records nothing for a return that answers no sign-in this server began`() {
        // Arrange
        val nobodyBegan = emptyList<Cookie>()

        // Act
        val result = returned("a-code-from-nowhere", "a-state-from-nowhere", nobodyBegan)

        // Assert
        assertEquals("/?sign-in=refused", result.response.getHeader("Location"))
        assertEquals(emptyList<List<String?>>(), rows())
    }

    @Test
    fun `records nothing for a return that carries neither a code nor a state`() {
        // Arrange
        val bare = get(RETURN_OF_SIGN_IN)

        // Act
        val result = mvc.perform(bare).andReturn()

        // Assert
        assertEquals("/?sign-in=refused", result.response.getHeader("Location"))
        assertEquals(401, statusAfter(result))
        assertEquals(emptyList<List<String?>>(), rows())
        assertEquals(0L, count("people"))
    }

    @Test
    fun `records nothing for a return that carries neither, though it comes with the cookie of a sign-in under way`() {
        // Arrange
        val begun = begun()
        val bare = get(RETURN_OF_SIGN_IN).cookie(*begun.cookies.toTypedArray())

        // Act
        val result = mvc.perform(bare).andReturn()

        // Assert
        assertEquals("/?sign-in=refused", result.response.getHeader("Location"))
        assertEquals(401, statusAfter(result))
        assertEquals(emptyList<List<String?>>(), rows())
        assertEquals(0L, count("people"))
    }

    @Test
    fun `records one refusal for a sign-in that is returned twice with a code the provider never gave`() {
        // Arrange
        val begun = begun()
        returned("a-code-from-nowhere", begun.state, begun.cookies)

        // Act
        val result = returned("a-code-from-nowhere", begun.state, begun.cookies)

        // Assert
        assertEquals("/?sign-in=refused", result.response.getHeader("Location"))
        assertEquals(401, statusAfter(result))
        assertEquals(listOf(listOf<String?>(null, "sign-in-refused", "the answer could not be checked")), rows())
        assertEquals(0L, count("people"))
    }

    @Test
    fun `records nothing more for a second use of a return that already signed a person in`() {
        // Arrange
        val begun = begun()
        returned(StandInProvider.codeFor(ADA, begun.nonce), begun.state, begun.cookies)
        val again = StandInProvider.codeFor(ADA, begun.nonce)

        // Act
        val result = returned(again, begun.state, begun.cookies)

        // Assert
        assertEquals("/?sign-in=refused", result.response.getHeader("Location"))
        assertEquals(401, statusAfter(result))
        assertEquals(listOf(listOf<String?>("ada@example.com", "signed-in", "")), rows())
        assertEquals(1L, count("people"))
    }

    @Test
    fun `records who was refused what with 403, and when`() {
        // Arrange
        val ada = signedInAs(ADA)
        database.sql("delete from use_record").update()

        // Act
        val answers = listOf(sent("/api/projects", """{"name":"Mine"}""", ada), sent("/api/link-codes", """{"repository":"shop"}""", ada))

        // Assert
        assertEquals(listOf(403, 403), answers.map { it.status })
        assertEquals(
            listOf(
                listOf<String?>("ada@example.com", "refused", "POST /api/projects"),
                listOf<String?>("ada@example.com", "refused", "POST /api/link-codes"),
            ),
            rows(),
        )
        assertEquals(List(2) { clock.instant() }, times())
    }

    @Test
    fun `records nothing for a request refused with 401`() {
        // Arrange
        val nobody = null

        // Act
        call(get("/api/projects"), nobody)

        // Assert
        assertEquals(emptyList<List<String?>>(), rows())
    }

    @Test
    fun `answers 401 and records nothing where a signed-in person's request comes without the page's token`() {
        // Arrange
        val ada = signedInAs(ADA)
        database.sql("delete from use_record").update()
        val withoutToken = post("/api/link-codes").contentType(MediaType.APPLICATION_JSON).content("""{"repository":"shop"}""").session(ada)

        // Act
        val answer = mvc.perform(withoutToken).andReturn().response

        // Assert
        assertEquals(401, answer.status)
        assertEquals(emptyList<List<String?>>(), rows())
        assertEquals(0L, count("link_codes"))
    }

    @Test
    fun `records at most 500 characters of what was asked for`() {
        // Arrange
        val ada = signedInAs(ADA)
        database.sql("delete from use_record").update()
        val long = "/api/projects/" + "p".repeat(600) + "/repositories"

        // Act
        sent(long, """{"name":"shop"}""", ada)

        // Assert
        assertEquals(listOf(500), rows().map { it[2].orEmpty().length })
    }
}
