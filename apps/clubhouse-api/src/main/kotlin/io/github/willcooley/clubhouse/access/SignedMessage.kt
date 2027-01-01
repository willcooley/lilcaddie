package io.github.willcooley.clubhouse.access

import io.github.willcooley.clubhouse.json.canonicalJson
import tools.jackson.databind.node.JsonNodeFactory
import tools.jackson.databind.node.ObjectNode
import java.security.GeneralSecurityException
import java.security.KeyFactory
import java.security.PublicKey
import java.security.Signature
import java.security.spec.X509EncodedKeySpec
import java.util.Base64

private const val LINK_MESSAGE = "lilcaddie.link/1"
private const val SEND_MESSAGE = "lilcaddie.send/1"
private const val READING_MESSAGE = "lilcaddie.ticket/1"
private const val SIGNATURE_ALGORITHM = "Ed25519"
private const val SIGNATURE_BYTES = 64
private const val KEY_BYTES = 44

/** What a checkout signs to be linked: for this server and this code only. */
fun linkMessage(
    server: String,
    code: String,
    key: String,
): String = messageOf(LINK_MESSAGE) { put("server", server).put("code", code).put("key", key) }

/** What a checkout signs to send a body: `digest` is the body's SHA-256 and `length` its bytes. */
fun sendMessage(
    server: String,
    checkout: String,
    digest: String,
    length: Long,
    time: String,
): String =
    messageOf(SEND_MESSAGE) {
        put("server", server).put("checkout", checkout).put("digest", digest).put("length", length).put("time", time)
    }

/** What a checkout signs to read the words of a ticket: `ticket` is the ticket's key. */
fun readingMessage(
    server: String,
    checkout: String,
    ticket: String,
    time: String,
): String = messageOf(READING_MESSAGE) { put("server", server).put("checkout", checkout).put("ticket", ticket).put("time", time) }

/** What a checkout signs to seal what is written in `format`: `digest` is the SHA-256 of all of it but the seal. */
fun sealMessage(
    format: String,
    digest: String,
): String = messageOf(format) { put("digest", digest) }

private fun messageOf(
    type: String,
    fields: ObjectNode.() -> Unit,
): String = canonicalJson(JsonNodeFactory.instance.objectNode().put("type", type).apply(fields))

/**
 * Whether `signature`, in base64url, is what the checkout whose key is `key` makes over `message`. A key or a
 * signature written in any other way than lilcaddie writes it is no signature.
 */
fun isSignedBy(
    message: String,
    signature: String,
    key: String,
): Boolean {
    val signed = bytesOf(signature, SIGNATURE_BYTES) ?: return false
    val publicKey = publicKeyOf(key) ?: return false
    return try {
        Signature.getInstance(SIGNATURE_ALGORITHM).run {
            initVerify(publicKey)
            update(message.toByteArray())
            verify(signed)
        }
    } catch (_: GeneralSecurityException) {
        // The key names no point of the curve, or the signature is out of range.
        false
    }
}

private fun publicKeyOf(text: String): PublicKey? {
    val encoded = bytesOf(text, KEY_BYTES) ?: return null
    return try {
        KeyFactory
            .getInstance(SIGNATURE_ALGORITHM)
            .generatePublic(X509EncodedKeySpec(encoded))
            .takeIf { it.encoded.contentEquals(encoded) }
    } catch (_: GeneralSecurityException) {
        null
    }
}

/** The bytes of a text that is exactly what encoding `size` bytes gives, or null. */
private fun bytesOf(
    text: String,
    size: Int,
): ByteArray? {
    val bytes =
        try {
            Base64.getUrlDecoder().decode(text)
        } catch (_: IllegalArgumentException) {
            return null
        }
    return bytes.takeIf { it.size == size && Base64.getUrlEncoder().withoutPadding().encodeToString(it) == text }
}
