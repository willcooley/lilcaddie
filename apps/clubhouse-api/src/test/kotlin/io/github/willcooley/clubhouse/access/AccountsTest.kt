package io.github.willcooley.clubhouse.access

import io.github.willcooley.clubhouse.testing.ADA
import io.github.willcooley.clubhouse.testing.AN_ADMINISTRATOR
import io.github.willcooley.clubhouse.testing.A_PASSWORD
import io.github.willcooley.clubhouse.testing.AccountServerTest
import io.github.willcooley.clubhouse.testing.Added
import io.github.willcooley.clubhouse.testing.BOB
import io.github.willcooley.clubhouse.testing.READER
import io.github.willcooley.clubhouse.testing.accountsIn
import io.github.willcooley.clubhouse.testing.reasonOf
import io.github.willcooley.clubhouse.testing.written
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.http.MediaType
import org.springframework.mock.web.MockHttpServletResponse
import org.springframework.mock.web.MockHttpSession
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import tools.jackson.databind.JsonNode
import java.time.Duration

/** A letter outside Unicode's basic plane: one character, which a Kotlin text holds as two. */
private const val WIDE_LETTER = "\uD835\uDC9C"

private const val NOT_A_NAME = "A name has 1 to 100 characters, and not spaces alone. No account was added."
private const val NOT_AN_ADDRESS = "That is not an email address of at most 254 characters. No account was added."

/** Adding, listing and switching accounts, and who may. */
class AccountsTest : AccountServerTest() {
    private fun add(
        name: String,
        email: String,
        session: MockHttpSession,
    ): MockHttpServletResponse = sent("/api/accounts", mapOf("name" to name, "email" to email), session)

    private fun listed(): List<JsonNode> = json(call(get("/api/accounts"), administrator()).contentAsString).required("accounts").toList()

    private fun emailsListed(): List<String> = listed().map { it.required("email").stringValue() }

    /** A request to each address for accounts: to list, add, make a setup link for [account], switch it off and on. */
    private fun requests(account: Added): List<MockHttpServletRequestBuilder> =
        listOf(
            get("/api/accounts"),
            post("/api/accounts").contentType(MediaType.APPLICATION_JSON).content("""{"name":"Mallory","email":"mallory@example.com"}"""),
            post("/api/accounts/${account.id}/setup-link"),
            post("/api/accounts/${account.id}/off"),
            post("/api/accounts/${account.id}/on"),
        )

    @Test
    fun `adds an account and gives a setup link that ends 72 hours later, and lists the account`() {
        // Arrange
        val administrator = administrator()

        // Act
        val answer = add("Ada Example", ADA, administrator)

        // Assert
        assertEquals(200, answer.status)
        val made = json(answer.contentAsString)
        val id = made.required("id").stringValue()
        val secret = made.required("secret").stringValue()
        assertEquals(json("""{"id":"$id","secret":"$secret","expiresAt":"${written(clock.instant() + Duration.ofHours(72))}"}"""), made)
        assertEquals(true, Regex("[A-Za-z0-9_-]{43}").matches(secret))
        val listed = """{"id":"$id","name":"Ada Example","email":"ada@example.com","on":true,"passwordSet":false,"lastSignedInAt":null,"own":false}"""
        assertEquals(listOf(json(listed)), listed())
    }

    @Test
    fun `adds accounts whose names are 1 and exactly 100 characters, and one whose email address is exactly 254`() {
        // Arrange
        val longest = "a".repeat(242) + "@example.com"
        val administrator = administrator()

        // Act
        val answers = listOf("A" to ADA, "n".repeat(100) to BOB, "Lon Example" to longest).map { (name, email) -> add(name, email, administrator) }

        // Assert
        assertEquals(254, longest.length)
        assertEquals(listOf(200, 200, 200), answers.map { it.status })
        assertEquals(setOf(ADA, BOB, longest), emailsListed().toSet())
    }

    @Test
    fun `takes a name of 100 letters outside the basic plane, each held as two units, and refuses one of 101`() {
        // Arrange
        val administrator = administrator()

        // Act
        val answers = listOf(100 to ADA, 101 to BOB).map { (letters, email) -> add(WIDE_LETTER.repeat(letters), email, administrator) }

        // Assert
        assertEquals(listOf(200, 400), answers.map { it.status })
        assertEquals(listOf(WIDE_LETTER.repeat(100)), listed().map { it.required("name").stringValue() })
    }

    @Test
    fun `refuses with 400 a name that is empty, spaces alone or 101 characters, adding nothing`() {
        // Arrange
        val administrator = administrator()
        val names = listOf("", "   ", "n".repeat(101))

        // Act
        val answers = names.map { add(it, ADA, administrator) }

        // Assert
        assertEquals(List(3) { 400 to NOT_A_NAME }, answers.map(::reasonOf))
        assertEquals(emptyList<String>(), kept())
        assertEquals(emptyList<List<String?>>(), recorded())
    }

    @Test
    fun `adds an account whose name holds a zero-width non-joiner and a zero-width joiner, keeping the name as it was given`() {
        // Arrange
        val administrator = administrator()
        val name = "علی\u200cرضا Lovel\u200dace"

        // Act
        val answer = add(name, ADA, administrator)

        // Assert
        assertEquals(200 to null, reasonOf(answer))
        assertEquals(listOf(name), listed().map { it.required("name").stringValue() })
    }

    @Test
    fun `adds accounts whose names hold what a reader would not see, keeping each without it and measuring it so`() {
        // Arrange
        val administrator = administrator()
        val names =
            listOf(
                "\u200fAda \u202aExample" to "a@example.com",
                "Bob Ex\u00adample" to "b@example.com",
                " \u200c Cy Example \u200d " to "c@example.com",
                "n".repeat(100) + "\u200e" to "d@example.com",
            )

        // Act
        val answers = names.map { (name, email) -> add(name, email, administrator) }

        // Assert
        assertEquals(List(4) { 200 to null }, answers.map(::reasonOf))
        assertEquals(
            listOf("Ada Example", "Bob Example", "Cy Example", "n".repeat(100)),
            listed().map { it.required("name").stringValue() },
        )
    }

    @Test
    fun `refuses with 400 a name of nothing a reader would see, adding nothing`() {
        // Arrange
        val administrator = administrator()
        val names = listOf("\u200b", "\u200e\u00ad", "\u200c\u200d", " \u200c ")

        // Act
        val answers = names.map { add(it, ADA, administrator) }

        // Assert
        assertEquals(List(4) { 400 to NOT_A_NAME }, answers.map(::reasonOf))
        assertEquals(emptyList<String>(), kept())
        assertEquals(emptyList<List<String?>>(), recorded())
    }

    @Test
    fun `refuses with 400 an email address that is not of the form of one or is 255 characters, adding nothing`() {
        // Arrange
        val administrator = administrator()
        val long = "a".repeat(243) + "@example.com"
        val addresses = listOf("", "ada", "ada@", "@example.com", "ada@@example.com", "ada b@example.com", "ada\u200b@example.com", long)

        // Act
        val answers = addresses.map { add("Ada Example", it, administrator) }

        // Assert
        assertEquals(255, long.length)
        assertEquals(List(8) { 400 to NOT_AN_ADDRESS }, answers.map(::reasonOf))
        assertEquals(emptyList<String>(), kept())
        assertEquals(emptyList<List<String?>>(), recorded())
    }

    @Test
    fun `refuses with 400 a body that gives no name or no email address as a text, adding nothing`() {
        // Arrange
        val administrator = administrator()
        val bodies = listOf("{}", "not json", """{"name":7,"email":"ada@example.com"}""", """{"name":"Ada Example","email":["ada@example.com"]}""")

        // Act
        val answers = bodies.map { call(post("/api/accounts").contentType(MediaType.APPLICATION_JSON).content(it), administrator) }

        // Assert
        assertEquals(listOf(400, 400, 400, 400), answers.map { it.status })
        assertEquals(emptyList<String>(), kept())
    }

    @Test
    fun `refuses with 409 an email address an account has, in whatever case its letters are written, adding nothing`() {
        // Arrange
        val administrator = administrator()
        added("Ada Example", "Ada@Example.com", administrator)
        val before = kept()
        forgetUse()

        // Act
        val answers = listOf(ADA, "Ada@Example.com", "ADA@EXAMPLE.COM").map { add("Another Ada", it, administrator) }

        // Assert
        assertEquals(List(3) { 409 to "An account has this email address already. No account was added." }, answers.map(::reasonOf))
        assertEquals(before, kept())
        assertEquals(listOf(ADA), emailsListed())
        assertEquals(emptyList<List<String?>>(), recorded())
    }

    @Test
    fun `adds the 1,000th account and refuses the 1,001st with 409, adding nothing`() {
        // Arrange
        accountsIn(database, 999)
        val administrator = administrator()

        // Act
        val answers = listOf(add("Ada Example", ADA, administrator), add("Bob Example", BOB, administrator))

        // Assert
        assertEquals(200, answers[0].status)
        assertEquals(409 to "The server keeps at most 1,000 accounts, and has them. No account was added.", reasonOf(answers[1]))
        val emails = emailsListed()
        assertEquals(listOf(1_000, true, false), listOf(emails.size, ADA in emails, BOB in emails))
    }

    @Test
    fun `lists accounts by name, then by email address, each with whether it is on, whether its password is set and when the person last signed in`() {
        // Arrange
        val grace = account("Grace Example", AN_ADMINISTRATOR)
        val bob = added("Bob Example", BOB)
        val second = added("Ada Example", "ada.b@example.com")
        val first = added("Ada Example", "ada.a@example.com")
        switched(second, "off")
        clock.pass(Duration.ofMinutes(5))
        val administrator = signedInWith(AN_ADMINISTRATOR)
        val signedInAt = written(clock.instant())
        clock.pass(Duration.ofMinutes(5))

        // Act
        val answer = call(get("/api/accounts"), administrator)

        // Assert
        val expected =
            """
            {"accounts":[
              {"id":"${first.id}","name":"Ada Example","email":"ada.a@example.com","on":true,"passwordSet":false,"lastSignedInAt":null,"own":false},
              {"id":"${second.id}","name":"Ada Example","email":"ada.b@example.com","on":false,"passwordSet":false,"lastSignedInAt":null,"own":false},
              {"id":"${bob.id}","name":"Bob Example","email":"bob@example.com","on":true,"passwordSet":false,"lastSignedInAt":null,"own":false},
              {"id":"${grace.id}","name":"Grace Example","email":"admin@example.com","on":true,"passwordSet":true,"lastSignedInAt":"$signedInAt","own":true}
            ]}
            """.trimIndent()
        assertEquals(200 to json(expected), answer.status to json(answer.contentAsString))
    }

    @Test
    fun `refuses a member and the reader's key each address for accounts with 403, changing nothing`() {
        // Arrange
        val ada = account("Ada Example", ADA)
        val callers = listOf(signedInWith(ADA), signedIn(READER))
        val before = kept()

        // Act
        val answers = callers.flatMap { caller -> requests(ada).map { call(it, caller) } }

        // Assert
        assertEquals(List(10) { 403 to "You are signed in, but may not do this." }, answers.map(::reasonOf))
        assertEquals(before, kept())
    }

    @Test
    fun `refuses each address for accounts with 401 where nobody is signed in, changing nothing`() {
        // Arrange
        val bob = added("Bob Example", BOB)
        val before = kept()

        // Act
        val answers = requests(bob).map { call(it) }

        // Assert
        assertEquals(List(5) { 401 to "" }, answers.map { it.status to it.contentAsString })
        assertEquals(before, kept())
    }

    @Test
    fun `refuses an administrator's change to accounts that comes without the page's token with 401, changing nothing`() {
        // Arrange
        val bob = added("Bob Example", BOB)
        val administrator = administrator()
        val before = kept()

        // Act
        val answers = requests(bob).drop(1).map { mvc.perform(it.session(administrator)).andReturn().response }

        // Assert
        assertEquals(List(4) { 401 }, answers.map { it.status })
        assertEquals(before, kept())
    }

    @Test
    fun `answers 404 to making a setup link for an account it does not hold, and to switching one off or on, changing nothing`() {
        // Arrange
        added("Ada Example", ADA)
        val administrator = administrator()
        val before = kept()
        forgetUse()

        // Act
        val answers = listOf("setup-link", "off", "on").map { sent("/api/accounts/no-such-account/$it", null, administrator) }

        // Assert
        assertEquals(List(3) { 404 to "No account is held under this id." }, answers.map(::reasonOf))
        assertEquals(before, kept())
        assertEquals(emptyList<List<String?>>(), recorded())
    }

    @Test
    fun `refuses every later request made with a sign-in of an account switched off with 401, and leaves another person signed in`() {
        // Arrange
        val ada = account("Ada Example", ADA)
        account("Bob Example", BOB)
        val sessions = listOf(signedInWith(ADA), signedInWith(ADA))
        val bobs = signedInWith(BOB)
        val before = sessions.map { call(get("/api/checkouts"), it).status }

        // Act
        val answer = sent("/api/accounts/${ada.id}/off", null, administrator())

        // Assert
        assertEquals(listOf(200, 200), before)
        assertEquals(204 to "", answer.status to answer.contentAsString)
        assertEquals(json("""{"way":"keys","caller":null}"""), json(call(get("/api/session"), sessions[0]).contentAsString))
        assertEquals(listOf(401, 401, 200), (sessions + bobs).map { call(get("/api/checkouts"), it).status })
        assertEquals(listOf(401, 401), sessions.map { call(get("/api/projects"), it).status })
        assertEquals(listOf(false, true), listed().map { it.required("on").booleanValue() })
    }

    @Test
    fun `accepts the password an account had once it is switched on again, and none of its sign-ins from before`() {
        // Arrange
        val ada = account("Ada Example", ADA)
        val earlier = signedInWith(ADA)
        switched(ada, "off")
        val whileOff = offered(ADA, A_PASSWORD).status

        // Act
        val answer = sent("/api/accounts/${ada.id}/on", null, administrator())

        // Assert
        assertEquals(401, whileOff)
        assertEquals(204 to "", answer.status to answer.contentAsString)
        assertEquals(200, offered(ADA, A_PASSWORD).status)
        assertEquals(401, call(get("/api/checkouts"), earlier).status)
    }

    @Test
    fun `answers 409 to an administrator who asks to switch off the account they are signed in with, changing nothing, and lets another do it`() {
        // Arrange
        val grace = account("Grace Example", AN_ADMINISTRATOR)
        val own = signedInWith(AN_ADMINISTRATOR)
        val before = kept()

        // Act
        val answer = sent("/api/accounts/${grace.id}/off", null, own)

        // Assert
        assertEquals(409 to "You cannot switch off the account you are signed in with. Nothing was changed.", reasonOf(answer))
        assertEquals(before, kept())
        assertEquals(200, call(get("/api/accounts"), own).status)
        assertEquals(204, sent("/api/accounts/${grace.id}/off", null, administrator()).status)
    }
}
