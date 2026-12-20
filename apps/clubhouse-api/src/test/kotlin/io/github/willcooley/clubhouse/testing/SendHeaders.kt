package io.github.willcooley.clubhouse.testing

import java.time.Instant

/**
 * The two headers that sign a body of the bytes [signed] as sent at [time] to [server] by [checkout], linked as [id],
 * as lilcaddie makes them: the message of the sending, and its signature.
 */
fun sendHeaders(
    id: String,
    checkout: TestCheckout,
    signed: ByteArray,
    time: Instant,
    server: String = SERVER,
): Map<String, String> {
    val message =
        """{"checkout":"$id","digest":"${sha256(signed)}","length":${signed.size},"server":"$server","time":"${written(time)}","type":"lilcaddie.send/1"}"""
    return mapOf("Clubhouse-Message" to encoded(message.toByteArray()), "Clubhouse-Signature" to checkout.sign(message))
}
