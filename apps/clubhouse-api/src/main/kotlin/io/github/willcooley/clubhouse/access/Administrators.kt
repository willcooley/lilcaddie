package io.github.willcooley.clubhouse.access

import io.github.willcooley.clubhouse.settings.settingOrNull
import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication
import org.springframework.core.env.ConfigurableEnvironment
import org.springframework.stereotype.Component

private const val ADMINISTRATORS_SETTING = "clubhouse.administrators"

private const val ADMINISTRATORS_EXPECTED =
    "Set it to the email addresses of the administrators, separated by commas, such as ada@example.com,grace@example.com; " +
        "or leave it empty."

/**
 * Who is an administrator among the people who sign in as themselves, whichever way they do. The list is read when the
 * server starts, which is refused where something in it is no email address.
 */
@Component
@ConditionalOnWebApplication(type = ConditionalOnWebApplication.Type.SERVLET)
class Administrators(
    environment: ConfigurableEnvironment,
) {
    private val addresses: Set<String> =
        settingOrNull(environment, ADMINISTRATORS_SETTING, String::class.java, ADMINISTRATORS_EXPECTED, ::addressesIn).orEmpty()

    /** The role of the person whose address is `email`, in lower case as [emailAddressIn] gives it. */
    fun roleOf(email: String): Role = if (email in addresses) Role.ADMINISTRATOR else Role.MEMBER
}

private fun addressesIn(given: String): Set<String>? =
    given
        .split(',')
        .map(String::trim)
        .filter(String::isNotEmpty)
        .map { emailAddressIn(it) ?: return null }
        .toSet()
