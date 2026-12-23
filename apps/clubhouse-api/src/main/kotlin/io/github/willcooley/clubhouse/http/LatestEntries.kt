package io.github.willcooley.clubhouse.http

/**
 * Values by name, at most `most` of them: with one too many, the one set longest ago is forgotten. Reading a value does
 * not make it later. It takes no lock, so whoever shares one between threads holds a lock of their own.
 */
class LatestEntries<V : Any>(
    private val most: Int,
) {
    /** The entry set last is at the end. */
    private val entries =
        object : LinkedHashMap<String, V>() {
            override fun removeEldestEntry(eldest: Map.Entry<String, V>): Boolean = size > most
        }

    operator fun get(name: String): V? = entries[name]

    /** Makes this the latest entry, also where the name has a value already. */
    operator fun set(
        name: String,
        value: V,
    ) {
        // Putting a value under a name already there would leave it where it stands.
        entries.remove(name)
        entries[name] = value
    }

    /** Forgets the name, and gives the value it had. */
    fun remove(name: String): V? = entries.remove(name)
}
