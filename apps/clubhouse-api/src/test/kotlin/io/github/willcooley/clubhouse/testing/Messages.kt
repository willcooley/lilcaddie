package io.github.willcooley.clubhouse.testing

/** The message of [refused] and of each of its causes, in that order, a cause without a message as empty. */
fun messagesOf(refused: Throwable): List<String> = generateSequence(refused) { it.cause }.map { it.message.orEmpty() }.toList()
