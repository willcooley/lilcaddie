package io.github.willcooley.clubhouse.http

/** The rows of a list that one answer holds. */
const val PAGE_SIZE = 100

/** One page of a list, and where the next one starts; null where this is the last. */
class Page<T>(
    val rows: List<T>,
    val next: String?,
)

/** The first [PAGE_SIZE] of [found], which was asked for with one row more to learn whether there are any. */
fun <T> pageOf(
    found: List<T>,
    placeText: (T) -> String,
): Page<T> {
    val rows = found.take(PAGE_SIZE)
    return Page(rows, if (found.size > PAGE_SIZE) placeText(rows.last()) else null)
}
