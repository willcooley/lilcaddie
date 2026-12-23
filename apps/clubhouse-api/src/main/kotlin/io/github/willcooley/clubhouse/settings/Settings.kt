package io.github.willcooley.clubhouse.settings

import org.springframework.core.convert.ConversionException
import org.springframework.core.env.ConfigurableEnvironment
import org.springframework.util.PlaceholderResolutionException
import org.springframework.util.PropertyPlaceholderHelper
import org.springframework.util.SystemPropertyUtils

private val PLACEHOLDERS =
    PropertyPlaceholderHelper(
        SystemPropertyUtils.PLACEHOLDER_PREFIX,
        SystemPropertyUtils.PLACEHOLDER_SUFFIX,
        SystemPropertyUtils.VALUE_SEPARATOR,
        SystemPropertyUtils.ESCAPE_CHARACTER,
        false,
    )

/** What opens a placeholder within a placeholder's name, as [PLACEHOLDERS] counts them to find the end of one. */
private val NESTED_PREFIX = SystemPropertyUtils.PLACEHOLDER_PREFIX.last()

private val SUFFIX = SystemPropertyUtils.PLACEHOLDER_SUFFIX.single()

/**
 * `value` as [PLACEHOLDERS] reads it back as it is, which it does not do unescaped: it parses again each value its
 * resolver gives. Escapes each placeholder's prefix that has an end, as an escape before one with none is kept.
 */
private fun asText(value: String): String =
    Regex.fromLiteral(SystemPropertyUtils.PLACEHOLDER_PREFIX).replace(value) { prefix ->
        if (hasEnd(value, prefix.range.last + 1)) "${SystemPropertyUtils.ESCAPE_CHARACTER}${prefix.value}" else prefix.value
    }

/** Whether a suffix in `text` from `from` on ends the placeholder whose name starts there, each one nested in it ended. */
private fun hasEnd(
    text: String,
    from: Int,
): Boolean =
    text
        .substring(from)
        .runningFold(1) { open, char ->
            when (char) {
                NESTED_PREFIX -> open + 1
                SUFFIX -> open - 1
                else -> open
            }
        }.contains(0)

/**
 * The setting `name` of the settings file, of `type`, where a value given empty counts as not given: compose passes a
 * variable written empty in `.env` on as empty, so where every value given is empty, the settings file's default holds.
 * `taken` gives the value the server goes by, or null where it refuses the one given. Refuses one that is none, not of
 * `type`, not taken, that refers to itself, to a setting not given or to one that cannot be read, naming the
 * environment variable a person sets, the value as it was written, before its placeholders are resolved, and what is
 * `expected`. Not for a secret, which [secretOrNull] reads: the refusal shows the value as written.
 */
fun <T : Any, R : Any> setting(
    environment: ConfigurableEnvironment,
    name: String,
    type: Class<T>,
    expected: String,
    taken: (T) -> R?,
): R = settingAsWritten(environment, name, type, expected, taken).value

/** As [setting], taking the value as it is of `type`. */
fun <T : Any> setting(
    environment: ConfigurableEnvironment,
    name: String,
    type: Class<T>,
    expected: String,
): T = setting(environment, name, type, expected) { it }

/** As [setting], but null where the setting is not given, or given empty. */
fun <T : Any, R : Any> settingOrNull(
    environment: ConfigurableEnvironment,
    name: String,
    type: Class<T>,
    expected: String,
    taken: (T) -> R?,
): R? = asWrittenOrNull(environment, name, type, expected, taken)?.value

/**
 * The setting `name` for a secret, such as a key, exactly as it is written: no placeholder in it is resolved. Where
 * the text, from whichever source, is exactly the settings file's own `${VARIABLE:}` of the environment variable a
 * person sets, it gives what is written for that variable. Null where either is not given, or given empty, as for
 * [setting]. It refuses nothing, so that no message of its holds a letter of the secret.
 */
fun secretOrNull(
    environment: ConfigurableEnvironment,
    name: String,
): String? {
    val variable = variableOf(name)
    val written = writtenOf(environment, name) ?: return null
    val ownPlaceholder =
        SystemPropertyUtils.PLACEHOLDER_PREFIX + variable + SystemPropertyUtils.VALUE_SEPARATOR +
            SystemPropertyUtils.PLACEHOLDER_SUFFIX
    return if (written == ownPlaceholder) writtenOf(environment, variable) else written
}

/** The first text written for `name` that is not empty, in the order the environment's sources come, unresolved. */
private fun writtenOf(
    environment: ConfigurableEnvironment,
    name: String,
): String? = environment.propertySources.firstNotNullOfOrNull { it.getProperty(name)?.toString()?.ifEmpty { null } }

/**
 * The value the server goes by for a setting, the text written for it, before its placeholders are resolved, and
 * whether that text takes the default written beside the setting's own variable, the variable not given, and refers to
 * no other setting given: so that a message may show the value, which then holds nothing another setting holds.
 */
class AsWritten<R : Any>(
    val value: R,
    val written: String,
    val isItsDefault: Boolean,
)

/** As [setting], with the text written for it. */
fun <T : Any, R : Any> settingAsWritten(
    environment: ConfigurableEnvironment,
    name: String,
    type: Class<T>,
    expected: String,
    taken: (T) -> R?,
): AsWritten<R> =
    asWrittenOrNull(environment, name, type, expected, taken) ?: error("${namedOf(name)} is not given. $expected")

private fun <T : Any, R : Any> asWrittenOrNull(
    environment: ConfigurableEnvironment,
    name: String,
    type: Class<T>,
    expected: String,
    taken: (T) -> R?,
): AsWritten<R>? {
    val variable = variableOf(name)
    val named = namedOf(name)
    val given = givenOf(environment, name, variable, emptyList(), named, null) ?: return null
    val refusal = "$named is ${given.written}. $expected"
    val value =
        try {
            environment.conversionService.convert(given.value, type)
        } catch (_: ConversionException) {
            // Its message shows the value resolved, which can be what another setting holds, such as a key.
            error(refusal)
        }
    return AsWritten(value?.let(taken) ?: error(refusal), given.written, given.isItsDefault)
}

/** The environment variable that gives the setting `name`, as Spring Boot maps one onto the other. */
fun variableOf(name: String): String = name.uppercase().replace('.', '_').replace('-', '_')

/** The setting `name` as a refusal names it: the environment variable a person sets, then the setting. */
private fun namedOf(name: String): String = "${variableOf(name)} ($name)"

/**
 * Another setting, `setting` as a placeholder names it, that a setting refers to, cannot be read: its value refers to a
 * setting not given, or leads back to itself. Carries nothing of that value, which can be a key.
 */
private class Unreadable(
    val setting: String,
) : RuntimeException()

/**
 * The first value of `name` that is not empty, in the order the environment's sources come, its placeholders resolved
 * the same way, as [AsWritten] holds it. `within` are the names whose values hold this one, of the setting `named`.
 * Where a value refers to the setting's `variable`, as the settings file's does, what is written for the variable is
 * what is written for the setting. `other` is the other setting, as the setting's own value names it, whose value holds
 * this one, or null while this one is the setting's own. A placeholder that names nothing given, or one that leads back
 * to itself, is refused by the setting or its variable, whichever holds it; where it is in the value of an `other`,
 * the refusal names only that setting and that it cannot be read.
 */
private fun givenOf(
    environment: ConfigurableEnvironment,
    name: String,
    variable: String,
    within: List<String>,
    named: String,
    other: String?,
): AsWritten<String>? {
    if (name in within) {
        other?.let { throw Unreadable(it) }
        error("$named refers to itself, by \${$name}. Set it to a value that does not lead back to it.")
    }
    return environment.propertySources.firstNotNullOfOrNull { source ->
        source.getProperty(name)?.toString()?.let { text ->
            var written = text
            var refersToVariable = false
            var refersToGiven = false
            val value =
                try {
                    PLACEHOLDERS.replacePlaceholders(text) { inner ->
                        val reached = other ?: inner.takeUnless { it == variable || it in within + name }
                        val found = givenOf(environment, inner, variable, within + name, named, reached)
                        refersToVariable = refersToVariable || inner == variable
                        refersToGiven = refersToGiven || found != null
                        if (found != null && inner == variable) written = found.written
                        found?.value?.let(::asText)
                    }
                } catch (unresolved: PlaceholderResolutionException) {
                    other?.let { throw Unreadable(it) }
                    // Its message shows what other settings are written as, which can be a key.
                    error(
                        "$named is $text, which refers to a setting that is not given, ${unresolved.placeholder}. " +
                            "Set it to a value, or give that setting.",
                    )
                } catch (unreadable: Unreadable) {
                    if (other != null) throw unreadable
                    error(
                        "$named is $text, which refers to ${unreadable.setting}, which cannot be read. " +
                            "Set it to a value, or correct ${unreadable.setting}.",
                    )
                }
            value.ifEmpty { null }?.let { AsWritten(it, written, refersToVariable && !refersToGiven) }
        }
    }
}
