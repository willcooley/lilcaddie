package io.github.willcooley.clubhouse.testing

/**
 * What finds the environment variable [variable] named as a person sets it, not as the settings file writes it in its
 * placeholder, `${` before it.
 */
fun namingOf(variable: String): Regex = Regex("(?<!" + Regex.escape("\${") + ")" + Regex.escape(variable))
