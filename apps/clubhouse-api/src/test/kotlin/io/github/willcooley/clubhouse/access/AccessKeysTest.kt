package io.github.willcooley.clubhouse.access

import io.github.willcooley.clubhouse.testing.ADMINISTRATOR
import io.github.willcooley.clubhouse.testing.ANOTHER_READER
import io.github.willcooley.clubhouse.testing.MADE_FOR_A_TEST
import io.github.willcooley.clubhouse.testing.PART_OF_THE_KEY
import io.github.willcooley.clubhouse.testing.READER
import io.github.willcooley.clubhouse.testing.READER_WITH_AN_ESCAPED_PLACEHOLDER
import io.github.willcooley.clubhouse.testing.READER_WITH_A_PLACEHOLDER
import io.github.willcooley.clubhouse.testing.messagesOf
import io.github.willcooley.clubhouse.testing.namingOf
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import org.springframework.boot.context.properties.source.ConfigurationPropertySources
import org.springframework.boot.convert.ApplicationConversionService
import org.springframework.core.env.AbstractEnvironment
import org.springframework.core.env.ConfigurableEnvironment
import org.springframework.core.env.MapPropertySource
import org.springframework.core.env.SimpleCommandLinePropertySource
import org.springframework.core.env.StandardEnvironment
import org.springframework.core.env.SystemEnvironmentPropertySource

/** What the settings file says of the two keys, as it says it: the only text of a key that is not the key as written. */
private val KEYS_IN_THE_FILE =
    mapOf(
        "clubhouse.administrator-key" to "\${CLUBHOUSE_ADMINISTRATOR_KEY:}",
        "clubhouse.reader-key" to "\${CLUBHOUSE_READER_KEY:}",
    )

/** The first piece of [READER_WITH_A_DEFAULT_THEN_A_PLACEHOLDER], its default as Spring reads it. */
private const val ITS_DEFAULT = "reader-key-$MADE_FOR_A_TEST"

/** What a setting of the name [PART_OF_THE_KEY] is given as, where one is given. */
private const val GIVEN_FOR_A_TEST = "-given-for-a-test"

/**
 * A reader's key written as the settings file's placeholder of its variable with a default, then another placeholder.
 * Spring would read it as [ITS_DEFAULT] then what [PART_OF_THE_KEY] is given as; the server takes it as it is written.
 */
private const val READER_WITH_A_DEFAULT_THEN_A_PLACEHOLDER = "\${CLUBHOUSE_READER_KEY:$ITS_DEFAULT}\${$PART_OF_THE_KEY}"

/** An administrator's key holding a placeholder, unescaped, as [READER_WITH_A_PLACEHOLDER] holds one. */
private const val ADMINISTRATOR_WITH_A_PLACEHOLDER = "administrator-key-$MADE_FOR_A_TEST-\${$PART_OF_THE_KEY}-end"

/** An administrator's key holding a placeholder escaped as Spring escapes one, as [READER_WITH_AN_ESCAPED_PLACEHOLDER] does. */
private const val ADMINISTRATOR_WITH_AN_ESCAPED_PLACEHOLDER = "administrator-key-$MADE_FOR_A_TEST-\\\${$PART_OF_THE_KEY}-end"

/** The letters of [SHORT_WITH_A_PLACEHOLDER] besides its placeholder, which nothing the server says may hold. */
private const val SHORT_PART = "short-key"

/**
 * A key of 28 characters, fewer than a key needs, holding a placeholder that names nothing given: refused as too short,
 * as it is written, never by the placeholder it holds.
 */
private const val SHORT_WITH_A_PLACEHOLDER = "$SHORT_PART-\${$PART_OF_THE_KEY}"

class AccessKeysTest {
    private val administrator = "a".repeat(32)
    private val reader = "r".repeat(32)

    /**
     * The keys as the server reads them from its settings: the settings file's two placeholders, and the keys, by their
     * variables' names, and [more] given as system properties, with nothing of the machine's own. A system property is
     * read for the setting only through the settings file's placeholder, where an environment variable would also be
     * read for it directly: so each key here is reached through that placeholder.
     */
    private fun keysGiven(
        administrator: String,
        reader: String,
        vararg more: Pair<String, String>,
    ): ConfigurableEnvironment =
        givenInPlaces(
            systemProperties = mapOf("CLUBHOUSE_ADMINISTRATOR_KEY" to administrator, "CLUBHOUSE_READER_KEY" to reader, *more),
        )

    /**
     * The keys as the server reads them where a person gives them in more than one place, with nothing of the machine's
     * own: the sources in the order Spring Boot reads them, the [arguments], the [systemProperties], the environment's
     * [variables], then the [settingsFile], which holds its own two placeholders unless a test says otherwise.
     */
    private fun givenInPlaces(
        arguments: List<String> = emptyList(),
        systemProperties: Map<String, String> = emptyMap(),
        variables: Map<String, String> = emptyMap(),
        settingsFile: Map<String, String> = KEYS_IN_THE_FILE,
    ): ConfigurableEnvironment {
        val environment = object : AbstractEnvironment() {}
        val sources = environment.propertySources
        sources.addLast(SimpleCommandLinePropertySource(*arguments.toTypedArray()))
        sources.addLast(MapPropertySource(StandardEnvironment.SYSTEM_PROPERTIES_PROPERTY_SOURCE_NAME, systemProperties))
        sources.addLast(SystemEnvironmentPropertySource(StandardEnvironment.SYSTEM_ENVIRONMENT_PROPERTY_SOURCE_NAME, variables))
        sources.addLast(MapPropertySource("Config resource 'class path resource [application.yaml]'", settingsFile))
        ConfigurationPropertySources.attach(environment)
        environment.setConversionService(ApplicationConversionService())
        return environment
    }

    /** The messages of [said] that hold any letters of a key made for a test besides the setting's own name. */
    private fun showingTheKey(said: List<String>): List<String> =
        said.filter { PART_OF_THE_KEY in it || MADE_FOR_A_TEST in it || SHORT_PART in it }

    @Test
    fun `refuses a missing key, naming its setting`() {
        // Arrange
        val missing = listOf(null, "")

        // Act
        val messages = missing.map { assertThrows<IllegalStateException> { AccessKeys(it, reader) }.message.orEmpty() }

        // Assert
        assertEquals(listOf(true, true), messages.map { "CLUBHOUSE_ADMINISTRATOR_KEY" in it })
    }

    @Test
    fun `refuses a key of 31 characters without showing it`() {
        // Arrange
        val short = "q".repeat(31)

        // Act
        val message = assertThrows<IllegalStateException> { AccessKeys(administrator, short) }.message.orEmpty()

        // Assert
        assertEquals(true, "CLUBHOUSE_READER_KEY" in message)
        assertEquals(false, short in message)
    }

    @Test
    fun `tells the administrator, the reader and anyone else apart`() {
        // Arrange
        val keys = AccessKeys(administrator, reader)

        // Act
        val roles = listOf(administrator, reader, "a".repeat(31), "a".repeat(33), "").map(keys::roleOf)

        // Assert
        assertEquals(listOf(Role.ADMINISTRATOR, Role.READER, null, null, null), roles)
    }

    @Test
    fun `refuses the same key for both, naming both settings and saying they must differ, without showing it`() {
        // Arrange
        val same = "s".repeat(32)

        // Act
        val message = assertThrows<IllegalStateException> { AccessKeys(same, same) }.message.orEmpty()

        // Assert
        assertEquals(
            listOf(true, true, true, false),
            listOf("CLUBHOUSE_ADMINISTRATOR_KEY", "CLUBHOUSE_READER_KEY", "differ", same).map { it in message },
        )
    }

    @Test
    fun `takes a reader's key holding a placeholder that names nothing given as it is written`() {
        // Arrange
        val environment = keysGiven(ADMINISTRATOR, READER_WITH_A_PLACEHOLDER)

        // Act
        val role = AccessKeys(environment).roleOf(READER_WITH_A_PLACEHOLDER)

        // Assert
        assertEquals(Role.READER, role)
    }

    @Test
    fun `takes an administrator's key holding a placeholder that names nothing given as it is written`() {
        // Arrange
        val environment = keysGiven(ADMINISTRATOR_WITH_A_PLACEHOLDER, READER)

        // Act
        val role = AccessKeys(environment).roleOf(ADMINISTRATOR_WITH_A_PLACEHOLDER)

        // Assert
        assertEquals(Role.ADMINISTRATOR, role)
    }

    @Test
    fun `refuses a reader's key that is too short and holds a placeholder that names nothing given, naming its setting and showing none of the key`() {
        // Arrange
        val environment = keysGiven(ADMINISTRATOR, SHORT_WITH_A_PLACEHOLDER)

        // Act
        val refused = assertThrows<RuntimeException> { AccessKeys(environment) }

        // Assert
        val said = messagesOf(refused)
        assertEquals(true, said.any { namingOf("CLUBHOUSE_READER_KEY").containsMatchIn(it) }, said.joinToString("\n"))
        assertEquals(emptyList<String>(), showingTheKey(said).map { "A message showed the reader's key." })
    }

    @Test
    fun `refuses an administrator's key that is too short and holds a placeholder that names nothing given, naming its setting and showing none of the key`() {
        // Arrange
        val environment = keysGiven(SHORT_WITH_A_PLACEHOLDER, READER)

        // Act
        val refused = assertThrows<RuntimeException> { AccessKeys(environment) }

        // Assert
        val said = messagesOf(refused)
        assertEquals(true, said.any { namingOf("CLUBHOUSE_ADMINISTRATOR_KEY").containsMatchIn(it) }, said.joinToString("\n"))
        assertEquals(emptyList<String>(), showingTheKey(said).map { "A message showed the administrator's key." })
    }

    @Test
    fun `takes a reader's key holding a placeholder that names a setting given, or an escaped one, as it is written`() {
        // Arrange
        val given = keysGiven(ADMINISTRATOR, READER_WITH_A_PLACEHOLDER, PART_OF_THE_KEY to "given-for-a-test")
        val escaped = keysGiven(ADMINISTRATOR, READER_WITH_AN_ESCAPED_PLACEHOLDER)

        // Act
        val roles =
            listOf(given to READER_WITH_A_PLACEHOLDER, escaped to READER_WITH_AN_ESCAPED_PLACEHOLDER).map { (environment, written) ->
                AccessKeys(environment).roleOf(written)
            }

        // Assert
        assertEquals(listOf(Role.READER, Role.READER), roles)
    }

    @Test
    fun `takes an administrator's key holding a placeholder that names a setting given, or an escaped one, as it is written`() {
        // Arrange
        val given = keysGiven(ADMINISTRATOR_WITH_A_PLACEHOLDER, READER, PART_OF_THE_KEY to "given-for-a-test")
        val escaped = keysGiven(ADMINISTRATOR_WITH_AN_ESCAPED_PLACEHOLDER, READER)

        // Act
        val roles =
            listOf(given to ADMINISTRATOR_WITH_A_PLACEHOLDER, escaped to ADMINISTRATOR_WITH_AN_ESCAPED_PLACEHOLDER).map { (environment, written) ->
                AccessKeys(environment).roleOf(written)
            }

        // Assert
        assertEquals(listOf(Role.ADMINISTRATOR, Role.ADMINISTRATOR), roles)
    }

    /**
     * Only the settings file's own `${CLUBHOUSE_READER_KEY:}` is read for the variable: a system property shaped as that
     * placeholder with a default is the key as it is written, not the default Spring would read in it.
     */
    @Test
    fun `takes a reader's key given as a system property shaped as its variable's placeholder with a default as it is written, not as the default`() {
        // Arrange
        val written = "\${CLUBHOUSE_READER_KEY:$READER}"
        val environment =
            givenInPlaces(
                systemProperties = mapOf("clubhouse.reader-key" to written),
                variables = mapOf("CLUBHOUSE_ADMINISTRATOR_KEY" to ADMINISTRATOR),
            )

        // Act
        val keys = AccessKeys(environment)

        // Assert
        assertEquals(listOf(Role.READER, null), listOf(written, READER).map(keys::roleOf))
    }

    @Test
    fun `takes an administrator's key given as an argument shaped as its variable's placeholder with a default as it is written, not as the default`() {
        // Arrange
        val written = "\${CLUBHOUSE_ADMINISTRATOR_KEY:$ADMINISTRATOR}"
        val environment =
            givenInPlaces(
                arguments = listOf("--clubhouse.administrator-key=$written"),
                variables = mapOf("CLUBHOUSE_READER_KEY" to READER),
            )

        // Act
        val keys = AccessKeys(environment)

        // Assert
        assertEquals(listOf(Role.ADMINISTRATOR, null), listOf(written, ADMINISTRATOR).map(keys::roleOf))
    }

    /**
     * Spring would read the key as [ITS_DEFAULT] followed by what [PART_OF_THE_KEY] is given as; a parse of the
     * placeholder by hand would read its default as all up to the last brace. The key is neither: it is the text.
     */
    @Test
    fun `takes a reader's key given as a system property shaped as its variable's placeholder with a default, then another placeholder, as it is written`() {
        // Arrange
        val environment =
            givenInPlaces(
                systemProperties = mapOf("clubhouse.reader-key" to READER_WITH_A_DEFAULT_THEN_A_PLACEHOLDER, PART_OF_THE_KEY to GIVEN_FOR_A_TEST),
                variables = mapOf("CLUBHOUSE_ADMINISTRATOR_KEY" to ADMINISTRATOR),
            )
        val asSpringReadsIt = "$ITS_DEFAULT$GIVEN_FOR_A_TEST"
        val toTheLastBrace = "$ITS_DEFAULT}\${$PART_OF_THE_KEY"

        // Act
        val keys = AccessKeys(environment)

        // Assert
        assertEquals(
            listOf(Role.READER, null, null),
            listOf(READER_WITH_A_DEFAULT_THEN_A_PLACEHOLDER, asSpringReadsIt, toTheLastBrace).map(keys::roleOf),
        )
    }

    /**
     * `${CLUBHOUSE_READER_KEY}` is not the settings file's own placeholder, so it is the key as written, though the
     * variable is given: 23 characters, too few, and refused as that, without showing the variable's key.
     */
    @Test
    fun `refuses a reader's key given as an argument as its variable's placeholder without a default as too short, though the variable is given`() {
        // Arrange
        val environment =
            givenInPlaces(
                arguments = listOf("--clubhouse.reader-key=\${CLUBHOUSE_READER_KEY}"),
                variables = mapOf("CLUBHOUSE_ADMINISTRATOR_KEY" to ADMINISTRATOR, "CLUBHOUSE_READER_KEY" to READER),
            )

        // Act
        val refused = assertThrows<IllegalStateException> { AccessKeys(environment) }

        // Assert
        val said = messagesOf(refused)
        assertEquals(listOf("CLUBHOUSE_READER_KEY is too short. Set it to a random key of at least 32 characters."), said)
    }

    /** The settings file's own placeholder, exactly, is read for the variable from whichever source it is given in. */
    @Test
    fun `takes the reader's key from its variable where the setting is given as a system property exactly as the settings file's own placeholder`() {
        // Arrange
        val written = "\${CLUBHOUSE_READER_KEY:}"
        val environment =
            givenInPlaces(
                systemProperties = mapOf("clubhouse.reader-key" to written),
                variables = mapOf("CLUBHOUSE_ADMINISTRATOR_KEY" to ADMINISTRATOR, "CLUBHOUSE_READER_KEY" to READER),
            )

        // Act
        val keys = AccessKeys(environment)

        // Assert
        assertEquals(listOf(Role.READER, null), listOf(READER, written).map(keys::roleOf))
    }

    /**
     * The settings file, changed to give the reader's key a default, no longer holds its own placeholder: what it holds
     * is the key as written, as from any other source.
     */
    @Test
    fun `takes a reader's key that the settings file gives as its variable's placeholder with a default as it is written, not as the default`() {
        // Arrange
        val written = "\${CLUBHOUSE_READER_KEY:$READER}"
        val environment =
            givenInPlaces(
                variables = mapOf("CLUBHOUSE_ADMINISTRATOR_KEY" to ADMINISTRATOR),
                settingsFile = KEYS_IN_THE_FILE + ("clubhouse.reader-key" to written),
            )

        // Act
        val keys = AccessKeys(environment)

        // Assert
        assertEquals(listOf(Role.READER, null), listOf(written, READER).map(keys::roleOf))
    }

    /** Spring Boot reads an argument and a system property before the environment: so does the server, for a key. */
    @Test
    fun `takes the reader's key given as the setting, as an argument or a system property, over the one given as its variable`() {
        // Arrange
        val variables = mapOf("CLUBHOUSE_ADMINISTRATOR_KEY" to ADMINISTRATOR, "CLUBHOUSE_READER_KEY" to ANOTHER_READER)
        val asAnArgument = givenInPlaces(arguments = listOf("--clubhouse.reader-key=$READER"), variables = variables)
        val asASystemProperty = givenInPlaces(systemProperties = mapOf("clubhouse.reader-key" to READER), variables = variables)

        // Act
        val keys = listOf(asAnArgument, asASystemProperty).map(::AccessKeys)

        // Assert
        assertEquals(
            listOf(listOf(Role.READER, null), listOf(Role.READER, null)),
            keys.map { listOf(READER, ANOTHER_READER).map(it::roleOf) },
        )
    }

    /**
     * Where a key's variable is not given, the settings file's own placeholder is all there is of it: the key is not
     * set, and is refused as that, never as the placeholder's own text taken for a key that is too short.
     */
    @Test
    fun `refuses a key that only the settings file's own placeholder gives, its variable not given, as not set`() {
        // Arrange
        val neither = givenInPlaces()
        val onlyTheAdministrators = givenInPlaces(variables = mapOf("CLUBHOUSE_ADMINISTRATOR_KEY" to ADMINISTRATOR))

        // Act
        val said = listOf(neither, onlyTheAdministrators).map { messagesOf(assertThrows<IllegalStateException> { AccessKeys(it) }) }

        // Assert
        assertEquals(
            listOf(
                listOf("CLUBHOUSE_ADMINISTRATOR_KEY is not set. Set it to a random key of at least 32 characters."),
                listOf("CLUBHOUSE_READER_KEY is not set. Set it to a random key of at least 32 characters."),
            ),
            said,
        )
    }

    /** A setting given empty is not given, as every setting is: the key is the one given in the next place it is given. */
    @Test
    fun `takes the reader's key from its variable where the setting is given empty as an argument`() {
        // Arrange
        val environment =
            givenInPlaces(
                arguments = listOf("--clubhouse.reader-key="),
                variables = mapOf("CLUBHOUSE_ADMINISTRATOR_KEY" to ADMINISTRATOR, "CLUBHOUSE_READER_KEY" to READER),
            )

        // Act
        val keys = AccessKeys(environment)

        // Assert
        assertEquals(listOf(Role.READER, null), listOf(READER, "").map(keys::roleOf))
    }

    /** A key is taken as it is written: a space at its end is part of it, and signing in without it is refused. */
    @Test
    fun `takes keys with a space at their end with the space, refusing them without it`() {
        // Arrange
        val administratorWithASpace = "$ADMINISTRATOR "
        val readerWithASpace = "$READER "
        val environment = keysGiven(administratorWithASpace, readerWithASpace)

        // Act
        val keys = AccessKeys(environment)

        // Assert
        assertEquals(
            listOf(Role.ADMINISTRATOR, Role.READER, null, null),
            listOf(administratorWithASpace, readerWithASpace, ADMINISTRATOR, READER).map(keys::roleOf),
        )
    }

    /**
     * A key given as the setting itself, as an argument, or as its variable as compose gives it, which Spring reads for
     * the setting directly, is taken as it is written too: a space at its end is part of it.
     */
    @Test
    fun `takes keys with a space at their end given as the settings themselves with the space, refusing them without it`() {
        // Arrange
        val administratorWithASpace = "$ADMINISTRATOR "
        val readerWithASpace = "$READER "
        val asArguments =
            givenInPlaces(
                arguments = listOf("--clubhouse.administrator-key=$administratorWithASpace", "--clubhouse.reader-key=$readerWithASpace"),
            )
        val asVariables =
            givenInPlaces(
                variables = mapOf("CLUBHOUSE_ADMINISTRATOR_KEY" to administratorWithASpace, "CLUBHOUSE_READER_KEY" to readerWithASpace),
            )

        // Act
        val keys = listOf(asArguments, asVariables).map(::AccessKeys)

        // Assert
        assertEquals(
            listOf(
                listOf(Role.ADMINISTRATOR, Role.READER, null, null),
                listOf(Role.ADMINISTRATOR, Role.READER, null, null),
            ),
            keys.map { listOf(administratorWithASpace, readerWithASpace, ADMINISTRATOR, READER).map(it::roleOf) },
        )
    }
}
