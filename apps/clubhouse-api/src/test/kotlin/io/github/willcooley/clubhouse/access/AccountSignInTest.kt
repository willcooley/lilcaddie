package io.github.willcooley.clubhouse.access

import io.github.willcooley.clubhouse.testing.ADA
import io.github.willcooley.clubhouse.testing.ADMINISTRATOR
import io.github.willcooley.clubhouse.testing.AN_ADMINISTRATOR
import io.github.willcooley.clubhouse.testing.A_PASSWORD
import io.github.willcooley.clubhouse.testing.AccountServerTest
import io.github.willcooley.clubhouse.testing.BOB
import io.github.willcooley.clubhouse.testing.HeldRunRow
import io.github.willcooley.clubhouse.testing.READER
import io.github.willcooley.clubhouse.testing.WRONG_PASSWORD
import io.github.willcooley.clubhouse.testing.checkoutIn
import io.github.willcooley.clubhouse.testing.listedRuns
import io.github.willcooley.clubhouse.testing.minute
import io.github.willcooley.clubhouse.testing.projectAsListed
import io.github.willcooley.clubhouse.testing.projectIn
import io.github.willcooley.clubhouse.testing.runsIn
import io.github.willcooley.clubhouse.testing.said
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.mock.web.MockHttpSession
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import java.time.Duration

/** Signing in with an email address and a password on a server without company sign-in, and what that lets a person see. */
class AccountSignInTest : AccountServerTest() {
    private fun callerOf(session: MockHttpSession): String = json(call(get("/api/session"), session).contentAsString).toString()

    @Test
    fun `signs in a person by the email address and password of their account, as a member, by their name`() {
        // Arrange
        account("Ada Example", ADA)

        // Act
        val result = performed("/api/session", mapOf("email" to "Ada@Example.COM", "password" to A_PASSWORD))

        // Assert
        assertEquals(200 to json("""{"role":"member"}"""), said(result.response))
        assertEquals(
            """{"way":"keys","caller":{"role":"member","name":"Ada Example","account":true}}""",
            callerOf(result.request.getSession(true) as MockHttpSession),
        )
    }

    @Test
    fun `treats a person whose email address is in the list of administrators as one, who may list the accounts`() {
        // Arrange
        account("Grace Example", AN_ADMINISTRATOR)

        // Act
        val session = signedInWith(AN_ADMINISTRATOR)

        // Assert
        assertEquals("""{"way":"keys","caller":{"role":"administrator","name":"Grace Example","account":true}}""", callerOf(session))
        assertEquals(200, call(get("/api/accounts"), session).status)
    }

    @Test
    fun `treats a person whose email address only begins like an administrator's as a member`() {
        // Arrange
        val nearly = "admin@example.com.attacker.example"
        account("Mallory", nearly)

        // Act
        val session = signedInWith(nearly)

        // Assert
        assertEquals("""{"way":"keys","caller":{"role":"member","name":"Mallory","account":true}}""", callerOf(session))
        assertEquals(403, call(get("/api/accounts"), session).status)
    }

    @Test
    fun `refuses an address without an account, a wrong password, one never set and an account that is off with the same 401, signing nobody in`() {
        // Arrange
        account("Ada Example", ADA)
        added("Bob Example", BOB)
        switched(account("Cy Example", "cy@example.com"), "off")
        val attempts = listOf("nobody@example.com" to A_PASSWORD, ADA to WRONG_PASSWORD, BOB to A_PASSWORD, "cy@example.com" to A_PASSWORD)

        // Act
        val results = attempts.map { (email, password) -> performed("/api/session", mapOf("email" to email, "password" to password)) }

        // Assert
        assertEquals(List(4) { 401 to "" }, results.map { it.response.status to it.response.contentAsString })
        assertEquals(1, results.map { it.response.headerNames.sorted() }.toSet().size)
        assertEquals(List(4) { 401 }, results.map { call(get("/api/checkouts"), it.request.getSession(true) as MockHttpSession).status })
        assertEquals(listOf(null, null, null), listOf(ADA, BOB, "cy@example.com").map { keptOf(it, "last_signed_in_at") })
    }

    @Test
    fun `refuses a text that is no email address and a password longer than any account's with 401 too`() {
        // Arrange
        account("Ada Example", ADA)
        val attempts = listOf("no address" to A_PASSWORD, ADA to A_PASSWORD.padEnd(129, 'x'))

        // Act
        val answers = attempts.map { (email, password) -> offered(email, password) }

        // Assert
        assertEquals(List(2) { 401 to "" }, answers.map { it.status to it.contentAsString })
    }

    @Test
    fun `shows a member the projects, checkouts and runs of the projects that name their email address, and no others`() {
        // Arrange
        listOf("c_shop" to "shop", "c_billing" to "billing", "c_loose" to "loose").forEach { (id, repository) -> checkoutIn(database, id, repository) }
        projectIn(database, "p_shop", "Shop", repositories = listOf("shop"), people = listOf(ADA))
        projectIn(database, "p_billing", "Billing", repositories = listOf("billing"), people = listOf(BOB))
        val shops = HeldRunRow("c_shop", "shop", "r_1", minute(1))
        runsIn(database, listOf(shops, HeldRunRow("c_billing", "billing", "r_1", minute(2)), HeldRunRow("c_loose", "loose", "r_1", minute(3))))
        account("Ada Example", ADA)
        val ada = signedInWith(ADA)

        // Act
        val answers = listOf("/api/projects", "/api/runs", "/api/checkouts", "/api/projects/p_billing").map { call(get(it), ada) }

        // Assert
        val shop = projectAsListed("p_shop", "Shop", repositories = listOf("shop"), people = listOf(ADA), latestRuns = listOf(shops))
        assertEquals(200 to json("""{"projects":[$shop]}"""), said(answers[0]))
        assertEquals(200 to json("""{"runs":${listedRuns(listOf(shops))},"next":null}"""), said(answers[1]))
        val repositories = json(answers[2].contentAsString).required("repositories").toList()
        assertEquals(listOf("shop"), repositories.map { it.required("name").stringValue() })
        assertEquals(404, answers[3].status)
    }

    @Test
    fun `refuses every later request made with a sign-in the person signed out of with 401, and leaves their other one`() {
        // Arrange
        account("Ada Example", ADA)
        val session = signedInWith(ADA)
        val other = signedInWith(ADA)

        // Act
        val answer = call(delete("/api/session"), session)

        // Assert
        assertEquals(204, answer.status)
        assertEquals(listOf(401, 401), listOf("/api/checkouts", "/api/projects").map { call(get(it), session).status })
        assertEquals(200, call(get("/api/checkouts"), other).status)
    }

    @Test
    fun `still takes a sign-in with an account that is exactly 8 hours old, and refuses it with 401 a millisecond later`() {
        // Arrange
        account("Ada Example", ADA)
        val session = signedInWith(ADA)
        clock.pass(Duration.ofHours(8))
        val atTheLimit = call(get("/api/checkouts"), session).status

        // Act
        clock.pass(Duration.ofMillis(1))
        val answer = call(get("/api/checkouts"), session)

        // Assert
        assertEquals(200 to 401, atTheLimit to answer.status)
    }

    @Test
    fun `takes the reader's key and the administrator's key where people have accounts, neither being anybody's account`() {
        // Arrange
        account("Ada Example", ADA)

        // Act
        val sessions = listOf(READER, ADMINISTRATOR).map(::signedIn)

        // Assert
        assertEquals(
            listOf(
                """{"way":"keys","caller":{"role":"reader","name":null,"account":false}}""",
                """{"way":"keys","caller":{"role":"administrator","name":null,"account":false}}""",
            ),
            sessions.map(::callerOf),
        )
    }
}
