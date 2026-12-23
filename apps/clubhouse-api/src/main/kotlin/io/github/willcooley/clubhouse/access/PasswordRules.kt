package io.github.willcooley.clubhouse.access

import io.github.willcooley.clubhouse.http.Refusal
import io.github.willcooley.clubhouse.http.charactersOf
import org.springframework.beans.factory.annotation.Value
import org.springframework.core.io.Resource
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Component
import java.text.Normalizer

private const val SHORTEST_PASSWORD = 15
private const val LONGEST_PASSWORD = 128

/** What begins a line of the list that is no password: its source and its licence. */
private const val REMARK = "#"

private val WRONG_LENGTH =
    Refusal(HttpStatus.BAD_REQUEST, "A password has $SHORTEST_PASSWORD to $LONGEST_PASSWORD characters. Nothing was changed.")

private val COMMONLY_USED =
    Refusal(
        HttpStatus.BAD_REQUEST,
        "This password is commonly used, so it is easy to guess. Choose another. Nothing was changed.",
    )

private val WHO_THEY_ARE =
    Refusal(HttpStatus.BAD_REQUEST, "A password cannot be your email address or your name. Choose another. Nothing was changed.")

/**
 * The text in Unicode's composed form, in which a password is counted, hashed and compared: keyboards write one
 * accented letter in different ways.
 */
fun composed(text: String): String = Normalizer.normalize(text, Normalizer.Form.NFC)

/** Says which rule a new password breaks. A server without its list of commonly used passwords does not start. */
@Component
class PasswordRules(
    @Value("classpath:common-passwords.txt") list: Resource,
) {
    /** Composed and in lower case. */
    private val commonlyUsed = commonlyUsedIn(list)

    /** The first rule `password` breaks as a new one for the account of this address and name; null where it breaks none. */
    fun refusalOf(
        password: String,
        email: String,
        name: String,
    ): Refusal? {
        val asked = composed(password)
        return when {
            charactersOf(asked) !in SHORTEST_PASSWORD..LONGEST_PASSWORD -> WRONG_LENGTH
            asked.lowercase() in commonlyUsed -> COMMONLY_USED
            listOf(email, name).any { composed(it).equals(asked, ignoreCase = true) } -> WHO_THEY_ARE
            else -> null
        }
    }
}

private fun commonlyUsedIn(list: Resource): Set<String> {
    check(list.exists()) { "The server's list of commonly used passwords, ${list.filename}, is missing. Install the server again." }
    val passwords =
        list.inputStream.bufferedReader().useLines { lines ->
            lines.filter { it.isNotBlank() && !it.startsWith(REMARK) }.map { composed(it).lowercase() }.toSet()
        }
    check(passwords.isNotEmpty()) { "The server's list of commonly used passwords, ${list.filename}, is empty. Install the server again." }
    return passwords
}
