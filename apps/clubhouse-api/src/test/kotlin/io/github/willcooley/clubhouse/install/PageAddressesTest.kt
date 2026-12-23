package io.github.willcooley.clubhouse.install

import io.github.willcooley.clubhouse.testing.ServerTest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import org.springframework.mock.web.MockHttpServletResponse
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import java.nio.file.Files
import java.nio.file.Path

/** The page's document, as its build leaves it: a nonce goes wherever `{{nonce}}` stands. */
private const val DOCUMENT = "<p nonce=\"{{nonce}}\">The page's one document</p>"

/** The page's own addresses: each is answered with its one document, whose script shows what belongs there. */
class PageAddressesTest : ServerTest() {
    /** The nonce the answer's content security policy names; nothing where it names none. */
    private fun nonceOf(answer: MockHttpServletResponse): String =
        Regex("'nonce-([^']+)'").find(answer.getHeader("Content-Security-Policy").orEmpty())?.groupValues?.get(1).orEmpty()

    /** Status, type, caching and body of an answer. */
    private fun said(answer: MockHttpServletResponse): List<String?> =
        listOf(answer.status.toString(), answer.contentType, answer.getHeader("Cache-Control"), answer.contentAsString)

    /** What the answer gives where it is the document, with the nonce its own policy names. */
    private fun theDocument(answer: MockHttpServletResponse): List<String?> =
        listOf("200", "text/html;charset=UTF-8", "no-store", DOCUMENT.replace("{{nonce}}", nonceOf(answer)))

    @Test
    fun `serves the page's document at the addresses of the Repositories and Runs pages, to anyone`() {
        // Arrange
        val addresses = listOf("/repositories", "/runs")

        // Act
        val answers = addresses.map { call(get(it)) }

        // Assert
        assertEquals(answers.map(::theDocument), answers.map(::said))
        assertEquals(List(2) { true }, answers.map { nonceOf(it).length >= 16 })
    }

    @Test
    fun `serves the page's document at each address it had before, a checkout, a run and a project among them`() {
        // Arrange
        val addresses = listOf("/", "/checkouts/c_1", "/checkouts/c_1/runs/r_1", "/projects", "/projects/p_1")

        // Act
        val answers = addresses.map { call(get(it)) }

        // Assert
        assertEquals(answers.map(::theDocument), answers.map(::said))
        assertEquals(List(addresses.size) { true }, answers.map { nonceOf(it).length >= 16 })
    }

    @Test
    fun `serves the page's document at the addresses of People and of the pages that set and change a password, to anyone`() {
        // Arrange
        val addresses = listOf("/people", "/set-password", "/change-password")

        // Act
        val answers = addresses.map { call(get(it)) }

        // Assert
        assertEquals(answers.map(::theDocument), answers.map(::said))
        assertEquals(List(3) { true }, answers.map { nonceOf(it).length >= 16 })
    }

    @Test
    fun `serves the page's document at the addresses of the Tickets page, of one project's tickets and of one ticket, to anyone`() {
        // Arrange
        val addresses = listOf("/tickets", "/tickets?project=p_1", "/tickets/T-1")

        // Act
        val answers = addresses.map { call(get(it)) }

        // Assert
        assertEquals(answers.map(::theDocument), answers.map(::said))
        assertEquals(List(3) { true }, answers.map { nonceOf(it).length >= 16 })
    }

    @Test
    fun `serves the page's document at the addresses of the Board, of one project's board and of Needs you, to anyone`() {
        // Arrange
        val addresses = listOf("/board", "/board?project=p_1", "/needs-you")

        // Act
        val answers = addresses.map { call(get(it)) }

        // Assert
        assertEquals(answers.map(::theDocument), answers.map(::said))
        assertEquals(List(3) { true }, answers.map { nonceOf(it).length >= 16 })
    }

    companion object {
        /** The page's folder: JUnit makes it before the server starts and deletes it once this class is done. */
        @TempDir lateinit var page: Path

        @JvmStatic
        @DynamicPropertySource
        fun pageFolder(registry: DynamicPropertyRegistry) {
            registry.add("clubhouse.page") {
                Files.writeString(page.resolve("index.html"), DOCUMENT)
                page.toString()
            }
        }
    }
}
