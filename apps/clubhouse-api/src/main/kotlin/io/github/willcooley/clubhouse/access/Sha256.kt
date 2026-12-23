package io.github.willcooley.clubhouse.access

import java.security.MessageDigest
import java.util.HexFormat

fun sha256(bytes: ByteArray): String = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes))
