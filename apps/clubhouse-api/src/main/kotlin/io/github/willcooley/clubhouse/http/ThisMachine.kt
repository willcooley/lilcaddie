package io.github.willcooley.clubhouse.http

import java.net.InetAddress

/** The name every machine knows itself by. */
private const val THIS_MACHINE = "localhost"

/** Whether `host`, as an address writes it, names this machine: by that name, or by a loopback address. No name is looked up. */
fun isThisMachine(host: String): Boolean =
    host.equals(THIS_MACHINE, ignoreCase = true) ||
        try {
            InetAddress.ofLiteral(host.removeSurrounding("[", "]")).isLoopbackAddress
        } catch (_: IllegalArgumentException) {
            false
        }
