package io.github.willcooley.clubhouse.checkout

import org.springframework.jdbc.core.simple.JdbcClient

/**
 * Locks the checkout's row to the end of the transaction: two sendings of it, or a sending and its revocation, come
 * one wholly after the other. False where the checkout is not linked.
 */
internal fun JdbcClient.lockLinked(checkout: String): Boolean =
    sql("select id from checkouts where id = :checkout and revoked_at is null for no key update")
        .param("checkout", checkout)
        .query { row, _ -> row.getString("id") }
        .optional()
        .isPresent
