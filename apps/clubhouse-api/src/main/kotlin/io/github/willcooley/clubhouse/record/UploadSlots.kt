package io.github.willcooley.clubhouse.record

/** How many records of one checkout the server takes at once. */
const val UPLOADS_AT_ONCE = 2

/** Bounds the records each checkout has arriving at once, so that no one checkout takes up the room for records. */
class UploadSlots {
    /** How many slots each checkout holds. One that holds none is not in it. */
    private val taken = HashMap<String, Int>()

    /** Does `work` in a slot of this checkout's; null, doing nothing, where the checkout holds all of its slots. */
    fun <T : Any> holding(
        checkout: String,
        work: () -> T,
    ): T? {
        if (!take(checkout)) return null
        try {
            return work()
        } finally {
            release(checkout)
        }
    }

    @Synchronized
    private fun take(checkout: String): Boolean {
        val held = taken[checkout] ?: 0
        if (held >= UPLOADS_AT_ONCE) return false
        taken[checkout] = held + 1
        return true
    }

    @Synchronized
    private fun release(checkout: String) {
        val left = taken.getValue(checkout) - 1
        if (left == 0) taken.remove(checkout) else taken[checkout] = left
    }
}
