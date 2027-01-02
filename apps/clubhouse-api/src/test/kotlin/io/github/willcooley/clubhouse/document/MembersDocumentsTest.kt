package io.github.willcooley.clubhouse.document

import io.github.willcooley.clubhouse.testing.CompanyServerTest
import io.github.willcooley.clubhouse.testing.linkedWithARun
import io.github.willcooley.clubhouse.testing.madeSet
import io.github.willcooley.clubhouse.testing.plainJson
import io.github.willcooley.clubhouse.testing.sendDocuments
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get

private const val ADA = "ada@example.com"
private const val SPEC = "docs/features/export/spec.md"

/** What a member, who signed in with a company account, is given of the documents of runs. */
class MembersDocumentsTest : CompanyServerTest() {
    private fun textOf(
        checkout: String,
        file: String = SPEC,
    ) = get("/api/checkouts/$checkout/runs/r_1/documents/text").param("file", file)

    @Test
    fun `gives a member the documents of a run their project shows them, and answers for another's as for one that does not exist`() {
        // Arrange
        project("Shop", repositories = listOf("shop"), people = listOf(ADA))
        project("Billing", repositories = listOf("billing"))
        val seen = linkedWithARun("shop")
        val unseen = linkedWithARun("billing")
        listOf(seen, unseen).forEach { sendDocuments(it, plainJson(madeSet(listOf(SPEC to "# Spec")))) }
        val ada = signedInAs(ADA)
        val asked =
            listOf(
                textOf(seen.id),
                get("/api/checkouts/${seen.id}/runs/r_1/documents"),
                textOf(unseen.id),
                get("/api/checkouts/${unseen.id}/runs/r_1/documents"),
                textOf("c_none"),
            )

        // Act
        val answers = asked.map { call(it, ada) }

        // Assert
        assertEquals(listOf(200, 200, 404, 404, 404), answers.map { it.status })
        assertEquals(answers[4].contentAsString, answers[2].contentAsString)
        assertEquals(false, answers[3].contentAsString.contains("spec.md"))
    }
}
