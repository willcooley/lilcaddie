package io.github.willcooley.clubhouse.testing

import java.security.KeyPair
import java.security.KeyPairGenerator
import java.security.MessageDigest
import java.security.Signature
import java.util.Base64
import java.util.HexFormat

/** A checkout's side of the exchange, written apart from the server's code so that the two can disagree. */
class TestCheckout {
    private val pair: KeyPair = KeyPairGenerator.getInstance("Ed25519").generateKeyPair()

    /** The public key as SPKI DER in base64url. */
    val key: String = encoded(pair.public.encoded)

    fun sign(message: String): String {
        val signer = Signature.getInstance("Ed25519")
        signer.initSign(pair.private)
        signer.update(message.toByteArray())
        return encoded(signer.sign())
    }
}

fun encoded(bytes: ByteArray): String = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes)

fun sha256(bytes: ByteArray): String = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes))

fun sha256(text: String): String = sha256(text.toByteArray())
