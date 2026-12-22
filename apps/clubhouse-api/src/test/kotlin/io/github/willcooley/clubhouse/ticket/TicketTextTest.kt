package io.github.willcooley.clubhouse.ticket

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

/** Which title and which description a ticket takes. */
class TicketTextTest {
    @Test
    fun `takes a title of 1 to 200 characters as it is written`() {
        // Arrange
        val titles = listOf("F", "Fix the door", "T\u00fcr reparieren, bitte", "t".repeat(200))

        // Act
        val taken = titles.map { titleIn(it) }

        // Assert
        assertEquals(listOf<String?>("F", "Fix the door", "T\u00fcr reparieren, bitte", "t".repeat(200)), taken)
    }

    @Test
    fun `takes a title without the spaces around it`() {
        // Arrange
        val title = "  Fix the door "

        // Act
        val taken = titleIn(title)

        // Assert
        assertEquals("Fix the door", taken)
    }

    @Test
    fun `takes a title without the space separators of any kind around it`() {
        // Arrange
        // A no-break space before; an ideographic space after; a narrow no-break space and a space before with a space
        // and a thin space after; an en quad before and a hair space after, the first and the last of U+2000 to U+200A.
        val titles = listOf("\u00A0Fix the door", "Fix the door\u3000", "\u202F Fix the door \u2009", "\u2000Fix the door\u200A")

        // Act
        val taken = titles.map { titleIn(it) }

        // Assert
        assertEquals(listOf<String?>("Fix the door", "Fix the door", "Fix the door", "Fix the door"), taken)
    }

    @Test
    fun `takes a title with the space separators inside it as they were written`() {
        // Arrange
        // A no-break space and an ideographic space between the words, and spaces of both kinds around them.
        val titles = listOf("Fix\u00A0the door", "Fix the\u3000door", " \u00A0Fix\u00A0the\u3000door\u3000 ")

        // Act
        val taken = titles.map { titleIn(it) }

        // Assert
        assertEquals(listOf<String?>("Fix\u00A0the door", "Fix the\u3000door", "Fix\u00A0the\u3000door"), taken)
    }

    @Test
    fun `takes no title of space separators alone, or with a line break, a tab or a separator of lines among those at an end`() {
        // Arrange
        // Space separators alone, twice; then a line break, a tab, a separator of lines and one of paragraphs among them.
        val titles =
            listOf(
                "\u00A0",
                " \u3000\u202F\u2009 ",
                "\u00A0\n Fix the door",
                "Fix the door\u3000\t\u00A0",
                "\u2028\u00A0Fix the door",
                "Fix the door \u2029\u3000",
            )

        // Act
        val taken = titles.map { titleIn(it) }

        // Assert
        assertEquals(List<String?>(6) { null }, taken)
    }

    @Test
    fun `counts a title's 200 characters without the space separators around it`() {
        // Arrange
        val title = "\u00A0" + "t".repeat(200) + "\u3000"

        // Act
        val taken = titleIn(title)

        // Assert
        assertEquals("t".repeat(200), taken)
    }

    @Test
    fun `takes no title that is empty, only spaces, 201 characters, or holds a line break or another character a reader would not see`() {
        // Arrange
        // The last four hold a line break, a tab, a NUL and a zero-width space.
        val titles = listOf("", "   ", "t".repeat(201), "Fix\nthe door", "Fix\tthe door", "Fix\u0000the door", "Fix\u200bthe door")

        // Act
        val taken = titles.map { titleIn(it) }

        // Assert
        assertEquals(List<String?>(7) { null }, taken)
    }

    @Test
    fun `takes no title that holds a line break, a tab or a separator of lines at one of its ends, where only spaces are taken away`() {
        // Arrange
        // Before the title and after it: a line break, a tab, a separator of lines and one of paragraphs; and a line break outside the spaces.
        val titles =
            listOf(
                "\nFix the door",
                "Fix the door\n",
                "\tFix the door",
                "Fix the door\t",
                "\u2028Fix the door",
                "Fix the door\u2028",
                "\u2029Fix the door",
                "Fix the door\u2029",
                "Fix the door \n",
                "\r\nFix the door",
            )

        // Act
        val taken = titles.map { titleIn(it) }

        // Assert
        assertEquals(List<String?>(10) { null }, taken)
    }

    @Test
    fun `takes a description of at most 10,000 characters as it is written, its line breaks, tabs and outer spaces included`() {
        // Arrange
        val descriptions = listOf("", "It sticks.", "  Steps:\n\t1. Open the door\n\n2. Close it\n", "d".repeat(10_000))

        // Act
        val taken = descriptions.map { descriptionIn(it) }

        // Assert
        assertEquals(listOf<String?>("", "It sticks.", "  Steps:\n\t1. Open the door\n\n2. Close it\n", "d".repeat(10_000)), taken)
    }

    @Test
    fun `takes no description of 10,001 characters, or that holds a control character other than a line break or a tab`() {
        // Arrange
        // The last four hold a NUL, a bell, an escape and a delete.
        val descriptions = listOf("d".repeat(10_001), "Open\u0000it", "Open\u0007it", "Open\u001bit", "Open\u007fit")

        // Act
        val taken = descriptions.map { descriptionIn(it) }

        // Assert
        assertEquals(List<String?>(5) { null }, taken)
    }

    @Test
    fun `takes a title of 200 characters that each take two units of a text, counting characters`() {
        // Arrange
        // A grinning face, U+1F600, which a text holds as two units: 200 of them are 400 units.
        val title = "\uD83D\uDE00".repeat(200)

        // Act
        val taken = titleIn(title)

        // Assert
        assertEquals("\uD83D\uDE00".repeat(200), taken)
    }

    @Test
    fun `takes no title of 201 characters that each take two units of a text`() {
        // Arrange
        val title = "\uD83D\uDE00".repeat(201)

        // Act
        val taken = titleIn(title)

        // Assert
        assertEquals(null, taken)
    }

    @Test
    fun `takes a description of 10,000 characters that each take two units of a text, counting characters`() {
        // Arrange
        val description = "\uD83D\uDE00".repeat(10_000)

        // Act
        val taken = descriptionIn(description)

        // Assert
        assertEquals("\uD83D\uDE00".repeat(10_000), taken)
    }

    @Test
    fun `takes no description of 10,001 characters that each take two units of a text`() {
        // Arrange
        val description = "\uD83D\uDE00".repeat(10_001)

        // Act
        val taken = descriptionIn(description)

        // Assert
        assertEquals(null, taken)
    }

    @Test
    fun `takes a description whose line breaks are written with a carriage return before the line feed, as it is written`() {
        // Arrange
        val descriptions = listOf("Steps:\r\n1. Open the door\r\n", "\r\n", "One\r\n\r\nTwo", "One\r\nTwo\nThree")

        // Act
        val taken = descriptions.map { descriptionIn(it) }

        // Assert
        assertEquals(listOf<String?>("Steps:\r\n1. Open the door\r\n", "\r\n", "One\r\n\r\nTwo", "One\r\nTwo\nThree"), taken)
    }

    @Test
    fun `takes no description that holds a carriage return anywhere but directly before a line feed`() {
        // Arrange
        // Inside a line, at the end, after the line feed in place of before it, and before another carriage return.
        val descriptions = listOf("Open\rit", "Open it\r", "Open\n\rit", "Open\r\r\nit")

        // Act
        val taken = descriptions.map { descriptionIn(it) }

        // Assert
        assertEquals(List<String?>(4) { null }, taken)
    }

    @Test
    fun `takes a description that holds a character a reader does not see and that is no control character, as it is written`() {
        // Arrange
        val descriptions =
            listOf(
                // A woman and a girl joined into one family by the zero-width joiner.
                "\uD83D\uDC69\u200D\uD83D\uDC67",
                // Persian, written with the zero-width non-joiner.
                "\u0645\u06CC\u200C\u062E\u0648\u0627\u0647\u0645",
                // A left-to-right mark, a right-to-left mark, a soft hyphen and a byte-order mark.
                "a\u200Eb",
                "a\u200Fb",
                "co\u00ADoperate",
                "\uFEFFStart",
                // A separator of lines, and one of paragraphs.
                "One\u2028Two",
                "One\u2029Two",
            )

        // Act
        val taken = descriptions.map { descriptionIn(it) }

        // Assert
        assertEquals(
            listOf<String?>(
                "\uD83D\uDC69\u200D\uD83D\uDC67",
                "\u0645\u06CC\u200C\u062E\u0648\u0627\u0647\u0645",
                "a\u200Eb",
                "a\u200Fb",
                "co\u00ADoperate",
                "\uFEFFStart",
                "One\u2028Two",
                "One\u2029Two",
            ),
            taken,
        )
    }

    @Test
    fun `takes no description that holds half a surrogate pair, which the storage cannot hold`() {
        // Arrange
        // The first half alone, the second half alone, the first half at the end, and the two halves the wrong way round.
        val descriptions = listOf("Open\uD83Dit", "Open\uDE00it", "Open it\uD83D", "\uDE00\uD83D")

        // Act
        val taken = descriptions.map { descriptionIn(it) }

        // Assert
        assertEquals(List<String?>(4) { null }, taken)
    }
}
