package io.github.willcooley.clubhouse.settings

import io.github.willcooley.clubhouse.testing.MADE_FOR_A_TEST
import io.github.willcooley.clubhouse.testing.PART_OF_THE_KEY
import io.github.willcooley.clubhouse.testing.READER
import io.github.willcooley.clubhouse.testing.READER_WITH_AN_ESCAPED_PLACEHOLDER
import io.github.willcooley.clubhouse.testing.messagesOf
import io.github.willcooley.clubhouse.testing.namingOf
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import org.springframework.boot.convert.ApplicationConversionService
import org.springframework.core.env.AbstractEnvironment
import org.springframework.core.env.ConfigurableEnvironment
import org.springframework.core.env.MapPropertySource
import org.springframework.core.env.SimpleCommandLinePropertySource
import org.springframework.util.unit.DataSize

/** What the settings file says of the checkout quota, as it says it. */
private const val QUOTA_IN_THE_FILE = "\${CLUBHOUSE_CHECKOUT_QUOTA:1GB}"

private const val QUOTA_EXPECTED = "Give a size of 0 or more, in MB or GB."

/** What the settings file says of the reader's key, as it says it. */
private const val READER_KEY_IN_THE_FILE = "\${CLUBHOUSE_READER_KEY:}"

/** What the settings file says of the page's folder, as it says it. */
private const val PAGE_IN_THE_FILE = "\${CLUBHOUSE_PAGE:../clubhouse-web/dist}"

/**
 * The reader of the server's settings, which every folder of the server may use: a setting given empty is not given,
 * and a refusal names the setting and the value as it was given, never what another setting holds.
 */
class SettingsTest {
    /** An environment holding these values, and nothing of the machine's own: as the settings file and a person give them. */
    private fun given(vararg values: Pair<String, String>): ConfigurableEnvironment {
        val environment = object : AbstractEnvironment() {}
        environment.propertySources.addFirst(MapPropertySource("given", mapOf(*values)))
        environment.setConversionService(ApplicationConversionService())
        return environment
    }

    /** The quota as the server reads it from [environment]. */
    private fun quotaIn(environment: ConfigurableEnvironment): DataSize =
        setting(environment, "clubhouse.checkout-quota", DataSize::class.java, QUOTA_EXPECTED) { it.takeUnless(DataSize::isNegative) }

    /** The page's folder as the server reads it from [environment], with the text written for it. */
    private fun pageIn(environment: ConfigurableEnvironment): AsWritten<String> =
        settingAsWritten(environment, "clubhouse.page", String::class.java, "Give a folder.") { it }

    @Test
    fun `takes a setting given empty as not given, keeping the default of the settings file`() {
        // Arrange
        val environment = given("clubhouse.checkout-quota" to QUOTA_IN_THE_FILE, "CLUBHOUSE_CHECKOUT_QUOTA" to "")

        // Act
        val quota = quotaIn(environment)

        // Assert
        assertEquals(DataSize.ofGigabytes(1), quota)
    }

    @Test
    fun `refuses a setting given as a placeholder of the reader's key, naming the setting and not showing the key`() {
        // Arrange
        val environment =
            given(
                "clubhouse.checkout-quota" to QUOTA_IN_THE_FILE,
                "CLUBHOUSE_CHECKOUT_QUOTA" to "\${CLUBHOUSE_READER_KEY}",
                "CLUBHOUSE_READER_KEY" to READER,
            )

        // Act
        val refused = assertThrows<RuntimeException> { quotaIn(environment) }

        // Assert
        val said = messagesOf(refused)
        assertEquals(true, said.any { namingOf("CLUBHOUSE_CHECKOUT_QUOTA").containsMatchIn(it) }, said.joinToString("\n"))
        assertEquals(emptyList<String>(), said.filter { READER in it }.map { "A message showed the reader's key." })
    }

    @Test
    fun `refuses a setting given as the reader's key, where the key holds an escaped placeholder, as written and showing nothing of the key`() {
        // Arrange
        val environment =
            given(
                "clubhouse.checkout-quota" to QUOTA_IN_THE_FILE,
                "CLUBHOUSE_CHECKOUT_QUOTA" to "\${CLUBHOUSE_READER_KEY}",
                "CLUBHOUSE_READER_KEY" to READER_WITH_AN_ESCAPED_PLACEHOLDER,
            )

        // Act
        val refused = assertThrows<RuntimeException> { quotaIn(environment) }

        // Assert: refused as no size, by the setting as written, not as a placeholder the key seems to hold.
        val said = messagesOf(refused)
        val asWritten = "is \${CLUBHOUSE_READER_KEY}. $QUOTA_EXPECTED"
        assertEquals(true, said.any { namingOf("CLUBHOUSE_CHECKOUT_QUOTA").containsMatchIn(it) && asWritten in it }, said.joinToString("\n"))
        assertEquals(emptyList<String>(), said.filter { PART_OF_THE_KEY in it || MADE_FOR_A_TEST in it }.map { "A message showed the reader's key." })
    }

    @Test
    fun `reads a setting holding an escaped placeholder as Spring reads it, the placeholder as text`() {
        // Arrange
        val environment = given("clubhouse.page" to PAGE_IN_THE_FILE, "CLUBHOUSE_PAGE" to "a\\\${b}c")

        // Act
        val page = pageIn(environment)

        // Assert
        assertEquals("a\${b}c" to "a\${b}c", page.value to environment.getProperty("clubhouse.page"))
    }

    @Test
    fun `refuses a setting whose placeholder names nothing given, naming the setting and what was given`() {
        // Arrange
        val environment = given("clubhouse.checkout-quota" to QUOTA_IN_THE_FILE, "CLUBHOUSE_CHECKOUT_QUOTA" to "\${NOPE}")

        // Act
        val refused = assertThrows<RuntimeException> { quotaIn(environment) }

        // Assert
        val said = messagesOf(refused)
        assertEquals(true, said.any { namingOf("CLUBHOUSE_CHECKOUT_QUOTA").containsMatchIn(it) && "NOPE" in it }, said.joinToString("\n"))
    }

    @Test
    fun `does not take a setting whose default is the reader's key, given, as its own default`() {
        // Arrange
        val written = "\${CLUBHOUSE_PAGE:\${CLUBHOUSE_READER_KEY}}"
        val environment =
            given(
                "clubhouse.page" to written,
                "CLUBHOUSE_READER_KEY" to READER,
            )

        // Act
        val page = pageIn(environment)

        // Assert
        assertEquals(written to false, page.written to page.isItsDefault)
    }

    @Test
    fun `does not take a setting whose default is the setting of the reader's key, given, as its own default`() {
        // Arrange
        val written = "\${CLUBHOUSE_PAGE:\${clubhouse.reader-key}}"
        val environment =
            given(
                "clubhouse.page" to written,
                "clubhouse.reader-key" to READER_KEY_IN_THE_FILE,
                "CLUBHOUSE_READER_KEY" to READER,
            )

        // Act
        val page = pageIn(environment)

        // Assert
        assertEquals(written to false, page.written to page.isItsDefault)
    }

    @Test
    fun `reads a setting holding the start of a placeholder that has no end as Spring reads it, as text`() {
        // Arrange
        val environment = given("clubhouse.page" to PAGE_IN_THE_FILE, "CLUBHOUSE_PAGE" to "a\${b")

        // Act
        val page = pageIn(environment)

        // Assert
        assertEquals("a\${b" to "a\${b", page.value to environment.getProperty("clubhouse.page"))
    }

    @Test
    fun `reads a setting holding the escaped start of a placeholder that has no end as Spring reads it, the escape kept`() {
        // Arrange
        val environment = given("clubhouse.page" to PAGE_IN_THE_FILE, "CLUBHOUSE_PAGE" to "a\\\${b")

        // Act
        val page = pageIn(environment)

        // Assert
        assertEquals("a\\\${b" to "a\\\${b", page.value to environment.getProperty("clubhouse.page"))
    }

    @Test
    fun `reads a setting holding a placeholder whose name opens a brace that its only end closes as Spring reads it, as text`() {
        // Arrange
        val environment = given("clubhouse.page" to PAGE_IN_THE_FILE, "CLUBHOUSE_PAGE" to "a\${{}b")

        // Act
        val page = pageIn(environment)

        // Assert
        assertEquals("a\${{}b" to "a\${{}b", page.value to environment.getProperty("clubhouse.page"))
    }

    /**
     * The reader's key holds a placeholder, unescaped, that names nothing given, so the quota given as the key cannot be
     * read: it is refused by its setting as written, never by the placeholder the key holds, which is a piece of the key.
     */
    @Test
    fun `refuses a setting given as the reader's key, where the key holds a placeholder that names nothing given, as written and that it cannot be read, showing nothing of the key`() {
        // Arrange
        val environment =
            given(
                "clubhouse.checkout-quota" to QUOTA_IN_THE_FILE,
                "CLUBHOUSE_CHECKOUT_QUOTA" to "\${CLUBHOUSE_READER_KEY}",
                "CLUBHOUSE_READER_KEY" to "rk-$MADE_FOR_A_TEST-\${$PART_OF_THE_KEY}-end",
            )

        // Act
        val refused = assertThrows<RuntimeException> { quotaIn(environment) }

        // Assert
        val said = messagesOf(refused)
        val asWritten = "is \${CLUBHOUSE_READER_KEY}"
        assertEquals(
            true,
            said.any { namingOf("CLUBHOUSE_CHECKOUT_QUOTA").containsMatchIn(it) && asWritten in it && "cannot be read" in it },
            said.joinToString("\n"),
        )
        assertEquals(emptyList<String>(), said.filter { PART_OF_THE_KEY in it || MADE_FOR_A_TEST in it }.map { "A message showed the reader's key." })
    }

    /**
     * The quota's variable refers to the quota's own setting, which the settings file has refer to the variable: it
     * refers to itself, as one referring to its variable does, and is refused as that, by the placeholder written, not
     * as referring to a setting that cannot be read.
     */
    @Test
    fun `refuses a setting that refers to itself by its own setting name as referring to itself, as it refuses one that does so by its variable`() {
        // Arrange
        val byItsVariable = given("clubhouse.checkout-quota" to QUOTA_IN_THE_FILE, "CLUBHOUSE_CHECKOUT_QUOTA" to "\${CLUBHOUSE_CHECKOUT_QUOTA}")
        val byItsSetting = given("clubhouse.checkout-quota" to QUOTA_IN_THE_FILE, "CLUBHOUSE_CHECKOUT_QUOTA" to "\${clubhouse.checkout-quota}")

        // Act
        val said = listOf(byItsVariable, byItsSetting).map { messagesOf(assertThrows<RuntimeException> { quotaIn(it) }) }

        // Assert
        assertEquals(
            listOf(
                listOf(
                    "CLUBHOUSE_CHECKOUT_QUOTA (clubhouse.checkout-quota) refers to itself, by \${CLUBHOUSE_CHECKOUT_QUOTA}. " +
                        "Set it to a value that does not lead back to it.",
                ),
                listOf(
                    "CLUBHOUSE_CHECKOUT_QUOTA (clubhouse.checkout-quota) refers to itself, by \${clubhouse.checkout-quota}. " +
                        "Set it to a value that does not lead back to it.",
                ),
            ),
            said,
        )
    }

    /**
     * The quota given as an argument as a placeholder of its own setting refers to itself directly, without its variable
     * between: it is refused as referring to itself, by the placeholder written, not as referring to a setting that
     * cannot be read.
     */
    @Test
    fun `refuses a setting given as an argument as a placeholder of its own setting name as referring to itself`() {
        // Arrange
        val environment = given("clubhouse.checkout-quota" to QUOTA_IN_THE_FILE)
        environment.propertySources.addFirst(SimpleCommandLinePropertySource("--clubhouse.checkout-quota=\${clubhouse.checkout-quota}"))

        // Act
        val refused = assertThrows<RuntimeException> { quotaIn(environment) }

        // Assert
        assertEquals(
            listOf(
                "CLUBHOUSE_CHECKOUT_QUOTA (clubhouse.checkout-quota) refers to itself, by \${clubhouse.checkout-quota}. " +
                    "Set it to a value that does not lead back to it.",
            ),
            messagesOf(refused),
        )
    }

    /** The reader's key refers to itself: what cannot be read is the key's setting, not the quota that refers to it. */
    @Test
    fun `refuses a setting given as the reader's key, where the key refers to itself, naming the key's setting and not the setting as referring to itself`() {
        // Arrange
        val environment =
            given(
                "clubhouse.checkout-quota" to QUOTA_IN_THE_FILE,
                "CLUBHOUSE_CHECKOUT_QUOTA" to "\${CLUBHOUSE_READER_KEY}",
                "CLUBHOUSE_READER_KEY" to "rk-$MADE_FOR_A_TEST-\${CLUBHOUSE_READER_KEY}",
            )

        // Act
        val refused = assertThrows<RuntimeException> { quotaIn(environment) }

        // Assert
        val said = messagesOf(refused)
        val quotaToItself = said.filter { namingOf("CLUBHOUSE_CHECKOUT_QUOTA").containsMatchIn(it) && "refers to itself" in it }
        assertEquals(true, said.any { namingOf("CLUBHOUSE_READER_KEY").containsMatchIn(it) }, said.joinToString("\n"))
        assertEquals(emptyList<String>(), quotaToItself)
        assertEquals(emptyList<String>(), said.filter { MADE_FOR_A_TEST in it }.map { "A message showed the reader's key." })
    }
}
